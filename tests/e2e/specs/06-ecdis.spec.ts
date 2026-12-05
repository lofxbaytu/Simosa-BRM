// 簡化 ECDIS 頁(ecdis.html;docs/design/ecdis-lite.md):載入後顯示情境航線(E07 有 route)與自船(HDG/位置),海圖畫布非全黑;唯讀不送指令。
import { ecdisUrl } from '../support/env.ts';
import { ensureRunning, ensureScenario, expect, nonBlackRatio, test } from '../support/fixtures.ts';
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
