// 簡化教官模式的帶領者控制(第四十三輪;船上帶領者手冊第 4.9 節;docs/design/web-layout.md 第 2.3 節):
//  - E04:執行中「帶領者要按的項目」按「引水人登船(教官)」的【觸發】→ 核心 timelineTriggered、狀態變成已觸發、鈕停用;
//  - E12:錨面板出現、【拋錨】→ 核心錨狀態離開收存;「主機失效(教官:緊急下錨)」的【觸發】→ 核心故障出現;
//  - E14:精簡纜繩面板【全部解纜】→ 核心四條纜都不受力;再【全部帶纜】→ 四條都已繫(船仍在泊位);
//  - E13:離碼頭還遠時【全部帶纜】→ 搆不到的纜被核心拒絕(繫船柱超出纜長),面板寫出每一條被拒的纜與原因、其餘已繫;「繫纜完成(教官)」→ 核心結束練習,
//    按兩次【結束練習】進講評(手冊第 4.4 節「情境自己結束時」);
//  - E01:執行中沒有帶領者項目、沒有纜繩與錨面板(畫面維持簡單);
//  - E01 擱淺自動凍結(第四十四輪;手冊第 4.4 節「擱淺、碰撞、硬性失敗」):核心自動凍結、模擬時間停住,頂列「已凍結:擱淺」、學員駕駛台時鐘方塊「凍結:擱淺」;
//    按【恢復】接著走、不再凍結;講評只寫「自動凍結 1 次(擱淺 1)」,沒有按過的「凍結 N 次」不寫(載入的凍結不算);
//  - E20 / E13 區塊最多時(1093×614、1280×720、1366×768):凍結 / 結束、BRM 標記五鈕、VHF PTT 都在視窗內沒被蓋住(SIMPLE_RUN_LAYOUT)。
// 每個案例結束時重新載入 E05 並確認核心在執行中(結束練習後核心停在已結束)。
import type { Page } from '@playwright/test';
import { bridgeUrl, instructorUrl, type E2eEnv } from '../support/env.ts';
import { ensureRunning, expect, scenarioPath, test } from '../support/fixtures.ts';
import { SIMPLE_RUN_LAYOUT, layoutFailures, probeLayout } from '../support/layout.ts';
import { PageErrors, waitConnected } from '../support/pages.ts';
import type { CoreClient } from '../support/ws.ts';

type Line = { id: string; status: string; tension_t: number; bollardId?: string };
type Anchor = { side: string; status: string };

async function startSimple(page: Page, env: E2eEnv, core: CoreClient, id: string, opts: { vhf?: boolean; size?: [number, number] } = {}): Promise<void> {
  const [w, h] = opts.size ?? [1366, 768];
  await page.setViewportSize({ width: w, height: h });
  await page.goto(instructorUrl(env, { mode: 'simple', ...(opts.vhf === false ? { vhf: false } : {}) }));
  await waitConnected(page);
  const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
  await expect(item).toHaveCount(1);
  await item.scrollIntoViewIfNeeded();
  await item.click();
  const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 的狀態幀`);
  await page.locator('brm-scenario-panel button.load').click();
  await loaded;
  await page.locator('.stage.briefing .actions button.start').click({ timeout: 15_000 });
  await expect(page.locator('.stage.running')).toBeVisible();
  await core.waitState((s) => s.flags?.frozen === false, 10_000, '開始練習後恢復');
}

async function restoreDefault(page: Page, core: CoreClient): Promise<void> {
  await page.setViewportSize({ width: 1366, height: 768 });
  const back = 'E05_pilot_traffic';
  core.send({ type: 'loadScenario', value: scenarioPath(back), args: { id: back, path: scenarioPath(back) } });
  await core.waitState((s) => s.scenario?.id === back && s.t < 5, 30_000, `重新載入 ${back}`);
  await ensureRunning(core);
}

const lines = (s: Record<string, unknown>): Line[] => ((s['berth'] as { lines?: Line[] } | undefined)?.lines ?? []);
const anchors = (s: Record<string, unknown>): Anchor[] => (s['anchors'] as Anchor[] | undefined) ?? [];
const LOADED = new Set(['fast', 'heaving', 'slacking']);

test('E04 簡化模式:「帶領者要按的項目」按「引水人登船(教官)」的【觸發】→ 核心觸發該項目,狀態變成已觸發、鈕停用', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  try {
    await startSimple(page, env, core, 'E04_pilot_boarding_kaohsiung', { vhf: false });
    const leader = page.locator('.stage.running brm-timeline-panel .leader-items');
    await expect(leader).toBeVisible();
    await expect(leader.locator('.leader-item .name')).toHaveText(['引水人登船(教官)', '下風舷確認(教官)']);
    const row = leader.locator('.leader-item[data-item="pilotOnBoard"]');
    await expect(row.locator('.status')).toHaveText('待手動');
    const fired = core.waitFor(
      (f) => f['type'] === 'event' && (f['event'] as { kind?: string; itemId?: string } | undefined)?.kind === 'timelineTriggered' && (f['event'] as { itemId?: string }).itemId === 'pilotOnBoard',
      10_000,
      '核心觸發 pilotOnBoard',
    );
    await row.locator('button.trigger').click();
    await fired;
    await expect(row.locator('.status')).toHaveText(/^已觸發 1 次 @/);
    await expect(row.locator('button.trigger')).toBeDisabled();
    // 另一項仍可按
    await expect(leader.locator('.leader-item[data-item="leeConfirmed"] button.trigger')).toBeEnabled();
    errors.expectNone();
  } finally {
    await restoreDefault(page, core);
  }
});

test('E12 簡化模式:錨面板出現(拋錨 / 剎車 / 起錨),【拋錨】→ 核心錨離開收存;「主機失效(教官:緊急下錨)」【觸發】→ 核心出現故障', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  try {
    await startSimple(page, env, core, 'E12_anchoring_kaohsiung', { vhf: false });
    const panel = page.locator('.stage.running .ctl-stack brm-anchor-panel[compact]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.anchor').first().locator('.actions button')).toHaveText(['拋錨', '鬆鏈', '剎車', '起錨']);
    const before = await core.nextState();
    const faultsBefore = ((before['faults'] as string[] | undefined) ?? []).length;
    await page.locator('.stage.running brm-timeline-panel .leader-item[data-item="engineFailure"] button.trigger').click();
    await core.waitState((s) => (((s as Record<string, unknown>)['faults'] as string[] | undefined) ?? []).length > faultsBefore, 10_000, '主機失效故障');
    const side = (await panel.locator('.anchor').first().getAttribute('data-side'))!;
    await panel.locator(`.anchor[data-side="${side}"] button.act-letGo`).click();
    await core.waitState((s) => anchors(s as Record<string, unknown>).some((a) => a.side === side && a.status !== 'stowed'), 15_000, `${side} 錨離開收存`);
    await expect(panel.locator(`.anchor[data-side="${side}"] .status`)).not.toHaveText('收存');
    errors.expectNone();
  } finally {
    await restoreDefault(page, core);
  }
});

test('E14 簡化模式:【全部解纜】→ 核心四條纜都不受力;【全部帶纜】→ 四條都已繫(仍在泊位);單條【解纜】只動那一條', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  try {
    await startSimple(page, env, core, 'E14_unberthing_no_tug', { vhf: false });
    const panel = page.locator('.stage.running .ctl-stack brm-mooring-panel[compact]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.cline .id')).toHaveText(['艏纜 HEAD', '艏倒纜 FWDSPRING', '艉倒纜 AFTSPRING', '艉纜 STERN']);
    const s0 = await core.nextState();
    expect(lines(s0 as Record<string, unknown>).map((l) => l.status), '一開始四條都已繫').toEqual(['fast', 'fast', 'fast', 'fast']);
    // 凍結中操作,船不會在按鈕之間離開泊位
    core.send({ type: 'freeze' });
    await core.waitState((s) => s.flags?.frozen === true, 10_000, '凍結');
    await panel.locator('[data-line="HEAD"] button.act-letGo').click();
    await expect(panel.locator('[data-line="HEAD"] .st')).toHaveText('已解纜');
    await expect(panel.locator('[data-line="STERN"] .st')).toHaveText('已繫');
    await panel.locator('button.all-letgo').click();
    await expect(panel.locator('.bulk-note')).toHaveText('解纜 3 條');
    await expect(panel.locator('.cline .st')).toHaveText(['已解纜', '已解纜', '已解纜', '已解纜']);
    await panel.locator('button.all-fast').click();
    await expect(panel.locator('.bulk-note')).toHaveText('帶纜 4 條');
    await expect(panel.locator('.cline .st')).toHaveText(['已繫', '已繫', '已繫', '已繫']);
    await expect(panel.locator('.rejected')).toHaveCount(0);
    // 核心的狀態與面板一致(凍結中每 200 ms 仍廣播心跳幀)
    const s1 = await core.waitState((s) => lines(s as Record<string, unknown>).every((l) => LOADED.has(l.status)), 10_000, '四條都已繫');
    expect(lines(s1 as Record<string, unknown>).map((l) => l.bollardId)).toEqual(['P6', 'P3', 'P4', 'P1']);
    errors.expectNone();
  } finally {
    await restoreDefault(page, core);
  }
});

test('E13 簡化模式:離碼頭還遠時【全部帶纜】→ 搆不到的纜被核心拒絕,面板逐條寫出纜名與「繫船柱超出纜長」、其餘已繫;「繫纜完成(教官)」【觸發】→ 練習結束、進講評', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  try {
    await startSimple(page, env, core, 'E13_tug_berthing_mailiao', { vhf: false });
    const panel = page.locator('.stage.running .ctl-stack brm-mooring-panel[compact]');
    await expect(panel).toBeVisible();
    await expect(page.locator('.stage.running .ctl-stack brm-tug-panel')).toBeVisible();
    await expect(page.locator('.stage.running .ctl-stack brm-anchor-panel'), 'E13 沒有錨面板').toHaveCount(0);
    // 核心逐條處理:搆得到繫船柱的纜繫上,搆不到的被拒(第四十三輪走查:E13 開始位置艏纜搆不到、其他三條繫上)。
    // 等核心對四條都有結果,再比對面板與核心一致(不寫死哪幾條,避免起始位置或纜長調整後誤報)
    const rej = core.collectEvents('commandRejected');
    await panel.locator('button.all-fast').click();
    await expect(panel.locator('.bulk-note')).toHaveText('帶纜 4 條');
    const rejectedIds = (): Set<string> =>
      new Set(rej.events.map((e) => e['data'] as { command?: string; args?: { lineId?: string } } | undefined).filter((d) => d?.command === 'mooring').map((d) => String(d?.args?.lineId)));
    const settled = await core.waitState((s) => {
      const r = rejectedIds();
      return lines(s as Record<string, unknown>).every((l) => LOADED.has(l.status) || r.has(l.id));
    }, 10_000, '四條纜都有結果(繫上或被拒)');
    rej.stop();
    const rejected = rejectedIds();
    expect(rejected.size, '離碼頭還遠:至少一條被拒').toBeGreaterThan(0);
    const LABEL: Record<string, string> = { HEAD: '艏纜 HEAD', FWDSPRING: '艏倒纜 FWDSPRING', AFTSPRING: '艉倒纜 AFTSPRING', STERN: '艉纜 STERN' };
    await expect(panel.locator('.rejected')).toHaveText([...rejected].map(() => /被拒:繫船柱超出纜長$/));
    for (const id of rejected) await expect(panel.locator('.rejected').filter({ hasText: `${LABEL[id]} 被拒` })).toHaveCount(1);
    await expect(panel.locator('.cline .st')).toHaveText(lines(settled as Record<string, unknown>).map((l) => (rejected.has(l.id) && !LOADED.has(l.status) ? '收存' : '已繫')));
    // 「繫纜完成」的動作是結束練習:核心發 exerciseEnded、頁首出現【練習已結束】;教官站仍在練習中畫面,
    // 照手冊第 4.4 節「情境自己結束時」按兩次【結束練習】才顯示講評
    const ended = core.waitEvent('exerciseEnded', 10_000);
    await page.locator('.stage.running brm-timeline-panel .leader-item[data-item="allFast"] button.trigger').click();
    await ended;
    await expect(page.locator('header').getByText('練習已結束', { exact: true })).toBeVisible();
    const end = page.locator('.stage.running .actions button.end');
    await end.click();
    await end.click();
    await expect(page.locator('.stage.ended')).toBeVisible({ timeout: 15_000 });
    errors.expectNone();
  } finally {
    await restoreDefault(page, core);
  }
});

test('E01 簡化模式執行中:沒有「帶領者要按的項目」、沒有纜繩與錨面板(畫面維持簡單)', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  try {
    await startSimple(page, env, core, 'E01_baseline', { vhf: false });
    await expect(page.locator('.stage.running brm-timeline-panel')).toBeVisible();
    await expect(page.locator('.stage.running brm-timeline-panel .leader-items')).toHaveCount(0);
    await expect(page.locator('.stage.running brm-mooring-panel')).toHaveCount(0);
    await expect(page.locator('.stage.running brm-anchor-panel')).toHaveCount(0);
    errors.expectNone();
  } finally {
    await restoreDefault(page, core);
  }
});

for (const id of ['E20_comprehensive_assessment_kaohsiung', 'E13_tug_berthing_mailiao']) {
  test(`${id} 簡化模式執行中(區塊最多;1093×614、1280×720、1366×768):凍結 / 結束、BRM 標記五鈕、VHF PTT 在視窗內沒被蓋住`, async ({ page, env, core }) => {
    const errors = new PageErrors(page);
    try {
      await startSimple(page, env, core, id, { size: [1366, 768] });
      await expect(page.locator('.stage.running brm-vhf .pill')).toHaveText('已連線');
      await expect(page.locator('.stage.running brm-timeline-panel .leader-items')).toBeVisible();
      if (id.startsWith('E20')) await expect(page.locator('.stage.running brm-anchor-panel[compact]')).toHaveCount(1);
      for (const [w, h] of [[1093, 614], [1280, 720], [1366, 768]] as const) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(200);
        const report = await page.evaluate(probeLayout, SIMPLE_RUN_LAYOUT);
        expect(layoutFailures(report), `${id} ${w}×${h} 簡化模式執行階段的版面問題`).toEqual([]);
        await page.locator('.stage.running .actions button.end').click({ trial: true });
        await page.locator('.stage.running .actions button.freeze').click({ trial: true });
        await page.locator('.stage.running brm-vhf button.ptt').click({ trial: true });
        await page.screenshot({ path: test.info().outputPath(`${id}-${w}x${h}.png`) });
      }
      errors.expectNone();
    } finally {
      await restoreDefault(page, core);
    }
  });
}

test('E01 簡化模式擱淺自動凍結:頂列「已凍結:擱淺」、學員時鐘方塊「凍結:擱淺」、模擬時間停住;【恢復】接著走;講評「自動凍結 1 次(擱淺 1)」', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  const bridge = await page.context().newPage();
  const bridgeErrors = new PageErrors(bridge);
  try {
    await bridge.setViewportSize({ width: 1366, height: 768 });
    await bridge.goto(bridgeUrl(env, { vhf: false }));
    await waitConnected(bridge);
    await startSimple(page, env, core, 'E01_baseline', { vhf: false });
    const autoFrozen = core.waitFor(
      (f) => f['type'] === 'event' && (f['event'] as { kind?: string; message?: string } | undefined)?.kind === 'frozen' && (f['event'] as { message?: string }).message === 'autoFreeze',
      15_000,
      '核心的自動凍結事件',
    );
    core.send({ type: 'setEnvironment', args: { waterDepth: 2 } });
    const ev = (await autoFrozen)['event'] as { source?: string; data?: { cause?: string } };
    expect({ source: ev.source, cause: ev.data?.cause }, '自動凍結事件').toEqual({ source: 'engine', cause: 'grounding' });
    const st = await core.waitState((s) => s.flags?.frozen === true && (s.flags as { autoFreezeCause?: string }).autoFreezeCause === 'grounding', 10_000, '狀態幀的自動凍結原因');
    expect((st.flags as { aground?: boolean }).aground, '擱淺').toBe(true);
    // 模擬時間停住(凍結期間核心照常推狀態幀)
    await page.waitForTimeout(1500);
    expect((await core.nextState()).t, '自動凍結後模擬時間不走').toBe(st.t);
    // 教官站頂列(1366×768 放得下,直接顯示原因)與【恢復】
    const strip = page.locator('.stage.running .strip');
    await expect(strip.locator('[data-strip-badge="frozen"]')).toHaveText('已凍結:擱淺');
    await expect(strip.locator('[data-strip-badge="frozen"]')).toHaveAttribute('title', /擱淺,自動凍結:按【恢復】繼續/);
    await expect(strip.locator('[data-strip-badge="aground"]')).toBeVisible();
    const freeze = page.locator('.stage.running .actions button.freeze');
    await expect(freeze).toHaveText('恢復');
    // 學員駕駛台:時鐘方塊寫原因(事故,不是故障名稱)
    const clockLabel = bridge.locator('brm-clock .row.sim .label.caution');
    await expect(clockLabel).toHaveText('凍結:擱淺');
    await expect(clockLabel).toHaveAttribute('title', '擱淺,自動凍結');
    // 【恢復】:模擬接著走,船仍在淺處但不再自動凍結;原因從狀態幀與畫面消失
    await freeze.click();
    const resumed = await core.waitState((s) => s.flags?.frozen === false, 10_000, '按恢復');
    expect((resumed.flags as { autoFreezeCause?: string }).autoFreezeCause, '恢復後沒有自動凍結原因').toBeUndefined();
    await core.waitState((s) => s.t >= resumed.t + 2, 15_000, '恢復後模擬 2 s');
    const later = await core.nextState();
    expect({ frozen: later.flags?.frozen, aground: (later.flags as { aground?: boolean }).aground }, '恢復後仍擱淺、不再凍結').toEqual({ frozen: false, aground: true });
    await expect(strip.locator('[data-strip-badge="frozen"]')).toHaveCount(0);
    await expect(bridge.locator('brm-clock .row.sim .label.caution')).toHaveCount(0);
    // 結束練習 → 講評:帶領者沒按過【凍結】(載入的凍結不算),只寫自動凍結
    const end = page.locator('.stage.running .actions button.end');
    await end.click();
    await end.click();
    await expect(page.locator('.stage.ended')).toBeVisible({ timeout: 15_000 });
    const summary = page.locator('.stage.ended brm-debrief-summary');
    await expect(summary.getByText('自動凍結 1 次(擱淺 1)')).toBeVisible({ timeout: 15_000 });
    expect(await summary.evaluate((e) => (e.shadowRoot?.textContent ?? '').replace(/自動凍結 \d+ 次/g, '')), '講評沒有「凍結 N 次」').not.toMatch(/凍結 \d+ 次/);
    errors.expectNone();
    bridgeErrors.expectNone();
  } finally {
    await bridge.close().catch(() => undefined);
    await restoreDefault(page, core);
  }
});
