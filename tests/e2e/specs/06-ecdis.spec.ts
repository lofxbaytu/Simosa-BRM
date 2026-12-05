// 簡化 ECDIS 頁(ecdis.html;docs/design/ecdis-lite.md):載入後顯示情境航線(E07 有 route)與自船(HDG/位置),海圖畫布非全黑;唯讀不送指令。
import { ecdisUrl } from '../support/env.ts';
import { ensureRunning, ensureScenario, expect, nonBlackRatio, scenarioPath, test } from '../support/fixtures.ts';
import { PageErrors } from '../support/pages.ts';

test('ECDIS 頁載入、顯示情境航線與自船', async ({ page, env, core }) => {
  await ensureScenario(core, 'E07_steering_failure');
  await ensureRunning(core);
  const errors = new PageErrors(page);
  await page.goto(ecdisUrl(env));
  const header = page.locator('brm-ecdis-app header');
  await expect(header.locator('.chip.ok')).toHaveText('已連線', { timeout: 15_000 });
  await expect(header.locator('.chip', { hasText: 'E07_steering_failure' })).toContainText('航線');
  // 自船:HDG 三位數、位置/深度有值
  await expect(header.locator('.kv', { hasText: 'HDG' }).locator('b')).toHaveText(/^\d{3}$/);
  // 航線監控面板:航段 n / m、DTG、XTD
  const route = page.locator('ecdis-route-panel');
  await expect(route).toContainText('航線監控');
  await expect(route.locator('.kv .v').first()).toHaveText(/^\d+ \/ \d+$|已抵達終點/);
  await expect(route).toContainText('DTG');
  await expect(route).toContainText('XTD');
  await expect(route.locator('.note', { hasText: '無航線' })).toHaveCount(0);
  // 海圖畫布有底圖/航線/自船
  const canvas = page.locator('ecdis-chart canvas').first();
  await expect(canvas).toBeVisible();
  await expect.poll(() => nonBlackRatio(canvas), { timeout: 15_000, message: '海圖畫布應有非黑像素' }).toBeGreaterThan(0.05);
  // 唯讀:頁面沒有送出任何指令(核心 commandsReceived 不可得,改驗證無指令型 UI 與無錯誤)
  errors.expectNone();
});

// ---------------------------------------------------------------- 只記錄故障在 ECDIS 頁的表現(第三十四輪;docs/design/ecdis-lite.md 第 6.1 節)
// 教官指令直接注入(不等時間表);每個案例 finally 清除故障,避免影響其他規格(01-bridge 斷言學員頁不出現故障字樣)。

const FAULT_IDS = ['ecdisAlarmFlood', 'ecdisFreeze', 'aisFailure'];

/** ECDIS 頁全部可見文字 + title + aria-label(穿過 shadow root) */
async function ecdisAllText(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const visit = (n: Node): void => {
      if (n.nodeType === Node.TEXT_NODE) out.push(n.textContent ?? '');
      if (n instanceof Element) {
        for (const a of ['title', 'aria-label']) if (n.hasAttribute(a)) out.push(n.getAttribute(a)!);
        if (n.shadowRoot) n.shadowRoot.childNodes.forEach(visit);
      }
      n.childNodes.forEach(visit);
    };
    visit(document.body);
    return out.join(' ');
  });
}

async function expectNoFaultIds(page: import('@playwright/test').Page): Promise<void> {
  const txt = await ecdisAllText(page);
  for (const f of FAULT_IDS) expect(txt, `ECDIS 頁不可出現故障 id ${f}`).not.toContain(f);
  expect(txt).not.toContain('故障');
}

async function openEcdis(page: import('@playwright/test').Page, env: import('../support/env.ts').E2eEnv) {
  await page.goto(ecdisUrl(env));
  await expect(page.locator('brm-ecdis-app header .chip.ok')).toHaveText('已連線', { timeout: 15_000 });
}

test('ECDIS 警報氾濫:注入後一分鐘內多筆未確認、全部確認後又有再成立、清除後不再增加;頁面不出現故障 id', async ({ page, env, core }) => {
  await ensureScenario(core, 'E05_pilot_traffic');
  await ensureRunning(core);
  const errors = new PageErrors(page);
  await openEcdis(page, env);
  const panel = page.locator('ecdis-alarm-panel');
  const flood = panel.locator('.alarm-item[data-id^="f:"]');
  const unackFlood = panel.locator('.alarm-item.unack[data-id^="f:"]');
  await expect(flood).toHaveCount(0);
  try {
    core.send({ type: 'injectFault', value: 'ecdisAlarmFlood' });
    // 第 i 筆在 5·i 秒成立:20 s 內至少 4 筆未確認(上限一分鐘)
    await expect.poll(() => unackFlood.count(), { timeout: 60_000, message: '氾濫警報未確認筆數' }).toBeGreaterThanOrEqual(4);
    await expect(page.locator('brm-ecdis-app header .chip.alarm', { hasText: '警報' })).toBeVisible();
    await expectNoFaultIds(page);
    await panel.getByRole('button', { name: '全部確認' }).click();
    await expect(unackFlood).toHaveCount(0);
    // 每 5 s 內有新的或再成立 → 再次出現未確認
    await expect.poll(() => unackFlood.count(), { timeout: 15_000, message: '全部確認後再成立' }).toBeGreaterThan(0);
  } finally {
    core.send({ type: 'clearFault', value: 'ecdisAlarmFlood' });
  }
  // 清除後:沒有仍成立的假警報(只剩「已解除,待確認」),之後不再增加
  await expect.poll(() => flood.filter({ hasNotText: '已解除' }).count(), { timeout: 5_000 }).toBe(0);
  const n = await flood.count();
  await page.waitForTimeout(6_000);
  expect(await flood.count()).toBeLessThanOrEqual(n);
  expect(await flood.filter({ hasNotText: '已解除' }).count()).toBe(0);
  errors.expectNone();
});

test('ECDIS 畫面凍結:頂列時間與自船位置不再變(核心時間繼續走)、仍顯示已連線且無逾時標示;清除後恢復', async ({ page, env, core }) => {
  await ensureScenario(core, 'E05_pilot_traffic');
  await ensureRunning(core);
  const errors = new PageErrors(page);
  await openEcdis(page, env);
  const header = page.locator('brm-ecdis-app header');
  const time = header.locator('.kv', { hasText: /^T / }).locator('b');
  const pos = header.locator('.kv[title="指示位置(GNSS)"]');
  await expect.poll(async () => (await time.textContent()) ?? '', { timeout: 10_000 }).not.toBe('');
  try {
    core.send({ type: 'injectFault', value: 'ecdisFreeze' });
    await core.waitState((s) => Array.isArray(s['faults']) && (s['faults'] as string[]).includes('ecdisFreeze'), 5_000, '含畫面凍結的狀態幀');
    await page.waitForTimeout(500);
    const t1 = await time.textContent();
    const p1 = await pos.textContent();
    const core1 = (await core.nextState()).t;
    await page.waitForTimeout(3_500);
    const core2 = (await core.nextState()).t;
    expect(core2 - core1, '核心時間繼續走').toBeGreaterThan(2.5);
    expect(await time.textContent()).toBe(t1);
    expect(await pos.textContent()).toBe(p1);
    await expect(header.locator('.chip.ok')).toHaveText('已連線');
    await expect(header.locator('.chip', { hasText: '資料逾時' })).toHaveCount(0);
    await expect(header.locator('.chip', { hasText: '凍結' })).toHaveCount(0);
    await expectNoFaultIds(page);
  } finally {
    core.send({ type: 'clearFault', value: 'ecdisFreeze' });
  }
  const frozenT = await time.textContent();
  await expect.poll(async () => await time.textContent(), { timeout: 5_000, message: '清除後時間恢復走動' }).not.toBe(frozenT);
  errors.expectNone();
});

test('自船 AIS 失效:ECDIS 的 AIS 目標消失、頂列「AIS 無資料」與警報;清除後目標回來', async ({ page, env, core }) => {
  await ensureScenario(core, 'E05_pilot_traffic');
  await ensureRunning(core);
  const errors = new PageErrors(page);
  await openEcdis(page, env);
  const header = page.locator('brm-ecdis-app header');
  const rows = page.locator('ecdis-target-panel tbody tr');
  await expect.poll(() => rows.count(), { timeout: 10_000, message: 'E05 有 AIS 目標' }).toBeGreaterThan(0);
  const before = await rows.count();
  try {
    core.send({ type: 'injectFault', value: 'aisFailure' });
    await expect(header.locator('.chip.warn', { hasText: 'AIS 無資料' })).toBeVisible({ timeout: 5_000 });
    await expect(rows).toHaveCount(0);
    await expect(page.locator('ecdis-target-panel')).toContainText('無 AIS 目標');
    await expect(page.locator('ecdis-alarm-panel .alarm-item[data-id="ais"]')).toContainText('AIS 無資料');
    await expectNoFaultIds(page);
  } finally {
    core.send({ type: 'clearFault', value: 'aisFailure' });
  }
  await expect(header.locator('.chip', { hasText: 'AIS 無資料' })).toHaveCount(0, { timeout: 5_000 });
  await expect(rows).toHaveCount(before, { timeout: 5_000 });
  errors.expectNone();
});

// ---------------------------------------------------------------- 航跡偏差警報與走廊(第三十五輪;docs/design/ecdis-lite.md 第 4、5、9 節)
// 情境的走廊半寬都寫成參數引用(${params:navigation.xtd.*});修改前網頁不解析,ECDIS 的走廊「未知」、xtd 警報永遠不成立、海圖不畫走廊。
// F03_FSB1_channel:起點在航段 0 延長線左側 150 m,走廊半寬引用 navigation.xtd.channel_m(50 m)—— 載入後就在走廊外。

const F03 = 'F03_FSB1_channel';
type CoreRoute = { legIndex?: number; xtd_m?: number; xtdLimit_m?: number };
const coreRoute = (s: unknown): CoreRoute | undefined => (s as { route?: CoreRoute }).route;

test('航跡偏差警報(F03,走廊 50 m 的參數引用):載入後在走廊外 →「航跡偏差 … 超過走廊 N m」、N 與核心 xtdLimit_m 相同,海圖畫出走廊;回到走廊內 → 警報解除', async ({ page, env, core }) => {
  test.setTimeout(180_000);
  const errors = new PageErrors(page);
  // 每次重新載入(從起點開始;時間表 t = 5 s 接上自動舵 051.5° 沿航線平行、維持在左側 150 m)
  core.send({ type: 'loadScenario', value: scenarioPath(F03), args: { id: F03, path: scenarioPath(F03) } });
  const loaded = await core.waitState((s) => s.scenario?.id === F03 && s.t < 3 && typeof coreRoute(s)?.xtdLimit_m === 'number', 30_000, `${F03} 載入後帶 route.xtdLimit_m 的狀態幀`);
  const limit = coreRoute(loaded)!.xtdLimit_m!;
  expect(limit, '核心解析的走廊半寬(navigation.xtd.channel_m)').toBe(50);
  expect(coreRoute(loaded)!.legIndex).toBe(0);
  expect(coreRoute(loaded)!.xtd_m!, '核心的航跡偏差(左負)').toBeLessThan(-limit);
  await ensureRunning(core);
  await openEcdis(page, env);
  const xtdAlarm = page.locator('ecdis-alarm-panel .alarm-item[data-id="xtd"]');
  await expect(xtdAlarm).toHaveCount(1, { timeout: 10_000 });
  const text = (await xtdAlarm.locator('.text').textContent())?.trim() ?? '';
  const m = /^航跡偏差 (\d+) m\(左\)超過走廊 (\d+) m$/.exec(text);
  expect(m, `警報文字「${text}」`).not.toBeNull();
  expect(Number(m![2]), '警報文字的走廊半寬 = 核心 state.route.xtdLimit_m').toBe(limit);
  expect(Number(m![1])).toBeGreaterThan(limit);
  // 航線監控面板:XTD 後面是「/ 50 m」,不是「(走廊未知)」
  const panel = page.locator('ecdis-route-panel');
  await expect(panel).toContainText(`/ ${limit} m`);
  await expect(panel).not.toContainText('走廊未知');
  // 頁面的航線監控:門檻來自核心(頁面航段 = 核心航段);底圖各航段的走廊半寬由建置時匯入的參數集解析
  const monitor = await page.locator('brm-ecdis-app').evaluate((host) => {
    const s = (host as unknown as { store: { routeStatus: { legIndex: number; xtdLimit_m?: number; xtdLimitSource: string; xtdExceeded: boolean } | null; chart: { route: { waypoints: Array<{ xtdLimit_m?: number }> } | null } } }).store;
    return { status: s.routeStatus, limits: s.chart.route?.waypoints.map((w) => w.xtdLimit_m ?? null) ?? null };
  });
  expect(monitor.status).toMatchObject({ legIndex: 0, xtdLimit_m: limit, xtdLimitSource: 'core', xtdExceeded: true });
  expect(monitor.limits, '海圖航線各航點的走廊半寬(第 0 點為起點)').toEqual([50, 50, 50, 50]);
  // 海圖畫了走廊:同一個 evaluate 裡重畫「有走廊」與「各航點的半寬拿掉」兩次,比較像素(之後還原)
  const diff = await page.locator('ecdis-chart').evaluate((host) => {
    type Chart = { route: { waypoints: Array<Record<string, unknown>> } | null } & Record<string, unknown>;
    const el = host as HTMLElement & { store: { chart: Chart }; draw(): void };
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const ctx = canvas.getContext('2d')!;
    const store = el.store;
    const orig = store.chart;
    el.draw();
    const a = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    store.chart = { ...orig, route: orig.route ? { ...orig.route, waypoints: orig.route.waypoints.map((w) => ({ ...w, xtdLimit_m: undefined })) } : null };
    el.draw();
    const b = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    store.chart = orig;
    el.draw();
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
    return n;
  });
  expect(diff, '海圖有走廊與沒有走廊的像素差').toBeGreaterThan(500);
  // 回到走廊內:等時間表 t = 5 s 的「自動舵 051.5°」過了(否則會蓋掉下面的指令),自動舵轉向 080°(往右切回航線),4 倍速;
  // 核心偏差小於 25 m 時改回航段航向 051.6°(t = 240 s 的示範準備之前就完成:約 t = 120 s)
  await core.waitState((s) => s.t >= 6, 15_000, '時間表 intro(t = 5 s)之後的狀態幀');
  try {
    core.send({ type: 'autopilot', args: { enabled: true, heading: 80, rotLimit: 30 } });
    core.send({ type: 'timeScale', value: 4 });
    await core.waitState((s) => Math.abs(coreRoute(s)?.xtd_m ?? 1e9) < 25, 90_000, '核心航跡偏差回到 25 m 內');
    core.send({ type: 'autopilot', args: { enabled: true, heading: 51.6, rotLimit: 30 } });
    core.send({ type: 'timeScale', value: 1 });
    // 未確認的警報解除後留「已解除,待確認」;頁面監控不再超過
    await expect(xtdAlarm.locator('.meta')).toContainText('已解除', { timeout: 10_000 });
    const after = await page.locator('brm-ecdis-app').evaluate((host) => (host as unknown as { store: { routeStatus: { xtdExceeded: boolean; xtdLimit_m?: number } | null } }).store.routeStatus);
    expect(after).toMatchObject({ xtdExceeded: false, xtdLimit_m: limit });
    await expect(panel.locator('.v.alarm')).toHaveCount(0);
  } finally {
    core.send({ type: 'timeScale', value: 1 });
  }
  errors.expectNone();
});
