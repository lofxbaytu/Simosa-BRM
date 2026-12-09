// 教官站完整模式(instructor.html):情境清單 → 載入 E07 → 狀態幀情境 id 變更、載入鈕回復;無效內嵌情境 → 核心拒絕(scenarioLoadRejected)
// 並在面板顯示;下舵令 20°(操船台舵輪預設鈕)→ 操船台舵角指示變化;凍結/恢復(執行控制面板)→ 狀態幟 frozen 與 header「已凍結」;
// 1366×768、1536×864 與 1920×1080 下每個控制項都點得到、載入與執行控制不必捲動;選了最長 id 的情境(E20_comprehensive_assessment_*)時「載入」鈕
// 不撐出左欄、清單與詳細區的高度依情境面板實際高度(核心固定在有階段的 E13);重播檢視載入紀錄後(講評摘要不水平捲動、補充欄不逐字換行)
// 與簡化模式「開始練習」後(1366×768)事件串流篩選鈕、PTT 等不被蓋住或裁切(版面;判定在 support/layout.ts);
// E14(開始即繫妥、吹攏風)碰墊的反覆接觸在事件串流合併成一列(次數與核心送出的事件數相符、文字不截斷),講評報告的時間軸顯示同一列;
// 頁首的發行版本、軟體更新包版次與降版提醒(simosa-web 的 /_status/release.json;降版時警示徽章與可展開的說明,版面判定通過;
// 沒有狀態檔時不顯示、也沒有 console error;駕駛台頁不顯示);
// 教官筆電的教官站顯示船上筆電的版本(第三十一輪;頁面由「教官筆電」的 simosa-web 提供,跨來源向另一個當作「船上筆電」的 simosa-web 取
// /_status/release.json:版本相同、版本不同、船上降版、船上沒有發行版狀態、取不到;頁面與核心在同一台時不發跨來源請求;沒有 preflight、沒有 console error);
// 既有安裝的網址形式(沒有 shipWeb 參數,由 ?ws= 的主機推得 http://<主機>:8080;另開一個帶 --host-resolver-rules 的 Chromium)與
// 1093×614 展開船上降版的說明時執行控制不被蓋住、點得到(審查後修正)。
// 重播檢視讀大檔(第三十一輪):超過上限(7201 筆)的核心紀錄分段讀取、讀取中顯示百分比,資訊列寫明降採樣,時間軸 / 逐筆 / 事件跳轉可用,
// 講評摘要與航跡以全部狀態計算(完整教官站的「重播檢視」分頁與 ?mode=replay 都走同一個元件)。
// 重播檢視開啟核心仍在寫入的紀錄(第三十一輪):拖進來的紀錄(檔案 handle)每 20 ms 被附加也一次就載入(讀取失敗時重新取得檔案再讀);
// 一般的檔案輸入選取後被改動時是中文說明(不是瀏覽器的英文錯誤)、原本的紀錄不動,重新選取就載入。
// 審查後修正:拖進來的紀錄每一次取得檔案(getFile)的當下,工具列都還沒有為這次載入改過字(讀取說明要等讀到第一段才寫)。
// 檔案拖到不接受檔案的地方(頁首、「即時」分頁、操船台):頁面的防護擋下來(dropEffect 是 none),拖進重播檢視照常載入(第三十一輪,主控程序驗收時補)。
// 審查後修正:降採樣時時間軸的方向鍵走逐筆;超過上限後倒帶回到上限以內的紀錄每一筆都在、沒有降採樣的說明。
// 1920×1080(conning 條單列;第三十一輪):重播檢視載入 E20 夾具與航線偏移很大的紀錄(當場合成),讀數列各方塊不被水平裁切,字距加大 3 % 仍通過。
// 審查後補:重播檢視載入 E17b 夾具(情境庫唯一的 12 格)浪向玫瑰與船速方塊的中文標籤照常顯示;完整教官站 1920×945 / 1920×800
// (瀏覽器沒有全螢幕,conning 條只有 170 / 150 px 高)平常的數值下內容不比方塊高。
// conning 條兩列(視窗 ≤ 1900 px;第三十一輪):完整教官站 1366×768 / 1536×864(另 1536×730 與 1900×700)合成的平常數值與狀態、
// 教官站按「凍結」後駕駛台與教官站的時間方塊(真實流程)、重播檢視載入有流場與航線的夾具(E06b),讀數列各方塊不被方塊邊界水平或垂直裁切。
// 審查後補:方塊寬度剛好在排法門檻上緣的兩種視窗(1550×872 的 13 格:風方塊;1813×1020 的 10 格:艏側推)、UKC 兩欄時數值緊接在自己的標籤後面。
// VHF 往上捲看舊訊息時的新訊息提示(第三十一輪;完整教官站 1366×768):操船台(另一個頁面)傳來文字、DSC URGENCY 與通話時,紀錄列出現
// 「N 則新訊息 ↓」、標題列出現 DSC 徽章(對方發話中、標題列最擠時也不折行),面板各部分的外框不變、版面判定通過;
// 在提示上按空白鍵是捲到最新一則、不是發話,提示消失後空白鍵照常是 PTT;打字到一半用滑鼠點提示,焦點留在文字欄、接著打的字不會變成發話(審查後補)。
// 教官站三項正確性(第三十六輪):完整教官站跑幾秒後再載入同一個情境(頁面送出的載入指令在路上延後 300 ms,核心換好之前的原練習狀態一定先到)
// → 匯出紀錄的倒帶 0、沒有「時間倒退」;情境編輯器以同 id 載入被核心拒絕的草稿 → 原練習的航跡與事件還在;E14 由另一條連線重設(模擬駕駛台)
// → 事件串流與核心實際送出的新分支事件一致、沒有重複;簡化模式結束練習後另一條連線重設 → 結束頁與交給講評報告的事件不變;
// 重播檢視載入 E20 夾具,講評引導段收合 / 展開都通過版面判定(1366×768、1920×1080 與完整教官站的「重播檢視」分頁),鍵盤可開合。
// 審查後補:剛載入就以同 id 載入被拒的草稿(凍結在 tick ≤ 50,走「以第一筆同 id 狀態判定」的路徑)→ 原練習的資料原封不動;
// 簡化模式結束練習後另一條連線送轉向模式(駕駛台在結束後的操作)→ 事件、紀錄與操作紀錄不變;展開引導段後再載入另一份紀錄 → 預設收合。
// 自動舵改航向可當必要事件(第三十七輪 S2):教官站載入 E02,開頭先為讓路對象 X2 改向一次(030°;三艘目標的會遇首次行動都在這時記下),
// 跑到 T+10 min(左舷橫越船不讓路)後在操舵面板把自動舵設定航向再改 5°(030 → 035)→ 核心以 autopilotHeading 記 standOnAction 達成
// (修改前不算,要等教官按「口頭」或逾時),時間表面板的倒數列顯示達成。
// 簡化模式執行中頂列徽章的顏色(第三十九輪之三):「警報未確認 N」跟最高的未確認等級(只有 warning 等級的起動空氣低壓 → warning、
// E09 失電後 alarm 等級的警報 → alarm)、「階段 emergency」是 alarm;預期值由同一刻教官站狀態的警報清單算出(STRIP_TONE)。
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { OUT, ROOT, bridgeUrl, instructorUrl, shipWebBase, stateWsUrl, webBase, type E2eEnv } from '../support/env.ts';
import { freePort } from '../support/processes.ts';
import { ensureRunning, ensureScenario, expect, scenarioPath, test } from '../support/fixtures.ts';
import { CONNING_NONE, CONNING_ROLL, CONNING_TWO_ROW_ASTERN, CONNING_TWO_ROW_ROUTE, CONNING_TWO_ROW_SEA, CONNING_TWO_ROW_STATUSES, CONNING_UNDERWAY, CONNING_USUAL } from '../support/conning-values.ts';
import { expectDayContrast } from '../support/contrast.ts';
import { BRIDGE_LAYOUT, INSTRUCTOR_LAYOUT, REPLAY_LAYOUT, SIMPLE_RUN_LAYOUT, layoutFailures, overrideConning, probeConning, probeLayout, type LayoutReport } from '../support/layout.ts';
import { PageErrors, dropFiles, expectConningSingleRow, expectConningTwoRows, scenarioLoadButton, selectThenModify, trackPlotCorridor, waitConnected } from '../support/pages.ts';
import { VhfPeer, expectBadgeInTitle, expectJumpInsideLog, expectSameBoxes, vhfGeometry, waitFrames } from '../support/vhf.ts';

/**
 * 簡化模式執行中頂列徽章的顏色(第三十九輪之三;lib/strip-badges.ts 的規則與頁首原本相同)。在 page.evaluate 的字串裡用:
 * `(${STRIP_TONE})(教官站元件)`,同一刻讀教官站狀態(shipState)的警報清單與階段,以及頂列「警報未確認 N」「階段」「+N」徽章的文字與 class。
 * 未確認的算法與 lib/alerts.ts alertCounts 相同(已確認與 caution 不算);最高等級 warning / caution → warning,其他 → alarm;階段 emergency → alarm、其他 → warning。
 * unack 與徽章文字的 N 相同才表示徽章畫的是這一刻的狀態(stripToneMismatch 先比這個)
 */
const STRIP_TONE = `((host) => {
  const rank = { emergencyAlarm: 0, alarm: 1, warning: 2, caution: 3 };
  const st = host.shipState || {};
  let unack = 0;
  let top = null;
  const ids = [];
  for (const a of st.alerts || []) {
    if (a.state === 'activeAcknowledged' || a.priority === 'caution') continue;
    unack++;
    ids.push(a.id + ':' + a.priority);
    if (top === null || rank[a.priority] < rank[top]) top = a.priority;
  }
  const phase = st.scenario ? st.scenario.phase : undefined;
  const strip = host.shadowRoot.querySelector('.stage.running .strip');
  const badge = (k) => {
    const e = strip && strip.querySelector('[data-strip-badge="' + k + '"]');
    return e ? { text: e.textContent.trim(), tones: Array.from(e.classList).filter((c) => c !== 'sbadge' && c !== 'more'), title: e.title } : null;
  };
  return { unack, top, ids, phase: phase === undefined ? null : phase, alerts: badge('alerts'), phaseBadge: badge('phase'), more: badge('more') };
})`;
type StripTone = {
  unack: number;
  top: string | null;
  ids: string[];
  phase: string | null;
  alerts: { text: string; tones: string[]; title: string } | null;
  phaseBadge: { text: string; tones: string[]; title: string } | null;
  more: { text: string; tones: string[]; title: string } | null;
};
/** 「警報未確認 N」與「階段」徽章的顏色是否照規則(回傳不符的說明;空陣列 = 相符)。徽章收進「+N」時只比「+N」不低於該項的顏色 */
function stripToneMismatch(t: StripTone): string[] {
  const out: string[] = [];
  const alertsTone = t.top === 'warning' || t.top === 'caution' ? 'warning' : 'alarm';
  if (t.unack > 0) {
    if (!t.alerts) out.push(`沒有「警報未確認」徽章(未確認 ${t.unack})`);
    else {
      if (t.alerts.text !== `警報未確認 ${t.unack}`) out.push(`徽章「${t.alerts.text}」與狀態的未確認 ${t.unack} 筆不符`);
      if (JSON.stringify(t.alerts.tones) !== JSON.stringify([alertsTone])) out.push(`「${t.alerts.text}」的 class ${JSON.stringify(t.alerts.tones)},最高未確認等級 ${t.top} 應為 ${alertsTone}`);
    }
  }
  if (t.phase && t.phase !== 'normal') {
    const phaseTone = t.phase === 'emergency' ? 'alarm' : 'warning';
    if (t.phaseBadge) {
      if (JSON.stringify(t.phaseBadge.tones) !== JSON.stringify([phaseTone])) out.push(`「${t.phaseBadge.text}」的 class ${JSON.stringify(t.phaseBadge.tones)},應為 ${phaseTone}`);
    } else if (t.more && new RegExp(`^情境階段 ${t.phase}$`, 'm').test(t.more.title)) {
      if (phaseTone === 'alarm' && !t.more.tones.includes('alarm')) out.push(`「${t.more.text}」收了階段 ${t.phase},class ${JSON.stringify(t.more.tones)} 應為 alarm`);
    }
  }
  return out;
}

/** 與 tests/SimCore.Tests/ScenarioLoadRejectionTests.cs 相同的兩個結構 error:多邊形只有 2 點、hardFail 引用不存在的區域 */
const INVALID_INLINE = {
  id: 'E2E_invalid',
  seed: 3,
  ship: { id: 'FSB1', loading: 'ballast' },
  origin: { lat: 23.8, lon: 120.05 },
  initial: { position: { x: 0, y: 0 }, heading: 0, speed: 8, telegraph: 'HAH' },
  environment: { wind: { trueSpeed: 0, trueDir: 0, gustiness: 0 }, current: { set: 0, drift: 0 }, waterDepth: 30 },
  zones: [{ id: 'bad', type: 'noGo', polygon: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }],
  assessment: { hardFail: [{ id: 'noGo', rule: 'zoneEntered', zoneId: 'missing' }] },
};

test('情境清單 → 載入 E07 → 狀態幀情境 id 變更、載入鈕回復', async ({ page, env, core }) => {
  const errors = new PageErrors(page);
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const items = page.locator('brm-scenario-panel .list .item');
  await expect(items.first()).toBeVisible();
  expect(await items.count(), '建置時匯入的情境數(data/scenarios/*.yaml)').toBeGreaterThanOrEqual(20);
  const e07 = items.filter({ hasText: 'E07_steering_failure' });
  await expect(e07).toHaveCount(1);
  // 清單為捲動容器:捲到可見後以真實點擊選取
  await e07.scrollIntoViewIfNeeded();
  await e07.click();
  await expect(e07).toHaveClass(/selected/);
  const load = scenarioLoadButton(page);
  await expect(load).toBeEnabled();
  await expect(load).toHaveText('載入 E07_steering_failure');
  const switched = core.waitState((s) => s.scenario?.id === 'E07_steering_failure', 30_000, 'E07 的狀態幀');
  // 真實點擊:載入鈕固定在情境面板底部、不必捲動就點得到(第二十九輪 L2 之前情境面板的內容超出格列,鈕被時間表面板蓋住,
  // 當時只能以 dispatchEvent 繞過;被別的面板攔截時這裡會失敗)
  await load.click();
  const frame = await switched;
  expect(frame.scenario?.id).toBe('E07_steering_failure');
  // 載入成功:載入鈕回復(不停在「載入中…」)、清單標示已載入、header 顯示情境 id
  await expect(load).toBeEnabled({ timeout: 15_000 });
  await expect(load).toHaveText('載入 E07_steering_failure');
  await expect(e07.locator('.tag.ok')).toHaveText('已載入');
  await expect(page.locator('header .ship')).toContainText('E07_steering_failure');
  await expect(page.locator('brm-scenario-panel .rejected')).toHaveCount(0);
  errors.expectNone();
});

test('無效內嵌情境 → 教官站顯示核心拒絕,核心狀態不變', async ({ page, env, core }) => {
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const before = (await core.nextState()).scenario?.id;
  const rejected = core.waitEvent('scenarioLoadRejected', 15_000);
  // 與靠離泊預演/情境編輯器相同的指令形狀(loadScenario args.scenario 內嵌物件);核心以帶外事件框回報所有客戶端
  core.send({ type: 'loadScenario', args: { id: 'E2E_invalid', scenario: INVALID_INLINE } });
  const ev = await rejected;
  expect(ev['itemId']).toBe('E2E_invalid');
  const data = ev['data'] as { origin?: string; issueCount?: number; issues?: unknown[] };
  expect(data.origin).toBe('inline');
  expect(data.issueCount).toBeGreaterThanOrEqual(2);
  const box = page.locator('brm-scenario-panel .rejected');
  await expect(box).toBeVisible();
  await expect(box.locator('.title')).toContainText('核心拒絕載入 E2E_invalid');
  await expect(box.locator('li')).toHaveCount(data.issues?.length ?? 2);
  await expect(box.locator('li').first()).toContainText('polygon');
  // 核心仍為原情境;載入鈕沒有停在「載入中…」
  const after = await core.nextState();
  expect(after.scenario?.id).toBe(before);
  await expect(scenarioLoadButton(page)).not.toHaveText(/載入中/);
  await expect(scenarioLoadButton(page)).toBeEnabled();
});

test('下舵令 20° → 操船台舵角指示變化', async ({ page, env, core }) => {
  await ensureRunning(core);
  await page.goto(bridgeUrl(env));
  await waitConnected(page);
  const wheel = page.locator('brm-helm');
  const actual = page.locator('brm-rudder .readouts span', { hasText: '舵角' }).locator('.value');
  const order = page.locator('brm-rudder .readouts span', { hasText: '舵令' }).locator('.value');
  // 先回正舵,等舵角回到 0 附近
  await wheel.locator('.presets button', { hasText: '正舵' }).click();
  await core.waitState((s) => s.rudderOrder === 0 && Math.abs(s.rudder) < 0.5, 30_000, '舵回正');
  await expect(actual).toHaveText('0°');
  const ordered = core.waitState((s) => s.rudderOrder === 20, 5000, '舵令 20° 的狀態幀');
  await wheel.locator('.presets button', { hasText: 'S 20°' }).click();
  await ordered;
  await expect(order).toHaveText('S 20°');
  // 舵以舵機速率轉到 20°(交船文件 28 s 硬舵到硬舵量級),指示隨狀態幀變化
  await expect(actual).toHaveText(/^S (1[0-9]|2[0-5])°$/, { timeout: 25_000 });
  await core.waitState((s) => s.rudder >= 19, 25_000, '舵角 ≥ 19°');
  await expect(actual).toHaveText('S 20°', { timeout: 10_000 });
  // 還原正舵,不影響後續案例
  await wheel.locator('.presets button', { hasText: '正舵' }).click();
  await core.waitState((s) => s.rudderOrder === 0, 5000, '舵令回 0');
});

test('凍結(教官站)→ 事件 frozen、tick 停止;恢復 → 事件 resumed、tick 前進', async ({ page, env, core }) => {
  await ensureScenario(core, 'E07_steering_failure');
  await ensureRunning(core);
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const panel = page.locator('brm-run-control');
  const stream = page.locator('brm-event-stream');
  await expect(panel.locator('.panel-title .zh')).toContainText('執行中');
  const frozenEvent = core.waitEvent('frozen', 10_000);
  await panel.locator('button.freeze').click();
  try {
    const ev = await frozenEvent;
    expect(ev['source']).toBe('instructor');
    // 凍結中核心不推進(SimulationEngine.Step 在 Frozen 時不 Advance);心跳幀的 tick 不變:1.5 s 內 tick 不前進。
    // 基準取第一個 flags.frozen 的狀態幀:狀態幀 25 Hz(每 2 tick 一幀),凍結事件可能比凍結當下那個 tick 的幀早到,
    // 直接讀 core.last 會差 1 tick(第二十六輪在較快的機器上重現)
    const frozenState = await core.waitState((s) => s.flags?.frozen === true, 5_000, '凍結後的狀態幀');
    const tickAtFreeze = frozenState.tick;
    await page.waitForTimeout(1500);
    expect(core.last?.tick).toBe(tickAtFreeze);
    // 教官站事件流列出凍結事件(事件框仍會送達)
    await expect(stream.locator('.item[data-kind="frozen"]').first()).toBeVisible();
  } finally {
    // 恢復:以 WebSocket 送 resume(下一案例驗證面板的「恢復」鈕);不論斷言結果都恢復,避免影響後續案例
    const resumedEvent = core.waitEvent('resumed', 10_000);
    core.send({ type: 'resume' });
    await resumedEvent;
  }
  const after = await core.waitState((s) => s.flags?.frozen === false, 10_000, '恢復後的狀態幀');
  await core.waitState((s) => s.tick > after.tick + 10, 10_000, 'tick 前進');
  await expect(stream.locator('.item[data-kind="resumed"]').first()).toBeVisible();
  await expect(page.locator('header .alarms .caution', { hasText: '已凍結' })).toHaveCount(0);
  await expect(panel.locator('.panel-title .zh')).toContainText('執行中');
});

test('凍結後教官站顯示「已凍結」且「恢復」鈕可用(核心凍結時每 200 ms 廣播 frozen 心跳幀)', async ({ page, env, core }) => {
  // 第二十三輪修正:RealtimeRunner 凍結時以 SimulationEngine.BroadcastNow 每 200 ms 廣播目前狀態(flags.frozen = true、tick 不變),
  // 教官站 header 顯示「已凍結」、執行控制面板「恢復」鈕可用、不會轉成「資料逾時」。
  await ensureScenario(core, 'E07_steering_failure');
  await ensureRunning(core);
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const panel = page.locator('brm-run-control');
  const frozenEvent = core.waitEvent('frozen', 10_000);
  await panel.locator('button.freeze').click();
  try {
    await frozenEvent;
    await expect(page.locator('header .alarms .caution', { hasText: '已凍結' })).toBeVisible({ timeout: 3000 });
    await expect(panel.locator('button.resume')).toBeEnabled({ timeout: 3000 });
    // 第四十一輪審查 F1:凍結後停用的「凍結」鈕(注意色底、底上字色)同時是狀態指示,不套停用的半透明 —— 日間對比
    await expect(panel.locator('button.freeze')).toBeDisabled();
    await expectDayContrast(page, ['brm-run-control'], '完整教官站執行控制(凍結後的「凍結」鈕)', ['caution']);
    const resumedEvent = core.waitEvent('resumed', 10_000);
    await panel.locator('button.resume').click();
    await resumedEvent;
  } finally {
    await ensureRunning(core);
  }
});

test('完整教官站 1366×768、1536×864 與 1920×1080:控制項不被蓋住,載入、凍結 / 恢復 / 重設 / 結束、時間倍率不必捲動就點得到', async ({ page, env, core }) => {
  // 第二十九輪 L2:左欄四個面板原本以固定比例分列,情境面板的詳細區(簡報結構區塊)比格列高,「載入」「開始規劃時間」被時間表面板蓋住;
  // 1536×864(1920×1080 筆電在 Windows 125% 縮放)下執行控制的「結束練習」「時間倍率」「快照」被畫面錄影面板蓋住、事件串流只剩約 10 px 高。
  // 現在三欄各自捲動、執行控制固定在左欄最上方;判定與開發時的量測腳本共用 support/layout.ts 的 probeLayout。
  // 情境用 E13(拖船、錨、繫纜、泊位面板都有)。
  const errors = new PageErrors(page);
  const id = 'E13_tug_berthing_mailiao';
  await ensureRunning(core);
  try {
    for (const size of [{ width: 1366, height: 768 }, { width: 1536, height: 864 }, { width: 1920, height: 1080 }]) {
      await test.step(`${size.width}×${size.height}`, async () => {
        await page.setViewportSize(size);
        await page.goto(instructorUrl(env));
        await waitConnected(page);
        // 以真實點擊選情境並載入(教官站據此顯示時間表與確認鈕;第二個視窗時核心已是 E13,以模擬時間歸零辨識重新載入)
        const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
        await expect(item).toHaveCount(1);
        await item.scrollIntoViewIfNeeded();
        await item.click();
        const load = scenarioLoadButton(page);
        await expect(load).toHaveText(`載入 ${id}`);
        const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 重新載入後的狀態幀`);
        await load.click();
        await loaded;
        await expect(load).toBeEnabled({ timeout: 15_000 });
        await expect(page.locator('header .ship')).toContainText(id);
        for (const tag of ['brm-tug-panel', 'brm-anchor-panel', 'brm-mooring-panel']) await expect(page.locator(`.bottom ${tag}`)).toBeVisible();
        await expect(page.locator('brm-timeline-panel .list .item').first()).toBeVisible();
        const report = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
        expect(report.controls.total, '量到的控制項數(button / input / select)').toBeGreaterThanOrEqual(150);
        expect(layoutFailures(report), `完整教官站 ${size.width}×${size.height} 的版面問題`).toEqual([]);
        // 真實點擊(被別的面板攔截時 Playwright 會失敗):凍結 → 恢復、時間倍率 ×2 → ×1;結束練習只做點擊前檢查(不真的結束)
        const panel = page.locator('brm-run-control');
        const frozenEvent = core.waitEvent('frozen', 10_000);
        await panel.locator('button.freeze').click();
        await frozenEvent;
        await expect(panel.locator('button.resume')).toBeEnabled({ timeout: 3000 });
        const resumedEvent = core.waitEvent('resumed', 10_000);
        await panel.locator('button.resume').click();
        await resumedEvent;
        await panel.locator('.seg button', { hasText: '×2' }).click();
        await expect(panel.locator('.panel-title .zh')).toContainText('×2');
        await panel.locator('.seg button', { hasText: /^×1$/ }).click();
        await expect(panel.locator('.panel-title .zh')).toContainText('×1');
        await panel.locator('button.end').click({ trial: true });
        await panel.locator('button.reset').click({ trial: true });
        await load.click({ trial: true });
      });
    }
    errors.expectNone();
  } finally {
    // 不論斷言結果:核心恢復執行、時間倍率回 1(後面的案例各自以 ensureScenario 載入需要的情境)
    core.send({ type: 'timeScale', value: 1 });
    await ensureRunning(core);
  }
});

test('完整教官站 1366×768:往上捲看舊訊息時操船台傳來文字、DSC 與通話,VHF 紀錄列出現「N 則新訊息 ↓」、標題列出現 DSC 徽章,版面不變;在提示上按空白鍵是捲到最新一則、不是發話', async ({ page, env, core }) => {
  // 第三十一輪:教官在 VHF 面板往上捲看先前的對話時,學員(操船台)又呼叫或送 DSC,原本只有紀錄列最下面多一則(看不到)。
  // 教官站的面板不壓縮(紀錄列 150 px),右欄 320 px 是三個頁面裡最窄的:對方發話中標題列寫「RX bridge CH16」時最擠,
  // 徽章疊在副標的位置上、不佔寬度,所以標題列不折行。面板原本以空白鍵當 PTT:焦點在提示上時空白鍵要交給按鈕(捲到最新一則),不發話。
  // 1366×768 的完整教官站,VHF 面板大半在右欄的捲動範圍下面(原本就是;右欄自己捲動):以滑鼠座標操作前先把它捲進可見範圍,
  // 跑整頁的版面判定前把右欄捲回最上面(判定的「事件串流清單不捲動就看得到」是對沒有捲動的頁面說的)。
  const errors = new PageErrors(page);
  // 情境固定在 E13(拖船、錨、繫纜、泊位面板都有;上一個版面案例已經載入,單獨執行時由測試端載入),版面判定的結果才不隨前面的案例而變
  await ensureScenario(core, 'E13_tug_berthing_mailiao');
  await ensureRunning(core);
  const peer = await VhfPeer.join(env, 'VTS');
  const bridge = await page.context().newPage();
  try {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(instructorUrl(env));
    await waitConnected(page);
    const vhf = page.locator('brm-vhf');
    await expect(vhf.locator('.status .pill')).toHaveText('已連線', { timeout: 15_000 });
    await bridge.goto(bridgeUrl(env));
    await waitConnected(bridge);
    const vhfB = bridge.locator('brm-vhf');
    await expect(vhfB.locator('.status .pill')).toHaveText('已連線', { timeout: 15_000 });
    const log = vhf.locator('.log');
    const jump = vhf.locator('.log-jump');
    const badge = vhf.locator('.unread-badge');
    const ptt = vhf.locator('button.ptt');
    const ownCalls = vhf.locator('.log .item.tx[data-kind="call"]');
    const lastVisible = async (): Promise<string> => (await vhfGeometry(vhf)).visible.at(-1) ?? '';
    const label = '完整教官站 1366×768';

    // 教官先按一次 PTT(滑鼠):取得麥克風授權(之後按下就立刻發話),留下一則本站的通話紀錄
    await vhf.locator('.dsc').scrollIntoViewIfNeeded();
    const pb = (await ptt.boundingBox())!;
    await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
    await page.mouse.down();
    await expect(ptt).toHaveClass(/transmitting/, { timeout: 10_000 });
    await page.mouse.up();
    await expect(ownCalls).toHaveCount(1, { timeout: 5000 });
    // 先有 12 則(紀錄列到達最大高度並可捲動):在底部,沒有提示
    for (let i = 1; i <= 12; i++) peer.text(`VTS 先前 ${i}`);
    await expect.poll(lastVisible, { message: '貼底:看得到最新一則' }).toContain('先前 12');
    await expect(jump).toHaveCount(0);
    const base = await vhfGeometry(vhf);
    expect(base.log.scrollHeight, '紀錄列可以捲動').toBeGreaterThan(base.log.clientHeight);

    // 往上捲到最上面;操船台送一則文字(真實的另一站)
    await log.evaluate((el) => (el.scrollTop = 0));
    await waitFrames(page);
    await vhfB.locator('.text-row input').fill('Instructor, bridge, request pilot');
    await vhfB.locator('.text-row button.send').click();
    await expect(jump).toHaveText('1 則新訊息 ↓', { timeout: 5000 });
    await expect(badge).toHaveCount(0);
    // 操船台送 DSC URGENCY(二次確認)
    await vhfB.locator('button.urgency').click();
    await vhfB.locator('button.urgency').click();
    await expect(jump).toHaveText('2 則 · DSC URGENCY ↓', { timeout: 5000 });
    await expect(jump).toHaveClass(/dsc-urgency/);
    await expect(badge).toHaveText('DSC 緊急');
    // 操船台按住 PTT:教官站的狀態燈寫「RX bridge CH16」(標題列最擠的時候)—— 標題列沒有變高或折行,徽章沒有碰到連線藥丸
    const bb = (await vhfB.locator('button.ptt').boundingBox())!;
    await bridge.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await bridge.mouse.down();
    await expect(vhf.locator('.lamp')).toContainText('RX bridge CH16', { timeout: 10_000 });
    expectBadgeInTitle(await vhfGeometry(vhf), base, `${label}(對方發話中)`);
    await bridge.mouse.up();
    // 對方的通話紀錄也算一則
    await expect(jump).toHaveText('3 則 · DSC URGENCY ↓', { timeout: 10_000 });
    await expect(vhf.locator('.lamp')).toHaveText('守聽');

    // 版面:沒有被拉回;面板各部分的外框與沒有提示時相同;提示在紀錄列內;完整教官站的版面判定通過
    const g = await vhfGeometry(vhf);
    expect(g.log.scrollTop, '往上捲著時新訊息不把畫面拉回').toBe(0);
    expectSameBoxes(g, base, `${label}(有提示與徽章)`, { relative: true });
    expectJumpInsideLog(g, `${label}(有提示與徽章)`);
    expectBadgeInTitle(g, base, `${label}(有提示與徽章)`);
    await page.locator('.col.right').evaluate((el) => (el.scrollTop = 0));
    await waitFrames(page);
    expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), `${label}(有提示與徽章)的版面問題`).toEqual([]);
    await expect(jump, '右欄捲回最上面不影響提示').toHaveText('3 則 · DSC URGENCY ↓');
    // 真實點擊(被提示攔截時 Playwright 會失敗):文字欄、送出、DSC、守聽選單(點擊前檢查)
    const text = vhf.locator('.text-row input');
    await text.click();
    await text.fill('版面測試');
    await vhf.locator('button.send').click({ trial: true });
    await text.fill('');
    await vhf.locator('button.distress').click({ trial: true });
    await vhf.locator('button.urgency').click({ trial: true });
    await vhf.locator('.watch select').click({ trial: true });

    // 鍵盤:由音量滑桿按 Tab 走得到提示(中間可能先停在可捲動的紀錄列);在提示上按空白鍵 —— 不發話,放開時捲到最新一則
    await vhf.locator('.volume input').focus();
    for (let i = 0; i < 2 && !(await jump.evaluate((el) => el.matches(':focus'))); i++) await page.keyboard.press('Tab');
    await expect(jump).toBeFocused();
    await page.keyboard.down('Space');
    await waitFrames(page, 3);
    await expect(ptt, '在提示上按住空白鍵時不發話').not.toHaveClass(/transmitting/);
    await expect(ptt).toHaveText('PTT CH16');
    await page.keyboard.up('Space');
    await expect(jump).toHaveCount(0);
    await expect(badge).toHaveCount(0);
    await expect.poll(lastVisible, { message: '在提示上按空白鍵之後看得到最新一則(對方的通話紀錄)' }).toContain('bridge 發話');
    await expect(ownCalls, '沒有多出本站的通話紀錄').toHaveCount(1);
    await expect(log, '提示消失後焦點在紀錄列(可以用方向鍵捲)').toBeFocused();
    expectSameBoxes(await vhfGeometry(vhf), base, `${label}(提示消失後)`, { relative: true });
    // 提示消失後空白鍵照常是 PTT
    await page.keyboard.down('Space');
    await expect(ptt).toHaveClass(/transmitting/, { timeout: 10_000 });
    await page.keyboard.up('Space');
    await expect(ownCalls).toHaveCount(2, { timeout: 5000 });

    // 打字到一半時對方來訊息,用滑鼠點提示看最新一則(審查 R31H-REV-1):滑鼠點提示不搬動焦點 —— 焦點留在文字欄,接著打的字(含空白)
    // 都進草稿、不發話。原本焦點被交給紀錄列:後面的字全部不見,每個空白都按一次 PTT(面板在輸入框以外把空白鍵當 PTT)
    await log.evaluate((el) => (el.scrollTop = 0));
    await waitFrames(page);
    await text.click();
    await page.keyboard.type('Roger VTS,');
    peer.text('Instructor, VTS, say again your ETA');
    await expect(jump).toHaveText('1 則新訊息 ↓', { timeout: 5000 });
    await expect(text, '對方來訊息時焦點仍在文字欄').toBeFocused();
    const heardFrom = peer.heard.length;
    await jump.click();
    await expect(jump).toHaveCount(0);
    await expect.poll(lastVisible, { message: '滑鼠點提示之後看得到最新一則' }).toContain('say again your ETA');
    await expect(text, '滑鼠點提示之後焦點仍在文字欄').toBeFocused();
    await page.keyboard.type(' ETA one five zero zero');
    await expect(text, '點提示之後接著打的字都進了草稿').toHaveValue('Roger VTS, ETA one five zero zero');
    await expect(ptt).toHaveText('PTT CH16');
    // 送出草稿:另一站收到這則文字時,教官站在它之前送出的訊息(若有發話,pttStart 會先送)都已經到了
    await page.keyboard.press('Enter');
    await expect.poll(() => peer.heard.slice(heardFrom).some((h) => h.kind === 'text' && h.text === 'Roger VTS, ETA one five zero zero'), { message: '另一站收到完整的草稿' }).toBe(true);
    expect(peer.heard.slice(heardFrom).filter((h) => h.kind === 'pttStart').map((h) => h.station), '另一站沒有收到教官站的發話').toEqual([]);
    await expect(ownCalls, '沒有多出本站的通話紀錄').toHaveCount(2);
    errors.expectNone();
  } finally {
    peer.close();
    await bridge.close();
    await ensureRunning(core);
  }
});

test('簡化教官模式簡報頁:規劃時間、同儕評估提示緊接在簡報文字之後(無多餘空白行),講評引導問題收合並標示練習後使用', async ({ page, env, core }) => {
  // 第二十九輪:情境庫每個情境都有規劃時間 / 同儕評估提示 / 講評引導問題。簡報頁的簡報文字容器用 white-space: pre-wrap,
  // 曾經連帶讓角色 / 附件與 <brm-briefing-block> 內樣板的換行被畫成空白行(清單與標題之間空出一大段,1366×768 上提示被擠到捲動範圍外)。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'simple' }));
  await waitConnected(page);
  const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: 'E09_blackout' });
  await expect(item).toHaveCount(1);
  await item.scrollIntoViewIfNeeded();
  await item.dispatchEvent('click');
  const loaded = core.waitState((s) => s.scenario?.id === 'E09_blackout', 30_000, 'E09 的狀態幀');
  await scenarioLoadButton(page).dispatchEvent('click');
  await loaded;
  try {
    const block = page.locator('.stage.briefing brm-briefing-block');
    await expect(block).toBeVisible({ timeout: 15_000 });
    await expect(block.locator('.timer .label')).toHaveText('規劃時間 10 分鐘');
    const prompts = block.locator('details.prompts');
    await expect(prompts.locator('li')).toHaveCount(3);
    await expect(prompts.locator('li').first()).toContainText('觀察');
    // 講評引導問題:收合、標示練習後使用(題目寫明故障與時刻,練習前不對學員展開)
    const questions = block.locator('details.questions');
    await expect(questions).not.toHaveAttribute('open', /.*/);
    await expect(questions.locator('summary .note')).toContainText('練習後使用');
    await expect(questions.locator('li')).toHaveCount(5);
    // 版面:標題與第一條提示之間、角色列與規劃時間之間都沒有多出的空白行
    const box = async (sel: ReturnType<typeof page.locator>) => (await sel.boundingBox())!;
    const summary = await box(prompts.locator('summary'));
    const firstLi = await box(prompts.locator('li').first());
    const lastLi = await box(prompts.locator('li').last());
    expect(firstLi.y - (summary.y + summary.height), '同儕評估提示標題與第一條之間的距離(px)').toBeLessThan(16);
    const qSummary = await box(questions.locator('summary'));
    expect(qSummary.y - (lastLi.y + lastLi.height), '最後一條提示與「講評引導問題」之間的距離(px)').toBeLessThan(24);
    const meta = await box(page.locator('.stage.briefing .brief-meta'));
    const timer = await box(block.locator('.timer'));
    expect(meta.height, '角色 / 附件兩行的高度(px)').toBeLessThan(70);
    expect(timer.y - (meta.y + meta.height), '附件列與規劃時間之間的距離(px)').toBeLessThan(24);
    // 1366×768(船上文書筆電)上三條提示不必捲動就在簡報框內
    const frame = await box(page.locator('.stage.briefing .briefing-text'));
    expect(lastLi.y + lastLi.height, '最後一條提示的底邊應在簡報框內').toBeLessThanOrEqual(frame.y + frame.height + 1);
    errors.expectNone();
  } finally {
    // 簡報期間核心凍結:還原成執行中,後面的測試各自以 ensureScenario 載入需要的情境
    await ensureRunning(core);
  }
});

test('完整教官站 1280×720 與 1366×768 選了最長 id 的情境(核心在有階段的情境):「載入」鈕不撐出左欄(id 換行、不截斷),詳細區與清單有基本高度', async ({ page, env, core }) => {
  // 第二十九輪 L3:「載入 E20_comprehensive_assessment_kaohsiung」的 id 不可斷行,鈕寬 276 px > 左欄的鈕列 258 px,鈕右緣被右側面板蓋住、
  // 左欄出現水平捲軸(顯示捲軸時 _default 也一樣)。現在 id 在底線後換行(<wbr>),清單與詳細區只直向捲動。只選取、不載入(核心情境不變)。
  // 第二十九輪 L5:詳細區的高度取決於情境面板的高度,面板高度又取決於 header(核心在有階段的情境時多一個「階段 waiting」徽章,
  // 1366×768 的面板由 300 變成 297.6 px;L4 的門檻 300 px 讓詳細區退回 96 px)。原本的斷言只在前一個案例剛好載入沒有階段的情境時才通過;
  // 現在案例內固定核心情境(E13 跑到進入階段),斷言依面板實際高度:≥ 294 px 時清單 ≥ 80、詳細區 ≥ 120,否則 64 / 96。
  const errors = new PageErrors(page);
  type Phased = { scenario?: { phase?: string } };
  const inPhase = (s: unknown): boolean => {
    const phase = (s as Phased).scenario?.phase;
    return !!phase && phase !== 'normal';
  };
  await ensureScenario(core, 'E13_tug_berthing_mailiao');
  await ensureRunning(core);
  if (!inPhase(await core.nextState())) {
    // E13 在 t ≥ 30 s 進入「等待」階段;以 4 倍速跑到
    core.send({ type: 'timeScale', value: 4 });
    try {
      await core.waitState((s) => inPhase(s), 30_000, 'E13 進入有階段的狀態(scenario.phase 不是 normal)');
    } finally {
      core.send({ type: 'timeScale', value: 1 });
    }
  }
  for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }]) {
    for (const id of ['E20_comprehensive_assessment_kaohsiung', 'E20_comprehensive_assessment_default']) {
      await test.step(`${size.width}×${size.height} 選 ${id}`, async () => {
        await page.setViewportSize(size);
        await page.goto(instructorUrl(env));
        await waitConnected(page);
        await expect(page.locator('header .phase'), 'header 的階段徽章').toBeVisible();
        const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
        await expect(item).toHaveCount(1);
        await item.scrollIntoViewIfNeeded();
        await item.click();
        await expect(item).toHaveClass(/selected/);
        const load = scenarioLoadButton(page);
        await expect(load).toHaveText(`載入 ${id}`);
        const report = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
        expect(layoutFailures(report), `完整教官站 ${size.width}×${size.height} 選 ${id} 的版面問題`).toEqual([]);
        // 鈕與詳細區都在情境面板內、不水平溢出;清單與詳細區的高度依面板實際高度(scenario-panel.ts 的 @container scenario (height < 294px))
        const geo = await page.locator('brm-scenario-panel').evaluate((host) => {
          const root = host.shadowRoot!;
          const btn = root.querySelector('button.load')!.getBoundingClientRect();
          const row = root.querySelector('.btn-row')!.getBoundingClientRect();
          const list = root.querySelector('.list') as HTMLElement;
          const detail = root.querySelector('.detail') as HTMLElement;
          return {
            panelHeight: host.getBoundingClientRect().height,
            btnRight: btn.right,
            rowRight: row.right,
            listOverflowX: list.scrollWidth - list.clientWidth,
            detailOverflowX: detail.scrollWidth - detail.clientWidth,
            listHeight: list.getBoundingClientRect().height,
            detailHeight: detail.getBoundingClientRect().height,
          };
        });
        expect(geo.btnRight, '「載入」鈕右緣不超出鈕列').toBeLessThanOrEqual(geo.rowRight + 1);
        expect(geo.listOverflowX, '情境清單不水平溢出').toBeLessThanOrEqual(1);
        expect(geo.detailOverflowX, '詳細區不水平溢出').toBeLessThanOrEqual(1);
        const tall = geo.panelHeight >= 294;
        expect(geo.detailHeight, `詳細區高度(px;面板 ${geo.panelHeight.toFixed(1)} px)`).toBeGreaterThanOrEqual(tall ? 119 : 95);
        expect(geo.listHeight, `清單高度(px;面板 ${geo.panelHeight.toFixed(1)} px)`).toBeGreaterThanOrEqual(tall ? 79 : 63);
        await load.click({ trial: true });
      });
    }
  }
  errors.expectNone();
});

test('重播檢視載入紀錄後(1366×768):事件串流篩選鈕不被蓋住、事件串流有足夠高度,講評摘要在自己的面板內捲動', async ({ page, env }) => {
  // 第二十九輪 L3:講評摘要原本先取 40vh,事件串流只剩 38 px,六個篩選鈕被下一個面板蓋住(Playwright 點擊被 div.panel 攔截);
  // 講評摘要的長指標名稱把表格撐到約 1140 px 寬。現在右欄四個面板各有下限,講評摘要在面板內捲動、名稱換行。
  // 第二十九輪 L4:L3 讓名稱任意處換行後,名稱欄被擠到約 25 px(一字一行),表格仍有 1012 px 寬(時間欄不換行)、要水平捲動;
  // 現在名稱欄至少 6em、時間欄在「 · 」「 → 」之後換行,摘要不必水平捲動。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const record = path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E13_tug_berthing_mailiao-core.jsonl');
  await page.locator('brm-replay-view input.file-input').setInputFiles(record);
  await expect(page.locator('brm-replay-view input.slider')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('brm-replay-view brm-event-stream .list .item').first()).toBeVisible();
  const report = await page.evaluate(probeLayout, REPLAY_LAYOUT);
  expect(layoutFailures(report), '重播檢視 1366×768 的版面問題').toEqual([]);
  // 講評摘要:不水平捲動;指標名稱欄不被擠成一字一行(至少約 6em = 78 px)
  // 第二十九輪 L5:補充欄(td.src;例:總覽「車鐘變更次數」的「轉速令 0 · 側推 0」、「最大 ROT」的「超限 00:00」)原本只剩約 32 px、
  // 一字一行;窄面板時移到名稱下方另起一列(與表格同寬),不逐字換行
  const summary = await page.locator('brm-replay-view brm-debrief-summary').evaluate((host) => {
    const root = host.shadowRoot!;
    const srcs = [...root.querySelectorAll('td.src')].filter((td) => (td.textContent ?? '').trim() !== '');
    return {
      overflowX: host.scrollWidth - host.clientWidth,
      thWidths: [...root.querySelectorAll('th')].map((th) => Math.round(th.getBoundingClientRect().width)),
      srcs: srcs.map((td) => {
        const cs = getComputedStyle(td);
        const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25;
        const content = td.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        return {
          text: (td.textContent ?? '').trim().slice(0, 24),
          width: Math.round(td.getBoundingClientRect().width),
          tableWidth: Math.round(td.closest('table')!.getBoundingClientRect().width),
          lines: Math.round(content / lineHeight),
        };
      }),
    };
  });
  expect(summary.overflowX, '講評摘要的水平溢出(px)').toBeLessThanOrEqual(1);
  expect(summary.thWidths.length, '講評摘要的列數').toBeGreaterThanOrEqual(10);
  expect(Math.min(...summary.thWidths), '指標名稱欄最窄的寬度(px)').toBeGreaterThanOrEqual(70);
  expect(summary.srcs.length, '有補充內容的列數').toBeGreaterThanOrEqual(3);
  for (const s of summary.srcs) {
    expect(s.width, `補充欄「${s.text}」的寬度(px;表格 ${s.tableWidth} px)`).toBeGreaterThanOrEqual(s.tableWidth - 2);
    expect(s.lines, `補充欄「${s.text}」的行數`).toBeLessThanOrEqual(2);
  }
  // 真實點擊:篩選鈕(時間表)切換顯示 / 隱藏、播放 / 暫停
  const filter = page.locator('brm-replay-view brm-event-stream .filters button.src-timeline');
  await expect(filter).toHaveClass(/active/);
  await filter.click();
  await expect(filter).not.toHaveClass(/active/);
  await filter.click();
  await expect(filter).toHaveClass(/active/);
  const play = page.locator('brm-replay-view .timeline button.play');
  await play.click();
  await expect(play).toHaveText('暫停');
  await play.click();
  await expect(play).toHaveText('播放');
  errors.expectNone();
});

test('簡化教官模式「開始練習」後(1366×768):VHF 頻道鈕 / PTT / 音量不被裁切,PTT、凍結、結束、BRM 標記鈕不必捲動就點得到', async ({ page, env, core }) => {
  // 第二十九輪 L3:側欄原本是固定的格列,VHF 落在給學員操作紀錄的那一列(約 88 px),頻道 69–77、守聽選單、PTT、音量被 overflow: hidden 裁掉。
  // 現在側欄是直向 flex、各面板取自然高度,VHF 排在 BRM 標記之後。
  const errors = new PageErrors(page);
  const id = 'E20_comprehensive_assessment_kaohsiung';
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'simple' }));
  await waitConnected(page);
  const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
  await expect(item).toHaveCount(1);
  await item.scrollIntoViewIfNeeded();
  await item.click();
  const loaded = core.waitState((s) => s.scenario?.id === id, 30_000, `${id} 的狀態幀`);
  await scenarioLoadButton(page).click();
  await loaded;
  try {
    await page.locator('.stage.briefing .actions button.start').click({ timeout: 15_000 });
    await expect(page.locator('.stage.running')).toBeVisible();
    await expect(page.locator('.stage.running brm-vhf .pill')).toHaveText('已連線');
    const report = await page.evaluate(probeLayout, SIMPLE_RUN_LAYOUT);
    expect(layoutFailures(report), '簡化模式執行階段 1366×768 的版面問題').toEqual([]);
    // 真實點擊:VHF 頻道 77(第二列最後一個)、PTT(點擊前檢查)、音量
    await page.locator('.stage.running brm-vhf .channels button', { hasText: /^77$/ }).click();
    await expect(page.locator('.stage.running brm-vhf button.ptt')).toContainText('CH77');
    await page.locator('.stage.running brm-vhf .channels button', { hasText: /^16$/ }).click();
    await page.locator('.stage.running brm-vhf button.ptt').click({ trial: true });
    await page.locator('.stage.running brm-vhf .volume input').click({ trial: true });
    await page.locator('.stage.running .actions button.end').click({ trial: true });
    errors.expectNone();
  } finally {
    await ensureRunning(core);
  }
});

test('E14 繫泊中碰墊的反覆接觸:事件串流合併成一列(次數 = 核心送出的事件數、文字不截斷、可篩選),講評報告的時間軸顯示同一列', async ({ page, env, core }) => {
  // 第三十輪 ENG-C9:核心的碰墊接觸沒有滯後,繫泊中每次擺盪都發一個 fenderContact(吹攏風 25 kn 約 16 筆/min),2 小時填滿事件串流的
  // 2000 列上限。教官站把同一個碰墊門檻(120 模擬秒)內的低速接觸合併成一列(lib/event-merge.ts)。E14 開始即繫妥(西風 18 kn 吹攏)、
  // 不操作:四個碰墊在 t = 0.04 s 各一筆,之後 S03 在 16.9、38.8、49.8 s 各再碰一次(固定種子,不操作時每次相同;實際次數以測試端
  // WebSocket 收到的事件框為準,不寫死)。
  const errors = new PageErrors(page);
  const id = 'E14_unberthing_no_tug';
  type Contact = { t: number; data: { fenderId: string; normalSpeed_mps: number; overload: boolean } };
  // 先確定核心在沒有泊位的情境(E07):之後測試端收到的 fenderContact 都是 E14 載入後的
  await ensureScenario(core, 'E07_steering_failure');
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
  await expect(item).toHaveCount(1);
  await item.scrollIntoViewIfNeeded();
  await item.click();
  const load = scenarioLoadButton(page);
  await expect(load).toHaveText(`載入 ${id}`);
  // 測試端自己數核心送出的 fenderContact(測試端另一條連到同一個核心的狀態 WebSocket);載入前先開始收,載入後第一筆在 t = 0.04 s
  const collected = core.collectEvents('fenderContact');
  const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 載入後的狀態幀`);
  await load.click();
  await loaded;
  const stream = page.locator('.full brm-event-stream');
  try {
    // 以 4 倍速跑到 S03 有 4 筆接觸(第一次 + 3 次反覆接觸,約 t = 50 s),然後凍結:之後不再有新事件,頁面與測試端可以逐筆對照
    core.send({ type: 'timeScale', value: 4 });
    const received = (fender: string): number => (collected.events as unknown as Contact[]).filter((e) => e.data.fenderId === fender).length;
    // S03 第二次接觸(合併列建立:16.9 s)之後、之後的併入(38.8、49.8 s)之前送一筆教官指令(倍率 4 → 4:只產生 timeScaleChanged 事件)
    await expect.poll(() => received('S03'), { timeout: 60_000, message: 'S03 的 fenderContact 事件數' }).toBeGreaterThanOrEqual(2);
    const marked = core.waitEvent('timeScaleChanged', 10_000);
    core.send({ type: 'timeScale', value: 4 });
    const markerEvent = await marked;
    await expect.poll(() => received('S03'), { timeout: 60_000, message: 'S03 的 fenderContact 事件數' }).toBeGreaterThanOrEqual(4);
    expect((collected.events as unknown as Contact[]).filter((e) => e.data.fenderId === 'S03' && e.t > Number(markerEvent['t'])).length, '教官事件之後 S03 還有併入的接觸').toBeGreaterThanOrEqual(1);
    const frozen = core.waitEvent('frozen', 10_000);
    core.send({ type: 'freeze' });
    await frozen;
    const frozenState = await core.waitState((s) => s.flags?.frozen === true, 5_000, '凍結後的狀態幀');
    await page.waitForTimeout(500);
    collected.stop();
    const contacts = (collected.events as unknown as Contact[]).filter((e) => e.t <= frozenState.t + 0.02);
    const fenders = [...new Set(contacts.map((c) => c.data.fenderId))].sort();
    expect(fenders, '開始即繫妥:四個碰墊都有接觸').toEqual(['S03', 'S04', 'S05', 'S06']);
    // 前提(合併規則的條件):都未過載、法向速度不超過 0.15 m/s、同一個碰墊相鄰兩筆相隔不超過 120 s
    for (const f of fenders) {
      const list = contacts.filter((c) => c.data.fenderId === f);
      expect(list.every((c) => !c.data.overload && c.data.normalSpeed_mps <= 0.15), `${f} 的接觸都是低速、未過載`).toBe(true);
      expect(list.every((c, i) => i === 0 || c.t - list[i - 1]!.t <= 120), `${f} 相鄰兩筆接觸相隔不超過 120 s`).toBe(true);
    }
    // 每個碰墊:第一次接觸一列;之後的 n − 1 筆併成一列(只有一筆時就是一般的一列,兩筆以上帶次數)
    let mergedAway = 0;
    for (const f of fenders) {
      const n = contacts.filter((c) => c.data.fenderId === f).length;
      const rows = stream.locator(`.list .item[data-kind="fenderContact"][data-fender="${f}"]`);
      await expect(rows, `${f}:核心送出 ${n} 筆接觸`).toHaveCount(Math.min(n, 2));
      const merged = stream.locator(`.list .item.merged[data-fender="${f}"]`);
      if (n >= 3) {
        await expect(merged).toHaveCount(1);
        await expect(merged).toHaveAttribute('data-merged-count', String(n - 1));
        await expect(merged.locator('.text')).toContainText(`碰墊 ${f} 反覆接觸 ×${n - 1}(`);
        mergedAway += n - 2;
      } else await expect(merged).toHaveCount(0);
    }
    expect(mergedAway, '至少一個碰墊有合併列(S03)').toBeGreaterThanOrEqual(2);
    // 合併列:最新在上(S03 的合併列比它的第一次接觸早出現在清單裡)、文字完整(不以 … 截斷、沒有被裁掉)
    const s03 = stream.locator('.list .item.merged[data-fender="S03"]');
    const text = await s03.locator('.text').evaluate((el) => {
      const cs = getComputedStyle(el);
      const row = el.closest('.item')!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      const list = el.closest('.list')!.getBoundingClientRect();
      return { content: (el.textContent ?? '').trim(), overflowX: el.scrollWidth - el.clientWidth, overflowY: el.scrollHeight - el.clientHeight, textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace, inRow: box.bottom <= row.bottom + 1 && box.right <= row.right + 1, inList: row.right <= list.right + 1 };
    });
    expect(text.content).toMatch(/^碰墊 S03 反覆接觸 ×\d+\(\d\d:\d\d–\d\d:\d\d\)最大 v \d\.\d\d m\/s、能量 \d+ kN·m\(額定 \d+\)、壓縮 \d+ %$/);
    expect(text.textOverflow, '合併列文字不以 … 截斷').not.toBe('ellipsis');
    expect(text.whiteSpace, '合併列文字可換行').not.toBe('nowrap');
    expect(text.overflowX, '合併列文字的水平溢出(px)').toBeLessThanOrEqual(1);
    expect(text.overflowY, '合併列文字的垂直溢出(px)').toBeLessThanOrEqual(1);
    expect(text.inRow && text.inList, '合併列文字落在自己的列與清單內').toBe(true);
    const order = await stream.locator('.list .item[data-fender="S03"]').evaluateAll((els) => els.map((el) => el.classList.contains('merged')));
    expect(order, 'S03:合併列(16.9 s 建立)在第一次接觸(0.04 s)之上').toEqual([true, false]);
    // 合併列留在它建立時的位置(時間欄 = 第一次接觸的時刻),之後併入只在原地更新 —— 不跳到最上面(審查 BC-rBC-5:持續擺盪時每併入一次
    // 就移到最上面的話,清單可見的部分一直被進行中的合併列占著)。測試端在 S03 的合併列建立之後、最後一次併入之前送了一筆教官指令
    // (下面的 marker);它的事件必須排在合併列之上,凍結事件(最後發生)在最上面
    const firstRepeat = contacts.filter((c) => c.data.fenderId === 'S03')[1]!;
    const mm = String(Math.floor(firstRepeat.t / 60)).padStart(2, '0');
    const ss = String(Math.floor(firstRepeat.t % 60)).padStart(2, '0');
    await expect(s03.locator('.time'), '合併列的時間欄是第一次接觸的時刻').toHaveText(`${mm}:${ss}`);
    const kinds = await stream.locator('.list .item').evaluateAll((els) => els.map((el) => `${el.getAttribute('data-kind')}${el.classList.contains('merged') ? `:${el.getAttribute('data-fender')}` : ''}`));
    expect(kinds[0], '最上面是最後發生的事件(凍結)').toBe('frozen');
    const mergedAt = kinds.indexOf('fenderContact:S03');
    const markerAt = kinds.indexOf('timeScaleChanged');
    expect(markerAt, `事件串流的列:${kinds.join(' | ')}`).toBeGreaterThanOrEqual(0);
    expect(markerAt, `合併列建立之後才發生的教官事件排在合併列之上(列:${kinds.join(' | ')})`).toBeLessThan(mergedAt);
    // 標題:列數,另寫合併前的事件數(兩者之差 = 被合併掉的筆數)
    const title = ((await stream.locator('.panel-title .count').textContent()) ?? '').trim();
    const m = /^(\d+) 筆\(合併前 (\d+)\)$/.exec(title);
    expect(m, `事件串流標題「${title}」`).not.toBeNull();
    expect(Number(m![2]) - Number(m![1])).toBe(mergedAway);
    expect(await stream.locator('.list .item').count()).toBe(Number(m![1]));
    // 版面:有合併列時完整教官站的判定照樣通過(support/layout.ts)
    const report = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
    expect(layoutFailures(report), '完整教官站 1366×768(E14,事件串流有合併列)的版面問題').toEqual([]);
    expect(report.ellipsis.filter((e) => e.includes('brm-event-stream')), '事件串流沒有以 … 截斷的文字').toEqual([]);
    // 篩選:關掉「引擎」→ 碰墊的列(含合併列)都隱藏;再開 → 恢復
    const engine = stream.locator('.filters button.src-engine');
    await engine.click();
    await expect(stream.locator('.list .item[data-kind="fenderContact"]')).toHaveCount(0);
    await engine.click();
    await expect(s03).toHaveCount(1);
    // 講評報告(交接教官站紀錄):時間軸上 S03 同樣是一列合併列,次數相同
    const [popup] = await Promise.all([page.context().waitForEvent('page'), page.locator('header button.open-report').click()]);
    const popupErrors = new PageErrors(popup);
    await popup.waitForLoadState();
    const app = popup.locator('brm-report-app');
    await expect(app.locator('.msg')).toContainText('已載入 教官站紀錄', { timeout: 15_000 });
    await expect(app.locator('.msg')).toContainText(`(合併前 ${m![2]})`);
    const n03 = contacts.filter((c) => c.data.fenderId === 'S03').length;
    const tl = app.locator('.sheet[data-doc="report"] table.timeline tbody tr[data-kind="fenderContact"]');
    await expect(tl.filter({ hasText: '碰墊 S03' })).toHaveCount(2);
    await expect(tl.filter({ hasText: '碰墊 S03 反覆接觸' })).toHaveAttribute('data-count', String(n03 - 1));
    await expect(tl).toHaveCount(fenders.reduce((sum, f) => sum + Math.min(contacts.filter((c) => c.data.fenderId === f).length, 2), 0));
    popupErrors.expectNone();
    await popup.close();
    errors.expectNone();
  } finally {
    collected.stop();
    core.send({ type: 'timeScale', value: 1 });
    core.send({ type: 'resume' });
    await ensureRunning(core);
  }
});

test('重播檢視載入 E14 核心紀錄(逐筆的 fenderContact,1366×768):事件串流與時間軸顯示與教官站即時相同的合併列,版面判定通過', async ({ page, env }) => {
  // 核心的 JSON Lines 紀錄不變(仍逐筆);重播檢視讀入時以同一規則合併。夾具 record-E14(50 s):S03 在 0.04 s 第一次接觸,之後 16.9、38.8、49.8 s 三次反覆接觸。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const record = path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E14_unberthing_no_tug-core.jsonl');
  await page.locator('brm-replay-view input.file-input').setInputFiles(record);
  await expect(page.locator('brm-replay-view input.slider')).toBeVisible({ timeout: 15_000 });
  const stream = page.locator('brm-replay-view brm-event-stream');
  const s03 = stream.locator('.list .item[data-kind="fenderContact"][data-fender="S03"]');
  await expect(s03).toHaveCount(2);
  const merged = stream.locator('.list .item.merged[data-fender="S03"]');
  await expect(merged).toHaveAttribute('data-merged-count', '3');
  await expect(merged.locator('.text')).toHaveText('碰墊 S03 反覆接觸 ×3(00:16–00:49)最大 v 0.07 m/s、能量 7 kN·m(額定 282)、壓縮 9 %');
  await expect(merged.locator('.time')).toHaveText('00:16'); // 時間欄 = 第一次接觸(列留在它建立時的位置)
  await expect(page.locator('brm-replay-view .toolbar .info')).toContainText(/\d+ 筆事件\(合併前 \d+\)/);
  // 時間軸:合併列是一段橫條(第一次到最近一次接觸),寬度大於一般事件的直線標記;點它跳到第一次接觸
  const bar = page.locator('brm-replay-view .marks .mark.merged');
  await expect(bar).toHaveCount(1);
  const box = (await bar.boundingBox())!;
  const track = (await page.locator('brm-replay-view .marks').boundingBox())!;
  expect(box.width / track.width, '合併列橫條佔時間軸的比例(16.9 → 49.8 s,全長約 50 s)').toBeGreaterThan(0.5);
  // 橫條被同一段時間內其他事件的直線標記蓋住一部分:點橫條左端(第一次接觸的時刻)
  await bar.click({ position: { x: 2, y: 2 } });
  await expect(page.locator('brm-replay-view .timeline .t')).toContainText('00:16 /');
  const report = await page.evaluate(probeLayout, REPLAY_LAYOUT);
  expect(layoutFailures(report), '重播檢視 1366×768(E14,事件串流有合併列)的版面問題').toEqual([]);
  expect(report.ellipsis.filter((e) => e.includes('brm-event-stream')), '事件串流沒有以 … 截斷的文字').toEqual([]);
  errors.expectNone();
});

test('重播檢視 1920×1080(conning 條單列 11 格)載入 E20 核心紀錄夾具:讀數列各方塊不被水平裁切,字距加大 3 % 仍通過', async ({ page, env }) => {
  // 第三十一輪:視窗寬於 1900 px 時 conning 條排成單列,每格只有約 117 至 210 px。這份夾具(有航線,11 格)在 CI 的字型(DejaVu Sans)下
  // 主機方塊的轉速與轉速令比方塊寬(brm-engine div.tile scrollWidth 181 > clientWidth 178、div.top 173 > 162),量重播檢視工具列時才發現;
  // 原本 1920×1080 的重播檢視只用 E13 合成紀錄測,碰不到。現在單列時轉速令固定排在轉速的下一行,各方塊放不下的內容換行。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  await view.locator('input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E20_comprehensive_assessment_kaohsiung-core.jsonl'));
  const slider = view.locator('.timeline input.slider');
  await expect(slider).toBeVisible({ timeout: 15_000 });
  await expect(view.locator('brm-event-stream .list .item').first()).toBeVisible();
  const [min, max] = await slider.evaluate((el) => [Number((el as HTMLInputElement).min), Number((el as HTMLInputElement).max)] as const);
  expect(max - min, '夾具的時間範圍(秒)').toBeGreaterThan(30);
  for (const frac of [0, 0.5, 1]) {
    await slider.fill(String(min + (max - min) * frac));
    const bar = await expectConningSingleRow(page, REPLAY_LAYOUT, `重播檢視 1920×1080(E20 夾具,時間軸 ${frac * 100}%)`, 11);
    // 主機方塊:轉速(大字)沒有為了塞進方塊而一路縮小(11 格時仍是 56 px);轉速令在轉速的下一行、整個在方塊內
    const engine = bar.tiles.find((t) => t.tag === 'brm-engine')!;
    expect(engine.fonts['.top>.value.big'], '主機轉速的字級(px)').toBeGreaterThanOrEqual(50);
    const boxes = await view.locator('brm-engine').evaluate((host) => {
      const root = host.shadowRoot!;
      const r = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
      return { tile: r('.tile'), rpm: r('.top .value.big'), order: r('.top .label') };
    });
    expect(boxes.order.top, '轉速令在轉速的下一行').toBeGreaterThanOrEqual(boxes.rpm.bottom - 12);
    expect(boxes.order.right, '轉速令的右緣在方塊內').toBeLessThanOrEqual(boxes.tile.right - 8);
    expect(boxes.rpm.left, '轉速的左緣在方塊內').toBeGreaterThanOrEqual(boxes.tile.left + 8);
  }
  errors.expectNone();
});

test('重播檢視 1920×1080(conning 條單列)載入航線偏移很大的紀錄(當場合成):航線方塊的偏移、左右、限值不被方塊邊界裁切', async ({ page, env }) => {
  // 第三十一輪:以真實核心錄的 E02 紀錄(5 秒起舵角 20° 偏離航線)在 1920×1080 的重播檢視,航線偏移(XTD)到三位數之後
  // 「R 偏右 限 1500 m」被方塊邊界切掉 11 至 19 px(brm-route div.tile scrollWidth 150 > clientWidth 139、div.xtd 142 > 123;本機字型就會)。
  // 合成:E02 夾具(有航線,6 筆狀態)各筆的航線偏移改成 0 至五位數、左右都有、有超過限值的;現在偏移的數值獨占一行,左右與限值在下一行。
  const errors = new PageErrors(page);
  const lines = fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E02_coastal_traffic_strait-core.jsonl'), 'utf8').split('\n').filter((l) => l.trim());
  // 每筆狀態:[航線偏移 m(右正左負), 預期顯示的數值, 預期的左右]
  const XTD: Array<[number, string, string]> = [
    [0.2, '0', '在線上'],
    [386.4, '386', 'R 偏右'],
    [1567.6, '1568', 'R 偏右'],
    [-2345.2, '2345', 'L 偏左'],
    [-999.4, '999', 'L 偏左'],
    [12345, '12345', 'R 偏右'],
  ];
  const times: number[] = [];
  const out = lines.map((line) => {
    if (!line.startsWith('{"kind":"state"')) return line;
    const row = JSON.parse(line) as { state: { t: number; route: Record<string, unknown> } };
    const xtd = XTD[times.length]!;
    row.state.route = { ...row.state.route, xtd_m: xtd[0], xtdLimit_m: 1500, nextWaypoint: 'ENTRANCE', distanceToWaypoint_nm: 123.456, bearingToWaypoint_deg: 359, legCourse_deg: 359, speedLimit_kn: 12.5 };
    times.push(row.state.t);
    return JSON.stringify(row);
  });
  expect(times.length, 'E02 夾具的狀態筆數').toBe(XTD.length);
  const record = path.join(OUT, 'tmp', 'replay-wide-xtd.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true });
  fs.writeFileSync(record, `${out.join('\n')}\n`);

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  await view.locator('input.file-input').setInputFiles(record);
  const slider = view.locator('.timeline input.slider');
  await expect(slider).toBeVisible({ timeout: 15_000 });
  const route = view.locator('brm-route');
  for (const [i, t] of times.entries()) {
    const [, shown, side] = XTD[i]!;
    // 紀錄裡的時刻有浮點誤差(10.040000000000001),滑桿只接受 0.04 秒一格的值:拉到該筆的下一格(各筆相隔 10 秒),最後一筆用滑桿的上限
    await slider.fill(i === times.length - 1 ? (await slider.getAttribute('max'))! : (t + 0.04).toFixed(2));
    await expect(route.locator('.xtd .value')).toHaveText(`${shown}m`);
    await expect(route.locator('.xtd .side')).toHaveText(side);
    await expect(route.locator('.xtd .label')).toHaveText('限 1500 m');
    const bar = await expectConningSingleRow(page, REPLAY_LAYOUT, `重播檢視 1920×1080(航線偏移 ${shown} m)`, 11);
    // 偏移的數值沒有為了塞進方塊而縮小;數值、左右、限值、位置圓點與下方各列都在方塊的內容框裡(方塊內距 8 px)
    // (字級的鍵是「父元素的類別>數值的類別」;超過限值時數值多一個 warn 類別,以開頭比對)
    const xtdFont = Object.entries(bar.tiles.find((tile) => tile.tag === 'brm-route')!.fonts).find(([key]) => key.startsWith('.xtd>.value.mid'));
    expect(xtdFont?.[1], '航線偏移的字級(px)').toBeGreaterThanOrEqual(25.2);
    const boxes = await route.evaluate((host) => {
      const root = host.shadowRoot!;
      const tile = root.querySelector('.tile')!.getBoundingClientRect();
      const parts = [...root.querySelectorAll('.xtd > *, .bar .pos, .rows > *, .rows .nb')].map((el) => {
        const b = el.getBoundingClientRect();
        return { name: `${el.tagName.toLowerCase()}.${el.className}「${(el.textContent ?? '').trim().slice(0, 12)}」`, left: b.left - tile.left, right: tile.right - b.right };
      });
      const value = root.querySelector('.xtd .value')!.getBoundingClientRect();
      const sideBox = root.querySelector('.xtd .side')!.getBoundingClientRect();
      return { parts, sideBelowValue: sideBox.top >= value.bottom - 10 };
    });
    for (const part of boxes.parts) {
      expect(part.left, `${part.name} 的左緣在方塊的內容框裡(px)`).toBeGreaterThanOrEqual(8);
      expect(part.right, `${part.name} 的右緣在方塊的內容框裡(px)`).toBeGreaterThanOrEqual(8);
    }
    expect(boxes.sideBelowValue, '左右與限值在偏移數值的下一行(不隨位數跳動)').toBe(true);
  }
  errors.expectNone();
  fs.rmSync(record, { force: true });
});

test('重播檢視 1920×1080(conning 條單列 12 格)載入 E17b 核心紀錄夾具:浪向玫瑰與船速方塊的中文標籤照常顯示,讀數列各方塊不被水平裁切', async ({ page, env }) => {
  // 第三十一輪審查:單列的格寬重排之後,12 格的浪方塊由約 179 px 變成約 164 px,掉到原有「165 px 以下不顯示浪向玫瑰」的門檻以下;
  // 船速方塊省略標籤中文部分(對水 / 對地 / 航跡向)的門檻又由 125 px 提到 150 px —— 這份夾具(有浪、有能見度,情境庫唯一的 12 格)
  // 在 1920×1080 少了原本有的玫瑰圖與三個中文標籤,而原有的案例只判定「不裁切」,看不出內容變少。
  // 現在單列一律顯示玫瑰圖(旁邊的 Hs / Tp 放不下一行時數值換到標籤的下一行),船速方塊的門檻回到 125 px(放不下一行時數值換行)。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  await view.locator('input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E17b_typhoon_seakeeping-core.jsonl'));
  const slider = view.locator('.timeline input.slider');
  await expect(slider).toBeVisible({ timeout: 15_000 });
  const [min, max] = await slider.evaluate((el) => [Number((el as HTMLInputElement).min), Number((el as HTMLInputElement).max)] as const);
  expect(max - min, '夾具的時間範圍(秒)').toBeGreaterThan(30);
  for (const frac of [0, 0.5, 1]) {
    await slider.fill(String(min + (max - min) * frac));
    const label = `重播檢視 1920×1080(E17b 夾具,時間軸 ${frac * 100}%)`;
    // 含「各方塊的圖形與文字都有顯示」(support/pages.ts 的 conningHiddenContent)
    await expectConningSingleRow(page, REPLAY_LAYOUT, label, 12);
    // 浪向玫瑰:看得到、整個在方塊的內容框裡;Hs / Tp 的數值在玫瑰圖的右邊或下面(沒有疊在圖上)
    const sea = await view.locator('brm-sea').evaluate((host) => {
      const root = host.shadowRoot!;
      const box = (sel: string) => {
        const r = root.querySelector(sel)!.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      return { tile: box('.tile'), rose: box('.rose'), svg: box('.rose svg'), hs: box('.waves-hs'), display: getComputedStyle(root.querySelector('.rose')!).display };
    });
    expect(sea.display, `${label}:浪向玫瑰的 display`).not.toBe('none');
    expect(sea.svg.width, `${label}:浪向玫瑰的寬度(px)`).toBeGreaterThanOrEqual(24);
    expect(sea.svg.height, `${label}:浪向玫瑰的高度(px)`).toBeGreaterThanOrEqual(24);
    expect(sea.rose.left, `${label}:浪向玫瑰的左緣在方塊的內容框裡`).toBeGreaterThanOrEqual(sea.tile.left + 8);
    expect(sea.rose.bottom, `${label}:浪向玫瑰的下緣在方塊裡`).toBeLessThanOrEqual(sea.tile.bottom - 6);
    expect(sea.hs.left >= sea.rose.right - 1 || sea.hs.top >= sea.rose.bottom - 1, `${label}:Hs / Tp 的數值沒有疊在玫瑰圖上`).toBe(true);
    expect(sea.hs.right, `${label}:Hs / Tp 的數值右緣在方塊的內容框裡`).toBeLessThanOrEqual(sea.tile.right - 8);
    // 船速方塊(12 格約 129 px,在 125 px 的門檻以上):三個中文標籤看得到,數值仍在方塊的內容框裡
    const speed = view.locator('brm-speed');
    expect((await speed.boundingBox())!.width, `${label}:船速方塊的寬度(px)`).toBeGreaterThan(125);
    for (const [en, zh] of [['STW', '對水'], ['SOG', '對地'], ['COG', '航跡向']] as const) {
      const row = speed.locator('.row', { hasText: en });
      await expect(row.locator('.label .zh'), `${label}:船速方塊的「${en} ${zh}」`).toBeVisible();
      await expect(row.locator('.label .zh')).toHaveText(zh);
    }
    const speedBoxes = await speed.evaluate((host) => {
      const tile = host.shadowRoot!.querySelector('.tile')!.getBoundingClientRect();
      return [...host.shadowRoot!.querySelectorAll('.row > *')].map((el) => ({ left: el.getBoundingClientRect().left - tile.left, right: tile.right - el.getBoundingClientRect().right }));
    });
    for (const b of speedBoxes) {
      expect(b.left, `${label}:船速方塊各列的左緣在內容框裡(px)`).toBeGreaterThanOrEqual(8);
      expect(b.right, `${label}:船速方塊各列的右緣在內容框裡(px)`).toBeGreaterThanOrEqual(8);
    }
  }
  errors.expectNone();
});

test('完整教官站 1920×945 與 1920×800(瀏覽器沒有全螢幕,conning 條單列只有 170 / 150 px 高):平常的數值下讀數列各方塊的內容不比方塊高', async ({ page, env, core }) => {
  // 第三十一輪審查:單列時放不下的內容換行,方塊的內容因此比原本高;原有的案例只在 1080 高測,視窗較矮時沒有把關。
  //  - 1920×945(1080p 的螢幕、瀏覽器最大化;完整教官站的 conning 條 18vh = 170 px,三個頁面裡最矮):13 格與 12 格、平常的位數,
  //    單列的整套判定(含字距加大 3 %)通過。航線方塊「下一航點」一列現在用整個方塊的寬度(原本只用右欄,「FW1 0.98 nm」要兩行)。
  //  - 1920×800(conning 條是下限 150 px):主機方塊原本內容比方塊高 13 px,主機狀態(「運轉中 62%」)被方塊下緣切掉一半;
  //    現在轉速條(圖形)在方塊不夠高時縮短,把高度讓給文字。
  const errors = new PageErrors(page);
  await ensureRunning(core);
  await page.setViewportSize({ width: 1920, height: 945 });
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  await expect(page.locator('brm-instructor-app brm-conning-bar brm-heading .hdg .value').first()).toHaveText(/^\d{3}$/);

  // 1920×945、13 格(航線、浪、橫搖):航行中平常的值
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_UNDERWAY }, setHeading: 74 })).toBe(13);
  const bar13 = await expectConningSingleRow(page, INSTRUCTOR_LAYOUT, '完整教官站 1920×945 13 格、航行中平常的值', 13);
  expect(bar13.height, 'conning 條的高度(px;18vh)').toBeLessThan(172);
  expect(bar13.height, 'conning 條的高度(px;18vh)').toBeGreaterThan(168);
  // 1920×945、12 格(航線、浪;沒有橫搖):船速兩位數 —— 船速方塊約 129 px,標籤的中文部分照常顯示,「標籤 + 數值」放不下一行時數值換行
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_UNDERWAY, stw: 14.5, sog: 14.5, roll: null }, setHeading: 74 })).toBe(12);
  await expectConningSingleRow(page, INSTRUCTOR_LAYOUT, '完整教官站 1920×945 12 格、船速兩位數', 12);
  // 1920×945、13 格:平常的位數裡最寬的(ROT 兩位數、半速倒車 -100 / 令 -135、UKC 兩位數並擱淺、航向可疑)
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_UNDERWAY, ...CONNING_USUAL }, config: { rudderMax_deg: 35 }, issues: ['heading'] })).toBe(13);
  await expectConningSingleRow(page, INSTRUCTOR_LAYOUT, '完整教官站 1920×945 13 格、平常的位數裡最寬的', 13);

  // 1920×800:conning 條 150 px。13 格、航行中平常的值:主機方塊的內容不比方塊高,主機狀態整行在方塊裡;轉速條縮短但仍看得到
  await page.setViewportSize({ width: 1920, height: 800 });
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_UNDERWAY }, setHeading: 74 })).toBe(13);
  const bar800 = await page.evaluate(probeConning);
  expect(bar800.rows, '1920×800:conning 條排成一列').toBe(1);
  expect(bar800.height, '1920×800:conning 條的高度(px;下限 150)').toBeLessThanOrEqual(151);
  const engine800 = bar800.tiles.find((t) => t.tag === 'brm-engine')!;
  expect(engine800.overflowY, '1920×800:主機方塊的內容比方塊高多少(px)').toBeLessThanOrEqual(4);
  const engine = await page.locator('brm-instructor-app brm-conning-bar brm-engine').first().evaluate((host) => {
    const root = host.shadowRoot!;
    const r = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
    return { tile: r('.tile'), state: r('.bottom > :last-child'), stateText: root.querySelector('.bottom > :last-child')!.textContent!.replace(/\s+/g, ' ').trim(), svg: r('.bar svg') };
  });
  expect(engine.stateText).toBe('運轉中 62%');
  expect(engine.state.bottom, '1920×800:主機狀態的下緣在方塊的內容框裡').toBeLessThanOrEqual(engine.tile.bottom - 5);
  expect(engine.svg.height, '1920×800:轉速條的高度(px;方塊不夠高時由 26 px 縮短,下限 10 px)').toBeGreaterThanOrEqual(10);
  expect(engine.svg.height, '1920×800:轉速條的高度(px)').toBeLessThan(26);
  // 其他方塊:沒有任何一格的內容比方塊高出半行以上(DejaVu Sans 下航線方塊高出 6 px,見 web-layout.md 第 6 節)
  for (const tile of bar800.tiles) expect(tile.overflowY, `1920×800:${tile.tag} 的內容比方塊高多少(px)`).toBeLessThanOrEqual(8);
  // 回到 1080 高:轉速條回到原本的 26 px(只在不夠高時才縮)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(async () => (await page.locator('brm-instructor-app brm-conning-bar brm-engine .bar svg').first().boundingBox())!.height).toBeCloseTo(26, 0);
  errors.expectNone();
});

test('重播檢視載入 E09 核心紀錄夾具、時間軸最後(航線偏移超過限值):兩列與單列的視窗下,航線方塊的位置圓點都不超出條', async ({ page, env }) => {
  // 第三十一輪審查:航線偏移超過限值時位置圓點的中心在條的端點上,超出條 3 px,判定 4 列出
  // 「brm-route div.bar.over scrollWidth 212 > clientWidth 209」(1366×768;第三十一輪之前就有)。第一版只在單列把圓點夾在條內,
  // 兩列(視窗 ≤ 1900 px)仍然超出,文件卻寫 E09 的實際數值在兩列沒有水平裁切(當時只量了夾具的開頭)。現在單列與兩列都夾在條內。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  await view.locator('input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E09-core.jsonl'));
  const slider = view.locator('.timeline input.slider');
  await expect(slider).toBeVisible({ timeout: 15_000 });
  await slider.fill((await slider.getAttribute('max'))!);
  const route = view.locator('brm-route');
  await expect(route.locator('.bar'), '時間軸最後:航線偏移超過限值').toHaveClass(/over/);
  for (const [width, height, rows] of [[1093, 614, 2], [1366, 768, 2], [1536, 864, 2], [1900, 1069, 2], [1920, 1080, 1]] as const) {
    await page.setViewportSize({ width, height });
    const label = `重播檢視 ${width}×${height}(E09 夾具,時間軸最後)`;
    await expect.poll(async () => (await page.evaluate(probeConning)).rows, `${label}:conning 條的列數`).toBe(rows);
    const report = await page.evaluate(probeLayout, REPLAY_LAYOUT);
    expect(report.conning, `${label}:conning 條的水平裁切`).toEqual([]);
    const dot = await route.evaluate((host) => {
      const bar = host.shadowRoot!.querySelector('.bar')!.getBoundingClientRect();
      const pos = host.shadowRoot!.querySelector('.bar .pos')!.getBoundingClientRect();
      return { left: pos.left - bar.left, right: bar.right - pos.right, width: pos.width };
    });
    expect(dot.width, `${label}:位置圓點的寬度(px)`).toBeCloseTo(6, 0);
    expect(dot.left, `${label}:位置圓點的左緣在條內(px)`).toBeGreaterThanOrEqual(0);
    expect(dot.right, `${label}:位置圓點的右緣在條內(px)`).toBeGreaterThanOrEqual(0);
    // 偏移在限值以上:圓點貼著條的一端(離該端的內緣不到 2 px)
    expect(Math.min(dot.left, dot.right), `${label}:位置圓點貼著條的一端(px)`).toBeLessThan(2.5);
  }
  // 整頁的版面判定在文書筆電的視窗下通過
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect.poll(async () => (await page.evaluate(probeConning)).rows).toBe(2);
  expect(layoutFailures(await page.evaluate(probeLayout, REPLAY_LAYOUT)), '重播檢視 1366×768(E09 夾具,時間軸最後)的版面問題').toEqual([]);
  errors.expectNone();
});

test('完整教官站 1366×768 與 1536×864(conning 條兩列 11 與 13 格;另 1536×730 與 1900×700):平常會出現的數值與狀態下,讀數列各方塊不被方塊邊界水平或垂直裁切', async ({ page, env, core }) => {
  // 第三十一輪:完整教官站給 conning 條的高度是三個頁面裡最矮的(30vh,下限 220 px:1366×768 時每個方塊 112 px 高)。原本平常的數值下
  // 航向的「設定 / COG」、主機的車鐘位置與主機狀態被方塊下緣切掉 4 至 10 px,UKC 的「吃水 F/A」整列看不到,航線下方的幾列在方塊之外。
  // 判定在 support/pages.ts 的 expectConningTwoRows。1536×730(瀏覽器沒有全螢幕:方塊 107 px 高而字級照視窗寬度是 24.6 px)
  // 原本船速方塊四列比方塊高 5 至 7 px;1900×700(兩列裡最寬而最矮的)時時間方塊四列也比方塊高。
  const errors = new PageErrors(page);
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const tile = (tag: string) => page.locator(`brm-instructor-app brm-conning-bar ${tag}`).first();
  await expect(tile('brm-heading').locator('.hdg .value')).toHaveText(/^\d{3}$/);
  const extra11 = { route: CONNING_TWO_ROW_ROUTE, visibility_nm: 0.2 };
  const extra13 = { ...extra11, ...CONNING_TWO_ROW_SEA, roll: CONNING_ROLL };
  for (const size of [{ width: 1366, height: 768 }, { width: 1536, height: 864 }]) {
    await page.setViewportSize(size);
    for (const [name, cells, extra] of [['11 格(航線)', 11, extra11], ['13 格(航線、浪、橫搖)', 13, extra13]] as const) {
      await test.step(`${size.width}×${size.height} ${name}`, async () => {
        const label = `完整教官站 ${size.width}×${size.height} ${name}`;
        // 各種狀態同時出現:感測器無效、凍結、擱淺、主機故障並 EFAS、艏側推不可用、最長的流場來源標示、99:59:59、西經
        expect(await page.evaluate(overrideConning, { patch: { ...CONNING_NONE, ...CONNING_TWO_ROW_STATUSES, ...extra }, config: { rudderMax_deg: 35 }, setHeading: 288 })).toBe(cells);
        await expect(tile('brm-clock').locator('.row.sim .value')).toHaveText('99:59:59 凍結:碰觸碼頭');
        const bar = await expectConningTwoRows(page, INSTRUCTOR_LAYOUT, `${label}、各種狀態`, { cells });
        // 大字(航向、主機轉速、UKC)在這個高度以方塊高度設上限,不比修改前(3.2vw)小超過 10 %
        const big = 0.9 * 3.2 * (size.width / 100);
        for (const [tag, prefix] of [['brm-heading', '.hdg>.value.big'], ['brm-engine', '.top>.value.big'], ['brm-depth', '.main']] as const) {
          const fonts = bar.tiles.find((t) => t.tag === tag)!.fonts;
          const key = Object.keys(fonts).find((k) => k.startsWith(prefix))!;
          expect(fonts[key], `${label}:${tag} 大字的字級(px)`).toBeGreaterThanOrEqual(big);
        }
        // 主機:車鐘位置與主機狀態整行在方塊的內容框裡(原本下緣被切掉)
        const engine = await tile('brm-engine').evaluate((host) => {
          const root = host.shadowRoot!;
          const r = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
          return { tile: r('.tile'), teleg: r('.bottom .teleg'), state: r('.bottom > :last-child'), svg: r('.bar svg') };
        });
        expect(engine.teleg.bottom, `${label}:車鐘位置的下緣在方塊的內容框裡`).toBeLessThanOrEqual(engine.tile.bottom - 5);
        expect(engine.state.bottom, `${label}:主機狀態的下緣在方塊的內容框裡`).toBeLessThanOrEqual(engine.tile.bottom - 5);
        expect(engine.svg.height, `${label}:轉速條的高度(px)`).toBeGreaterThanOrEqual(12);
        // 倒俥、滿舵 70°、緊急全速倒車 -150 並「啟動中 100%」、艏側推 P 100%、航向可疑
        expect(await page.evaluate(overrideConning, { patch: { ...CONNING_NONE, ...CONNING_TWO_ROW_ASTERN, ...extra }, config: { rudderMax_deg: 70 }, issues: ['heading'], setHeading: 359 })).toBe(cells);
        await expect(tile('brm-engine').locator('.top .value.big')).toHaveText('-150');
        await expectConningTwoRows(page, INSTRUCTOR_LAYOUT, `${label}、倒俥滿舵`, { cells });
      });
    }
  }
  // 1536×730(1536×864 的筆電、瀏覽器沒有全螢幕)與 1900×700(兩列裡最寬而最矮的:字級照視窗寬度到上限,方塊仍是 107 px 高):
  // 10 格與 13 格、船速兩位數;這個高度左欄的「載入」本來就要捲動,只判定 conning 條
  for (const size of [{ width: 1536, height: 730 }, { width: 1900, height: 700 }]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(overrideConning, { patch: { ...CONNING_NONE, ...CONNING_TWO_ROW_STATUSES }, config: { rudderMax_deg: 35 }, setHeading: 288 })).toBe(10);
    const short = await expectConningTwoRows(page, INSTRUCTOR_LAYOUT, `完整教官站 ${size.width}×${size.height} 10 格、各種狀態`, { cells: 10, scope: 'conning' });
    expect(short.height, `${size.width}×${size.height}:conning 條的高度(px;下限 220)`).toBeLessThanOrEqual(221);
    // 13 格(航線、浪、橫搖):十三個方塊都在最矮的高度、最大的字級下量一次。傾斜儀原本刻度在上、數值在下,這個高度下比方塊高 7 至 9 px
    // (逐項突變時只換回傾斜儀,其餘視窗在本機字型下都放得下,只有 107 px 高的方塊看得出來)
    expect(await page.evaluate(overrideConning, { patch: { ...CONNING_NONE, ...CONNING_TWO_ROW_STATUSES, ...extra13 }, config: { rudderMax_deg: 35 }, setHeading: 288 })).toBe(13);
    await expectConningTwoRows(page, INSTRUCTOR_LAYOUT, `完整教官站 ${size.width}×${size.height} 13 格(航線、浪、橫搖)、各種狀態`, { cells: 13, scope: 'conning' });
  }
  // 審查後的修正:方塊寬度剛好在排法門檻上緣的兩種視窗(九種量測視窗都不在這兩段裡,所以原本沒有量到)
  // 1) 1550×872 的 13 格:風方塊約 187 px。原本 185 px 以下玫瑰圖才移到數值上方,185 至 189 px 時玫瑰圖在左、數值列只剩約 122 px,
  //    CI 的字型下風速兩位數就由一行折成兩行(9.9 kn 以下是一行:排法隨位數跳動)。兩列時門檻改成 190 px
  await page.setViewportSize({ width: 1550, height: 872 });
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_NONE, ...CONNING_TWO_ROW_STATUSES, ...extra13 }, config: { rudderMax_deg: 35 }, setHeading: 288 })).toBe(13);
  await expectConningTwoRows(page, INSTRUCTOR_LAYOUT, '完整教官站 1550×872 13 格、各種狀態', { cells: 13 });
  const wind = await tile('brm-wind').evaluate((host) => {
    const root = host.shadowRoot!;
    const rows = [...root.querySelectorAll('.rows .row')].map((row) => row.getBoundingClientRect());
    return { width: host.getBoundingClientRect().width, roseBottom: root.querySelector('.rose')!.getBoundingClientRect().bottom, rowTops: rows.map((r) => r.top), rowHeights: rows.map((r) => r.height), values: [...root.querySelectorAll('.rows .value')].map((v) => (v.textContent ?? '').replace(/\s+/g, ' ').trim()) };
  });
  expect(wind.width, '1550×872 13 格:風方塊的寬度(px;在原本的門檻 185 px 與新的 190 px 之間)').toBeGreaterThan(185);
  expect(wind.width, '1550×872 13 格:風方塊的寬度(px)').toBeLessThanOrEqual(190);
  expect(wind.values, '風方塊的數值(風速兩位數)').toEqual(['040° 12.0kn', '327° 22.1kn']);
  expect(wind.roseBottom, '1550×872 13 格:風方塊的玫瑰圖在數值上方(玫瑰圖的下緣不低於第一列的上緣)').toBeLessThanOrEqual(wind.rowTops[0]! + 1);
  for (const h of wind.rowHeights) expect(h, '1550×872 13 格:風方塊每一列是一行(px)').toBeLessThan(24);
  // 2) 1813×1020 的 10 格:艏側推方塊約 240.6 px。原本 239 px 以下「實際」「令」才各一行,239.1 至 242.4 px(視窗 1803 至 1827 px 寬)排成一行,
  //    CI 的字型下字距加大 3 % 時比 .readouts 寬 2 至 3 px(版面判定 4)。兩列時一律各一行
  await page.setViewportSize({ width: 1813, height: 1020 });
  expect(await page.evaluate(overrideConning, { patch: { ...CONNING_NONE, ...CONNING_TWO_ROW_STATUSES }, config: { rudderMax_deg: 35 }, setHeading: 288 })).toBe(10);
  await expectConningTwoRows(page, INSTRUCTOR_LAYOUT, '完整教官站 1813×1020 10 格、各種狀態', { cells: 10 });
  const thruster = await tile('brm-thruster').evaluate((host) => {
    const spans = [...host.shadowRoot!.querySelectorAll('.readouts > span')].map((s) => s.getBoundingClientRect());
    return { width: host.getBoundingClientRect().width, tops: spans.map((s) => s.top), bottoms: spans.map((s) => s.bottom), texts: [...host.shadowRoot!.querySelectorAll('.readouts .value')].map((v) => (v.textContent ?? '').trim()) };
  });
  expect(thruster.width, '1813×1020 10 格:艏側推方塊的寬度(px;在原本的門檻 239 px 之上)').toBeGreaterThan(239);
  expect(thruster.texts, '艏側推的讀數(兩邊滿推力)').toEqual(['S 100%', 'S 100%']);
  expect(thruster.tops[1], '1813×1020 10 格:艏側推的「令」在「實際」的下一行').toBeGreaterThanOrEqual(thruster.bottoms[0]! - 1);
  errors.expectNone();
});

test('教官站按「凍結」後(真實流程;1366×768 與 1536×864,conning 條兩列):駕駛台與教官站的時間方塊顯示「凍結」,讀數列各方塊不被方塊邊界裁切', async ({ page, env, core, context }) => {
  // 第三十一輪:凍結是教官平常就會按的。凍結後時間方塊的模擬時間後面多「凍結」兩個字;兩列時(視窗 ≤ 1900 px)原本這一列在較窄的時間方塊裡
  // 被方塊右緣切掉(合成數值的清查),而且凍結與否,航向、主機、UKC 三個方塊在 1366×768 的教官站都有下緣被切掉。
  // 這裡走真實流程:教官站的「凍結」鈕 → 核心的凍結狀態幀 → 教官站與駕駛台兩個頁面。情境用 E20(有航線,11 格)。
  const errors = new PageErrors(page);
  await ensureScenario(core, 'E20_comprehensive_assessment_kaohsiung');
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const bridge = await context.newPage();
  const bridgeErrors = new PageErrors(bridge);
  await bridge.setViewportSize({ width: 1366, height: 768 });
  await bridge.goto(bridgeUrl(env));
  await waitConnected(bridge);
  await page.bringToFront();
  const panel = page.locator('brm-run-control');
  const frozenEvent = core.waitEvent('frozen', 10_000);
  await panel.locator('button.freeze').click();
  try {
    await frozenEvent;
    const clocks = [
      { name: '教官站', target: page, spec: INSTRUCTOR_LAYOUT, clock: page.locator('brm-instructor-app brm-conning-bar brm-clock').first() },
      { name: '駕駛台', target: bridge, spec: BRIDGE_LAYOUT, clock: bridge.locator('brm-clock') },
    ];
    for (const size of [{ width: 1366, height: 768 }, { width: 1536, height: 864 }]) {
      for (const { name, target, spec, clock } of clocks) {
        await target.bringToFront();
        await target.setViewportSize(size);
        const label = `${name} ${size.width}×${size.height}(凍結後)`;
        await expect(clock.locator('.row.sim .value'), `${label}:模擬時間後面有「凍結」`).toHaveText(/^\d\d:\d\d:\d\d 凍結$/);
        await expectConningTwoRows(target, spec, label, { cells: 11 });
        // 「凍結」與模擬時間在同一行,整段在方塊的內容框裡(方塊內距 8 px)
        const sim = await clock.evaluate((host) => {
          const root = host.shadowRoot!;
          const r = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
          return { tile: r('.tile'), time: r('.row.sim .value .nb'), frozen: r('.row.sim .value .label') };
        });
        expect(Math.abs(sim.frozen.bottom - sim.time.bottom), `${label}:「凍結」與模擬時間在同一行(下緣的差,px)`).toBeLessThan(6);
        expect(sim.frozen.right, `${label}:「凍結」的右緣在方塊的內容框裡`).toBeLessThanOrEqual(sim.tile.right - 8);
        expect(sim.time.left, `${label}:模擬時間的左緣在方塊的內容框裡`).toBeGreaterThanOrEqual(sim.tile.left + 8);
      }
    }
    await page.bringToFront();
    const resumedEvent = core.waitEvent('resumed', 10_000);
    await panel.locator('button.resume').click();
    await resumedEvent;
    await expect(page.locator('brm-instructor-app brm-conning-bar brm-clock').first().locator('.row.sim .value')).toHaveText(/^\d\d:\d\d:\d\d$/);
  } finally {
    await ensureRunning(core);
    await bridge.close();
  }
  errors.expectNone();
  bridgeErrors.expectNone();
});

test('重播檢視載入 E06b 核心紀錄夾具(有流場來源、潮高與航線;conning 條兩列 11 格):1366×768、1536×864 與 1093×614 讀數列各方塊不被方塊邊界裁切', async ({ page, env }) => {
  // 第三十一輪:重播檢視給 conning 條的高度與完整教官站相同(30vh,下限 220 px)。這份夾具有時變流場(標題「流(潮流)」)、潮高
  // (UKC 方塊多一列,共四列)與航線(11 格);原本 1366×768 時航向的「設定 / COG」被切掉 4 px、UKC 的「吃水 F/A」整列在方塊下緣之外。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  await view.locator('input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E06b_tidal_stream-core.jsonl'));
  const slider = view.locator('.timeline input.slider');
  await expect(slider).toBeVisible({ timeout: 15_000 });
  await expect(view.locator('brm-current .tile-title .zh')).toHaveText('流(潮流)');
  await expect(view.locator('brm-depth .rows .row.tide')).toBeVisible();
  const [min, max] = await slider.evaluate((el) => [Number((el as HTMLInputElement).min), Number((el as HTMLInputElement).max)] as const);
  for (const [width, height, scope] of [[1366, 768, 'page'], [1536, 864, 'page'], [1093, 614, 'conning']] as const) {
    await page.setViewportSize({ width, height });
    for (const frac of [0, 0.5, 1]) {
      await slider.fill(String(frac === 1 ? max : min + (max - min) * frac));
      const label = `重播檢視 ${width}×${height}(E06b 夾具,時間軸 ${frac * 100}%)`;
      await expectConningTwoRows(page, REPLAY_LAYOUT, label, { cells: 11, scope });
      // UKC 方塊:四列(水深、潮高、Squat、吃水)都在方塊的內容框裡
      const depth = await view.locator('brm-depth').evaluate((host) => {
        const root = host.shadowRoot!;
        const tile = root.querySelector('.tile')!.getBoundingClientRect();
        return { tileBottom: tile.bottom, rows: [...root.querySelectorAll('.rows .row')].map((row) => ({ text: (row.textContent ?? '').trim().slice(0, 6), bottom: row.getBoundingClientRect().bottom })) };
      });
      expect(depth.rows.length, `${label}:UKC 方塊下方的列數`).toBe(4);
      for (const row of depth.rows) expect(row.bottom, `${label}:UKC 方塊「${row.text}」的下緣在方塊的內容框裡`).toBeLessThanOrEqual(depth.tileBottom - 5);
      // 審查後的修正:1366 與 1536 寬時 UKC 方塊是兩欄(249 / 281 px)。每一格的數值緊接在自己的標籤後面,同一行右邊那一格的標籤離左邊的數值
      // 至少 14 px(原本數值靠欄的右緣:「18.0」離「水深」62 px、離「潮高」14 px,畫面上讀成「水深 ……… 18.0 潮高」)
      if (width >= 1366) {
        const cells = await view.locator('brm-depth').evaluate((host) => {
          const textOf = (el: Element) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const b = range.getBoundingClientRect();
            return { left: b.left, right: b.right, top: b.top };
          };
          return [...host.shadowRoot!.querySelectorAll('.rows .row')].map((row) => ({ name: (row.children[0]!.textContent ?? '').trim(), label: textOf(row.children[0]!), value: textOf(row.children[1]!) }));
        });
        for (const cell of cells) {
          const own = cell.value.left - cell.label.right;
          expect(own, `${label}:UKC「${cell.name}」的數值到標籤的距離(px)`).toBeGreaterThanOrEqual(0);
          expect(own, `${label}:UKC「${cell.name}」的數值到標籤的距離(px)`).toBeLessThanOrEqual(8);
        }
        // 兩欄:水深 | 潮高、Squat | 吃水 F/A
        for (const [left, right] of [[cells[0]!, cells[1]!], [cells[2]!, cells[3]!]] as const) {
          expect(Math.abs(left.label.top - right.label.top), `${label}:UKC「${left.name}」與「${right.name}」在同一行`).toBeLessThan(2);
          expect(right.label.left - left.value.right, `${label}:UKC「${right.name}」到「${left.name}」的數值的距離(px)`).toBeGreaterThanOrEqual(14);
        }
      }
    }
  }
  errors.expectNone();
});

test('警報列看得到字:講評摘要的逾時 / 失敗列與航跡圖目標船小表的 CPA 警報列沒有整列的紅底,列內每一格的字色都與底色不同', async ({ page, env }) => {
  // 第三十一輪主控程序驗收時發現(2026-10 起就有):共用樣式的 .alarm(徽章:紅底)也套到 <tr class="alarm">,
  // 而列內的數值由元件標成警報色 —— 紅底紅字,逾時 / 失敗列的數值與 CPA 警報中的目標船整列都看不到。
  // 夾具:E08(講評摘要有逾時的必要事件與未確認的警報)、E02(結尾有 3 艘目標船在 CPA 警報中)。
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const alarmRows = (host: string) =>
    page.locator(`brm-replay-view ${host}`).evaluate((el) => {
      const transparent = (c: string) => c === 'transparent' || /^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$/.test(c);
      return [...el.shadowRoot!.querySelectorAll('tr.alarm')].map((tr) => {
        const rowBg = getComputedStyle(tr).backgroundColor;
        const cells = [...tr.children].map((td) => {
          const cs = getComputedStyle(td);
          return { text: (td.textContent ?? '').trim(), color: cs.color, bg: cs.backgroundColor };
        });
        return {
          text: (tr.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
          rowBg,
          rowBgTransparent: transparent(rowBg),
          // 有字的格子裡,字色與它自己或整列的底色相同的(看不到字)
          invisible: cells.filter((c) => c.text !== '' && (c.color === rowBg || (!transparent(c.bg) && c.color === c.bg))).map((c) => c.text),
        };
      });
    });
  for (const [fixture, host, minRows] of [
    ['record-E08-core.jsonl', 'brm-debrief-summary', 3],
    ['record-E02_coastal_traffic_strait-core.jsonl', 'brm-track-plot', 3],
  ] as const) {
    await page.locator('brm-replay-view input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures', fixture));
    // 讀取中另有一項 .info.loading(「讀取中…」),與資訊列同時存在:只看資訊列
    await expect(page.locator('brm-replay-view .toolbar .info:not(.loading)')).toContainText(fixture, { timeout: 15_000 });
    // 跳到結尾:目標船小表的警報列依「到目前時刻為止的事件」決定
    await page.locator('brm-replay-view input.slider').press('End');
    await expect.poll(async () => (await alarmRows(host)).length, { message: `${fixture}:${host} 的警報列數` }).toBeGreaterThanOrEqual(minRows);
    const rows = await alarmRows(host);
    expect(rows.filter((r) => !r.rowBgTransparent).map((r) => `${r.text}:${r.rowBg}`), `${fixture}:${host} 的警報列不該有整列的底色`).toEqual([]);
    expect(rows.filter((r) => r.invisible.length > 0).map((r) => `${r.text}:${r.invisible.join(' | ')}`), `${fixture}:${host} 的警報列裡字色與底色相同的格子`).toEqual([]);
  }
  errors.expectNone();
});

test('發行版本與降版提醒:頁首顯示發行版與軟體更新包版次(simosa-web 只送網頁需要的欄位);沒有狀態檔時不顯示、沒有 console error;降版時警示徽章、可展開說明,版面判定通過;駕駛台頁不顯示', async ({ page, env, core }) => {
  // 第三十輪:simosa-pkg status 的 releaseVersion / releaseDowngrade 原本只有下指令才看得到。啟動腳本把 status --json 存成狀態檔,
  // simosa-web(--status-file;global-setup 指到同樣形式的檔)以 /_status/release.json 提供,教官站頁首顯示。
  const errors = new PageErrors(page);
  const id = 'E13_tug_berthing_mailiao';
  await ensureRunning(core);
  await ensureScenario(core, id);
  try {
    // 1) 真實的 simosa-web:只有白名單欄位(狀態檔裡的裝置、金鑰、環境、警告都不送出)、no-store;/_status/ 之下其他路徑一律 404
    const res = await page.request.get(`${webBase(env)}/_status/release.json`);
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toBe('no-store');
    expect(res.headers()['content-type']).toContain('application/json');
    const text = await res.text();
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(['format', 'generatedUtc', 'releaseDowngrade', 'releaseVersion', 'softwareVersion']);
    expect(JSON.parse(text)).toMatchObject({ format: 'simosa-release-status/1', releaseVersion: env.releaseVersion, softwareVersion: env.softwareVersion, releaseDowngrade: null });
    expect((JSON.parse(text) as { generatedUtc: string }).generatedUtc).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    expect(fs.readFileSync(env.statusFile, 'utf8'), '狀態檔本身帶有網頁用不到的欄位').toContain('E2E-SECRET-DEVICE');
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('E2E');
    for (const p of ['/_status/', '/_status/other.json', '/_STATUS/release.json', '/_status/release.json/x']) {
      expect((await page.request.get(`${webBase(env)}${p}`)).status(), p).toBe(404);
    }

    // 2) 沒有降版、套用過比發行版新的軟體更新包(global-setup 的狀態檔;船上靠更新包升級,這是常態):頁首小字寫實際執行的那一版
    //    「軟體更新 <版次>」,發行版在 title;不是按鈕(審查 BC-rBC-4:只寫發行版的話,靠更新包升級之後頁首一直停在安裝程式的版本)
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(instructorUrl(env));
    await waitConnected(page);
    const status = page.locator('header brm-release-status');
    await expect(status.locator('.version')).toHaveText(`軟體更新 ${env.softwareVersion}`);
    await expect(status.locator('.version')).toHaveAttribute('title', new RegExp(`實際執行的是軟體更新包 ${env.softwareVersion.replace(/\./g, '\\.')} 的程式\\(套用在發行版 ${env.releaseVersion.replace(/\./g, '\\.')} 之上`));
    await expect(status.locator('button')).toHaveCount(0);
    // 沒有套用過軟體更新包:寫「發行版 <版本>」
    await page.route('**/_status/release.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ format: 'simosa-release-status/1', generatedUtc: '2026-11-23T04:00:00Z', releaseVersion: env.releaseVersion, softwareVersion: null, releaseDowngrade: null }) }));
    await page.goto(instructorUrl(env));
    await waitConnected(page);
    await expect(status.locator('.version')).toHaveText(`發行版 ${env.releaseVersion}`);
    await page.unroute('**/_status/release.json');

    // 2b) 沒有狀態檔(開發模式、啟動時 status 逾時或失敗):simosa-web 回 200 與各欄 null(不是 404 —— 教官站每次載入都取這個網址,
    //     404 會讓瀏覽器每次記一筆 console error;審查 BC-rBC-2),頁首什麼都不顯示,完整與簡化模式都沒有 console error
    const moved = `${env.statusFile}.moved`;
    fs.renameSync(env.statusFile, moved);
    try {
      const none = await page.request.get(`${webBase(env)}/_status/release.json`);
      expect(none.status()).toBe(200);
      expect(none.headers()['cache-control']).toBe('no-store');
      expect(await none.json()).toEqual({ format: 'simosa-release-status/1', generatedUtc: null, releaseVersion: null, softwareVersion: null, releaseDowngrade: null });
      for (const mode of ['full', 'simple'] as const) {
        const statusResponses: number[] = [];
        const onResponse = (r: { url(): string; status(): number }): void => {
          if (r.url().includes('/_status/')) statusResponses.push(r.status());
        };
        page.on('response', onResponse);
        await page.goto(instructorUrl(env, mode === 'simple' ? { mode: 'simple' } : {}));
        await waitConnected(page);
        await expect.poll(() => statusResponses, { message: `${mode}:教官站載入時取一次發行版狀態` }).toEqual([200]);
        page.off('response', onResponse);
        await expect(page.locator('header brm-release-status')).toHaveCount(1);
        await expect(page.locator('header').first()).not.toContainText('發行版');
        await expect(page.locator('header').first()).not.toContainText('軟體更新');
        await expect(page.locator('header brm-release-status .version')).toHaveCount(0);
        errors.expectNone();
      }
    } finally {
      fs.renameSync(moved, env.statusFile);
    }

    // 3) 降版(攔下 /_status/release.json,回真實 simosa-pkg status 降版輸出縮成的內容):警示徽章 + 可展開的說明
    const downgrade = fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/release-status-downgrade.json'), 'utf8');
    await page.route('**/_status/release.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: downgrade }));
    const badge = status.locator('button.downgrade');
    const detail = status.locator('.detail');
    for (const size of [{ width: 1366, height: 768 }, { width: 1536, height: 864 }]) {
      await test.step(`完整教官站 ${size.width}×${size.height}(降版)`, async () => {
        await page.setViewportSize(size);
        await page.goto(instructorUrl(env));
        await waitConnected(page);
        // 與版面案例相同:以真實點擊選情境並載入(頁首多出情境 id,是頁首最長的狀態之一)
        const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
        await item.scrollIntoViewIfNeeded();
        await item.click();
        const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 重新載入後的狀態幀`);
        await scenarioLoadButton(page).click();
        await loaded;
        await expect(page.locator('header .ship')).toContainText(id);
        for (const tag of ['brm-tug-panel', 'brm-anchor-panel', 'brm-mooring-panel']) await expect(page.locator(`.bottom ${tag}`)).toBeVisible();
        await expect(page.locator('brm-timeline-panel .list .item').first()).toBeVisible();
        await expect(badge).toHaveText('發行版 2026.11.1 · 降版提醒');
        await expect(badge).toHaveAttribute('aria-expanded', 'false');
        await expect(detail).toHaveCount(0); // 預設收合:不佔版面
        const collapsed = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
        expect(layoutFailures(collapsed), `降版徽章(收合)時完整教官站 ${size.width}×${size.height} 的版面問題`).toEqual([]);
        // 徽章整個在視窗內;真實點擊展開
        const b = (await badge.boundingBox())!;
        expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height, `徽章外框 ${JSON.stringify(b)}`).toBe(true);
        await badge.click();
        await expect(badge).toHaveAttribute('aria-expanded', 'true');
        await expect(detail.locator('.lead')).toContainText('這台電腦目前執行的是較舊的發行版 2026.11.1;先前安裝的發行版 2026.12.1、曾套用的軟體更新包 2026.12.2 比它新');
        await expect(detail.locator('.lead')).toContainText('simosa-pkg status 顯示的軟體版次 2026.12.2 不是實際執行的程式');
        await expect(detail.locator('.advice')).toContainText('版本不低於 2026.12.2 的安裝程式重新安裝');
        await expect(detail.locator('.full')).toContainText('這則提醒會一直保留'); // status 的完整訊息
        await expect(detail.locator('.foot .source')).toContainText('127.0.0.1');
        // 展開的說明浮貼在頁首下方:整個在視窗內、不把版面推出視窗(整頁不捲動、面板不溢出),頁首高度不變
        const d = (await detail.boundingBox())!;
        expect(d.x >= 0 && d.y >= 0 && d.x + d.width <= size.width && d.y + d.height <= size.height, `說明外框 ${JSON.stringify(d)}`).toBe(true);
        const header = (await page.locator('header').first().boundingBox())!;
        expect(d.y, '說明在頁首下方').toBeGreaterThanOrEqual(header.y + header.height);
        const expanded = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
        expect([...expanded.page, ...expanded.overflow, ...expanded.offscreen, ...expanded.clipped, ...expanded.text], '展開說明時的版面問題(被說明蓋住的控制項不計)').toEqual([]);
        // 收合(真實點擊)後版面與展開前相同
        await detail.locator('button.collapse').click();
        await expect(detail).toHaveCount(0);
        expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), '收合後的版面問題').toEqual([]);
        // Esc 也能收合
        await badge.click();
        await expect(detail).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(detail).toHaveCount(0);
      });
    }
    await test.step('簡化教官模式 1366×768(降版)', async () => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(instructorUrl(env, { mode: 'simple' }));
      await waitConnected(page);
      await expect(badge).toHaveText('發行版 2026.11.1 · 降版提醒');
      expect(layoutFailures(await page.evaluate(probeLayout, { keys: [], lists: [] })), '簡化模式選情境頁(降版徽章)的版面問題').toEqual([]);
      await badge.click();
      await expect(detail.locator('.lead')).toContainText('降版提醒');
      await detail.locator('button.collapse').click();
      await expect(detail).toHaveCount(0);
      // 點說明以外的地方也收合(審查 BC-rBC-6:展開的說明蓋住頁首下方的控制項,執行階段的 BRM 標記鈕就在它下面)
      await badge.click();
      await expect(detail).toBeVisible();
      const box = (await detail.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // 點說明裡面:不收合
      await expect(detail).toBeVisible();
      await page.mouse.click(box.x + box.width / 2, Math.min(760, box.y + box.height + 40)); // 說明下方的版面
      await expect(detail).toHaveCount(0);
      await expect(badge).toHaveAttribute('aria-expanded', 'false');
    });

    // 4) 駕駛台頁(學員):沒有這個元件,也不取狀態
    let statusRequests = 0;
    page.on('request', (r) => {
      if (r.url().includes('/_status/')) statusRequests++;
    });
    await page.goto(bridgeUrl(env));
    await waitConnected(page);
    await expect(page.locator('brm-release-status')).toHaveCount(0);
    await expect(page.locator('header')).not.toContainText('發行版');
    expect(statusRequests, '駕駛台頁不應請求 /_status/').toBe(0);
    errors.expectNone();
  } finally {
    await ensureRunning(core);
  }
});

/** 改寫「船上筆電」的發行版狀態檔(與 simosa-pkg status --json 相同形式;另帶網頁用不到、simosa-web 不得送出的欄位) */
function writeShipStatus(env: E2eEnv, st: { releaseVersion: string; softwareVersion?: string | null; releaseDowngrade?: unknown }): void {
  fs.writeFileSync(
    env.shipStatusFile,
    JSON.stringify({
      type: 'statusResult',
      shipId: 'FSB1',
      deviceId: 'E2E-SECRET-SHIP-DEVICE',
      components: st.softwareVersion ? { software: { version: st.softwareVersion, summary: 'E2E-SECRET-SHIP-SUMMARY' } } : {},
      warnings: ['E2E-SECRET-SHIP-WARNING'],
      releaseVersion: st.releaseVersion,
      ...(st.releaseDowngrade ? { releaseDowngrade: st.releaseDowngrade } : {}),
    }),
  );
}

test('教官筆電的教官站顯示船上筆電的版本:跨來源取船上的 /_status/release.json(沒有 preflight);版本相同「船上 <版本>」、版本不同與船上降版是警示徽章(展開先寫船上、再寫本機),版面判定通過;取不到時與只有本機時相同;頁面與核心在同一台時不發跨來源請求', async ({ page, env, core, context }) => {
  // 第三十一輪:教官筆電以 start-instructor-laptop 開的教官站,頁面是教官筆電自己的 simosa-web 提供的(只有核心的 WebSocket 指向船上),
  // 原本頁首只有教官筆電的版本。這裡的「教官筆電」是 global-setup 的 simosa-web(http://127.0.0.1:<埠>),「船上筆電」是第二個 simosa-web,
  // 以 ?shipWeb=http://localhost:<埠> 指過去 —— 127.0.0.1 與 localhost 在瀏覽器是不同來源,所以是真的跨來源請求(CORS 由真實的 simosa-web 回應)。
  const errors = new PageErrors(page);
  const id = 'E13_tug_berthing_mailiao';
  const ship = shipWebBase(env);
  const shipLog = path.join(env.logsDir, 'ship-web.log');
  // 「船上」simosa-web 的請求紀錄(ship-web.log)裡 /_status/ 的各行。simosa-web 先送出回應、後寫 log:收到回應不代表那一行已經落檔,
  // 所以「到目前為止有幾行」與「之後收到哪些請求」都以 expect.poll 等到位,不做一次性讀取(審查 e2e-ship-log-race:log 晚 300 ms 落檔時,
  // 步驟 0 自己的請求會被算進步驟 1 的「不應收到請求」)
  const shipStatusLog = (): string[] => fs.readFileSync(shipLog, 'utf8').split('\n').filter((l) => l.includes(' /_status/'));
  let logSeen = shipStatusLog().length; // 已經核對過的行數(本案例開始時沒有進行中的請求)
  const originalShipStatus = fs.readFileSync(env.shipStatusFile, 'utf8');
  const status = page.locator('header brm-release-status');
  const badge = status.locator('button.badge');
  const detail = status.locator('.detail');
  const statusRequests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/_status/')) statusRequests.push(`${r.method()} ${r.url()}`);
  });
  await ensureRunning(core);
  await ensureScenario(core, id);
  try {
    // 0) 真實的 simosa-web:只有本機迴路位址的頁面拿得到 CORS 標頭(完整的各種 Origin 在 tools/launch/tests/launch-tests.sh 的 test_web_status_cors)
    const allowed = await page.request.get(`${ship}/_status/release.json`, { headers: { Origin: webBase(env) } });
    expect(allowed.status()).toBe(200);
    expect(allowed.headers()['access-control-allow-origin']).toBe(webBase(env));
    expect(allowed.headers()['vary']).toBe('Origin');
    for (const origin of ['http://192.168.77.21:8080', 'https://127.0.0.1:8080', 'null', 'http://127.0.0.1.evil.example', `http://localhost.evil.example:${env.webPort}`]) {
      const denied = await page.request.get(`${ship}/_status/release.json`, { headers: { Origin: origin } });
      expect(denied.status(), origin).toBe(200);
      expect(denied.headers()['access-control-allow-origin'], origin).toBeUndefined();
    }
    const text = await allowed.text();
    expect(text).not.toContain('SECRET');
    // 上面 6 個請求的 log 都落檔之後,才開始看「之後」的請求
    await expect.poll(() => shipStatusLog().length, { message: '步驟 0 的 6 個請求都已寫進 ship-web.log' }).toBe(logSeen + 6);
    logSeen += 6;

    // 1) 頁面與核心在同一台電腦(ws 的主機 = 頁面的主機;其他案例都是這樣):只取同源的狀態,不發跨來源請求;頁首與原本相同
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(instructorUrl(env, { scenario: id }));
    await waitConnected(page);
    await expect(status.locator('.version')).toHaveText(`軟體更新 ${env.softwareVersion}`);
    await expect(status.locator('.version')).not.toHaveAttribute('title', /船上/);
    await page.waitForTimeout(500);
    expect(statusRequests, '同一台電腦:只有同源的一次請求').toEqual([`GET ${webBase(env)}/_status/release.json`]);
    expect(shipStatusLog().slice(logSeen), '「船上」的 simosa-web 不應收到請求').toEqual([]);

    // 2) 頁面由「教官筆電」提供、船上位址指向另一個伺服器,兩台同一版:頁首小字「船上 <版本>」(不是按鈕),本機的在 title;
    //    跨來源請求是簡單請求:瀏覽器沒有送 OPTIONS(preflight),伺服器看到的 Origin 是教官站頁面的來源
    statusRequests.length = 0;
    await page.goto(instructorUrl(env, { scenario: id, shipWeb: ship }));
    await waitConnected(page);
    const label = status.locator('.version.onboard');
    await expect(label).toHaveText(`船上 ${env.softwareVersion}`);
    const esc = (v: string): string => v.replace(/\./g, '\\.');
    await expect(label).toHaveAttribute('title', new RegExp(`船上筆電實際執行的是軟體更新包 ${esc(env.softwareVersion)} 的程式\\(套用在發行版 ${esc(env.releaseVersion)} 之上\\);這台電腦\\(本機\\)相同\\(軟體更新 ${esc(env.softwareVersion)}\\)`));
    await expect(label).toHaveAttribute('title', new RegExp(`船上筆電:${esc(ship)}.*本機:提供本頁面的電腦\\(127\\.0\\.0\\.1:${env.webPort},即這台電腦\\)`));
    await expect(status.locator('button')).toHaveCount(0);
    await expect(page.locator('header .ship')).toContainText(id);
    expect([...statusRequests].sort(), '一次同源、一次跨來源,都是 GET(沒有 OPTIONS)').toEqual([`GET ${webBase(env)}/_status/release.json`, `GET ${ship}/_status/release.json`].sort());
    // 步驟 1 之後到現在只有這一行(步驟 1 若有晚落檔的請求,這裡會多出來)
    await expect
      .poll(() => shipStatusLog().slice(logSeen).map((l) => l.replace(/^\S+ /, '')), { message: '「船上」的 simosa-web 收到的請求(沒有 OPTIONS;Origin 是教官站頁面的來源)' })
      .toEqual([`200 GET /_status/release.json HTTP/1.1(跨來源 ${webBase(env)})`]);
    expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), '完整教官站 1366×768(頁首「船上 <版本>」)的版面問題').toEqual([]);
    // 簡化模式也一樣
    await page.goto(instructorUrl(env, { mode: 'simple', shipWeb: ship }));
    await waitConnected(page);
    await expect(label).toHaveText(`船上 ${env.softwareVersion}`);
    expect(layoutFailures(await page.evaluate(probeLayout, { keys: [], lists: [] })), '簡化模式選情境頁(頁首「船上 <版本>」)的版面問題').toEqual([]);

    // 3) 兩台實際執行的版本不同(船上沒有套用軟體更新包,比本機舊):警示徽章「船上 <版本> · 版本不同」,展開說明哪一台較舊與處理
    writeShipStatus(env, { releaseVersion: env.releaseVersion });
    for (const size of [{ width: 1366, height: 768 }, { width: 1536, height: 864 }]) {
      await test.step(`版本不同:完整教官站 ${size.width}×${size.height}`, async () => {
        await page.setViewportSize(size);
        await page.goto(instructorUrl(env, { scenario: id, shipWeb: ship }));
        await waitConnected(page);
        await expect(badge).toHaveText(`船上 ${env.releaseVersion} · 版本不同`);
        await expect(badge).toHaveAttribute('aria-expanded', 'false');
        await expect(detail).toHaveCount(0); // 預設收合:不佔版面
        await expect(status.locator('.version')).toHaveCount(0);
        expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), `版本不同徽章(收合)時完整教官站 ${size.width}×${size.height} 的版面問題`).toEqual([]);
        const b = (await badge.boundingBox())!;
        expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= size.width && b.y + b.height <= size.height, `徽章外框 ${JSON.stringify(b)}`).toBe(true);
        await badge.click();
        await expect(badge).toHaveAttribute('aria-expanded', 'true');
        await expect(detail.locator('.machine.onboard .line')).toHaveText(`船上筆電:實際執行的是發行版 ${env.releaseVersion}。`);
        await expect(detail.locator('.machine.local .line')).toContainText(`這台電腦(本機):實際執行的是軟體更新包 ${env.softwareVersion} 的程式`);
        await expect(detail.locator('.mismatch .lead')).toContainText(`版本不同:船上筆電執行的是發行版 ${env.releaseVersion},這台電腦(本機)執行的是軟體更新 ${env.softwareVersion} — 船上筆電較舊`);
        await expect(detail.locator('.mismatch .advice')).toContainText('更新較舊的那一台(船上筆電)');
        await expect(detail.locator('.mismatch .advice')).toContainText('docs/design/packaging-sync.md 第 6 節');
        await expect(detail.locator('.foot .source')).toContainText(`船上筆電:${ship}`);
        // 展開的說明浮貼在頁首下方:整個在視窗內、不把版面推出視窗,頁首高度不變
        const d = (await detail.boundingBox())!;
        expect(d.x >= 0 && d.y >= 0 && d.x + d.width <= size.width && d.y + d.height <= size.height, `說明外框 ${JSON.stringify(d)}`).toBe(true);
        const header = (await page.locator('header').first().boundingBox())!;
        expect(d.y, '說明在頁首下方').toBeGreaterThanOrEqual(header.y + header.height);
        const expanded = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
        expect([...expanded.page, ...expanded.overflow, ...expanded.offscreen, ...expanded.clipped, ...expanded.text], '展開說明時的版面問題(被說明蓋住的控制項不計)').toEqual([]);
        await detail.locator('button.collapse').click();
        await expect(detail).toHaveCount(0);
        expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), '收合後的版面問題').toEqual([]);
      });
    }

    // 4) 船上有降版提醒(真實 simosa-pkg status 的降版輸出):與本機降版同樣醒目的徽章、寫明是船上;展開先寫船上的,再寫本機的
    const downgrade = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/release-status-downgrade.json'), 'utf8')) as { releaseVersion: string; softwareVersion: string; releaseDowngrade: unknown };
    writeShipStatus(env, { releaseVersion: downgrade.releaseVersion, softwareVersion: downgrade.softwareVersion, releaseDowngrade: downgrade.releaseDowngrade });
    await test.step('船上降版:完整教官站 1366×768', async () => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto(instructorUrl(env, { scenario: id, shipWeb: ship }));
      await waitConnected(page);
      await expect(badge).toHaveText('船上 2026.11.1 · 船上降版');
      await expect(badge).toHaveClass(/downgrade/);
      await expect(badge).toHaveAttribute('title', /船上筆電目前執行的是較舊的發行版 2026\.11\.1/);
      expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), '船上降版徽章(收合)時完整教官站 1366×768 的版面問題').toEqual([]);
      await badge.click();
      const blocks = await detail.evaluate((el) => [...el.children].map((c) => c.className));
      expect(blocks, '展開的說明:船上 → 本機 → 版本不同 → 資料來源').toEqual(['machine onboard down', 'machine local', 'mismatch', 'foot']);
      await expect(detail.locator('.machine.onboard .lead')).toContainText('船上筆電 · 降版提醒:船上筆電目前執行的是較舊的發行版 2026.11.1;先前安裝的發行版 2026.12.1、曾套用的軟體更新包 2026.12.2 比它新');
      await expect(detail.locator('.machine.onboard .advice')).toContainText('版本不低於 2026.12.2 的安裝程式重新安裝');
      // 船上的 status 完整訊息預設收合(重點與處理在上面);點標題列才展開
      const full = detail.locator('.machine.onboard details.full');
      await expect(full.locator('summary')).toHaveText('完整訊息(船上筆電的 simosa-pkg status)');
      await expect(full.locator('.message')).toBeHidden();
      await full.locator('summary').click();
      await expect(full.locator('.message')).toBeVisible();
      await expect(full.locator('.message')).toContainText('這則提醒會一直保留');
      await full.locator('summary').click();
      await expect(full.locator('.message')).toBeHidden();
      await expect(detail.locator('.machine.local .line')).toContainText(`這台電腦(本機):實際執行的是軟體更新包 ${env.softwareVersion} 的程式`);
      await expect(detail.locator('.mismatch .lead')).toContainText('船上筆電較舊');
      // 較舊的船上筆電有降版提醒:「版本不同」的處理指向上面的降版提醒,不叫人「更新較舊的那一台」(與「刻意回到舊版時不必處理」矛盾)
      await expect(detail.locator('.mismatch .advice')).toContainText('較舊的是有降版提醒的那一台(船上筆電),依上面降版提醒的處理');
      await expect(detail.locator('.mismatch .advice')).not.toContainText('更新較舊的那一台');
      await expect(detail).not.toContainText('SECRET');
      const d = (await detail.boundingBox())!;
      expect(d.x >= 0 && d.y >= 0 && d.x + d.width <= 1366 && d.y + d.height <= 768, `說明外框 ${JSON.stringify(d)}`).toBe(true);
      const expanded = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
      expect([...expanded.page, ...expanded.overflow, ...expanded.offscreen, ...expanded.clipped, ...expanded.text], '展開說明時的版面問題(被說明蓋住的控制項不計)').toEqual([]);
      await page.keyboard.press('Escape');
      await expect(detail).toHaveCount(0);
    });
    await test.step('船上降版:簡化教官模式 1366×768', async () => {
      await page.goto(instructorUrl(env, { mode: 'simple', shipWeb: ship }));
      await waitConnected(page);
      await expect(badge).toHaveText('船上 2026.11.1 · 船上降版');
      expect(layoutFailures(await page.evaluate(probeLayout, { keys: [], lists: [] })), '簡化模式選情境頁(船上降版徽章)的版面問題').toEqual([]);
      await badge.click();
      await expect(detail.locator('.machine.onboard .lead')).toContainText('船上筆電 · 降版提醒');
      // 點說明以外的地方收合
      const box = (await detail.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, Math.min(760, box.y + box.height + 40));
      await expect(detail).toHaveCount(0);
    });
    // 4b) 船上連得到、但沒有發行版狀態(船上從儲存庫啟動的開發模式,或船上啟動時沒有取到 simosa-pkg status:狀態檔不存在 → 200、CORS 標頭、各欄 null):
    //     頁首與只有本機時相同;title 寫「船上筆電沒有發行版狀態」而不是「未取得 / 船上是較舊的版本」;不重試(取不到時第一次重試在 4 秒後)
    await test.step('船上沒有發行版狀態', async () => {
      fs.rmSync(env.shipStatusFile);
      statusRequests.length = 0;
      await page.goto(instructorUrl(env, { scenario: id, shipWeb: ship }));
      await waitConnected(page);
      await expect(status.locator('.version')).toHaveText(`軟體更新 ${env.softwareVersion}`);
      await expect(status.locator('.version')).toHaveAttribute('title', new RegExp(`船上筆電沒有發行版狀態\\(已向 ${esc(ship)} 取到回應`));
      await expect(status.locator('.version')).not.toHaveAttribute('title', /未取得|較舊的版本/);
      await expect(status.locator('.version.onboard, button')).toHaveCount(0);
      await page.waitForTimeout(4600);
      expect(statusRequests.filter((r) => r.includes(ship)), '對船上只有一次請求(沒有發行版狀態不重試)').toEqual([`GET ${ship}/_status/release.json`]);
      fs.writeFileSync(env.shipStatusFile, originalShipStatus);
    });
    // 到這裡為止(同一台、版本相同、版本不同、船上降版、船上沒有發行版狀態)主控台沒有任何錯誤
    errors.expectNone();

    // 5) 取不到船上的狀態:畫面與只有本機時相同、不顯示錯誤;title 註明「船上筆電的版本:未取得」。
    //    另開一頁收集主控台:跨來源請求失敗的紀錄是瀏覽器記的,網頁端消不掉 —— 只容許「對船上那個網址的請求失敗」這一種,其他錯誤照樣不行
    const closedPort = await freePort();
    // 舊版的船上網頁伺服:以測試程序內的 HTTP 伺服器重現(真的跨來源請求、真的沒有 CORS 標頭;page.route 的 fulfill 會自動補 CORS 標頭,做不出來)。
    //   第三十輪的 simosa-web 有 /_status/release.json 但不回 Access-Control-Allow-Origin(200);更舊的版本沒有這個網址(404)
    let oldStatus = 200;
    const oldShip = http.createServer((_req, res) => {
      res.writeHead(oldStatus, { 'Content-Type': oldStatus === 200 ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
      // 200 的本體是合格的發行版狀態(版本 2026.1.1):沒有 CORS 標頭時網頁讀不到,頁首不可以出現這個版本
      res.end(oldStatus === 200 ? JSON.stringify({ format: 'simosa-release-status/1', generatedUtc: null, releaseVersion: '2026.1.1', softwareVersion: null, releaseDowngrade: null }) : 'not found\n');
    });
    await new Promise<void>((resolve) => oldShip.listen(0, '127.0.0.1', resolve));
    const oldPort = (oldShip.address() as AddressInfo).port;
    const cases = [
      { name: '連不上(船上的網頁伺服沒有啟動)', shipWeb: `http://localhost:${closedPort}`, allow: /net::ERR_CONNECTION_REFUSED/, status: 0 },
      { name: '船上是第三十輪的版本(有 /_status/,沒有 CORS 標頭)', shipWeb: `http://localhost:${oldPort}`, allow: /blocked by CORS policy|net::ERR_FAILED/, status: 200 },
      { name: '船上是更舊的版本(沒有 /_status/:404)', shipWeb: `http://localhost:${oldPort}`, allow: /blocked by CORS policy|net::ERR_FAILED/, status: 404 },
    ];
    try {
      for (const c of cases) {
        await test.step(`取不到:${c.name}`, async () => {
          if (c.status) oldStatus = c.status;
          const p2 = await context.newPage();
          const target = `${c.shipWeb}/_status/release.json`;
          const seen: Array<{ text: string; url: string }> = [];
          const other: string[] = [];
          p2.on('pageerror', (e) => other.push(`pageerror: ${e.message}`));
          p2.on('console', (m) => {
            if (m.type() !== 'error') return;
            if ((m.location().url === target || m.text().includes(target)) && c.allow.test(m.text())) seen.push({ text: m.text(), url: m.location().url });
            else other.push(`console.error: ${m.text()}`);
          });
          await p2.setViewportSize({ width: 1366, height: 768 });
          await p2.goto(instructorUrl(env, { scenario: id, shipWeb: c.shipWeb }));
          await waitConnected(p2);
          const st = p2.locator('header brm-release-status');
          await expect.poll(() => seen.length, { message: '瀏覽器記下對船上那個網址的請求失敗' }).toBeGreaterThanOrEqual(1);
          await expect(st.locator('.version')).toHaveText(`軟體更新 ${env.softwareVersion}`);
          await expect(st.locator('.version.onboard')).toHaveCount(0);
          await expect(st.locator('.version')).toHaveAttribute('title', new RegExp(`船上筆電的版本:未取得\\(連上船上的核心後向 ${esc(c.shipWeb)} 取`));
          await expect(st.locator('button')).toHaveCount(0);
          await expect(p2.locator('header').first()).not.toContainText(/未取得|錯誤|失敗|2026\.1\.1/);
          expect(layoutFailures(await p2.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), `取不到船上的狀態時完整教官站 1366×768 的版面問題`).toEqual([]);
          expect(other, '除了「對船上那個網址的請求失敗」以外不應有其他錯誤').toEqual([]);
          // 一次失敗的跨來源請求瀏覽器記 1–2 筆(CORS 被擋時是兩筆);元件在連上後約 4、19、49、109、169 秒重試,這裡只會看到第一次(最多第二次)
          expect(seen.length, `主控台的紀錄:${JSON.stringify(seen)}`).toBeLessThanOrEqual(4);
          await p2.close();
        });
      }
    } finally {
      await new Promise((resolve) => oldShip.close(resolve));
    }
  } finally {
    fs.writeFileSync(env.shipStatusFile, originalShipStatus);
    await ensureRunning(core);
  }
});

test('既有安裝的教官站網址(沒有 shipWeb 參數):由 ?ws= 的主機推得 http://<主機>:8080 向船上取版本;1093×614 展開船上降版的說明時執行控制不被蓋住、點得到,「收合」不必捲動', async ({ env, core }) => {
  // 審查 e2e-no-derived-path:config/instructor-laptop.json 的 openPages 只有 ws 參數(ports.shipWeb 預設 null),實船走的是「由 ws 的主機推導」
  // 這條路,上一個案例每一步都帶明確的 ?shipWeb=。這裡另開一個 Chromium,以 --host-resolver-rules 把假的船上位址 192.168.77.11 對到本機:
  // ws://192.168.77.11:<核心埠> → 核心、http://192.168.77.11:8080 → 「船上」simosa-web;頁面仍由「教官筆電」的 simosa-web(http://127.0.0.1:<埠>)提供。
  // 審查 popover-covers-run-controls:船上降版的說明在 1093×614 高 320 px,蓋住執行控制的「凍結 / 恢復 / 重設 / 結束練習」而點不到。
  const id = 'E13_tug_berthing_mailiao';
  const fakeShip = '192.168.77.11';
  const shipLog = path.join(env.logsDir, 'ship-web.log');
  const shipStatusLog = (): string[] => fs.readFileSync(shipLog, 'utf8').split('\n').filter((l) => l.includes(' /_status/'));
  const originalShipStatus = fs.readFileSync(env.shipStatusFile, 'utf8');
  const use = test.info().project.use;
  const rules = [`MAP ${fakeShip}:${env.wsPort} 127.0.0.1:${env.wsPort}`, `MAP ${fakeShip}:8080 127.0.0.1:${env.shipWebPort}`].join(', ');
  const browser = await chromium.launch({
    ...(use.launchOptions ?? {}),
    ...(use.channel ? { channel: use.channel } : {}),
    headless: use.headless ?? true,
    // --no-proxy-server:環境變數設了代理的機器上,非迴路位址的 ws:// 會被送進代理(對應規則只改連線的位址,不改「要不要走代理」)
    args: [...(use.launchOptions?.args ?? []), '--no-proxy-server', `--host-resolver-rules=${rules}`],
  });
  await ensureRunning(core);
  await ensureScenario(core, id);
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'zh-TW', timezoneId: 'Asia/Taipei', permissions: ['microphone'] });
    const page = await context.newPage();
    const errors = new PageErrors(page);
    const statusRequests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/_status/') || r.method() === 'OPTIONS') statusRequests.push(`${r.method()} ${r.url()}`);
    });
    // 與 start-instructor-laptop 開的網址相同的形式:ws 指向船上的 IP,沒有 shipWeb 參數
    const derivedUrl = (opts: Parameters<typeof instructorUrl>[1] = {}): string => {
      const u = new URL(instructorUrl(env, opts));
      u.searchParams.set('ws', `ws://${fakeShip}:${env.wsPort}`);
      expect(u.searchParams.has('shipWeb')).toBe(false);
      return u.toString();
    };
    const status = page.locator('header brm-release-status');
    const badge = status.locator('button.badge');
    const detail = status.locator('.detail');
    const esc = (v: string): string => v.replace(/\./g, '\\.');

    // 1) 兩台同一版:頁首「船上 <版本>」;請求送往 http://<ws 主機>:8080,簡單請求(沒有 OPTIONS),伺服器看到的 Origin 是教官站頁面的來源
    const logSeen = shipStatusLog().length;
    await page.goto(derivedUrl({ scenario: id }));
    await waitConnected(page);
    const label = status.locator('.version.onboard');
    await expect(label).toHaveText(`船上 ${env.softwareVersion}`);
    await expect(label).toHaveAttribute('title', new RegExp(`船上筆電:http://${esc(fakeShip)}:8080.*本機:提供本頁面的電腦\\(127\\.0\\.0\\.1:${env.webPort},即這台電腦\\)`));
    expect([...statusRequests].sort(), '一次同源、一次送往 http://<ws 主機>:8080,都是 GET(沒有 OPTIONS)').toEqual([`GET ${webBase(env)}/_status/release.json`, `GET http://${fakeShip}:8080/_status/release.json`].sort());
    await expect
      .poll(() => shipStatusLog().slice(logSeen).map((l) => l.replace(/^\S+ /, '')), { message: '「船上」的 simosa-web 收到的請求' })
      .toEqual([`200 GET /_status/release.json HTTP/1.1(跨來源 ${webBase(env)})`]);
    // 簡化模式相同
    await page.goto(derivedUrl({ mode: 'simple' }));
    await waitConnected(page);
    await expect(label).toHaveText(`船上 ${env.softwareVersion}`);
    errors.expectNone();

    // 2) 船上降版、1093×614(1366×768 的筆電以 125% 縮放;頁首下方到執行控制只有 264 px):展開的說明不蓋住執行控制
    const downgrade = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/release-status-downgrade.json'), 'utf8')) as { releaseVersion: string; softwareVersion: string; releaseDowngrade: unknown };
    writeShipStatus(env, { releaseVersion: downgrade.releaseVersion, softwareVersion: downgrade.softwareVersion, releaseDowngrade: downgrade.releaseDowngrade });
    await page.setViewportSize({ width: 1093, height: 614 });
    await page.goto(derivedUrl({ scenario: id }));
    await waitConnected(page);
    await expect(badge).toHaveText('船上 2026.11.1 · 船上降版');
    const run = page.locator('brm-run-control');
    const runKeys = (r: { key: string[] }): string[] => r.key.filter((k) => /執行控制|brm-release-status/.test(k));
    expect(runKeys(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), '收合時執行控制點得到').toEqual([]);
    await badge.click();
    await expect(detail).toBeVisible();
    /** 說明、「收合」鈕、「凍結」鈕的外框:說明的底邊在「凍結」鈕之上;「收合」整個在說明的可見範圍內(不必在說明裡捲動) */
    const boxes = async (): Promise<{ d: { y: number; height: number }; c: { y: number; height: number }; f: { y: number } }> => ({
      d: (await detail.boundingBox())!,
      c: (await detail.locator('button.collapse').boundingBox())!,
      f: (await run.locator('button.freeze').boundingBox())!,
    });
    const check = async (what: string): Promise<void> => {
      const { d, c, f } = await boxes();
      expect(d.y + d.height, `${what}:說明的底邊(${d.y + d.height})在「凍結」鈕的上緣(${f.y})之上`).toBeLessThanOrEqual(f.y);
      expect(c.y >= d.y && c.y + c.height <= d.y + d.height + 0.5, `${what}:「收合」鈕在說明的可見範圍內(說明 ${JSON.stringify(d)}、收合 ${JSON.stringify(c)})`).toBe(true);
      // 不必捲動時,底列(來源與「收合」)不可往上蓋住上一段的最後一行(第三十一輪:貼底的寫法曾把底列往上推 8 px,蓋住最後一行的下半)
      const foot = await detail.evaluate((el) => {
        const last = el.lastElementChild as HTMLElement;
        const prev = last.previousElementSibling as HTMLElement;
        return { scrolls: el.scrollHeight > el.clientHeight + 1, gap: last.getBoundingClientRect().top - prev.getBoundingClientRect().bottom };
      });
      if (!foot.scrolls) expect(foot.gap, `${what}:底列與上一段之間的間隔(px;負值 = 蓋住上一段的最後一行)`).toBeGreaterThanOrEqual(0);
      const open = await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT);
      expect(runKeys(open), `${what}:執行控制(凍結 / 恢復 / 重設 / 結束練習)沒有被說明蓋住`).toEqual([]);
      expect([...open.page, ...open.overflow, ...open.clipped], `${what}:說明不把版面推出視窗`).toEqual([]);
    };
    await check('展開(完整訊息收合)');
    // 把船上的完整訊息也展開:內容變高,說明在自己裡面捲動,仍不蓋住執行控制,「收合」貼在底邊
    await detail.locator('.machine.onboard details.full summary').click();
    await expect(detail.locator('.machine.onboard details.full .message')).toBeVisible();
    await check('展開(完整訊息也展開)');
    expect(await detail.evaluate((el) => el.scrollHeight > el.clientHeight), '完整訊息展開後內容比說明高(在說明裡捲動)').toBe(true);
    // 說明展開著,直接按「凍結」(真實點擊;被蓋住的話 Playwright 會回報被 <brm-release-status> 攔截):核心凍結,說明因為點在外面而收合
    const frozenEvent = core.waitEvent('frozen', 10_000);
    await run.locator('button.freeze').click();
    try {
      await frozenEvent;
      await expect(page.locator('header .alarms .caution', { hasText: '已凍結' })).toBeVisible({ timeout: 3000 });
      await expect(detail).toHaveCount(0);
      const resumedEvent = core.waitEvent('resumed', 10_000);
      await run.locator('button.resume').click();
      await resumedEvent;
    } finally {
      await ensureRunning(core);
    }
    errors.expectNone();
    await context.close();
  } finally {
    fs.writeFileSync(env.shipStatusFile, originalShipStatus);
    await browser.close();
    await ensureRunning(core);
  }
});

test('重播檢視讀超過上限的核心紀錄(當場合成 9,000 筆、約 27 MB;1366×768):讀取中顯示百分比,資訊列寫明降採樣,時間軸 / 逐筆 / 事件跳轉可用,版面判定通過', async ({ page, env }) => {
  // 第三十一輪:重播檢視原本 file.text() 整份讀成字串再整份解析、每筆保留完整狀態(2 小時的核心紀錄 1.35 GB 讀到 +1.2 GB 時分頁當掉)。
  // 現在分段讀取(lib/replay-states.ts);顯示用的狀態最多 7201 筆,超過時每 N 筆取 1 筆並在資訊列寫明,摘要 / 事件 / 航跡仍以全部狀態計算。
  // 合成:E13 夾具(拖船、泊位、時間表事件)的狀態行循環複製成 25 Hz × 9,000 筆(360 s),原本的事件 / summary / footer 行照 tick 的位置放回。
  test.setTimeout(120_000);
  const lines = fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E13_tug_berthing_mailiao-core.jsonl'), 'utf8').split('\n').filter((l) => l.trim());
  const header = lines.find((l) => l.startsWith('{"kind":"header"'))!;
  const states = lines.filter((l) => l.startsWith('{"kind":"state"')).map((l) => JSON.parse(l) as { kind: string; state: { t: number; tick: number; rudder: number; pos: { x: number; y: number } } });
  const events = lines.filter((l) => l.startsWith('{"kind":"event"')).map((l) => ({ line: l, tick: (JSON.parse(l) as { tick: number }).tick }));
  const tail = lines.filter((l) => l.startsWith('{"kind":"summary"') || l.startsWith('{"kind":"footer"'));
  expect(states.length).toBeGreaterThan(0);
  expect(events.length).toBeGreaterThan(3);
  const COUNT = 9000;
  const record = path.join(OUT, 'tmp', 'replay-over-limit.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true });
  const fd = fs.openSync(record, 'w');
  let bytes = fs.writeSync(fd, `${header}\n`);
  let nextEvent = 0;
  let hardOver = 0;
  for (let k = 1; k <= COUNT; ) {
    const batch: string[] = [];
    for (let i = 0; i < 500 && k <= COUNT; i++, k++) {
      const tick = 2 * k;
      // 核心在同一個 tick 先寫事件行、再寫狀態行
      while (nextEvent < events.length && events[nextEvent]!.tick <= tick) batch.push(events[nextEvent++]!.line);
      const s = states[k % states.length]!;
      s.state.tick = tick;
      s.state.t = 0.04 * k;
      s.state.pos.x = 3 * 0.04 * k;
      s.state.pos.y = k % 2 ? 6 : 0;
      // 奇數筆滿舵(每 2 筆取 1 筆留下的是奇數筆之外的那些:序號 0 = k 1 …;摘要要算全部)
      s.state.rudder = k % 2 === 0 ? 35 : 0;
      if (k % 2 === 0) hardOver++;
      batch.push(JSON.stringify(s));
    }
    bytes += fs.writeSync(fd, `${batch.join('\n')}\n`);
  }
  bytes += fs.writeSync(fd, `${tail.join('\n')}\n`);
  fs.closeSync(fd);
  expect(nextEvent, '夾具的事件都在合成的時間範圍內').toBe(events.length);
  expect(bytes).toBeGreaterThan(8 * 1024 * 1024);

  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  // 重播檢視自己的工具列(航跡圖裡也有一個 .toolbar,排在後面)
  const toolbar = view.locator('.toolbar').first();
  // 先載入一份小紀錄:讀大檔的期間原本的紀錄還在、頁面可以操作
  await view.locator('input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E14_unberthing_no_tug-core.jsonl'));
  await expect(view.locator('.toolbar .info').last()).toContainText('E14_unberthing_no_tug');
  // 頁面內:記下工具列出現過的讀取進度與當時資訊列顯示的紀錄(MutationObserver),以及各畫格(requestAnimationFrame)看到的進度 ——
  // 畫格看得到小於 100% 的進度,表示讀取中有讓出主執行緒、畫面有在更新(不是整段停住到讀完)
  await page.evaluate(() => {
    const w = window as unknown as { __progress: string[]; __during: string[]; __frames: string[]; __stop: () => void };
    w.__progress = [];
    w.__during = [];
    w.__frames = [];
    const root = document.querySelector('brm-instructor-app')!.shadowRoot!.querySelector('brm-replay-view')!.shadowRoot!;
    const loadingText = (): string => root.querySelector('.toolbar .loading')?.textContent ?? '';
    new MutationObserver(() => {
      const t = loadingText();
      if (t && w.__progress[w.__progress.length - 1] !== t) {
        w.__progress.push(t);
        w.__during.push(root.querySelector('.toolbar')?.textContent ?? '');
      }
    }).observe(root, { subtree: true, childList: true, characterData: true });
    let raf = 0;
    const frame = (): void => {
      const t = loadingText();
      if (t && w.__frames[w.__frames.length - 1] !== t) w.__frames.push(t);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    w.__stop = () => cancelAnimationFrame(raf);
  });
  await view.locator('input.file-input').setInputFiles(record);
  const decimated = view.locator('.toolbar .decimated');
  await expect(decimated).toHaveText('狀態筆數超過 7,201:畫面每 2 筆取 1 筆(約每 0.08 秒一筆,⏮ ⏭ 逐筆同此間隔);摘要、事件、航跡仍以全部 9,000 筆計算', { timeout: 60_000 });
  await expect(toolbar).toContainText('replay-over-limit.jsonl · SimCore JSON Lines · E13_tug_berthing_mailiao');
  await expect(toolbar).toContainText('9000 筆狀態 · ');
  await expect(view.locator('.toolbar .loading')).toHaveCount(0);
  await expect(view.locator('.toolbar .error')).toHaveCount(0);
  const seen = await page.evaluate(() => {
    const w = window as unknown as { __progress: string[]; __during: string[]; __frames: string[]; __stop: () => void };
    w.__stop();
    return { progress: w.__progress, during: w.__during, frames: w.__frames };
  });
  const total = (bytes / 1048576).toFixed(bytes < 10 * 1048576 ? 1 : 0);
  const percents = seen.progress.map((t) => new RegExp(`^讀取 replay-over-limit\\.jsonl… (\\d+)%\\(共 ${total} MB\\)$`).exec(t)).filter((m): m is RegExpExecArray => m !== null).map((m) => Number(m[1]));
  expect(percents.length, `讀取中出現過的進度文字:${seen.progress.join(' | ')}`).toBeGreaterThanOrEqual(2);
  expect([...percents].sort((a, b) => a - b), '進度遞增').toEqual(percents);
  expect(percents.filter((p) => p < 100).length, '工具列出現過小於 100% 的進度').toBeGreaterThanOrEqual(1);
  const framePercents = seen.frames.map((t) => /… (\d+)%/.exec(t)).filter((m): m is RegExpExecArray => m !== null).map((m) => Number(m[1]));
  expect(framePercents.filter((p) => p < 100).length, `畫格看到的進度(讀取中有讓出主執行緒):${seen.frames.join(' | ')}`).toBeGreaterThanOrEqual(1);
  expect(seen.during.every((t) => t.includes('E14_unberthing_no_tug')), '讀取中原本載入的紀錄還在').toBe(true);

  // 時間軸:範圍是全部狀態的第一筆到最後一筆;拖到中間
  const time = view.locator('.timeline .t');
  await expect(time).toHaveText('00:00 / 06:00');
  const slider = view.locator('.timeline input.slider');
  await slider.fill('180');
  await expect(time).toHaveText('03:00 / 06:00');
  // 逐筆:鈕的說明寫了間隔;一次走一筆留下的狀態(0.08 秒)。由整數秒的時刻起逐筆 3 次、退 1 次
  const next = view.locator('.timeline .btn-row button[title="下一筆(約 0.08 秒)"]');
  const prev = view.locator('.timeline .btn-row button[title="上一筆(約 0.08 秒)"]');
  await expect(next).toHaveCount(1);
  await expect(prev).toHaveCount(1);
  const now = () => view.evaluate((el) => (el as unknown as { time: number }).time);
  const shownTick = () => view.evaluate((el) => (el.shadowRoot!.querySelector('brm-conning-bar') as unknown as { state: { tick: number } }).state.tick);
  // 留下的是序號 0、2、4 …(k = 1、3、5 …,t = 0.04、0.12、0.20 …)與最後一筆;t = 180 落在 k = 4500(沒留下),顯示的是 k = 4499
  expect(await shownTick()).toBe(2 * 4499);
  await next.click();
  expect(await now()).toBeCloseTo(0.04 * 4501, 6);
  expect(await shownTick()).toBe(2 * 4501);
  await next.click();
  await next.click();
  expect(await now()).toBeCloseTo(0.04 * 4505, 6);
  await prev.click();
  expect(await now()).toBeCloseTo(0.04 * 4503, 6);
  expect(await shownTick()).toBe(2 * 4503);
  // 時間軸的方向鍵(審查後修正 MEM-4):降採樣時走逐筆,每按一次換一筆留下的狀態。原本滑桿一格 0.04 秒、留下的狀態相隔 0.08 秒,
  // 第一次按下去(180.12 → 180.16,k = 4504 沒留下)畫面不變;2 小時的紀錄要按 32 次才換一筆
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  expect(await shownTick()).toBe(2 * 4505);
  await page.keyboard.press('ArrowRight');
  expect(await shownTick()).toBe(2 * 4507);
  expect(await now()).toBeCloseTo(0.04 * 4507, 6);
  await page.keyboard.press('ArrowLeft');
  expect(await shownTick()).toBe(2 * 4505);
  await expect(time).toHaveText('03:00 / 06:00');
  // 滑桿的位置跟著時刻;PageDown 等其他按鍵照舊由瀏覽器處理(往回一大步)
  expect(Number(await slider.inputValue())).toBeCloseTo(0.04 * 4505, 2);
  await page.keyboard.press('PageDown');
  expect(await now()).toBeLessThan(0.04 * 4505 - 1);
  // 事件跳轉:點事件串流的列跳到事件的時刻(不是留下的狀態的時刻);時間軸上的事件標記也點得到
  const stream = view.locator('brm-event-stream');
  const row = stream.locator('.list .item').last();
  await row.scrollIntoViewIfNeeded();
  const rowTime = (await row.locator('.time').innerText()).trim();
  await row.click();
  await expect(time).toHaveText(`${rowTime} / 06:00`);
  expect(await now()).toBeLessThan(60);
  const marks = view.locator('.marks .mark:not(.phase)');
  expect(await marks.count()).toBeGreaterThan(3);
  await slider.fill('300');
  await expect(time).toHaveText('05:00 / 06:00');
  await marks.last().click({ position: { x: 1, y: 6 }, force: true });
  await expect(time).not.toHaveText('05:00 / 06:00');
  // 最後一筆一律保留:拖到底顯示 k = 9000
  await slider.fill('360');
  await expect(time).toHaveText('06:00 / 06:00');
  expect(await shownTick()).toBe(2 * COUNT);
  // 講評摘要與航跡以全部狀態計算:狀態 9,000 筆、滿舵次數 = 全部狀態中的次數(留下來的狀態都不是滿舵的那些);航跡每 1 秒一點
  const derived = await view.evaluate((el) => {
    const root = el.shadowRoot!;
    const summary = (root.querySelector('brm-debrief-summary') as unknown as { summary: { samples: number; hardOverCount: number } }).summary;
    const data = (el as unknown as { data: { states: Array<{ rudder: number }>; track: unknown[]; stateStats: { total: number; shown: number; stride: number } } }).data;
    return { samples: summary.samples, hardOver: summary.hardOverCount, track: data.track.length, stats: data.stateStats, shownHardOver: data.states.filter((s) => Math.abs(s.rudder) >= 34.5).length };
  });
  expect(derived.stats).toMatchObject({ total: COUNT, shown: 4501, stride: 2 });
  expect(derived.samples).toBe(COUNT);
  expect(derived.hardOver).toBe(hardOver);
  expect(derived.shownHardOver, '留下來顯示的狀態中滿舵的只有另外保留的最後一筆').toBe(1);
  expect(derived.track).toBeGreaterThanOrEqual(355);
  // 版面:資訊列多了降採樣的說明(折成多行)後,時間軸、播放 / 逐筆鈕、事件串流篩選鈕仍不必捲動就點得到
  const report = await page.evaluate(probeLayout, REPLAY_LAYOUT);
  expect(layoutFailures(report), '重播檢視 1366×768(超過上限的紀錄,資訊列有降採樣說明)的版面問題').toEqual([]);
  const box = (await decimated.boundingBox())!;
  expect(box.width, '降採樣的說明沒有被壓成一字一行').toBeGreaterThan(200);
  // 其他視窗(1366×768 在 125 % 縮放的 1093×614、1920×1080):說明多佔一行後版面判定仍通過
  for (const [width, height] of [[1093, 614], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await expect(decimated).toBeVisible();
    expect(layoutFailures(await page.evaluate(probeLayout, REPLAY_LAYOUT)), `重播檢視 ${width}×${height}(超過上限的紀錄)的版面問題`).toEqual([]);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  // 播放照常
  const play = view.locator('.timeline button.play');
  await slider.fill('10');
  await play.click();
  await expect(play).toHaveText('暫停');
  await expect.poll(now).toBeGreaterThan(10.2);
  await play.click();
  await expect(play).toHaveText('播放');
  errors.expectNone();
  fs.rmSync(record, { force: true });
});

test('完整教官站的「重播檢視」分頁讀同一種紀錄(1366×768):與 ?mode=replay 相同的資訊列與時間軸;切回即時再切回來,紀錄與時刻還在', async ({ page, env, core }) => {
  // 重播檢視在完整教官站是常駐的元件(以 hidden 切換):檔案選擇走同一條分段讀取的路。核心照常連線。
  test.setTimeout(120_000);
  await ensureRunning(core);
  const lines = fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E01-core.jsonl'), 'utf8').split('\n').filter((l) => l.trim());
  const header = lines.find((l) => l.startsWith('{"kind":"header"'))!;
  const states = lines.filter((l) => l.startsWith('{"kind":"state"')).map((l) => JSON.parse(l) as { kind: string; state: { t: number; tick: number } });
  const record = path.join(OUT, 'tmp', 'replay-over-limit-full.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true });
  const out: string[] = [header];
  for (let k = 0; k < 7300; k++) {
    const s = states[k % states.length]!;
    s.state.tick = 2 * k;
    s.state.t = 0.04 * k;
    out.push(JSON.stringify(s));
  }
  fs.writeFileSync(record, `${out.join('\n')}\n`);
  const errors = new PageErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  await page.locator('button.view-replay').click();
  const view = page.locator('brm-replay-view');
  const toolbar = view.locator('.toolbar').first();
  await view.locator('input.file-input').setInputFiles(record);
  await expect(view.locator('.toolbar .decimated')).toHaveText('狀態筆數超過 7,201:畫面每 2 筆取 1 筆(約每 0.08 秒一筆,⏮ ⏭ 逐筆同此間隔);摘要、事件、航跡仍以全部 7,300 筆計算', { timeout: 60_000 });
  await expect(toolbar).toContainText('7300 筆狀態 · ');
  const time = view.locator('.timeline .t');
  await expect(time).toHaveText('00:00 / 04:51');
  await view.locator('.timeline input.slider').fill('120');
  await expect(time).toHaveText('02:00 / 04:51');
  const report = await page.evaluate(probeLayout, REPLAY_LAYOUT);
  expect(layoutFailures(report), '完整教官站的重播檢視分頁 1366×768(超過上限的紀錄)的版面問題').toEqual([]);
  // 切回即時、再切回重播:載入的紀錄與時間軸位置不變
  await page.locator('.seg[aria-label="檢視"] button', { hasText: '即時' }).click();
  await expect(view).toBeHidden();
  await page.locator('button.view-replay').click();
  await expect(view).toBeVisible();
  await expect(time).toHaveText('02:00 / 04:51');
  await expect(toolbar).toContainText('7300 筆狀態 · ');

  // 審查後修正(DATA-1 / MEM-1):超不超過上限看練習最終的歷史。同樣的 7,300 筆之後倒帶回 tick 2000(第 1,001 筆)再跑 2,000 筆:
  // 最終 3,001 筆 < 7,201 → 每一筆都在、沒有降採樣的說明、逐筆一次 0.04 秒(原本沿用倒帶前的間隔:1,501 筆、每 2 筆取 1 筆)
  const rewound = path.join(OUT, 'tmp', 'replay-rewound-under-limit.jsonl');
  const more: string[] = [...out, JSON.stringify({ kind: 'input', tick: 2 * 7299, command: { type: 'restore', args: { tick: 2000 } } })];
  for (let k = 1001; k <= 3000; k++) {
    const s = states[k % states.length]!;
    s.state.tick = 2 * k;
    s.state.t = 0.04 * k;
    more.push(JSON.stringify(s));
  }
  fs.writeFileSync(rewound, `${more.join('\n')}\n`);
  await view.locator('input.file-input').setInputFiles(rewound);
  await expect(toolbar).toContainText('replay-rewound-under-limit.jsonl · SimCore JSON Lines', { timeout: 60_000 });
  await expect(toolbar).toContainText('3001 筆狀態 · 1 筆輸入');
  await expect(view.locator('.toolbar .decimated')).toHaveCount(0);
  await expect(time).toHaveText('00:00 / 02:00');
  const rewindMark = view.locator('.marks .mark.rewind');
  await expect(rewindMark).toHaveCount(1);
  expect(await rewindMark.getAttribute('title')).toContain('丟棄 6299 筆狀態');
  const stats = await view.evaluate((el) => (el as unknown as { data: { states: unknown[]; stateStats: { total: number; shown: number; stride: number } } }).data.stateStats);
  expect(stats).toMatchObject({ total: 3001, shown: 3001, stride: 1 });
  const nextPlain = view.locator('.timeline .btn-row button[title="下一筆"]');
  await expect(nextPlain).toHaveCount(1);
  await nextPlain.click();
  await nextPlain.click();
  expect(await view.evaluate((el) => (el as unknown as { time: number }).time)).toBeCloseTo(0.08, 6);
  expect(await view.evaluate((el) => (el.shadowRoot!.querySelector('brm-conning-bar') as unknown as { state: { tick: number } }).state.tick)).toBe(4);
  errors.expectNone();
  fs.rmSync(record, { force: true });
  fs.rmSync(rewound, { force: true });
});

test('重播檢視開啟核心仍在寫入的紀錄:拖進來的(每 20 ms 被附加)一次就載入;一般的檔案輸入選取後被改動是中文說明、原本的紀錄不動,重新選取就載入', async ({ page, env }) => {
  // 實測 Chromium:瀏覽器在取得檔案的當下記下修改時間,開啟時不同就讀不到(Blob.stream() 第一次 read() 就是「TypeError: network error」),
  // 同一個 File 再讀幾次都一樣。拖放(與「紀錄檔」在支援的瀏覽器開的 showOpenFilePicker)拿到的是檔案 handle,重播檢視讀取失敗時重新取得檔案、
  // 從頭重讀;一般的檔案輸入(setInputFiles)做不到,修正前畫面上是那句英文,每 20 ms 附加時約 2–8% 的機率遇到。
  const dir = path.join(OUT, 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  const src = fs.readFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E05-core.jsonl'), 'utf8').split('\n').filter((l) => l.trim());
  const body = src.filter((l) => !l.startsWith('{"kind":"summary"') && !l.startsWith('{"kind":"footer"'));
  const baseStates = body.filter((l) => l.startsWith('{"kind":"state"')).length;
  const lastState = JSON.parse(body.filter((l) => l.startsWith('{"kind":"state"')).at(-1)!) as { state: { t: number; tick: number } };
  const live = path.join(dir, 'replay-live-record.jsonl');
  fs.writeFileSync(live, `${body.join('\n')}\n`);
  let k = 0;
  const nextLine = (): string => {
    k++;
    const s = structuredClone(lastState);
    s.state.tick += 2 * k;
    s.state.t += 0.04 * k;
    return `${JSON.stringify(s)}\n`;
  };
  const errors = new PageErrors(page);
  await page.goto(instructorUrl(env, { mode: 'replay' }));
  const view = page.locator('brm-replay-view');
  const toolbar = view.locator('.toolbar').first();
  const input = view.locator('input.file-input');
  const stats = () => view.evaluate((el) => (el as unknown as { data: { stateStats: { total: number } } | null }).data?.stateStats.total ?? null);

  // 審查後修正:瀏覽器在 getFile() 的當下記下修改時間、開啟時核對;工具列的字每改一次,接下來主執行緒要忙 5–25 ms,落在兩者之間時要重讀的比例
  // 是 4–6 倍(實測)。所以取得檔案的當下工具列不可以已經為這次載入改過字 —— 這裡記下每一次 getFile() 當下的讀取說明。
  await view.evaluate((el) => {
    const seen: string[] = [];
    (window as unknown as { textAtGetFile: string[] }).textAtGetFile = seen;
    const getFile = FileSystemFileHandle.prototype.getFile;
    FileSystemFileHandle.prototype.getFile = function (this: FileSystemFileHandle) {
      seen.push((el as unknown as { loadingText: string }).loadingText);
      return getFile.call(this);
    };
  });

  // (1) 拖進來,檔案每 20 ms 被附加一行:一次就載入,沒有錯誤訊息;連做幾次(練習進行中重讀同一份紀錄),每次讀到的都不比上一次少
  const timer = setInterval(() => fs.appendFileSync(live, nextLine()), 20);
  try {
    let previous = baseStates - 1;
    for (let round = 0; round < 5; round++) {
      await view.evaluate((el) => ((el as unknown as { loadedMark: unknown }).loadedMark = (el as unknown as { data: unknown }).data));
      await dropFiles(page, view, [live]);
      await expect.poll(() => view.evaluate((el) => (el as unknown as { data: unknown; loadedMark: unknown }).data !== (el as unknown as { loadedMark: unknown }).loadedMark), { timeout: 15_000 }).toBe(true);
      await expect(view.locator('.toolbar .error')).toHaveCount(0);
      await expect(toolbar).toContainText('replay-live-record.jsonl · SimCore JSON Lines · E05');
      const total = (await stats())!;
      expect(total, `第 ${round + 1} 次讀到的狀態筆數`).toBeGreaterThan(previous);
      previous = total;
    }
  } finally {
    clearInterval(timer);
  }
  await expect(view.locator('input.slider')).toBeVisible();
  const loaded = (await stats())!;
  // 五次載入各至少取得一次檔案(讀取失敗而重讀的那幾次更多);每一次取得的當下工具列都沒有讀取說明
  const textAtGetFile = await page.evaluate(() => (window as unknown as { textAtGetFile: string[] }).textAtGetFile);
  expect(textAtGetFile.length).toBeGreaterThanOrEqual(5);
  expect(textAtGetFile.filter((t) => t !== ''), '取得檔案的當下工具列已經寫了讀取說明').toEqual([]);
  // 檔案輸入旁邊由瀏覽器畫的檔名跟著拖進來的紀錄(不是「未選擇任何檔案」)
  expect(await input.evaluate((el) => (el as HTMLInputElement).files?.[0]?.name ?? null)).toBe('replay-live-record.jsonl');

  // (2) 一般的檔案輸入,選取之後檔案被改動(不靠時機):中文說明,原本載入的紀錄不動
  await selectThenModify(input, live, nextLine());
  await expect(view.locator('.toolbar .error')).toHaveText('無法讀取「replay-live-record.jsonl」:檔案在選取後被改動或無法讀取(核心仍在寫入這份紀錄時請重新選取一次,或待練習結束後再開啟)', { timeout: 15_000 });
  await expect(view.locator('.toolbar .error')).not.toContainText(/network error|TypeError/);
  expect(await stats()).toBe(loaded);
  await expect(view.locator('input.slider')).toBeVisible();
  // 照說明重新選取一次(檔案這時沒有在變動):載入,錯誤清掉,讀到剛才附加的那一行
  const onDisk = fs.readFileSync(live, 'utf8').split('\n').filter((l) => l.startsWith('{"kind":"state"')).length;
  await input.setInputFiles([]);
  await input.setInputFiles(live);
  await expect.poll(stats, { timeout: 15_000 }).toBe(onDisk);
  await expect(view.locator('.toolbar .error')).toHaveCount(0);
  expect(onDisk).toBeGreaterThan(loaded);
  errors.expectNone();
  fs.rmSync(live, { force: true });
});

test('檔案拖到不接受檔案的地方(完整教官站的頁首與「即時」分頁、操船台):頁面擋下來、不被換成那個檔案;拖進重播檢視照常載入', async ({ page, env, core }) => {
  // 瀏覽器的預設行為:沒有人在 dragover 取消預設動作的地方,把檔案放下去 = 在這個分頁開啟那個檔案(練習進行中畫面整個被換掉)。
  // 重播檢視現在接受把紀錄檔拖進來,拖錯地方的機會比以前多,所以各頁的進入點都裝了防護(src/Instruments.Web/src/lib/file-drop-guard.ts):
  // 沒有人接受的檔案拖曳 → 取消預設動作、dropEffect 是 none。CDP 送的拖放事件不會觸發「在分頁開啟檔案」(那要真實的滑鼠拖放,實機確認),
  // 這裡驗的是建置後的頁面確實裝了防護、而且不妨礙接受檔案的元件。
  await ensureRunning(core);
  const dir = path.join(OUT, 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  const record = path.join(dir, 'stray-drop.jsonl');
  fs.copyFileSync(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E05-core.jsonl'), record);
  const errors = new PageErrors(page);
  type Seen = Array<{ type: string; prevented: boolean; effect: string }>;
  // 這個監聽比防護晚註冊在同一個 window 上,所以看到的是防護處理之後的結果
  const watch = () =>
    page.evaluate(() => {
      const seen: Array<{ type: string; prevented: boolean; effect: string }> = [];
      (window as unknown as { strayDrag: typeof seen }).strayDrag = seen;
      for (const type of ['dragover', 'drop']) window.addEventListener(type, (ev) => seen.push({ type, prevented: ev.defaultPrevented, effect: (ev as DragEvent).dataTransfer?.dropEffect ?? '' }));
    });
  const take = () =>
    page.evaluate(() => {
      const w = window as unknown as { strayDrag: Seen };
      const out = w.strayDrag.slice();
      w.strayDrag.length = 0;
      return out;
    });
  const expectBlocked = async (where: string): Promise<void> => {
    const seen = await take();
    expect(seen.filter((s) => s.type === 'dragover').length, `${where}:頁面收到 dragover`).toBeGreaterThan(0);
    expect(seen.filter((s) => !s.prevented), `${where}:沒有被擋下的事件`).toEqual([]);
    expect(seen.filter((s) => s.type === 'dragover' && s.effect !== 'none'), `${where}:dropEffect 應為 none`).toEqual([]);
  };

  // 完整教官站:頁首、「即時」分頁的中央
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const url = page.url();
  await watch();
  await dropFiles(page, page.locator('brm-instructor-app header'), [record]);
  await expectBlocked('教官站頁首');
  await dropFiles(page, page.locator('brm-instructor-app'), [record]);
  await expectBlocked('教官站「即時」分頁');
  expect(page.url()).toBe(url);
  await expect(page.locator('brm-instructor-app header')).toBeVisible();
  await waitConnected(page);

  // 「重播檢視」分頁:拖進去照常載入(防護不動接受檔案的元件:dropEffect 是 copy)
  await page.locator('button.view-replay').click();
  const view = page.locator('brm-replay-view');
  await dropFiles(page, view, [record]);
  await expect(view.locator('.toolbar').first()).toContainText('stray-drop.jsonl · SimCore JSON Lines · E05', { timeout: 15_000 });
  const accepted = await take();
  expect(accepted.filter((s) => !s.prevented)).toEqual([]);
  expect(accepted.filter((s) => s.type === 'dragover' && s.effect !== 'copy')).toEqual([]);
  expect(accepted.some((s) => s.type === 'drop')).toBe(true);

  // 操船台(駕駛台筆電的主畫面)
  await page.goto(bridgeUrl(env));
  await waitConnected(page);
  const bridge = page.url();
  await watch();
  await dropFiles(page, page.locator('brm-app'), [record]);
  await expectBlocked('操船台');
  expect(page.url()).toBe(bridge);
  await expect(page.locator('brm-heading .hdg .value')).toHaveText(/^\d{3}$/);
  errors.expectNone();
  fs.rmSync(record, { force: true });
});

test('航跡圖的走廊(E15,半寬引用 navigation.xtd.pilotage_m = 450 m):完整教官站即時與重播檢視(標頭情境仍是參數引用的紀錄)在 1280×720 與 1366×768 畫出走廊,版面判定通過', async ({ page, env, core }) => {
  // 第三十五輪(docs/design/ecdis-lite.md 第 9 節):修改前網頁不解析 ${params:…},教官站航跡圖與教官站存的紀錄重播都沒有走廊。
  // 重播用 E15 核心紀錄夾具合成:header.scenario.route.xtdLimit_m 改回參數引用字串、拿掉 header.parameterSet
  // (教官站自己存的紀錄就是這個樣子;核心紀錄的標頭已代換成數值,修改前就畫得出來)。
  const errors = new PageErrors(page);
  const E15 = 'E15_distraction_workload_kaohsiung';
  const lines = fs.readFileSync(path.join(ROOT, `src/Instruments.Web/tests/fixtures/record-${E15}-core.jsonl`), 'utf8').split('\n').filter((l) => l.trim());
  const header = JSON.parse(lines[0]!) as { kind: string; scenario: { route: { xtdLimit_m: unknown } }; parameterSet?: unknown };
  expect(header.kind).toBe('header');
  expect(header.scenario.route.xtdLimit_m, '核心紀錄的標頭已代換成數值').toBe(450);
  header.scenario.route.xtdLimit_m = '${params:navigation.xtd.pilotage_m}';
  delete header.parameterSet;
  const record = path.join(OUT, 'tmp', 'replay-param-corridor.jsonl');
  fs.mkdirSync(path.dirname(record), { recursive: true });
  fs.writeFileSync(record, `${[JSON.stringify(header), ...lines.slice(1)].join('\n')}\n`);

  await ensureScenario(core, E15);
  await ensureRunning(core);
  const WANT = [450, 450, 450, 450];
  for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }]) {
    await test.step(`${size.width}×${size.height} 完整教官站即時`, async () => {
      await page.setViewportSize(size);
      // 教官站的航跡圖疊圖跟「教官站這一頁選定 / 載入的情境」(核心已在跑的情境不會自動帶入):以 ?scenario= 預選,與先前在這一頁載入相同
      await page.goto(instructorUrl(env, { scenario: E15 }));
      await waitConnected(page);
      const plot = page.locator('brm-track-plot.plot');
      await expect.poll(async () => (await trackPlotCorridor(plot)).limits, { timeout: 10_000, message: '航跡圖 overlay 各航點的走廊半寬' }).toEqual(WANT);
      const c = await trackPlotCorridor(plot);
      expect(c.diffPx, `航跡圖有走廊與沒有走廊的像素差(畫布 ${c.totalPx} px)`).toBeGreaterThan(200);
      await expect(page.locator('header .param-warning'), '核心與網頁內建的參數集版次相同:沒有「參數集不一致」').toHaveCount(0);
      expect(layoutFailures(await page.evaluate(probeLayout, INSTRUCTOR_LAYOUT)), `完整教官站 ${size.width}×${size.height}(E15)的版面問題`).toEqual([]);
    });
    await test.step(`${size.width}×${size.height} 重播檢視`, async () => {
      await page.setViewportSize(size);
      await page.goto(instructorUrl(env, { mode: 'replay' }));
      const view = page.locator('brm-replay-view');
      await view.locator('input.file-input').setInputFiles(record);
      await expect(view.locator('input.slider')).toBeVisible({ timeout: 15_000 });
      const plot = view.locator('brm-track-plot');
      await expect.poll(async () => (await trackPlotCorridor(plot)).limits, { timeout: 10_000, message: '重播航跡圖 overlay 各航點的走廊半寬' }).toEqual(WANT);
      const c = await trackPlotCorridor(plot);
      expect(c.diffPx, `重播航跡圖有走廊與沒有走廊的像素差(畫布 ${c.totalPx} px)`).toBeGreaterThan(200);
      expect(layoutFailures(await page.evaluate(probeLayout, REPLAY_LAYOUT)), `重播檢視 ${size.width}×${size.height}(E15)的版面問題`).toEqual([]);
    });
  }
  fs.rmSync(record, { force: true });
  errors.expectNone();
});

// ---------------------------------------------------------------------------------------------------------------------------------
// 第三十六輪:教官站三項正確性

type RecordFacts = { rewinds: number; timeReset: number; ops: number; opKinds: string[]; states: number; firstT: number | null; events: number; duration: number | null; started: string | null; loadPending: boolean; active: string | null; history: number; rejected: string | null; tick: number };

/** 頁面上教官站的紀錄(與「下載紀錄 JSON」/「講評報告」交接的內容同一份 sessionRecord())與狀態 */
function recordFacts(page: import('@playwright/test').Page): Promise<RecordFacts> {
  return page.evaluate(() => {
    type Rec = { rewinds?: unknown[]; operations: Array<{ kind: string }>; states: Array<{ t: number }>; events?: unknown[]; summary: { duration_s?: number } | null };
    const app = document.querySelector('brm-instructor-app') as unknown as { sessionRecord(): Rec; loadPending: boolean; activeScenario: { id: string } | null; history: { length: number }; scenarioRejection: { scenarioId: string } | null; exerciseStartedUtc: string | null; shipState: { tick: number } };
    const r = app.sessionRecord();
    return {
      rewinds: (r.rewinds ?? []).length,
      timeReset: r.operations.filter((o) => o.kind === 'timeReset').length,
      ops: r.operations.length,
      opKinds: r.operations.map((o) => o.kind),
      states: r.states.length,
      firstT: r.states[0]?.t ?? null,
      events: (r.events ?? []).length,
      duration: r.summary?.duration_s ?? null,
      started: app.exerciseStartedUtc,
      loadPending: app.loadPending,
      active: app.activeScenario?.id ?? null,
      history: app.history.length,
      rejected: app.scenarioRejection?.scenarioId ?? null,
      tick: app.shipState.tick,
    };
  });
}

/**
 * 把頁面送給核心的 loadScenario 延後 ctl.delayMs 才轉出(模擬核心忙或網路延遲:核心換好之前的原練習狀態一定先到頁面),ctl.mutate 可在路上改寫指令。
 * 回傳每一次載入指令延後期間轉給頁面的狀態幀數(證明「原練習的狀態先到」這個到達順序真的發生了)。
 */
async function delayLoadScenario(page: import('@playwright/test').Page, env: E2eEnv, ctl: { delayMs: number; mutate?: (cmd: { args?: Record<string, unknown> }) => void }): Promise<number[]> {
  const port = new URL(stateWsUrl(env)).port;
  const counts: number[] = [];
  let active: number | null = null;
  await page.routeWebSocket(
    (url) => url.port === port,
    (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => {
        let cmd: { type?: string; args?: Record<string, unknown> } | null = null;
        try {
          cmd = JSON.parse(String(msg)) as { type?: string; args?: Record<string, unknown> };
        } catch {
          cmd = null;
        }
        if (cmd?.type !== 'loadScenario') {
          server.send(msg);
          return;
        }
        ctl.mutate?.(cmd);
        const i = counts.push(0) - 1;
        active = i;
        const out = JSON.stringify(cmd);
        setTimeout(() => {
          server.send(out);
          if (active === i) active = null;
        }, ctl.delayMs);
      });
      server.onMessage((m) => {
        if (active !== null && typeof m === 'string' && m.includes('"heading"')) counts[active]!++;
        ws.send(m);
      });
    },
  );
  return counts;
}

test('完整教官站跑幾秒後再載入同一個情境(E07;載入指令延後 300 ms,原練習的狀態先到):匯出紀錄的倒帶 0、操作紀錄沒有「時間倒退」、抽樣與講評從新練習開始', async ({ page, env, core }) => {
  // 第三十六輪 R1:修改前,同 id 時「狀態帶目標 id」在核心換好之前就成立(原練習的狀態也帶這個 id)→ 先清了本地資料,核心真正換好時
  // tick 倒退又被當成倒帶:紀錄多一筆倒帶、操作紀錄多一筆「時間倒退」、講評累計從原練習的尾巴算起。ensureScenario 對同 id 直接返回,所以由頁面自己送載入。
  const errors = new PageErrors(page);
  const id = 'E07_steering_failure';
  await ensureScenario(core, id);
  await ensureRunning(core);
  const delayed = await delayLoadScenario(page, env, { delayMs: 300 });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { vhf: false }));
  await waitConnected(page);
  const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
  await item.scrollIntoViewIfNeeded();
  await item.click();
  const load = scenarioLoadButton(page);
  await expect(load).toHaveText(`載入 ${id}`);
  try {
    // 原練習:跑 4 秒、中間下一次舵令(學員操作)
    const t0 = (await core.nextState()).t;
    core.send({ type: 'rudder', value: 15 });
    await core.waitState((s) => s.t > t0 + 4, 15_000, '原練習跑 4 秒');
    const before = await recordFacts(page);
    expect(before.ops, '原練習有學員操作').toBeGreaterThan(0);
    const last = core.last!;
    await load.click();
    const fresh = await core.waitState((s) => s.scenario?.id === id && s.tick < last.tick, 15_000, '重載後(tick 倒退)的狀態幀');
    await core.waitState((s) => s.tick < last.tick && s.t >= fresh.t + 3, 15_000, '新練習跑 3 秒');
    await expect(load).toHaveText(`載入 ${id}`, { timeout: 5_000 });
    expect(delayed[0], '載入指令延後期間頁面先收到原練習的狀態幀').toBeGreaterThan(0);
    const after = await recordFacts(page);
    expect(after, `重載前:${JSON.stringify(before)}`).toMatchObject({ rewinds: 0, timeReset: 0, loadPending: false, active: id });
    expect(after.firstT!, '抽樣第一筆是新練習的開頭').toBeLessThan(0.5);
    expect(after.duration!, '講評累計從新練習開始(秒)').toBeGreaterThanOrEqual(2.5);
    expect(after.duration!).toBeLessThan(core.last!.t + 0.5);
    errors.expectNone();
  } finally {
    core.send({ type: 'rudder', value: 0 });
  }
});

test('情境編輯器以同 id 載入被核心拒絕的草稿(載入指令延後 300 ms、在路上把船改成不存在的 NOPE):原練習的航跡、事件、抽樣與操作都還在,核心照舊跑原練習', async ({ page, env, core }) => {
  // 第三十六輪 R1-3:修改前,延後期間先到的原練習狀態(同 id)就讓載入判定成功、清掉本地資料,之後的拒絕已沒有東西可還原。
  // 草稿在編輯器內的驗證都通過(核心才看得出船不存在),所以在路上改寫指令。
  const errors = new PageErrors(page);
  await ensureRunning(core);
  const ctl: { delayMs: number; mutate?: (cmd: { args?: Record<string, unknown> }) => void } = { delayMs: 0 };
  const delayed = await delayLoadScenario(page, env, ctl);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { vhf: false }));
  await waitConnected(page);
  await page.locator('header button.view-editor').click();
  const editor = page.locator('brm-scenario-editor');
  await editor.locator('select.template').selectOption('E05_pilot_traffic');
  await editor.locator('button.apply-template').click();
  const id = await editor.locator('input.id').inputValue();
  await expect(editor.locator('button.load')).toBeEnabled();
  await editor.locator('button.load').click();
  await core.waitState((s) => s.scenario?.id === id, 30_000, `草稿 ${id} 的狀態幀`);
  try {
    // 原練習:舵令、凍結 / 恢復(事件),跑 4 秒
    const t0 = (await core.nextState()).t;
    core.send({ type: 'rudder', value: 10 });
    const frozen = core.waitEvent('frozen', 10_000);
    core.send({ type: 'freeze' });
    await frozen;
    const resumed = core.waitEvent('resumed', 10_000);
    core.send({ type: 'resume' });
    await resumed;
    await core.waitState((s) => s.t > t0 + 4, 15_000, '原練習跑 4 秒');
    await expect.poll(async () => (await recordFacts(page)).events, { message: '頁面收到凍結 / 恢復事件' }).toBeGreaterThanOrEqual(2);
    const before = await recordFacts(page);
    ctl.delayMs = 300;
    ctl.mutate = (cmd) => {
      const sc = cmd.args?.['scenario'] as { ship?: Record<string, unknown> } | undefined;
      if (sc) sc.ship = { ...sc.ship, id: 'NOPE' };
    };
    const rejected = core.waitEvent('scenarioLoadRejected', 15_000);
    await editor.locator('button.load').click();
    const ev = await rejected;
    expect(ev['itemId']).toBe(id);
    await expect.poll(async () => (await recordFacts(page)).rejected, { message: '頁面顯示核心拒絕' }).toBe(id);
    const tRejected = core.last!.t;
    await core.waitState((s) => s.t > tRejected + 1, 10_000, '拒絕後原練習照舊推進');
    expect(delayed.at(-1), '載入指令延後期間頁面先收到原練習的狀態幀').toBeGreaterThan(0);
    const after = await recordFacts(page);
    expect(core.last!.scenario?.id, '核心仍是原練習').toBe(id);
    expect(after.active).toBe(id);
    expect(after.loadPending).toBe(false);
    expect(after.history, `原練習的航跡還在(拒絕前 ${before.history} 點)`).toBeGreaterThanOrEqual(before.history);
    expect(after.states, '原練習的抽樣還在').toBeGreaterThanOrEqual(before.states);
    expect(after.events, '原練習的事件還在').toBeGreaterThanOrEqual(before.events);
    expect(after.ops, '原練習的學員操作還在').toBeGreaterThanOrEqual(before.ops);
    expect(after.firstT, '抽樣第一筆不變').toBe(before.firstT);
    expect(after.rewinds).toBe(0);
    errors.expectNone();
  } finally {
    core.send({ type: 'rudder', value: 0 });
    await ensureRunning(core);
  }
});

test('剛載入就以同 id 載入被核心拒絕的草稿(凍結在 tick ≤ 50、載入指令延後 600 ms、船改成 NOPE):原練習的抽樣、事件、操作與開始時刻原封不動', async ({ page, env, core }) => {
  // 審查後修正 R1-3-small-tick-reject:送出時的 tick 不超過 1 s(RESET_TICK_MAX)時,第一筆同 id 的狀態(這裡是凍結中的原練習)就判定載入已回應;
  // 修正前在那一刻清掉本地資料,之後的拒絕已沒有東西可還原(審查 early-300:操作 3 → 0、抽樣第一筆 0.04 → 0.4、開始時刻換新)。
  // 凍結讓 tick 停在送出時的值,這條路徑每次都會走到(核心凍結時仍每 200 ms 左右送一筆狀態);測試端一看到新練習就凍結,tick 不受頁面落後影響。
  const errors = new PageErrors(page);
  await ensureRunning(core);
  const ctl: { delayMs: number; mutate?: (cmd: { args?: Record<string, unknown> }) => void } = { delayMs: 0 };
  const delayed = await delayLoadScenario(page, env, ctl);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { vhf: false }));
  await waitConnected(page);
  await page.locator('header button.view-editor').click();
  const editor = page.locator('brm-scenario-editor');
  await editor.locator('select.template').selectOption('E05_pilot_traffic');
  await editor.locator('button.apply-template').click();
  const id = await editor.locator('input.id').inputValue();
  await expect(editor.locator('button.load')).toBeEnabled();
  const loaded = core.waitState((s) => s.scenario?.id === id, 30_000, `草稿 ${id} 的狀態幀`);
  await editor.locator('button.load').click();
  // 測試端一看到新練習的第一筆狀態就凍結:tick 停在幾個 tick 內,與頁面或機器的負載無關(凍結中核心仍約每 200 ms 送一筆狀態)
  const frozen = core.waitEvent('frozen', 10_000);
  await loaded;
  core.send({ type: 'freeze' });
  await frozen;
  try {
    // 頁面記下新練習的第一筆狀態(操作紀錄以它為基準)之後才下舵令;凍結中舵令照樣改變、頁面照樣記成操作
    await expect.poll(async () => { const f = await recordFacts(page); return !f.loadPending && f.states >= 1; }, { message: '頁面已判定載入並記下第一筆狀態', intervals: [20] }).toBe(true);
    core.send({ type: 'rudder', value: 10 });
    await core.waitState((s) => s.flags?.frozen === true && s.rudderOrder > 5, 10_000, '凍結後帶舵令的狀態幀');
    await expect.poll(async () => (await recordFacts(page)).opKinds.includes('rudder'), { message: '頁面記到舵令' }).toBe(true);
    await expect.poll(async () => (await recordFacts(page)).events, { message: '頁面收到凍結事件' }).toBeGreaterThanOrEqual(1);
    const before = await recordFacts(page);
    // 前提:送出時的 tick 在門檻內(否則走的是 tick 倒退的路徑,這個案例就沒有意義;不重試)
    expect(before.tick, `送出時的 tick(凍結在 ${before.tick})必須 ≤ 50`).toBeLessThanOrEqual(50);
    expect(before.firstT!).toBeLessThan(0.5);
    ctl.delayMs = 600;
    ctl.mutate = (cmd) => {
      const sc = cmd.args?.['scenario'] as { ship?: Record<string, unknown> } | undefined;
      if (sc) sc.ship = { ...sc.ship, id: 'NOPE' };
    };
    const rejected = core.waitEvent('scenarioLoadRejected', 15_000);
    await editor.locator('button.load').click();
    const ev = await rejected;
    expect(ev['itemId']).toBe(id);
    await expect.poll(async () => (await recordFacts(page)).rejected, { message: '頁面顯示核心拒絕' }).toBe(id);
    expect(delayed.at(-1), '載入指令延後期間頁面先收到原練習(凍結中)的狀態幀').toBeGreaterThan(0);
    const after = await recordFacts(page);
    expect(core.last!.scenario?.id, '核心仍是原練習').toBe(id);
    expect(after.active).toBe(id);
    expect(after.loadPending).toBe(false);
    expect(after.opKinds.slice(0, before.opKinds.length), `原練習的學員操作還在(拒絕前 ${JSON.stringify(before.opKinds)})`).toEqual(before.opKinds);
    expect(after.events, '原練習的事件還在').toBeGreaterThanOrEqual(before.events);
    expect(after.firstT, '抽樣第一筆不變').toBe(before.firstT);
    expect(after.states).toBeGreaterThanOrEqual(before.states);
    expect(after.started, '練習開始時刻不變').toBe(before.started);
    expect(after.rewinds).toBe(0);
    expect(after.timeReset).toBe(0);
    errors.expectNone();
  } finally {
    core.send({ type: 'rudder', value: 0 });
    await ensureRunning(core);
  }
});

test('E14 由另一條連線送重設(模擬駕駛台):教官站事件串流的列與重設後核心實際送出的新分支事件一致、沒有重複;紀錄記一筆倒帶', async ({ page, env, core }) => {
  // 第三十六輪 R2:修改前,重設型的 tick 倒退照「倒帶」只截掉 t 大於新狀態的事件 —— 舊分支 t = 0.04 的四筆碰墊接觸留著,
  // 新分支 tick 2 的四筆再進來,事件串流每個碰墊兩份(第一次接觸 + 被併成 ×2)。
  const errors = new PageErrors(page);
  const id = 'E14_unberthing_no_tug';
  await ensureScenario(core, 'E07_steering_failure');
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { vhf: false }));
  await waitConnected(page);
  try {
    core.send({ type: 'loadScenario', value: scenarioPath(id), args: { id, path: scenarioPath(id) } });
    await core.waitState((s) => s.scenario?.id === id, 30_000, `${id} 的狀態幀`);
    core.send({ type: 'timeScale', value: 4 });
    await core.waitState((s) => s.scenario?.id === id && s.t > 20, 30_000, `${id} 跑到 20 s`);
    const pageRows = () =>
      page.evaluate(() =>
        (document.querySelector('brm-instructor-app') as unknown as { events: Array<{ kind: string; t: number; tick: number; data?: Record<string, unknown>; merged?: { count: number } }> }).events.map((e) => ({
          kind: e.kind,
          fender: (e.data?.['fenderId'] as string | undefined) ?? null,
          t: e.t,
          tick: e.tick,
          count: e.merged?.count ?? 1,
        })),
      );
    await expect.poll(async () => (await pageRows()).filter((r) => r.kind === 'fenderContact').length, { message: '舊分支的碰墊接觸' }).toBeGreaterThanOrEqual(4);
    const rewindsBefore = (await recordFacts(page)).rewinds; // 別的連線載入 E14 本身也是一次重設型的倒退
    const collected = core.collectEvents(null);
    const last = core.last!;
    core.send({ type: 'reset' });
    await core.waitState((s) => s.tick < last.tick, 10_000, '重設後(tick 倒退)的狀態幀');
    const frozen = core.waitEvent('frozen', 10_000);
    core.send({ type: 'freeze' });
    await frozen;
    await core.waitState((s) => s.flags?.frozen === true, 5_000, '凍結後的狀態幀');
    collected.stop();
    // 新分支的事件:tick 比重設前小者(重設前一刻舊分支仍可能送出 tick 較大的事件,那些不屬於新分支);帶外事件不進事件流
    const fresh = collected.events.filter((e) => Number(e['tick']) < last.tick && e['kind'] !== 'scenarioLoadRejected');
    expect(fresh.filter((e) => e['kind'] === 'fenderContact').length, '新分支 tick 2 的碰墊接觸').toBeGreaterThanOrEqual(4);
    await expect.poll(async () => (await pageRows()).some((r) => r.kind === 'frozen'), { message: '頁面收到凍結事件' }).toBe(true);
    const rows = await pageRows();
    const key = (kind: string, fender: string | null) => `${kind}:${fender ?? ''}`;
    const tally = (list: Array<{ k: string; n: number }>) => list.reduce<Record<string, number>>((m, x) => ({ ...m, [x.k]: (m[x.k] ?? 0) + x.n }), {});
    expect(tally(rows.map((r) => ({ k: key(r.kind, r.fender), n: r.count }))), `頁面的列:${JSON.stringify(rows)}`).toEqual(
      tally(fresh.map((e) => ({ k: key(String(e['kind']), ((e['data'] as Record<string, unknown> | undefined)?.['fenderId'] as string | undefined) ?? null), n: 1 }))),
    );
    expect(rows.every((r) => r.tick < last.tick), '沒有舊分支的事件').toBe(true);
    for (const f of ['S03', 'S04', 'S05', 'S06']) expect(rows.filter((r) => r.fender === f && r.count === 1 && r.t < 1).length, `${f} 的第一次接觸只有一列`).toBe(1);
    // 畫面上的事件串流:每個碰墊的第一次接觸各一列、沒有合併列(修改前四列 ×2)
    const stream = page.locator('.full brm-event-stream');
    await expect(stream.locator('.list .item.merged')).toHaveCount(0);
    await expect(stream.locator('.list .item[data-kind="fenderContact"]')).toHaveCount(4);
    const facts = await recordFacts(page);
    expect(facts.rewinds - rewindsBefore, '別的站重設記一筆倒帶').toBe(1);
    errors.expectNone();
  } finally {
    core.send({ type: 'timeScale', value: 1 });
    core.send({ type: 'resume' });
    await ensureRunning(core);
  }
});

test('簡化模式「結束練習」後由另一條連線重設:結束頁、事件與交給講評報告的紀錄維持結束當下;開始下一場才恢復', async ({ page, env, core }) => {
  // 第三十六輪 R2-3:修改前,結束後別的站重設時舊分支的事件被截、新分支的事件(碰墊接觸、zoneEntered)混進已結束的那一場。
  const errors = new PageErrors(page);
  const id = 'E14_unberthing_no_tug';
  await ensureScenario(core, 'E07_steering_failure');
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'simple', vhf: false }));
  await waitConnected(page);
  try {
    const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
    await item.scrollIntoViewIfNeeded();
    await item.click();
    await page.locator('brm-scenario-panel button.load').click();
    await core.waitState((s) => s.scenario?.id === id, 30_000, `${id} 的狀態幀`);
    await page.locator('.stage.briefing .actions button.start').click();
    await core.waitState((s) => s.flags?.frozen === false, 10_000, '開始練習後恢復');
    core.send({ type: 'timeScale', value: 4 });
    await core.waitState((s) => s.t > 20, 30_000, '練習跑到 20 s');
    const end = page.locator('.stage.running .actions button.end');
    await end.click();
    await end.click();
    await expect(page.locator('.stage.ended')).toBeVisible();
    await core.waitState((s) => s.flags?.frozen === true, 10_000, '結束後凍結');
    await core.nextState();
    const rows = () => page.evaluate(() => JSON.stringify((document.querySelector('brm-instructor-app') as unknown as { events: unknown[] }).events));
    const recEvents = () => page.evaluate(() => JSON.stringify((document.querySelector('brm-instructor-app') as unknown as { sessionRecord(): { events?: unknown[]; states: unknown[] } }).sessionRecord().events));
    const endRows = await rows();
    const endRec = await recEvents();
    const endText = await page.locator('.stage.ended').innerText();
    const endFacts = await recordFacts(page);
    // 審查後修正 R2-3-same-branch-events-after-end:結束後駕駛台(另一條連線)的操作 —— 核心已結束、凍結,仍發 steeringModeChanged
    //(修正前:事件串流與交給講評報告的紀錄多兩列、操作紀錄多兩筆)
    const steering = core.collectEvents('steeringModeChanged');
    core.send({ type: 'steeringMode', value: 'nfu' });
    await expect.poll(() => steering.events.length, { message: '核心在結束後仍發轉向模式事件', timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    await core.nextState();
    await core.nextState();
    steering.stop();
    expect(await rows(), '結束後的轉向模式事件不加進已結束的那一場').toBe(endRows);
    expect(await recEvents(), '紀錄的事件不變').toBe(endRec);
    expect((await recordFacts(page)).opKinds, '操作紀錄不變').toEqual(endFacts.opKinds);
    const last = core.last!;
    const newContacts = core.collectEvents('fenderContact');
    core.send({ type: 'reset' });
    await core.waitState((s) => s.tick < last.tick, 10_000, '重設後(tick 倒退)的狀態幀');
    await core.waitState((s) => s.tick < last.tick && s.t > 2, 10_000, '新分支跑 2 s');
    newContacts.stop();
    expect(newContacts.events.length, '新分支有碰墊接觸送到(頁面也收到了)').toBeGreaterThanOrEqual(4);
    expect(await rows(), '事件流維持結束當下').toBe(endRows);
    expect(await recEvents(), '紀錄的事件維持結束當下').toBe(endRec);
    expect(await page.locator('.stage.ended').innerText(), '結束頁維持結束當下').toBe(endText);
    const after = await recordFacts(page);
    expect(after.states).toBe(endFacts.states);
    expect(after.rewinds).toBe(0);
    expect(after.opKinds).toEqual(endFacts.opKinds);
    // 講評報告交接的事件數與結束當下相同
    const n = (JSON.parse(endRec) as unknown[]).length;
    const [popup] = await Promise.all([page.context().waitForEvent('page'), page.locator('.stage.ended button.open-report').click()]);
    await popup.waitForLoadState();
    await expect(popup.locator('brm-report-app .msg')).toContainText('已載入 教官站紀錄', { timeout: 15_000 });
    await expect(popup.locator('brm-report-app .msg')).toContainText(`事件 ${n} 筆`);
    await popup.close();
    errors.expectNone();
  } finally {
    // 斷言在重設之前失敗時核心仍是「已結束」(resume 無效):先重設,後面的案例才能照常開始(也不會讓這裡的錯誤蓋掉原本的斷言訊息)
    core.send({ type: 'reset' });
    core.send({ type: 'timeScale', value: 1 });
    core.send({ type: 'resume' });
    await ensureRunning(core);
  }
});

test('重播檢視載入 E20 核心紀錄夾具:講評引導段預設收合(標題一行不被切)、展開列出引導問題,收合 / 展開都通過版面判定(1366×768、1920×1080 與完整教官站的「重播檢視」分頁),鍵盤可開合', async ({ page, env, core }) => {
  // 第三十六輪 R3:講評摘要面板裡、摘要之前的 <details>;沒有引導內容的紀錄整段不出現(vitest 涵蓋)。
  const errors = new PageErrors(page);
  await ensureRunning(core);
  const fixture = path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E20_comprehensive_assessment_default-core.jsonl');
  for (const [w, h, entry] of [
    [1366, 768, 'replay'],
    [1920, 1080, 'replay'],
    [1366, 768, 'tab'],
  ] as const) {
    const where = `${entry === 'replay' ? '?mode=replay' : '完整教官站的分頁'} ${w}×${h}`;
    await page.setViewportSize({ width: w, height: h });
    if (entry === 'replay') await page.goto(instructorUrl(env, { mode: 'replay' }));
    else {
      await page.goto(instructorUrl(env, { vhf: false }));
      await waitConnected(page);
      await page.locator('button.view-replay').click();
    }
    const view = page.locator('brm-replay-view');
    await view.locator('input.file-input').setInputFiles(fixture);
    await expect(view.locator('.timeline input.slider')).toBeVisible({ timeout: 15_000 });
    const guide = view.locator('.side .summary > details.guide');
    const summary = view.locator('.side .summary > details.guide > summary');
    await expect(summary).toHaveText(/^講評引導\(情境簡報\)\d+ 題 · 提示 \d+ 條$/);
    await expect(guide).not.toHaveAttribute('open', '');
    const line = await summary.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
      const panel = el.closest('.panel')!.getBoundingClientRect();
      return { overflowX: el.scrollWidth - el.clientWidth, lines: Math.round((r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / lh), inPanel: r.left >= panel.left - 1 && r.right <= panel.right + 1 && r.bottom <= panel.bottom + 1 };
    });
    expect(line, `${where}:收合時標題一行、不被切`).toEqual({ overflowX: 0, lines: 1, inPanel: true });
    expect(layoutFailures(await page.evaluate(probeLayout, REPLAY_LAYOUT)), `${where} 收合時的版面問題`).toEqual([]);
    await summary.click();
    await expect(guide).toHaveAttribute('open', '');
    const questions = guide.locator('brm-briefing-block details.questions li');
    expect(await questions.count(), `${where}:展開後列出引導問題`).toBeGreaterThanOrEqual(3);
    await expect(questions.first()).toBeVisible();
    expect(layoutFailures(await page.evaluate(probeLayout, REPLAY_LAYOUT)), `${where} 展開時的版面問題`).toEqual([]);
    // 鍵盤:summary 取得焦點,Enter 收合、空白鍵展開
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(guide).not.toHaveAttribute('open', '');
    await page.keyboard.press(' ');
    await expect(guide).toHaveAttribute('open', '');
    await page.keyboard.press('Enter');
    await expect(guide).not.toHaveAttribute('open', '');
    if (entry === 'replay' && w === 1366) {
      // 審查後修正 R3-guide-open-carries-over:展開後再載入另一份有引導內容的紀錄 → 新的一段預設收合(修正前沿用前一份的展開狀態)
      await summary.click();
      await expect(guide).toHaveAttribute('open', '');
      await view.locator('input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E22a_handover_conflict-core.jsonl'));
      await expect(summary).toHaveText('講評引導(情境簡報)4 題 · 提示 3 條', { timeout: 15_000 });
      await expect(guide).not.toHaveAttribute('open', '');
    }
  }
  errors.expectNone();
});

test('E02 直航船行動:教官站載入 E02、開頭先為 X2 改向一次,跑到左舷橫越船不讓路(T+10 min)後在操舵面板把自動舵設定航向再改 5°(030 → 035)→ 核心以 autopilotHeading 記 standOnAction 達成,時間表面板的倒數列顯示達成', async ({ page, env, core }) => {
  // 第三十七輪 S2:修改前自動舵改設定航向不是 expect 可用的名稱,E02 的直航船行動(已有過首次行動之後)只能靠舵令、車令或教官按「口頭」記到。
  // 開頭先改一次向:練習中第一個 ≥ 5° 的改向會同時記下各會遇的首次行動(encounterFirstAction X1 也在 standOnAction 的 any 裡、而且先發),
  // 不先改的話 T+10 min 的改向會被記成 event:encounterFirstAction,測不到 autopilotHeading
  test.setTimeout(180_000);
  const errors = new PageErrors(page);
  await page.goto(instructorUrl(env));
  await waitConnected(page);
  const e02 = page.locator('brm-scenario-panel .list .item').filter({ hasText: 'E02_coastal_traffic_strait' });
  await expect(e02).toHaveCount(1);
  await e02.scrollIntoViewIfNeeded();
  await e02.click();
  const switched = core.waitState((s) => s.scenario?.id === 'E02_coastal_traffic_strait', 30_000, 'E02 的狀態幀');
  await scenarioLoadButton(page).click();
  await switched;
  const isEvent = (f: Record<string, unknown>, kind: string, itemId?: string, targetId?: string) => {
    const e = f['type'] === 'event' ? (f['event'] as Record<string, unknown> | undefined) : undefined;
    return e?.['kind'] === kind && (itemId === undefined || e['itemId'] === itemId) && (targetId === undefined || e['targetId'] === targetId);
  };
  const panel = page.locator('brm-steering-panel').first();
  const setAutopilotHeading = async (deg: number) => {
    await panel.locator('input.ap-heading').fill(String(deg));
    await panel.locator('button.mode-autopilot').click();
  };
  // 開頭(交班的自動舵 020° 接上之後)先為讓路對象 X2 向右改向 10°:三艘目標的會遇首次行動都在這時記下
  await core.waitState((s) => (s['steering'] as { mode?: string } | undefined)?.mode === 'autopilot', 15_000, '自動舵接上(時間表 autopilotOn)');
  const early = core.waitFor((f) => isEvent(f, 'encounterFirstAction', undefined, 'X1'), 15_000, 'X1 的會遇首次行動');
  await setAutopilotHeading(30);
  await early;
  // 倍率 10 跑到時間表 crossingNoAction(t ≥ 600 s;牆上約 60 s)
  const cue = core.waitFor((f) => isEvent(f, 'timelineTriggered', 'crossingNoAction'), 150_000, '時間表 crossingNoAction');
  core.send({ type: 'timeScale', value: 10 });
  try {
    await cue;
  } finally {
    core.send({ type: 'timeScale', value: 1 });
  }
  const before = await core.nextState();
  const steering = before['steering'] as { mode?: string } | undefined;
  expect(steering?.mode, '交班狀態:自動舵(時間表 autopilotOn 接上 020°)').toBe('autopilot');
  const row = page.locator('brm-timeline-panel .countdown[data-rule="standOnAction"]');
  await expect(row).toHaveClass(/counting/);
  await expect(row.locator('.exp')).toContainText('自動舵改航向');
  await expect(row.locator('.exp')).toContainText('確認:口頭');
  const result = core.waitFor((f) => isEvent(f, 'requiredEventMet', 'standOnAction') || isEvent(f, 'requiredEventMissed', 'standOnAction'), 30_000, 'standOnAction 的結果');
  // 教官站操舵面板:自動舵航向 035 → 按「自動舵」(steeringMode autopilot + heading;與學員站的自動舵面板同樣是站台送的指令)
  const again = core.waitFor((f) => isEvent(f, 'encounterFirstAction', undefined, 'X1'), 3_000, '').then(() => true, () => false);
  await setAutopilotHeading(35);
  const f = await result;
  const ev = f['event'] as { kind: string; data?: { by?: string; dt_s?: number; late?: boolean } };
  expect(ev.kind).toBe('requiredEventMet');
  expect(ev.data?.by).toBe('autopilotHeading');
  expect(ev.data?.late).toBe(false);
  expect(ev.data?.dt_s ?? Infinity).toBeLessThan(60);
  await expect(row).toHaveClass(/\bmet\b/, { timeout: 10_000 });
  await expect(row.locator('.rem')).toHaveText('達成(autopilotHeading)');
  expect(await again, 'X1 的首次行動已在開頭記過,這次改向不再發 encounterFirstAction').toBe(false);
  errors.expectNone();
});

test('簡化教官模式執行中的下方說明第二行顯示主機起動空氣「起動空氣:剩 N / 19 次」(第三十八輪;1093×614、1280×720、1366×768):不必捲動就看得到、不被切,低於門檻(≤ 7)標紅;頂列與下方一列的高度不變,版面判定照舊通過', async ({ page, env, core }) => {
  // 第三十八輪:剩餘起動次數只給教官看(學員駕駛台只有「起動空氣低壓」警報)。放在下方「凍結 / 結束練習」右邊說明的第二行
  // (說明原本一行、按鈕 56 px 高,兩行放得下)。試過的位置:頂列 —— 1093×614 時折成兩行(39 → 84 px)、航跡圖矮 45 px、VHF PTT 要捲動;
  // 側欄 VHF 之下 —— 1280×720 已在側欄的可見範圍外。關鍵控制(凍結 / 結束、BRM 標記鈕、VHF PTT)的判定一項都不放寬。
  const errors = new PageErrors(page);
  const id = 'E05_pilot_traffic';
  const before = (await core.nextState()).scenario?.id;
  const readout = page.locator('.stage.running .actions .sum-note > [data-start-air]');
  const geometry = () =>
    page.evaluate(() => {
      const app = document.querySelector('brm-instructor-app')!.shadowRoot!;
      const el = app.querySelector('.stage.running .actions .sum-note > [data-start-air]') as HTMLElement;
      const note = el.parentElement as HTMLElement;
      const actions = app.querySelector('.stage.running .actions') as HTMLElement;
      const strip = app.querySelector('.stage.running .strip') as HTMLElement;
      const end = app.querySelector('.stage.running .actions button.end') as HTMLElement;
      const r = el.getBoundingClientRect();
      const ar = actions.getBoundingClientRect();
      const hit = app.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2);
      // 文字寬度(讀數是 display: block,外框與說明同寬,要量文字):第二行(讀數)與第一行(情境 id、名稱、標記數)
      const textWidth = (range: Range) => range.getBoundingClientRect().width;
      const line2 = document.createRange();
      line2.selectNodeContents(el);
      const line1 = document.createRange();
      line1.setStart(note, 0);
      line1.setEndBefore(el);
      return {
        inActions: r.left >= ar.left - 1 && r.right <= ar.right + 1 && r.top >= ar.top - 1 && r.bottom <= ar.bottom + 1,
        inViewport: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth,
        notCovered: !!hit && (hit === el || el.contains(hit)),
        oneLine: r.height < 30,
        clipped: Math.max(el.scrollWidth - el.clientWidth, note.scrollWidth - note.clientWidth),
        // 說明的第二行(文字)不比第一行寬:說明的寬度不因此變大
        line1Width: Math.round(textWidth(line1) * 10) / 10,
        line2Width: Math.round(textWidth(line2) * 10) / 10,
        actionsHeight: Math.round(ar.height * 10) / 10,
        buttonHeight: Math.round(end.getBoundingClientRect().height * 10) / 10,
        stripHeight: Math.round(strip.getBoundingClientRect().height * 10) / 10,
        // 船上帶領者手冊第 4.5 節「按左下角、【凍結】旁邊的【結束練習】」(第四十二輪審查 F4:手冊原寫右下角):
        // 結束鈕在畫面左半、緊接在凍結鈕右邊(同一列、間隔 ≤ 20 px)
        endButton: (() => {
          const fr = (app.querySelector('.stage.running .actions button.freeze') as HTMLElement).getBoundingClientRect();
          const er = end.getBoundingClientRect();
          return { leftHalf: er.right <= innerWidth / 2, rightOfFreeze: er.left >= fr.right - 0.5 && er.left - fr.right <= 20, sameRow: Math.abs(er.top - fr.top) <= 1 };
        })(),
      };
    });
  // 同一個 JS 工作內量兩次 —— 讀數照常顯示、讀數暫時 display: none —— 中間不會有狀態幀更新畫面,兩次量的是同一個狀態(審查 REV38-2:
  // 第三十八輪時頂列的高度隨讀數文字變,DejaVu Sans 的 1093×614 在模擬約 1 s 後 ROT 出現「→ 0.1」就折成兩行並一直維持;第三十九輪頂列固定一行。
  // 分兩次 evaluate 量會量到不同的幀)。讀數不得讓頂列變高、不得多出任何一項版面判定
  const withAndWithoutReadout = (): Promise<{ shown: { strip: number; report: LayoutReport }; hidden: { strip: number; report: LayoutReport } }> =>
    page.evaluate(`(() => {
      const probe = ${probeLayout.toString()};
      const spec = ${JSON.stringify(SIMPLE_RUN_LAYOUT)};
      const app = document.querySelector('brm-instructor-app').shadowRoot;
      const el = app.querySelector('.stage.running .actions .sum-note > [data-start-air]');
      const strip = app.querySelector('.stage.running .strip');
      const measure = () => ({ strip: Math.round(strip.getBoundingClientRect().height * 10) / 10, report: probe(spec) });
      const shown = measure();
      const prev = el.style.display;
      el.style.display = 'none';
      try { return { shown, hidden: measure() }; } finally { el.style.display = prev; }
    })()`);
  const checkReadout = async (what: string) => {
    const g = await geometry();
    expect(g, `${what} 讀數的位置`).toMatchObject({ inActions: true, inViewport: true, notCovered: true, oneLine: true });
    expect(g.line2Width, `${what} 讀數的文字寬(px)不超過說明第一行(${g.line1Width} px)`).toBeLessThanOrEqual(g.line1Width);
    expect(g.line2Width, `${what} 讀數的文字寬(px)`).toBeGreaterThan(100);
    expect(g.clipped, `${what} 讀數與說明不被切(px)`).toBeLessThanOrEqual(1);
    // 下方一列仍是按鈕的高度(說明兩行沒有把這一列撐高)
    expect(g.actionsHeight, `${what} 下方一列高度(px)`).toBeLessThanOrEqual(g.buttonHeight + 0.5);
    expect(g.endButton, `${what}「結束練習」在左下角、凍結鈕旁邊(船上帶領者手冊第 4.5 節)`).toEqual({ leftHalf: true, rightOfFreeze: true, sameRow: true });
    return g;
  };
  let sawWarningTone = false;
  try {
    for (const vp of [
      { width: 1093, height: 614 },
      { width: 1280, height: 720 },
      { width: 1366, height: 768 },
    ]) {
      await test.step(`${vp.width}×${vp.height}`, async () => {
        await page.setViewportSize(vp);
        await page.goto(instructorUrl(env, { mode: 'simple' }));
        await waitConnected(page);
        const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
        await item.scrollIntoViewIfNeeded();
        await item.click();
        const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 的狀態幀`);
        await scenarioLoadButton(page).click();
        await loaded;
        await page.locator('.stage.briefing .actions button.start').click({ timeout: 15_000 });
        await expect(page.locator('.stage.running')).toBeVisible();
        await expect(readout).toHaveText('起動空氣:剩 19 / 19 次');
        await expect(readout.locator('.alarm')).toHaveCount(0);
        await expect(page.locator('.stage.running [data-start-air]')).toHaveCount(1);
        // 等頂列定下來(模擬 2 s:ROT 等讀數已經出現)再量;量測時機不影響判定結果
        await core.waitState((s) => s.t >= 2, 15_000, '模擬 2 s');
        let g = await checkReadout(`剩 19 次 ${vp.width}×${vp.height}`);
        const strip19 = g.stripHeight;
        let pair = await withAndWithoutReadout();
        // 頂列沒有這一項:讀數顯示與隱藏時頂列一樣高;版面判定一項都不多
        expect(pair.shown.strip, `頂列高度(px)${vp.width}×${vp.height}(剩 19 次)`).toBe(pair.hidden.strip);
        expect(layoutFailures(pair.shown.report), `簡化模式執行階段 ${vp.width}×${vp.height}(剩 19 次)讀數多出的版面問題`).toEqual(layoutFailures(pair.hidden.report));
        test.info().annotations.push({ type: '簡化模式頂列高度(剩 19 次、沒有警報、模擬 ≥ 2 s)', description: `${vp.width}×${vp.height}:${pair.shown.strip} px;判定 ${JSON.stringify(layoutFailures(pair.shown.report))}` });
        // 絕對判定(兩種字型、三種視窗):頂列一行(≤ 39 px)、判定 0 項。第三十八輪時 DejaVu Sans 的 1093×614 頂列折成兩行 84 px、
        // VHF PTT 不捲動時被蓋住,這裡只做「讀數顯示 / 隱藏」比對;第三十九輪頂列固定一行(數值不換行、狀態改成右側小徽章),例外拿掉
        expect(g.stripHeight, '頂列高度(px)').toBeLessThanOrEqual(39.5);
        expect(layoutFailures(pair.shown.report), `簡化模式執行階段 ${vp.width}×${vp.height}(剩 19 次)的版面問題`).toEqual([]);
        // 停俥再進車 12 次 → 剩 7(≤ 門檻 7):整句標紅
        for (let i = 0; i < 12; i++) {
          core.send({ type: 'telegraph', value: 'STOP' });
          core.send({ type: 'telegraph', value: 'DSAH' });
        }
        await core.waitState(
          (s) => (s['engine'] as { startsRemaining?: number } | undefined)?.startsRemaining === 7 && ((s['alerts'] as { id: string }[] | undefined) ?? []).some((a) => a.id === 'startAirLow'),
          15_000,
          '剩 7 次、startAirLow 成立',
        );
        await expect(readout).toHaveText('起動空氣:剩 7 / 19 次');
        await expect(readout.locator('.alarm')).toHaveCount(1);
        // 頂列「警報未確認 N」的顏色(第三十九輪之三):低壓警報未確認時,預期值由同一刻教官站狀態的警報清單算出(startAirLow 是 warning 等級;
        // 另有 alarm 等級的未確認警報時照算出來的比)。徽章文字的 N 與狀態的未確認筆數相同才比(畫的是這一刻的狀態)
        let tone: StripTone | null = null;
        await expect
          .poll(async () => {
            tone = (await page.evaluate(`(${STRIP_TONE})(document.querySelector('brm-instructor-app'))`)) as StripTone;
            return tone.ids.some((i) => i.startsWith('startAirLow:')) && tone.alerts?.text === `警報未確認 ${tone.unack}`;
          }, { message: `剩 7 次 ${vp.width}×${vp.height} 低壓警報未確認、頂列「警報未確認 N」與狀態的筆數相同`, timeout: 10_000 })
          .toBe(true);
        expect(stripToneMismatch(tone!), `剩 7 次 ${vp.width}×${vp.height} 頂列徽章的顏色(未確認:${tone!.ids.join(', ')})`).toEqual([]);
        if (tone!.top === 'warning') sawWarningTone = true;
        test.info().annotations.push({ type: '簡化模式頂列「警報未確認 N」的顏色(第三十九輪之三)', description: `${vp.width}×${vp.height}:未確認 ${JSON.stringify(tone!.ids)} → ${JSON.stringify(tone!.alerts)}` });
        g = await checkReadout(`剩 7 次 ${vp.width}×${vp.height}`);
        test.info().annotations.push({ type: '簡化模式頂列高度(剩 7 次、低壓警報未確認)', description: `${vp.width}×${vp.height}:${g.stripHeight} px;下方一列 ${g.actionsHeight} px;說明第一行 ${g.line1Width} px、讀數 ${g.line2Width} px` });
        pair = await withAndWithoutReadout();
        expect(pair.shown.strip, `頂列高度(px)${vp.width}×${vp.height}(剩 7 次)`).toBe(pair.hidden.strip);
        expect(layoutFailures(pair.shown.report), `簡化模式執行階段 ${vp.width}×${vp.height}(剩 7 次、低壓警報)讀數多出的版面問題`).toEqual(layoutFailures(pair.hidden.report));
        // 有未確認警報時頂列仍是一行、高度與沒有警報時相同(第三十八輪時 1093×614 折成兩行、PTT 要捲動,這個判定只在 1280 / 1366 做;
        // 第三十九輪「警報未確認 1」改成頂列右側的徽章,三種視窗都做絕對判定)
        expect(g.stripHeight, `頂列高度(px)${vp.width}×${vp.height}(剩 7 次、低壓警報)與剩 19 次時相同`).toBe(strip19);
        expect(layoutFailures(pair.shown.report), `簡化模式執行階段 ${vp.width}×${vp.height}(剩 7 次、低壓警報)的版面問題`).toEqual([]);
      });
    }
    // 至少一次真的走到「最高未確認等級是 warning」(只有低壓警報未確認)那一支,上面的顏色判定才有意義
    expect(sawWarningTone, '低壓警報未確認時最高未確認等級是 warning(至少一種視窗)').toBe(true);
    errors.expectNone();
  } finally {
    // 重新載入:起動空氣回滿、低壓警報解除
    const back = before ?? id;
    core.send({ type: 'loadScenario', value: scenarioPath(back), args: { id: back, path: scenarioPath(back) } });
    await core.waitState((s) => s.scenario?.id === back && s.t < 5, 30_000, `重新載入 ${back}`);
    await ensureRunning(core);
  }
});

test('簡化教官模式執行中的頂列(第三十九輪;1093×614、1280×720、1366×768 × 剛開始 / 一個未確認警報 / 已凍結 + 警報 / E09 失電後):任何狀態都一行、高度與頁首 / 側欄 / 下方一列的外框不變(有沒有訊息橫幅都一樣),頁首不重複頂列的狀態,狀態是右側的小徽章(或「+N」的 title)找得到,版面判定 0 項', async ({ page, env, core }) => {
  // 第三十九輪:頂列原本是 flex-wrap,狀態項接在數值後面;1093×614 有任何未確認警報(DejaVu Sans 連沒有狀態項時)就折成兩行 84 px、
  // 航跡圖矮 45 px、VHF PTT 要捲動。現在數值區不換行(窄視窗縮字級與間距)、狀態改成右側最多兩小行的徽章,放不下的收成「+N」(lib/strip-badges.ts)。
  // 判定的順序:先頂列高度 / 一行 / 數值不被裁(修改前的建置在這裡就失敗),再版面判定,最後找徽章。每個狀態都等模擬 ≥ 2 s、頂列連續兩次量到相同才量
  // (不靠「量得快」通過;第三十八輪 REV38-2)。
  // 第三十九輪之二:語音 / 訊息橫幅只佔航跡圖那一欄、側欄跨橫幅與航跡圖兩列(有沒有橫幅側欄外框都相同);簡化模式執行中頁首不再列出頂列已有的六種狀態
  // (已凍結、擱淺、故障、階段、警報未確認、BNWAS)。原本 E09 失電後的 1093×614 例外(只容許 VHF PTT)與比外框時扣掉頁首變高(dh)的作法都拿掉:
  // 頁首高度、側欄與下方一列的外框在四種狀態直接比(E09 有橫幅也比),航跡圖在沒有橫幅的狀態之間直接比;有橫幅時另在同一個 evaluate 裡把橫幅拿掉再量一次,
  // 側欄外框必須與有橫幅時相同、航跡圖外框回到與剛開始相同。最後按「結束練習」:結束頁沒有頂列,這幾種狀態回到頁首。
  test.setTimeout(300_000);
  const errors = new PageErrors(page);
  const VPS = [
    { width: 1093, height: 614 },
    { width: 1280, height: 720 },
    { width: 1366, height: 768 },
  ];
  type Box = { x: number; y: number; w: number; h: number } | null;
  type StripBadgeProbe = { key: string; text: string; title: string; clipped: boolean };
  type StripProbe = {
    strip: number;
    tops: number;
    valClipped: boolean;
    timeCaution: boolean;
    boxes: { plot: Box; side: Box; actions: Box };
    header: number;
    /** 頁首狀態區(.alarms)各項的文字 */
    headerItems: string[];
    banner: boolean;
    badges: StripBadgeProbe[];
    report: LayoutReport;
    /** 有橫幅時:同一刻把橫幅拿掉(display: none、拿掉 has-voice)再量的外框與判定 */
    noBanner: { boxes: { plot: Box; side: Box; actions: Box }; report: LayoutReport } | null;
    /** 同一刻的狀態(未確認警報、階段)與「警報未確認 N」「階段」「+N」徽章的 class(第三十九輪之三;STRIP_TONE) */
    tone: StripTone;
  };
  // 徽章是否被裁:裁切框是徽章區的 .sblist(overflow: hidden;在數值區右緣 + 10 px 的 margin 之後),上下左右都比,另比視窗右緣與文字是否比徽章寬。
  // 審查 REV39-2:原本比的是頂列外框與數值區右緣,徽章左邊被 .sblist 切掉 ≤ 10 px 時抓不到(下面 probeSelfCheck 確認這個判定抓得到)
  const BADGE_CLIPPED = `((e, lr) => {
    const r = e.getBoundingClientRect();
    return r.left < lr.left - 0.5 || r.right > lr.right + 0.5 || r.top < lr.top - 0.5 || r.bottom > lr.bottom + 0.5
      || r.right > document.documentElement.clientWidth || e.scrollWidth > e.clientWidth + 1;
  })`;
  // 一次 evaluate 量完(中間不會有狀態幀更新畫面)。有語音 / 訊息橫幅時另量「橫幅暫時拿掉」的外框與版面判定(側欄外框不因橫幅改變)
  const probe = (): Promise<StripProbe> =>
    page.evaluate(`(() => {
      const probe = ${probeLayout.toString()};
      const badgeClipped = ${BADGE_CLIPPED};
      const stripTone = ${STRIP_TONE};
      const spec = ${JSON.stringify(SIMPLE_RUN_LAYOUT)};
      const app = document.querySelector('brm-instructor-app').shadowRoot;
      const stage = app.querySelector('.stage.running');
      const strip = stage.querySelector('.strip');
      const r1 = (n) => Math.round(n * 10) / 10;
      const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: r1(r.left), y: r1(r.top), w: r1(r.width), h: r1(r.height) }; };
      const sr = strip.getBoundingClientRect();
      // 數值區各項:帶標籤(.l)的 span(修改前直接在頂列下,修改後在 .vals 下)
      const vals = Array.from(strip.querySelectorAll('span')).filter((e) => e.querySelector(':scope > .l'));
      const outside = (r) => r.right > sr.right + 0.5 || r.bottom > sr.bottom + 0.5 || r.top < sr.top - 0.5 || r.left < sr.left - 0.5;
      const sblist = strip.querySelector('.sblist');
      const lr = sblist ? sblist.getBoundingClientRect() : sr;
      const badges = Array.from(strip.querySelectorAll('[data-strip-badge]')).map((e) => ({ key: e.dataset.stripBadge, text: e.textContent.trim(), title: e.title, clipped: badgeClipped(e, lr) }));
      const banner = stage.querySelector('.voice-banner');
      const boxes = () => ({ plot: box(stage.querySelector('brm-track-plot')), side: box(stage.querySelector('.side')), actions: box(stage.querySelector('.actions')) });
      let noBanner = null;
      if (banner) {
        const had = stage.classList.contains('has-voice');
        const prev = banner.style.display;
        banner.style.display = 'none';
        stage.classList.remove('has-voice');
        try { noBanner = { boxes: boxes(), report: probe(spec) }; } finally { banner.style.display = prev; if (had) stage.classList.add('has-voice'); }
      }
      return {
        strip: r1(sr.height),
        tops: new Set(vals.map((e) => Math.round(e.getBoundingClientRect().top))).size,
        valClipped: vals.length !== 7 || vals.some((e) => outside(e.getBoundingClientRect())),
        timeCaution: !!vals[0] && !!vals[0].querySelector('.v.caution'),
        boxes: boxes(),
        header: r1(app.querySelector('header').getBoundingClientRect().height),
        headerItems: Array.from(app.querySelectorAll('header .alarms > *')).map((e) => e.textContent.trim()),
        banner: !!banner,
        badges,
        report: probe(spec),
        noBanner,
        tone: stripTone(document.querySelector('brm-instructor-app')),
      };
    })()`);
  /** 頂列連續兩次量到相同(高度、徽章、外框)才回傳;徽章的排法要等 ResizeObserver 與實際寬度回饋,第一幀還沒有量到可用寬度 */
  const settled = async (): Promise<StripProbe> => {
    let prev = '';
    let p = await probe();
    for (let i = 0; i < 40; i++) {
      const sig = JSON.stringify([p.strip, p.badges.map((b) => `${b.key}:${b.text}`), p.boxes]);
      if (sig === prev) return p;
      prev = sig;
      await page.waitForTimeout(250);
      p = await probe();
    }
    return p;
  };
  const startH = new Map<number, number>();
  // 頁首不應該再出現的六種狀態(頂列的徽章已經顯示;instructor-app.ts renderHeader 的 inStrip)
  const STRIP_STATE_IN_HEADER = /^(已凍結|擱淺|故障:|階段 |警報未確認 |BNWAS 第)/;
  const startProbe = new Map<number, StripProbe>();
  // 徽章本身,或「+N」的 title(「+N」放不下時收起來的各項接在最後一個徽章的 title;lib/strip-badges.ts moreHidden)
  const has = (p: StripProbe, key: string, detail: RegExp) => p.badges.some((b) => b.key === key) || p.badges.some((b) => detail.test(b.title));
  // 判定自我檢查(審查 REV39-2):把一個徽章移到 .sblist 左緣外 5 px(仍在數值區右緣的右邊),BADGE_CLIPPED 必須判定被裁;同一個 evaluate 內還原
  const probeSelfCheck = (): Promise<{ moved: boolean; clipped: boolean; rightOfVals: boolean }> =>
    page.evaluate(`(() => {
      const badgeClipped = ${BADGE_CLIPPED};
      const strip = document.querySelector('brm-instructor-app').shadowRoot.querySelector('.stage.running .strip');
      const lr = strip.querySelector('.sblist').getBoundingClientRect();
      const valsRight = strip.querySelector('.vals').getBoundingClientRect().right;
      const e = strip.querySelector('[data-strip-badge]');
      if (!e) return { moved: false, clipped: false, rightOfVals: false };
      const before = badgeClipped(e, lr);
      const prev = e.style.transform;
      e.style.transform = 'translateX(' + (lr.left - 5 - e.getBoundingClientRect().left) + 'px)';
      try {
        const r = e.getBoundingClientRect();
        return { moved: !before && Math.abs(r.left - (lr.left - 5)) < 0.6, clipped: badgeClipped(e, lr), rightOfVals: r.left > valsRight + 0.5 };
      } finally { e.style.transform = prev; }
    })()`);
  const check = async (state: string, expectFrozen: boolean, extra: (p: StripProbe, where: string) => Promise<void> | void) => {
    for (const vp of VPS) {
      await page.setViewportSize(vp);
      const p = await settled();
      const where = `${state} ${vp.width}×${vp.height}`;
      // 1. 頂列一行、高度固定(不高於原本一行的 39 px)、數值區 7 項都在頂列內
      expect(p.strip, `${where} 頂列高度(px)`).toBeLessThanOrEqual(39.5);
      expect(p.tops, `${where} 數值區各項在同一行`).toBe(1);
      expect(p.valClipped, `${where} 數值區被裁或少了項目`).toBe(false);
      if (state === '剛開始') {
        startH.set(vp.width, p.strip);
        startProbe.set(vp.width, p);
      }
      expect(p.strip, `${where} 頂列高度與剛開始相同(px)`).toBe(startH.get(vp.width));
      // 頁首:不列出頂列已有的六種狀態(第三十九輪之二),高度與剛開始相同(修改前 E09 失電後頁首列出五個故障、階段與警報,1093 寬 65.6 → 67.6 px)
      const s0 = startProbe.get(vp.width)!;
      expect(p.headerItems.filter((t) => STRIP_STATE_IN_HEADER.test(t)), `${where} 頁首重複頂列的狀態`).toEqual([]);
      expect(p.header, `${where} 頁首高度與剛開始相同(px)`).toBe(s0.header);
      // 側欄 / 下方一列的外框在每個狀態都與剛開始相同(有語音 / 訊息橫幅的 E09 也是);航跡圖在沒有橫幅的狀態之間相同
      expect({ side: p.boxes.side, actions: p.boxes.actions }, `${where} 側欄 / 下方一列的外框`).toEqual({ side: s0.boxes.side, actions: s0.boxes.actions });
      if (!p.banner) expect(p.boxes.plot, `${where} 航跡圖的外框`).toEqual(s0.boxes.plot);
      else {
        // 有橫幅:同一刻把橫幅拿掉,側欄外框不變(橫幅只佔航跡圖那一欄)、航跡圖回到與剛開始相同、判定仍 0 項
        expect(p.noBanner!.boxes.side, `${where} 橫幅拿掉時的側欄外框(與有橫幅時相同)`).toEqual(p.boxes.side);
        expect(p.noBanner!.boxes.plot, `${where} 橫幅拿掉時的航跡圖外框(與剛開始相同)`).toEqual(s0.boxes.plot);
        expect(layoutFailures(p.noBanner!.report), `${where} 橫幅拿掉時的版面問題`).toEqual([]);
      }
      // 2. 版面判定 0 項(每一格都是,沒有例外;第三十九輪第一段在 E09 失電後的 1093×614 容許「VHF PTT」一項 —— 橫幅那一列橫跨兩欄把側欄壓矮)
      const fails = layoutFailures(p.report);
      expect(fails, `${where} 版面問題`).toEqual([]);
      // 3. 徽章:不被裁;「擱淺」「警報未確認 N」永遠直接顯示;凍結時模擬時間標 caution
      expect(p.badges.filter((b) => b.clipped).map((b) => b.text), `${where} 被裁的徽章`).toEqual([]);
      expect(p.timeCaution, `${where} 模擬時間的 caution 顏色`).toBe(expectFrozen);
      expect(has(p, 'frozen', /^已凍結/m), `${where} 已凍結的徽章或「+N」`).toBe(expectFrozen);
      await extra(p, where);
      test.info().annotations.push({ type: '簡化模式頂列(第三十九輪)', description: `${where}:${p.strip} px;頁首 ${p.header} px ${JSON.stringify(p.headerItems)};橫幅 ${p.banner};徽章 ${JSON.stringify(p.badges.map((b) => b.text))};判定 ${JSON.stringify(fails)}` });
    }
  };
  // 各狀態的最高未確認等級(第三十九輪之三):案例要真的走到 warning(只有起動空氣低壓)與 alarm(E09 失電後)兩支
  const tops = new Set<string>();
  const alertsBadge = (p: StripProbe, where: string, min: number) => {
    const a = p.badges.find((b) => b.key === 'alerts');
    expect(a?.text, `${where} 「警報未確認 N」直接顯示`).toMatch(/^警報未確認 \d+$/);
    expect(Number(a!.text.split(' ')[1]), `${where} 未確認警報數`).toBeGreaterThanOrEqual(min);
    // 顏色跟最高的未確認等級(預期值由同一刻狀態的警報清單算出;徽章文字的 N 與狀態的未確認筆數相同,畫的是這一刻的狀態)、階段 emergency 是 alarm
    expect(stripToneMismatch(p.tone), `${where} 頂列徽章的顏色(未確認:${p.tone.ids.join(', ')};階段 ${p.tone.phase})`).toEqual([]);
    if (p.tone.top) tops.add(p.tone.top);
  };
  const start = async (id: string) => {
    await page.setViewportSize(VPS[2]!);
    await page.goto(instructorUrl(env, { mode: 'simple' }));
    await waitConnected(page);
    const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
    await item.scrollIntoViewIfNeeded();
    await item.click();
    const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 的狀態幀`);
    await scenarioLoadButton(page).click();
    await loaded;
    await page.locator('.stage.briefing .actions button.start').click({ timeout: 15_000 });
    await expect(page.locator('.stage.running')).toBeVisible();
  };
  const simFor = async (seconds: number, what: string) => {
    const t0 = (await core.nextState()).t;
    await core.waitState((s) => s.t >= t0 + seconds, 20_000, what);
  };
  const freeze = page.locator('.stage.running .actions button.freeze');
  try {
    // 剛開始(E05,模擬 ≥ 2 s:ROT 等讀數已經出現)
    await start('E05_pilot_traffic');
    await core.waitState((s) => s.t >= 2, 15_000, '模擬 2 s');
    await check('剛開始', false, (p, where) => expect(p.badges, `${where} 沒有狀態時沒有徽章`).toEqual([]));
    // 一個未確認警報:停俥再進車 12 次 → 起動空氣低壓
    for (let i = 0; i < 12; i++) {
      core.send({ type: 'telegraph', value: 'STOP' });
      core.send({ type: 'telegraph', value: 'DSAH' });
    }
    await core.waitState((s) => ((s['alerts'] as { id: string }[] | undefined) ?? []).some((a) => a.id === 'startAirLow'), 15_000, 'startAirLow 成立');
    await simFor(2, '警報後模擬 2 s');
    await check('一個未確認警報', false, (p, where) => alertsBadge(p, where, 1));
    // 第四十一輪:日間主題頂列的「警報未確認 N」徽章(一般底色上的警告墨色字與外框)對比
    await expectDayContrast(page, ['.stage.running .strip'], '簡化模式頂列(一個未確認的警告)', ['warning']);
    const self = await probeSelfCheck();
    expect(self, '判定自我檢查:徽章左邊被 .sblist 切掉 5 px(仍在數值區右邊)時判定為被裁').toEqual({ moved: true, clipped: true, rightOfVals: true });
    // 已凍結 + 警報
    await freeze.click();
    await expect(freeze).toHaveText('恢復');
    await core.waitState((s) => s.flags?.frozen === true, 10_000, '凍結');
    await check('已凍結 + 警報', true, (p, where) => alertsBadge(p, where, 1));
    await freeze.click();
    await core.waitState((s) => s.flags?.frozen === false, 10_000, '恢復');
    // E09 失電後:多個故障 + 多個警報(+ 階段)
    await start('E09_blackout');
    core.send({ type: 'triggerTimeline', args: { id: 'blackout', force: true } });
    const st = await core.waitState(
      (s) => ((s['alerts'] as unknown[] | undefined) ?? []).length >= 2 && ((s['faults'] as unknown[] | undefined) ?? []).length >= 2,
      20_000,
      'E09 失電(多個故障與警報)',
    );
    await simFor(2, '失電後模擬 2 s');
    const now = await core.nextState();
    const faults = ((now['faults'] as string[] | undefined) ?? (st['faults'] as string[]));
    const phase = (now.scenario as { phase?: string } | undefined)?.phase;
    expect(faults.length, 'E09 失電後的故障數').toBeGreaterThanOrEqual(2);
    await check('E09 失電後', false, (p, where) => {
      alertsBadge(p, where, 2);
      // 多個故障合成一個「故障 N」(或收進「+N」);title 列出每一個故障(中文名稱(id))
      const titles = p.badges.filter((b) => b.key === 'faults' || b.key === 'more').map((b) => b.title).join('\n');
      expect(has(p, 'faults', /^故障 \d+ 項:/m), `${where} 故障的徽章或「+N」`).toBe(true);
      for (const f of faults) expect(titles, `${where} 故障 ${f} 列在 title`).toContain(f);
      const fb = p.badges.find((b) => b.key === 'faults');
      if (fb) expect(fb.text, `${where} 故障合成一個徽章`).toBe(`故障 ${faults.length}`);
      if (phase && phase !== 'normal') expect(has(p, 'phase', new RegExp(`^情境階段 ${phase}$`, 'm')), `${where} 階段 ${phase} 的徽章或「+N」`).toBe(true);
    });
    expect([...tops].sort(), '四種狀態裡的最高未確認等級(warning:起動空氣低壓;alarm:E09 失電後)').toEqual(['alarm', 'warning']);
    // 徽章區窄到一小行只放得下一個徽章(審查 REV39-1;1093×614,E09 失電後再擱淺,以只加在徽章上的字距模擬很寬的字型、逐級加大):
    // 「擱淺」「警報未確認 N」永遠在看得到的前兩小行、右端(數字那一側)與中央點得到(比徽章區寬時左邊被裁是預期的);「+N」畫出來時也看得到;
    // 收起來的每一項都在某個徽章的 title。原本「+N」固定插在第一個固定徽章之後,一小行只放得下一個時「警報未確認 N」落在看不到的第三小行。
    // 不凍結:字距只改徽章的寬度,要有狀態幀觸發重繪,畫面才會以徽章的實際寬度重排(instructor-app.ts observeStrip)
    await page.setViewportSize(VPS[0]!);
    core.send({ type: 'setEnvironment', args: { waterDepth: 2 } });
    await core.waitState((s) => (s.flags as { aground?: boolean } | undefined)?.aground === true, 60_000, 'E09 擱淺');
    // 第四十四輪:擱淺時核心自動凍結(主控程序預設開)。頂列的「已凍結:擱淺」徽章(放不下時收進「+N」,原因在 title);
    // 按【恢復】接著走 —— 船仍在淺處,不會再自動凍結,下面的檢查照舊在模擬執行中做
    await core.waitState((s) => s.flags?.frozen === true && (s.flags as { autoFreezeCause?: string }).autoFreezeCause === 'grounding', 10_000, 'E09 擱淺自動凍結');
    await expect
      .poll(async () => (await page.locator('.stage.running .strip [data-strip-badge]').evaluateAll((es) => es.map((e) => (e as HTMLElement).title))).join('\n'), {
        message: 'E09 擱淺自動凍結:徽章或「+N」的 title 有原因',
      })
      .toContain('擱淺,自動凍結:按【恢復】繼續');
    await expect(freeze).toHaveText('恢復');
    await freeze.click();
    await core.waitState((s) => s.flags?.frozen === false, 10_000, 'E09 擱淺自動凍結後按恢復');
    await simFor(1, '擱淺後模擬 1 s');
    expect((await core.nextState()).flags?.frozen, 'E09 擱淺後恢復:不再自動凍結').toBe(false);
    type Pin = { inRows: boolean; right: boolean; center: boolean; wider: boolean } | null;
    /** header:頁首 .alarms 各項的文字(簡化模式執行中擱淺只在頂列,頁首不重複;審查 REV39b-1 —— 前面四種狀態都沒有擱淺,這裡是案例裡唯一真的擱淺的地方) */
    type Wide = { aground: Pin; alerts: Pin; more: Pin; titles: string; overflow: boolean; count: number; header: string[] };
    const wide = (): Promise<Wide> =>
      page.evaluate(`(() => {
        const root = document.querySelector('brm-instructor-app').shadowRoot;
        const strip = root.querySelector('.stage.running .strip');
        const sblist = strip.querySelector('.sblist');
        const lr = sblist.getBoundingClientRect();
        const pin = (key) => {
          const e = strip.querySelector('[data-strip-badge="' + key + '"]');
          if (!e) return null;
          const r = e.getBoundingClientRect();
          const y = (r.top + r.bottom) / 2;
          const hit = (x) => { const h = root.elementFromPoint(x, y); return !!h && (h === e || e.contains(h)); };
          return { inRows: r.top >= lr.top - 0.5 && r.bottom <= lr.bottom + 0.5, right: hit(Math.min(r.right, lr.right) - 3),
            center: hit((Math.max(r.left, lr.left) + Math.min(r.right, lr.right)) / 2), wider: r.width > lr.width + 0.5 };
        };
        const all = Array.from(strip.querySelectorAll('[data-strip-badge]'));
        return { aground: pin('aground'), alerts: pin('alerts'), more: pin('more'), titles: all.map((e) => e.title).join('\\n'),
          overflow: sblist.classList.contains('overflow'), count: all.length,
          header: Array.from(root.querySelectorAll('header .alarms > *')).map((e) => e.textContent.trim()) };
      })()`);
    const ws = await core.nextState();
    const wsPhase = (ws.scenario as { phase?: string } | undefined)?.phase;
    const wsFaults = (ws['faults'] as string[] | undefined) ?? [];
    let reachedHidden = false;
    let reachedOverflow = false;
    try {
      for (const em of [0, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 6.5, 7, 8]) {
        await page.evaluate(`(() => { const root = document.querySelector('brm-instructor-app').shadowRoot; root.querySelector('style[data-e2e-wide]')?.remove();
          const st = document.createElement('style'); st.setAttribute('data-e2e-wide', ''); st.textContent = '.strip .sbadge { letter-spacing: ${em}em !important; }'; root.appendChild(st); })()`);
        await settled();
        let w = await wide();
        // 等排法定下來(實際寬度回饋需要幾幀):連續兩次相同
        for (let i = 0; i < 20; i++) {
          await page.waitForTimeout(250);
          const w2 = await wide();
          if (JSON.stringify(w2) === JSON.stringify(w)) break;
          w = w2;
        }
        const where = `徽章字距 ${em} em(1093×614,E09 失電後擱淺)`;
        // 頁首不重複頂列的狀態(第三十九輪之二;審查 REV39b-1:擱淺只有這一段真的成立,原本沒有檢查頁首)
        expect(w.header.filter((t) => STRIP_STATE_IN_HEADER.test(t)), `${where} 頁首重複頂列的狀態`).toEqual([]);
        for (const key of ['aground', 'alerts'] as const) {
          const b = w[key];
          expect(b, `${where} 「${key}」直接顯示`).not.toBeNull();
          expect({ inRows: b!.inRows, right: b!.right, center: b!.center }, `${where} 「${key}」在看得到的前兩小行、右端與中央點得到`).toEqual({ inRows: true, right: true, center: true });
        }
        if (w.more) expect({ inRows: w.more.inRows, center: w.more.center }, `${where} 「+N」看得到`).toEqual({ inRows: true, center: true });
        expect(w.titles, `${where} 已凍結以外的狀態都在 title:故障`).toMatch(/故障/);
        for (const f of wsFaults) expect(w.titles, `${where} 故障 ${f} 在 title`).toContain(f);
        if (wsPhase && wsPhase !== 'normal') expect(w.titles, `${where} 階段在 title`).toContain(`情境階段 ${wsPhase}`);
        if (w.overflow) reachedOverflow = true;
        if (w.overflow && !w.more) reachedHidden = true;
        test.info().annotations.push({ type: '簡化模式頂列徽章加字距(第三十九輪審查 REV39-1)', description: `${where}:${JSON.stringify({ ...w, titles: undefined })}` });
      }
    } finally {
      await page.evaluate(`document.querySelector('brm-instructor-app').shadowRoot.querySelector('style[data-e2e-wide]')?.remove()`);
    }
    // 掃描要真的走到「一小行只放得下一個徽章、+N 不畫」的情形,這個檢查才有意義
    expect({ reachedOverflow, reachedHidden }, '加字距掃描走到 overflow 與「+N」放不下').toEqual({ reachedOverflow: true, reachedHidden: true });
    // 練習結束(E09 失電後擱淺中按兩次「結束練習」):結束頁沒有頂列,擱淺、警報未確認、故障、階段回到頁首(第三十九輪之二只在執行中不重複)
    const endBtn = page.locator('.stage.running .actions button.end');
    await endBtn.click();
    await endBtn.click();
    await expect(page.locator('.stage.ended')).toBeVisible({ timeout: 15_000 });
    const endState = await core.nextState();
    const endFaults = (endState['faults'] as string[] | undefined) ?? [];
    const endPhase = (endState.scenario as { phase?: string } | undefined)?.phase;
    const headerAlarms = page.locator('header .alarms');
    await expect(headerAlarms.locator(':scope > *', { hasText: /^擱淺$/ }), '結束頁的頁首「擱淺」').toHaveCount(1);
    await expect(headerAlarms.locator(':scope > *', { hasText: /^警報未確認 \d+$/ }), '結束頁的頁首「警報未確認 N」').toHaveCount(1);
    expect(endFaults.length, '結束時的故障數').toBeGreaterThanOrEqual(1);
    await expect(headerAlarms.locator(':scope > *', { hasText: /^故障:/ }), '結束頁的頁首每個故障一項').toHaveCount(endFaults.length);
    if (endPhase && endPhase !== 'normal') await expect(headerAlarms.locator(':scope > *', { hasText: `階段 ${endPhase}` }), '結束頁的頁首階段').toHaveCount(1);
    errors.expectNone();
  } finally {
    if ((await freeze.count()) > 0 && (await freeze.textContent()) === '恢復') await freeze.click().catch(() => undefined);
    const back = 'E05_pilot_traffic';
    core.send({ type: 'loadScenario', value: scenarioPath(back), args: { id: back, path: scenarioPath(back) } });
    await core.waitState((s) => s.scenario?.id === back && s.t < 5, 30_000, `重新載入 ${back}`);
    await ensureRunning(core);
  }
});

/**
 * 簡化模式練習結束頁的幾何(第四十三輪 D):講評摘要內容(元件 shadow DOM 裡所有可見元素的外框聯集,含溢出)、
 * 講評引導問題 / 同儕評估提示兩段的外框,與左側面板的可見範圍。在 page.evaluate 的字串裡用:`(${DEBRIEF_GEOMETRY})()`。
 */
const DEBRIEF_GEOMETRY = `(() => {
  const root = document.querySelector('brm-instructor-app').shadowRoot;
  const panel = root.querySelector('.stage.ended .panel');
  const sum = panel.querySelector('brm-debrief-summary');
  const bb = panel.querySelector('brm-briefing-block');
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  const rects = Array.from(sum.shadowRoot.querySelectorAll('*')).map(vis).filter(Boolean);
  const sumBottom = Math.max(...rects.map((r) => r.bottom));
  const sumTop = Math.min(...rects.map((r) => r.top));
  const secs = bb ? Array.from(bb.shadowRoot.querySelectorAll('details')).map((d) => {
    const r = d.getBoundingClientRect();
    return { title: d.querySelector('summary').textContent.trim(), top: r.top, bottom: r.bottom };
  }) : [];
  const p = panel.getBoundingClientRect();
  return { sumTop, sumBottom, sumHostBottom: sum.getBoundingClientRect().bottom, secs, panelTop: p.top, panelBottom: p.bottom, scrollHeight: panel.scrollHeight, clientHeight: panel.clientHeight };
})`;
type DebriefGeometry = {
  sumTop: number;
  sumBottom: number;
  sumHostBottom: number;
  secs: { title: string; top: number; bottom: number }[];
  panelTop: number;
  panelBottom: number;
  scrollHeight: number;
  clientHeight: number;
};

test('簡化教官模式練習結束頁(第四十三輪;1280×720、1280×800、1366×768、1093×614、1600×900、1920×1080):講評摘要、講評引導問題、同儕評估提示上下排不重疊,面板捲動後每一段的標題與最後一條都看得到', async ({ page, env, core }) => {
  // 第四十二輪審查 F2:左側面板是直向 flex,講評摘要元件被壓到比內容矮,內容溢出外框,與下面的講評引導問題、同儕評估提示疊在一起。
  const errors = new PageErrors(page);
  const id = 'E01_baseline';
  await ensureRunning(core);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(instructorUrl(env, { mode: 'simple', vhf: false }));
  await waitConnected(page);
  try {
    const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
    await item.scrollIntoViewIfNeeded();
    await item.click();
    await page.locator('brm-scenario-panel button.load').click();
    await core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} 的狀態幀`);
    await page.locator('.stage.briefing .actions button.start').click();
    await core.waitState((s) => s.flags?.frozen === false, 10_000, '開始練習後恢復');
    await core.waitState((s) => s.t > 3, 30_000, '練習跑到 3 s');
    const end = page.locator('.stage.running .actions button.end');
    await end.click();
    await end.click();
    await expect(page.locator('.stage.ended')).toBeVisible();
    await expect(page.locator('.stage.ended brm-briefing-block')).toBeVisible();
    for (const [w, h] of [[1280, 720], [1280, 800], [1366, 768], [1093, 614], [1600, 900], [1920, 1080]] as const) {
      const what = `${w}×${h}`;
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(`(() => { document.querySelector('brm-instructor-app').shadowRoot.querySelector('.stage.ended .panel').scrollTop = 0; })()`);
      await page.waitForTimeout(150);
      const g = (await page.evaluate(`(${DEBRIEF_GEOMETRY})()`)) as DebriefGeometry;
      expect(g.secs.map((s) => s.title.replace(/\d+ 條$/, '').trim()), `${what}:結束頁列出講評引導問題與同儕評估提示`).toEqual(['講評引導問題', '同儕評估提示']);
      // 摘要內容(含溢出)不超出自己的元件、也不伸進下面的兩段;兩段彼此也不重疊
      expect(Math.round(g.sumBottom - g.sumHostBottom), `${what}:講評摘要內容沒有溢出元件外框`).toBeLessThanOrEqual(1);
      expect(Math.round(g.sumBottom - g.secs[0]!.top), `${what}:講評摘要與「講評引導問題」不重疊`).toBeLessThanOrEqual(0);
      expect(Math.round(g.secs[0]!.bottom - g.secs[1]!.top), `${what}:「講評引導問題」與「同儕評估提示」不重疊`).toBeLessThanOrEqual(0);
      // 每一段的標題捲動後看得到(在面板的可見範圍內),捲到底看得到最後一條
      for (const k of [0, 1] as const) {
        const box = (await page.evaluate(`(() => {
          const root = document.querySelector('brm-instructor-app').shadowRoot;
          const panel = root.querySelector('.stage.ended .panel');
          const s = panel.querySelector('brm-briefing-block').shadowRoot.querySelectorAll('details > summary')[${k}];
          s.scrollIntoView({ block: 'nearest' });
          const r = s.getBoundingClientRect();
          const p = panel.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, pTop: p.top, pBottom: p.bottom };
        })()`)) as { top: number; bottom: number; pTop: number; pBottom: number };
        expect(box.top >= box.pTop - 1 && box.bottom <= box.pBottom + 1, `${what}:第 ${k + 1} 段的標題捲動後在面板內 ${JSON.stringify(box)}`).toBe(true);
      }
      const last = (await page.evaluate(`(() => {
        const root = document.querySelector('brm-instructor-app').shadowRoot;
        const panel = root.querySelector('.stage.ended .panel');
        panel.scrollTop = panel.scrollHeight;
        const items = panel.querySelector('brm-briefing-block').shadowRoot.querySelectorAll('details li');
        const r = items[items.length - 1].getBoundingClientRect();
        const p = panel.getBoundingClientRect();
        return { bottom: r.bottom, pBottom: p.bottom, winH: window.innerHeight };
      })()`)) as { bottom: number; pBottom: number; winH: number };
      expect(last.bottom <= last.pBottom + 1 && last.bottom <= last.winH, `${what}:捲到底看得到最後一條 ${JSON.stringify(last)}`).toBe(true);
      // 下方的【下載紀錄 JSON】【講評報告】【新練習】不必捲動就點得到
      await page.locator('.stage.ended .actions button.open-report').click({ trial: true });
      await page.locator('.stage.ended .actions button.download').click({ trial: true });
    }
    errors.expectNone();
  } finally {
    // 結束練習後核心停在已結束(恢復不會再跑):重新載入預設情境再確認執行中(同頂列徽章案例)
    await page.setViewportSize({ width: 1366, height: 768 });
    const back = 'E05_pilot_traffic';
    core.send({ type: 'loadScenario', value: scenarioPath(back), args: { id: back, path: scenarioPath(back) } });
    await core.waitState((s) => s.scenario?.id === back && s.t < 5, 30_000, `重新載入 ${back}`);
    await ensureRunning(core);
  }
});
