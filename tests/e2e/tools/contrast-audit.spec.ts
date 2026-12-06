// 狀態色對比的全站量測工具(第四十一輪;不在端對端套件裡跑 —— playwright.config.ts 的 testDir 是 specs/)。
// 用法(在專案根目錄;與端對端相同的真實核心與網頁伺服,會先啟動核心):
//   E2E_PORT_BASE=<埠> E2E_CHROMIUM=/opt/pw-browsers/chromium bash tools/run-e2e.sh --skip-build -- -c tools/contrast.config.ts --trace off
// 環境變數(都選填):
//   CONTRAST_OUT       輸出資料夾(預設 build/e2e/contrast);每個「頁面 × 狀態 × 主題」一行 JSON 寫進 <OUT>/<TAG>.jsonl
//   CONTRAST_TAG       輸出檔名(預設 audit)
//   CONTRAST_WEB       另一份網頁建置輸出的資料夾(絕對路徑):這支工具自己的靜態伺服器(E2E_PORT_BASE + 15)提供,頁面網址改到那裡;
//                      同一個核心可量修改前 / 修改後兩份建置
//   CONTRAST_THEMES    逗號分隔的主題(預設 day,dusk,night)
//   CONTRAST_VIEWPORT  視窗(預設 1366x768)
//   CONTRAST_SHOTS=1   每個狀態另存一張日間主題的截圖(<OUT>/<TAG>-shots/);CONTRAST_DSF=2 以 2 倍像素比截圖
//   CONTRAST_BOXES=1   另把每一個元素的外框(x、y、寬、高)寫進 <OUT>/<TAG>-boxes.jsonl(修改前後的版面比對;tools/contrast-report.mjs)
// 代表狀態:駕駛台與教官站以「實例屬性蓋過 Lit 的存取子」把狀態固定成合成的狀態(與 01-bridge 的「最壞的頁首」相同手法),
// 其他用真實核心的指令(注入故障)或夾具紀錄。每一個狀態量完三種主題(只換 <html data-theme>,狀態不變)。
// 摘要與前後比對:node tools/contrast-report.mjs <OUT>/<TAG>.jsonl(docs/design/web-layout.md「狀態色的用法」)。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { OUT as E2E_OUT, ROOT, bridgeUrl, ecdisUrl, instructorUrl, radarUrl, reportUrl, webBase, type E2eEnv } from '../support/env.ts';
import { ensureRunning, ensureScenario, expect, test } from '../support/fixtures.ts';
import { auditContrast, type ContrastAudit } from '../support/contrast.ts';
import { overrideConning } from '../support/layout.ts';
import { scenarioLoadButton, waitConnected } from '../support/pages.ts';
import { VhfPeer } from '../support/vhf.ts';
import type { CoreClient } from '../support/ws.ts';
import { CONNING_ROLL, CONNING_TWO_ROW_ROUTE, CONNING_TWO_ROW_SEA, CONNING_TWO_ROW_STATUSES } from '../support/conning-values.ts';

const OUT = process.env['CONTRAST_OUT'] ?? path.join(E2E_OUT, 'contrast');
const TAG = process.env['CONTRAST_TAG'] ?? 'audit';
const WEB = process.env['CONTRAST_WEB'] ?? '';
const THEMES = (process.env['CONTRAST_THEMES'] ?? 'day,dusk,night').split(',').filter(Boolean);
const [VW, VH] = (process.env['CONTRAST_VIEWPORT'] ?? '1366x768').split('x').map(Number) as [number, number];
const BOXES = process.env['CONTRAST_BOXES'] === '1';
/** 每個狀態另存一張日間主題的截圖(<OUT>/<TAG>-shots/;修改前後並排比對用)與截圖的像素比 */
const SHOTS = process.env['CONTRAST_SHOTS'] === '1';
const DSF = Number(process.env['CONTRAST_DSF'] ?? '1');
test.use({ deviceScaleFactor: DSF });
/** 範圍外的圖面(canvas 本來就不量;這裡只列 DOM / SVG 的圖面) */
const EXCLUDE: string[] = [];

test.setTimeout(240_000);

test.beforeAll(() => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of [`${TAG}.jsonl`, `${TAG}-boxes.jsonl`]) fs.rmSync(path.join(OUT, f), { force: true });
});

test.beforeEach(async ({ page, env }) => {
  await page.setViewportSize({ width: VW, height: VH });
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[console.error] ${m.text()}`);
  });
  if (!WEB) return;
  // 另一份建置:由這支工具自己的靜態伺服器提供(E2E_PORT_BASE + 15),頁面的網址改到那裡(page.route 回應的頁面被 Chromium 當成
  // 公開網路來源,連 127.0.0.1 的核心會被 Local Network Access 擋下,所以不用 route)
  await ensureStaticServer();
  const from = webBase(env);
  const to = `http://127.0.0.1:${STATIC_PORT}`;
  const goto = page.goto.bind(page);
  page.goto = ((url: string, opts?: Parameters<Page['goto']>[1]) => goto(url.startsWith(from) ? to + url.slice(from.length) : url, opts)) as Page['goto'];
});

const STATIC_PORT = Number(process.env['E2E_PORT_BASE'] ?? '20900') + 15;
let staticServer: http.Server | null = null;
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
function ensureStaticServer(): Promise<void> {
  if (staticServer) return Promise.resolve();
  staticServer = http.createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    const file = path.join(WEB, decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname));
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => staticServer!.listen(STATIC_PORT, '127.0.0.1', () => r()));
}
test.afterAll(() => {
  staticServer?.close();
  staticServer = null;
});

const withTheme = (url: string, theme = 'day'): string => `${url}${url.includes('?') ? '&' : '?'}theme=${theme}`;
const frames = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** 每個主題量一次(只換 data-theme;狀態不變) */
async function auditAllThemes(page: Page, pageName: string, state: string): Promise<void> {
  for (const theme of THEMES) {
    await page.evaluate((t) => {
      document.documentElement.dataset['theme'] = t;
    }, theme);
    await frames(page);
    await page.waitForTimeout(150);
    const audit: ContrastAudit = await page.evaluate(auditContrast, { exclude: EXCLUDE, rules: true });
    expect(audit.theme, '量測時的主題').toBe(theme);
    fs.appendFileSync(path.join(OUT, `${TAG}.jsonl`), JSON.stringify({ page: pageName, state, theme, viewport: `${VW}x${VH}`, audit }) + '\n');
    if (SHOTS && theme === 'day') {
      const dir = path.join(OUT, `${TAG}-shots`);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `${pageName}--${state.replace(/[^\w.-]+/g, '_')}.png`), animations: 'disabled' });
    }
    if (BOXES) {
      const boxes = await page.evaluate(captureBoxes);
      fs.appendFileSync(path.join(OUT, `${TAG}-boxes.jsonl`), JSON.stringify({ page: pageName, state, theme, viewport: `${VW}x${VH}`, boxes }) + '\n');
    }
  }
  await page.evaluate(() => {
    document.documentElement.dataset['theme'] = 'day';
  });
}

/** 頁面內:每一個元素(含 shadow DOM)的外框,以結構路徑為鍵(0.01 px) */
function captureBoxes(): Record<string, [number, number, number, number]> {
  const out: Record<string, [number, number, number, number]> = {};
  const r2 = (n: number): number => Math.round(n * 100) / 100;
  const walk = (e: Element, key: string): void => {
    const b = e.getBoundingClientRect();
    out[key] = [r2(b.x), r2(b.y), r2(b.width), r2(b.height)];
    if (e.shadowRoot) Array.from(e.shadowRoot.children).forEach((c, i) => walk(c, `${key}/#${i}${c.tagName.toLowerCase()}`));
    Array.from(e.children).forEach((c, i) => walk(c, `${key}/${i}${c.tagName.toLowerCase()}`));
  };
  walk(document.documentElement, 'html');
  return out;
}

// ------------------------------------------------------------------ 合成狀態
type Alert = Record<string, unknown>;
const alert = (id: string, number: number, priority: string, state: string, source: string, text: string, extra: Partial<Alert> = {}): Alert => ({
  id,
  number,
  priority,
  category: 'B',
  source,
  state,
  text,
  raisedAt_s: 30 + number,
  escalated: false,
  count: 1,
  audible: state === 'activeUnacknowledged' && priority !== 'caution',
  station: 'bridge',
  ...extra,
});
/** 警報面板的代表:四種優先序 × 未確認 / 已確認,另有靜音、已解除待確認、責任轉移 */
const ALERTS_ALL: Alert[] = [
  alert('fireAlarmEngineRoom', 15, 'emergencyAlarm', 'activeUnacknowledged', 'fire', '機艙火警'),
  alert('steeringGear', 6, 'alarm', 'activeUnacknowledged', 'steering', '舵機故障'),
  alert('gyroFailure', 1, 'alarm', 'activeAcknowledged', 'gyro', '電羅經故障', { acknowledgedAt_s: 40 }),
  alert('mainEngine', 9, 'alarm', 'rectifiedUnacknowledged', 'engine', '主機故障'),
  alert('startingAirLow', 17, 'warning', 'activeUnacknowledged', 'engine', '起動空氣低壓'),
  alert('shallowWater', 20, 'warning', 'activeSilenced', 'echoSounder', '水深淺', { silencedUntil_s: 99999 }),
  alert('offHeading', 21, 'warning', 'activeAcknowledged', 'autopilot', '偏離航向', { acknowledgedAt_s: 41 }),
  alert('logFailure', 4, 'warning', 'activeUnacknowledged', 'log', '計程儀故障', { transferredTo: 'ecr', escalated: true }),
  alert('bnwas', 14, 'caution', 'activeUnacknowledged', 'bnwas', 'BNWAS 第 1 階段'),
  alert('headingMonitor', 22, 'caution', 'activeAcknowledged', 'gyro', '航向監視差異', { acknowledgedAt_s: 42 }),
];
const ALERTS_WARNING_ONLY: Alert[] = [
  alert('startingAirLow', 17, 'warning', 'activeUnacknowledged', 'engine', '起動空氣低壓'),
  alert('shallowWater', 20, 'warning', 'activeUnacknowledged', 'echoSounder', '水深淺'),
  alert('bnwas', 14, 'caution', 'activeUnacknowledged', 'bnwas', 'BNWAS 第 1 階段'),
];

interface HoldArg {
  sel: string;
  patch: Record<string, unknown>;
  props?: Record<string, unknown>;
}
/**
 * 頁面內:把 <sel> 元件(文件層)的 shipState 固定成「目前的狀態 + patch」(值為 null 的欄位刪除),props 的其他 @state 也一併固定
 * (以實例屬性蓋過 Lit 的存取子,之後每一幀的指定都被忽略)。
 */
function holdState(arg: HoldArg): Promise<void> {
  type El = HTMLElement & { shipState: Record<string, unknown>; requestUpdate(): void; updateComplete: Promise<unknown>; __base?: Record<string, unknown> };
  const el = document.querySelector(arg.sel) as El;
  if (!el.__base) el.__base = { ...el.shipState };
  const s: Record<string, unknown> = { ...el.__base };
  for (const [k, v] of Object.entries(arg.patch)) {
    if (v === null) delete s[k];
    else s[k] = v;
  }
  Object.defineProperty(el, 'shipState', { configurable: true, get: () => s, set: () => undefined });
  for (const [k, v] of Object.entries(arg.props ?? {})) Object.defineProperty(el, k, { configurable: true, get: () => v, set: () => undefined });
  el.requestUpdate();
  return el.updateComplete.then(() => new Promise<void>((r) => setTimeout(r, 300)));
}

/** 駕駛台 / 教官站共用的合成狀態:警報、碰撞、擱淺、能見度、感測器無效、舵與車鐘不符、自動舵不可用、UKC 低、起動空氣剩 3 次 */
function richPatch(alerts: Alert[], bnwasStage: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    alerts,
    flags: { frozen: false, aground: true, collision: true },
    visibility_nm: 0.4,
    faults: ['mainEngine', 'gyroFailure', 'steeringGear', 'fireAlarmEngineRoom', 'cargoHeatingFailure'],
    bnwas: { mode: 'on', active: true, stage: bnwasStage, dormant_s: 360, ...(bnwasStage < 3 ? { remaining_s: 12 } : {}) },
    sensors: { headingValid: false, positionValid: false, depthValid: false, stwValid: false, magneticHeading: 123 },
    autopilot: { enabled: false, setHeading: 90, rotLimit_degPerMin: 15, available: false },
    rudder: -5,
    rudderOrder: 20,
    rpm: 10,
    rpmOrder: 80,
    depthBelowKeel: 0.6,
    engine: { state: 'failed', startsRemaining: 3, load_pct: 0 },
    route: CONNING_TWO_ROW_ROUTE,
    ...extra,
  };
}

// ------------------------------------------------------------------ 駕駛台
test('駕駛台', async ({ page, env, core }) => {
  await ensureScenario(core, 'E13_tug_berthing_mailiao');
  await ensureRunning(core);
  await page.goto(withTheme(bridgeUrl(env)));
  await waitConnected(page);
  // VHF:他站的 DSC 遇險 / 緊急與文字訊息
  const peer = await VhfPeer.join(env, 'instructor');
  try {
    peer.text('E2E 對比量測');
    peer.dsc('distress', 'TEST');
    peer.dsc('urgency', 'TEST');
    await page.waitForTimeout(800);
    await page.evaluate(holdState, { sel: 'brm-app', patch: richPatch(ALERTS_ALL, 1) });
    await page.evaluate(overrideConning, { patch: { ...CONNING_TWO_ROW_STATUSES, route: { ...CONNING_TWO_ROW_ROUTE, xtd_m: -1800 }, visibility_nm: 0.2, ...CONNING_TWO_ROW_SEA, roll: CONNING_ROLL, depthBelowKeel: 0.6 }, config: { rudderMax_deg: 35 }, setHeading: 288 });
    await auditAllThemes(page, 'bridge', 'alerts-all+bnwas1+connected');
    await page.evaluate(holdState, { sel: 'brm-app', patch: richPatch(ALERTS_WARNING_ONLY, 2), props: { status: 'connecting', stale: false, banner: { text: '教官通知:警告等級的橫幅', severity: 'warning' } } });
    await auditAllThemes(page, 'bridge', 'warnings+bnwas2+connecting+banner-warning');
    await page.evaluate(holdState, { sel: 'brm-app', patch: richPatch(ALERTS_ALL, 3, { flags: { frozen: true, aground: true, collision: true } }), props: { status: 'disconnected', banner: { text: '教官通知:警報等級的橫幅', severity: 'alarm' } } });
    await auditAllThemes(page, 'bridge', 'alerts-all+bnwas3+disconnected+frozen+banner-alarm');
    await page.evaluate(holdState, { sel: 'brm-app', patch: richPatch([], 0), props: { status: 'connected', stale: true, banner: null } });
    await auditAllThemes(page, 'bridge', 'no-alerts+stale');
  } finally {
    peer.close();
  }
});

// ------------------------------------------------------------------ 教官站(完整)
test('教官站完整模式', async ({ page, env, core }) => {
  await ensureScenario(core, 'E13_tug_berthing_mailiao');
  await ensureRunning(core);
  await page.goto(withTheme(instructorUrl(env)));
  await waitConnected(page);
  await page.waitForTimeout(1500);
  await page.evaluate(holdState, { sel: 'brm-instructor-app', patch: richPatch(ALERTS_ALL, 3) });
  await auditAllThemes(page, 'instructor-full', 'alerts-all+bnwas3+faults');
  await page.evaluate(holdState, { sel: 'brm-instructor-app', patch: richPatch(ALERTS_WARNING_ONLY, 1), props: { status: 'connecting', stale: true } });
  await auditAllThemes(page, 'instructor-full', 'warnings+bnwas1+connecting+stale');
  // 核心拒絕載入的內嵌情境(情境面板的錯誤框)
  core.send({ type: 'loadScenario', args: { id: 'E2E_invalid', scenario: INVALID_INLINE } });
  await expect(page.locator('brm-scenario-panel .rejected')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(holdState, { sel: 'brm-instructor-app', patch: richPatch(ALERTS_ALL, 2), props: { status: 'disconnected', stale: false } });
  await auditAllThemes(page, 'instructor-full', 'scenario-rejected+disconnected');
});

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

// ------------------------------------------------------------------ 教官站(簡化)
async function startSimple(page: Page, env: E2eEnv, core: CoreClient, id: string, theme: string): Promise<void> {
  await page.goto(withTheme(instructorUrl(env, { mode: 'simple' }), theme));
  await waitConnected(page);
  const item = page.locator('brm-scenario-panel .list .item').filter({ hasText: id });
  await item.scrollIntoViewIfNeeded();
  await item.click();
  const loaded = core.waitState((s) => s.scenario?.id === id && s.t < 5, 30_000, `${id} load`);
  await scenarioLoadButton(page).click();
  await loaded;
  await auditAllThemes(page, 'instructor-simple', 'briefing');
  await page.locator('.stage.briefing .actions button.start').click({ timeout: 15_000 });
  await expect(page.locator('.stage.running')).toBeVisible();
  await core.waitState((s) => s.scenario?.id === id && s.t >= 2, 20_000, '模擬 2 s');
}

test('教官站簡化模式', async ({ page, env, core }) => {
  await startSimple(page, env, core, 'E13_tug_berthing_mailiao', 'day');
  await page.evaluate(holdState, { sel: 'brm-instructor-app', patch: richPatch(ALERTS_WARNING_ONLY, 0, { flags: { frozen: false } }) });
  await auditAllThemes(page, 'instructor-simple', 'running-warning-only');
  await page.evaluate(holdState, { sel: 'brm-instructor-app', patch: richPatch(ALERTS_ALL, 2) });
  await auditAllThemes(page, 'instructor-simple', 'running-alarm+N');
  await page.evaluate(holdState, { sel: 'brm-instructor-app', patch: richPatch(ALERTS_ALL, 3, { flags: { frozen: true, aground: true, collision: true } }) });
  await auditAllThemes(page, 'instructor-simple', 'running-frozen+alarm');
  // 結束練習 → 結束頁(講評摘要)
  await page.locator('.stage.running button.end').first().click();
  const confirm = page.locator('.stage.running button.confirm-end, .stage.running .confirm button').first();
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  if (await page.locator('.stage.ended').isVisible({ timeout: 5_000 }).catch(() => false)) await auditAllThemes(page, 'instructor-simple', 'ended');
});

// ------------------------------------------------------------------ 重播檢視
for (const fixture of ['record-E20_comprehensive_assessment_kaohsiung-core.jsonl', 'record-E07-core.jsonl', 'record-E13_tug_berthing_mailiao-core.jsonl']) {
  test(`重播檢視 ${fixture}`, async ({ page, env }) => {
    await page.goto(withTheme(instructorUrl(env, { mode: 'replay' })));
    await page.locator('brm-replay-view input.file-input').setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures', fixture));
    await expect(page.locator('brm-replay-view input.slider')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(500);
    await auditAllThemes(page, 'replay', `${fixture}:start`);
    // 時間軸最後(事件與評估都出現)
    const slider = page.locator('brm-replay-view input.slider');
    await slider.focus();
    await page.keyboard.press('End');
    await page.waitForTimeout(800);
    await auditAllThemes(page, 'replay', `${fixture}:end`);
  });
}

// ------------------------------------------------------------------ 情境編輯
test('情境編輯', async ({ page, env }) => {
  await page.goto(withTheme(instructorUrl(env)));
  await waitConnected(page);
  await page.locator('header button.view-editor').click();
  const editor = page.locator('brm-scenario-editor');
  await expect(editor).toBeVisible();
  await editor.locator('select.template').selectOption('E05_pilot_traffic');
  await editor.locator('button.apply-template').click();
  await auditAllThemes(page, 'editor', 'template-ok');
  const waves = editor.locator('input.waves-enabled');
  if (!(await waves.isChecked())) await waves.check();
  const hs = editor.locator('input.wv-hs');
  await hs.fill('-1');
  await hs.press('Tab');
  await expect(editor.locator('.issues .issue').first()).toBeVisible();
  await auditAllThemes(page, 'editor', 'validation-error');
  await hs.fill('2.5');
  await hs.press('Tab');
  // 升沉 / 縱搖啟用但沒有浪的提醒(警告)
  if (await waves.isChecked()) await waves.uncheck();
  const motion = editor.locator('input.seakeeping-enabled, input.motion-enabled').first();
  if (await motion.count()) {
    if (!(await motion.isChecked())) await motion.check();
    await page.waitForTimeout(300);
    await auditAllThemes(page, 'editor', 'warning-no-waves');
  }
});

// ------------------------------------------------------------------ 講評報告
test('講評報告', async ({ page, env }) => {
  await page.goto(withTheme(reportUrl(env)));
  const app = page.locator('brm-report-app');
  await expect(app).toContainText('開啟檔案');
  await app.locator('input.file-input').first().setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E20_comprehensive_assessment_kaohsiung-core.jsonl'));
  await expect(app.locator('.msg')).toContainText('已載入', { timeout: 20_000 });
  await page.waitForTimeout(500);
  const tabs = await app.locator('[role="tab"]').evaluateAll((els) => els.map((e) => e.className.split(/\s+/).find((c: string) => c.startsWith('tab-')) ?? ''));
  for (const t of tabs) {
    await app.locator(`[role="tab"].${t}`).click();
    await page.waitForTimeout(400);
    await auditAllThemes(page, 'report', `E20:${t}`);
    if (t === 'tab-form' && (await app.locator('.score-btn.s1').count())) {
      // 低分(1、2 分的按鈕為警告色底;低分的行為要素標籤為警告色字)
      await app.locator('.score-btn.s1').first().click();
      if ((await app.locator('.score-btn.s2').count()) > 1) await app.locator('.score-btn.s2').nth(1).click();
      await page.waitForTimeout(300);
      await auditAllThemes(page, 'report', `E20:${t}:low-scores`);
    }
    if (t === 'tab-admin' && (await app.locator('button.add-track').count())) {
      // 新增教官與學員各一列(效期未填:狀態欄與檢核提示)
      await app.locator('button.add-instructor').click();
      await app.locator('button.add-track').click();
      await page.waitForTimeout(300);
      await auditAllThemes(page, 'report', `E20:${t}:rows`);
    }
  }
  // 另一份(E07 舵機故障:警報紀錄表有警報)
  await app.locator('[role="tab"]').first().click();
  await app.locator('input.file-input').first().setInputFiles(path.join(ROOT, 'src/Instruments.Web/tests/fixtures/record-E07-core.jsonl'));
  await expect(app.locator('.msg')).toContainText('已載入', { timeout: 20_000 });
  await page.waitForTimeout(500);
  await auditAllThemes(page, 'report', 'E07:report');
});

// ------------------------------------------------------------------ ECDIS 與雷達(真實核心注入故障)
test('ECDIS', async ({ page, env, core }) => {
  await ensureScenario(core, 'F03_FSB1_channel');
  await ensureRunning(core);
  await page.goto(withTheme(ecdisUrl(env)));
  await expect(page.locator('brm-ecdis-app header .chip.ok')).toHaveText('已連線', { timeout: 15_000 });
  await page.waitForTimeout(3000);
  await auditAllThemes(page, 'ecdis', 'F03-xtd');
  try {
    core.send({ type: 'injectFault', value: 'aisFailure' });
    core.send({ type: 'injectFault', value: 'gpsFailure' });
    core.send({ type: 'injectFault', value: 'gyroFailure' });
    await page.waitForTimeout(4000);
    await auditAllThemes(page, 'ecdis', 'ais+gps+gyro-failure');
    const ackAll = page.locator('ecdis-alarm-panel').getByRole('button', { name: '全部確認' });
    if (await ackAll.isEnabled().catch(() => false)) {
      await ackAll.click();
      await page.waitForTimeout(500);
      await auditAllThemes(page, 'ecdis', 'acknowledged');
    }
  } finally {
    for (const f of ['aisFailure', 'gpsFailure', 'gyroFailure']) core.send({ type: 'clearFault', value: f });
  }
  await page.waitForTimeout(1500);
  await auditAllThemes(page, 'ecdis', 'cleared(rectified)');
});

test('雷達', async ({ page, env, core }) => {
  await ensureScenario(core, 'E05_pilot_traffic');
  await ensureRunning(core);
  await page.goto(withTheme(radarUrl(env)));
  await page.waitForTimeout(3000);
  await auditAllThemes(page, 'radar', 'E05-normal');
  try {
    core.send({ type: 'injectFault', value: 'gyroFailure' });
    core.send({ type: 'injectFault', value: 'gpsFailure' });
    await page.waitForTimeout(4000);
    await auditAllThemes(page, 'radar', 'gyro+gps-failure');
  } finally {
    for (const f of ['gyroFailure', 'gpsFailure']) core.send({ type: 'clearFault', value: f });
  }
  await page.waitForTimeout(1000);
});
