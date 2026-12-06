// 教官站主元件(happy-dom):重播檢視常駐 — 載入紀錄後切回「即時」再切回「重播檢視」,紀錄與時間軸位置仍在;
// 即時模式下事件流點擊只在重播檢視已載有紀錄時跳轉,未載入時不會把即時版面換成空白的重播頁。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defaultState } from '../src/lib/state-parser.js';
import type { ReplayView } from '../src/components/instructor/replay-view.js';
import type { SimEvent } from '../src/types/event.js';

type App = HTMLElement & { updateComplete: Promise<unknown> };

const line = (t: number) => JSON.stringify({ kind: 'state', state: { ...defaultState('FSB1'), t, tick: Math.round(t / 0.02), pos: { lat: 0, lon: 0, x: t, y: 0 } } });
const record = [
  JSON.stringify({ kind: 'header', version: 2, shipId: 'FSB1', dt: 0.02, scenario: { id: 'E01_baseline' } }),
  line(0),
  '{"kind":"event","tick":100,"event":{"kind":"frozen","tick":100,"t":2,"source":"instructor","seq":0}}',
  line(2),
  line(4),
  '{"kind":"footer","finalTick":200,"stateHash":"AB","lines":5,"inputs":0,"sha256":"CD"}',
].join('\n');

const seekEvent = (t: number): SimEvent => ({ kind: 'frozen', tick: Math.round(t / 0.02), t, source: 'instructor', seq: 0, visible: false, phase: 'normal' });

async function mountApp(query = '/?demo=1'): Promise<App> {
  history.replaceState(null, '', query); // 示範模式:不開 WebSocket
  const el = document.createElement('brm-instructor-app') as App;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

function headerButton(el: App, label: string): HTMLButtonElement {
  const btn = Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('header .seg[aria-label="檢視"] button')).find((b) => b.textContent?.trim() === label);
  if (!btn) throw new Error(`缺按鈕 ${label}`);
  return btn;
}

describe('教官站重播檢視常駐', () => {
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('切回即時再切回重播檢視:同一個元件、紀錄與時刻仍在', async () => {
    const app = await mountApp();
    const replay = app.shadowRoot!.querySelector('brm-replay-view') as (ReplayView & App) | null;
    expect(replay).not.toBeNull();
    expect(replay!.hasAttribute('hidden')).toBe(true);
    expect(app.shadowRoot!.querySelector('.full')!.hasAttribute('hidden')).toBe(false);
    replay!.loadText(record, 'r.jsonl');
    replay!.seekTo(2);
    expect(replay!.loaded).toBe(true);

    headerButton(app, '重播檢視').click();
    await app.updateComplete;
    expect(replay!.hasAttribute('hidden')).toBe(false);
    expect(app.shadowRoot!.querySelector('.full')!.hasAttribute('hidden')).toBe(true);

    headerButton(app, '即時').click();
    await app.updateComplete;
    expect(replay!.hasAttribute('hidden')).toBe(true);
    headerButton(app, '重播檢視').click();
    await app.updateComplete;
    const again = app.shadowRoot!.querySelector('brm-replay-view') as ReplayView & App;
    expect(again).toBe(replay);
    expect(again.loaded).toBe(true);
    expect(again.time).toBe(2);
  });

  it('即時模式的事件流點擊:未載入紀錄時不切換;已載入時切到重播檢視並跳至該時刻', async () => {
    const app = await mountApp();
    const replay = app.shadowRoot!.querySelector('brm-replay-view') as ReplayView & App;
    const stream = app.shadowRoot!.querySelector('brm-event-stream') ?? app;
    stream.dispatchEvent(new CustomEvent<SimEvent>('event-seek', { detail: seekEvent(2), bubbles: true, composed: true }));
    await app.updateComplete;
    expect(replay.hasAttribute('hidden')).toBe(true);
    expect(app.shadowRoot!.querySelector('.full')!.hasAttribute('hidden')).toBe(false);
    expect(replay.time).toBe(0);

    replay.loadText(record, 'r.jsonl');
    stream.dispatchEvent(new CustomEvent<SimEvent>('event-seek', { detail: seekEvent(4), bubbles: true, composed: true }));
    await app.updateComplete;
    await app.updateComplete;
    expect(replay.hasAttribute('hidden')).toBe(false);
    expect(replay.time).toBe(4);
  });
});

describe('教官站即時模式倒帶(restore)', () => {
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  type Internals = { onSimEvent(ev: SimEvent): void; onState(state: unknown, issues: string[]): void; stopSource(): void; restartExercise(): void; events: readonly SimEvent[]; alarmTargets: ReadonlySet<string> };
  /** 掛載後停掉示範來源並清空(示範運動學啟動時即推送狀態與 DEMO-01 的 cpaAlarm),改由測試直接餵狀態/事件 */
  const mountQuiet = async (): Promise<[App, Internals]> => {
    const app = await mountApp();
    const inner = app as unknown as Internals;
    inner.stopSource();
    inner.restartExercise();
    await app.updateComplete;
    return [app, inner];
  };
  const state = (t: number) => ({ ...defaultState('FSB1'), t, tick: Math.round(t / 0.02) });
  const cpa = (t: number, targetId: string, kind: 'cpaAlarm' | 'cpaClear' = 'cpaAlarm'): SimEvent => ({ kind, tick: Math.round(t / 0.02), t, source: 'traffic', seq: 0, visible: false, targetId });

  it('restore 後第一筆 tick 倒退的狀態:丟棄 t > restore tick × dt 的事件並重算 CPA 警報;restore 指令本身不改事件流', async () => {
    const [app, inner] = await mountQuiet();
    const plot = () => app.shadowRoot!.querySelector('brm-track-plot') as HTMLElement & { alarmTargets: ReadonlySet<string> };
    inner.onState(state(200), []);
    inner.onSimEvent(cpa(100, 'T0'));
    inner.onSimEvent(cpa(100.02, 'T1')); // tick 5001:倒帶 tick 與第一筆新狀態(tick 5002)之間的舊分支事件
    inner.onSimEvent(cpa(300, 'T2'));
    inner.onState(state(400), []);
    await app.updateComplete;
    expect([...inner.alarmTargets].sort()).toEqual(['T0', 'T1', 'T2']);
    expect([...plot().alarmTargets].sort()).toEqual(['T0', 'T1', 'T2']);

    app.dispatchEvent(new CustomEvent('sim-command', { detail: { type: 'restore', args: { tick: 5000 } }, bubbles: true, composed: true }));
    await app.updateComplete;
    expect(inner.events).toHaveLength(3); // 示範來源不倒帶:等核心真的倒退才處理
    inner.onState(state(100.04), []); // 核心倒帶後第一筆廣播(tick 5002)
    await app.updateComplete;
    expect(inner.events.map((e) => e.t)).toEqual([100]);
    expect([...inner.alarmTargets]).toEqual(['T0']);
    expect([...plot().alarmTargets]).toEqual(['T0']);
    // 倒帶後的新事件照常累積;再次 tick 倒退但無 restore 指令(例如核心自行倒帶)→ 以該狀態的 t 為倒帶點
    inner.onSimEvent(cpa(150, 'T3'));
    inner.onState(state(160), []);
    inner.onState(state(120), []);
    expect(inner.events.map((e) => e.t)).toEqual([100]);
    expect([...inner.alarmTargets]).toEqual(['T0']);
  });

  it('事件流超過上限擠掉 cpaAlarm 後,警報集合仍保留該目標;reset 清空', async () => {
    const [app, inner] = await mountQuiet();
    inner.onState(state(1), []);
    inner.onSimEvent(cpa(1, 'T1'));
    for (let i = 0; i < 2000; i++) inner.onSimEvent({ kind: 'message', tick: 100 + i, t: 2 + i * 0.02, source: 'timeline', seq: i, visible: false });
    expect(inner.events.some((e) => e.kind === 'cpaAlarm')).toBe(false);
    expect([...inner.alarmTargets]).toEqual(['T1']);
    app.dispatchEvent(new CustomEvent('sim-command', { detail: { type: 'reset' }, bubbles: true, composed: true }));
    await app.updateComplete;
    expect(inner.alarmTargets.size).toBe(0);
    expect(inner.events).toHaveLength(0);
  });
});

describe('教官站操舵模式(示範模式)', () => {
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('面板顯示示範的 state.steering;按鈕送出的指令進教官指令紀錄、模式變更進學員操作紀錄;應急操舵下自動舵被 commandRejected 標為核心拒絕', async () => {
    const app = await mountApp();
    const panel = app.shadowRoot!.querySelector('brm-steering-panel') as (HTMLElement & { updateComplete: Promise<unknown>; state: unknown }) | null;
    expect(panel).not.toBeNull();
    await panel!.updateComplete;
    expect(panel!.shadowRoot!.textContent).toContain('FU 隨動 · 泵 both');

    const click = async (sel: string) => {
      panel!.shadowRoot!.querySelector<HTMLButtonElement>(sel)!.click();
      await app.updateComplete;
      await panel!.updateComplete;
    };
    await click('button.mode-nfu');
    expect(panel!.shadowRoot!.textContent).toContain('NFU 非隨動 · 泵 both · 推桿放開');
    const commandLog = app.shadowRoot!.querySelector('brm-command-log') as HTMLElement & { entries: ReadonlyArray<{ command: { type: string; value?: unknown }; ack?: { ok: boolean; detail?: string } }> };
    expect(commandLog.entries.at(-1)!.command).toEqual({ type: 'steeringMode', value: 'nfu', args: { direction: 'stop' } });
    const opLog = app.shadowRoot!.querySelector('brm-operation-log') as HTMLElement & { events: ReadonlyArray<{ kind: string; label: string }> };
    expect(opLog.events.filter((e) => e.kind === 'steeringMode').map((e) => e.label)).toEqual(['操舵模式 FU 隨動 → NFU 非隨動(泵 both)']);

    await click('button.mode-emergency');
    await click('button.mode-autopilot'); // 停用中:不送
    expect(commandLog.entries.at(-1)!.command.value).toBe('emergency');
    // 直接送 autopilot 指令(學員站的自動舵面板)→ 示範核心發 commandRejected → 該筆標為核心拒絕
    app.dispatchEvent(new CustomEvent('sim-command', { detail: { type: 'autopilot', args: { enabled: true, heading: 90 } }, bubbles: true, composed: true }));
    await app.updateComplete;
    const last = commandLog.entries.at(-1)!;
    expect(last.command.type).toBe('autopilot');
    expect(last.ack).toMatchObject({ ok: false, detail: '應急操舵中不可自動舵' });
    expect(opLog.events.filter((e) => e.kind === 'steeringMode')).toHaveLength(2); // nfu、emergency 各一筆,事件與狀態不重複
  });

  it('簡化教官模式簡報頁有簡報結構區塊;規劃時間結束事件記入學員操作紀錄,按「開始練習」清紀錄時保留該筆(R7)', async () => {
    const app = await mountApp('/?demo=1&mode=simple');
    const scenarioPanel = app.shadowRoot!.querySelector('brm-scenario-panel') as App;
    expect(scenarioPanel.shadowRoot!.querySelector('brm-briefing-block')).not.toBeNull(); // 完整簡報區(非 compact)
    scenarioPanel.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!.click();
    await app.updateComplete;
    const briefingBlock = app.shadowRoot!.querySelector('.stage.briefing brm-briefing-block') as (App & { large: boolean }) | null;
    expect(briefingBlock).not.toBeNull();
    expect(briefingBlock!.hasAttribute('large')).toBe(true);
    briefingBlock!.dispatchEvent(new CustomEvent('planning-time-ended', { detail: { planningTimeMin: 5 }, bubbles: true, composed: true }));
    await app.updateComplete;
    app.shadowRoot!.querySelector<HTMLButtonElement>('button.start')!.click();
    await app.updateComplete;
    const opLog = app.shadowRoot!.querySelector('brm-operation-log') as HTMLElement & { events: ReadonlyArray<{ kind: string; label: string; value?: unknown }> };
    expect(opLog.events.filter((e) => e.kind === 'planningTime')).toEqual([expect.objectContaining({ kind: 'planningTime', label: '規劃時間結束(5 分鐘)', value: 5 })]);
    expect(opLog.events.filter((e) => e.kind !== 'planningTime')).toEqual([]);
  });

  it('簡化教官模式執行畫面有精簡版操舵面板(compact):只有 FU/NFU/應急三鈕與推桿,指令進示範核心並改變 state.steering', async () => {
    const app = await mountApp('/?demo=1&mode=simple');
    expect(app.shadowRoot!.querySelector('brm-steering-panel')).toBeNull(); // 選擇練習階段沒有
    const scenarioPanel = app.shadowRoot!.querySelector('brm-scenario-panel') as App;
    scenarioPanel.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!.click(); // 預設選第一個情境
    await app.updateComplete;
    expect(app.shadowRoot!.querySelector('.stage.briefing')).not.toBeNull();
    app.shadowRoot!.querySelector<HTMLButtonElement>('button.start')!.click();
    await app.updateComplete;
    expect(app.shadowRoot!.querySelector('.stage.running')).not.toBeNull();
    const panel = app.shadowRoot!.querySelector('.stage.running .side brm-steering-panel') as (App & { compact: boolean }) | null;
    expect(panel).not.toBeNull();
    expect(panel!.compact).toBe(true);
    expect(panel!.hasAttribute('compact')).toBe(true);
    await panel!.updateComplete;
    expect(panel!.shadowRoot!.querySelector('button.mode-autopilot')).toBeNull();
    expect(panel!.shadowRoot!.querySelector('select.pump')).toBeNull();
    expect(panel!.shadowRoot!.textContent).toContain('FU 隨動 · 泵 both');
    panel!.shadowRoot!.querySelector<HTMLButtonElement>('button.mode-nfu')!.click();
    await app.updateComplete;
    await panel!.updateComplete;
    expect(panel!.shadowRoot!.textContent).toContain('NFU 非隨動 · 泵 both · 推桿放開');
    panel!.shadowRoot!.querySelector<HTMLButtonElement>('button.nfu-stbd')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await app.updateComplete;
    await panel!.updateComplete;
    expect(panel!.shadowRoot!.textContent).toContain('推舵中');
    panel!.shadowRoot!.querySelector<HTMLButtonElement>('button.nfu-stbd')!.dispatchEvent(new Event('pointerup', { bubbles: true }));
    await app.updateComplete;
    await panel!.updateComplete;
    expect(panel!.shadowRoot!.textContent).toContain('推桿放開');
    panel!.shadowRoot!.querySelector<HTMLButtonElement>('button.mode-emergency')!.click();
    await app.updateComplete;
    await panel!.updateComplete;
    expect(panel!.shadowRoot!.textContent).toContain('應急操舵 · 泵 both');
    const opLog = app.shadowRoot!.querySelector('brm-operation-log') as HTMLElement & { events: ReadonlyArray<{ kind: string; label: string }> };
    expect(opLog.events.filter((e) => e.kind === 'steeringMode').map((e) => e.label)).toEqual(['操舵模式 FU 隨動 → NFU 非隨動(泵 both)', 'NFU 推桿推舵', 'NFU 推桿放開', '操舵模式 NFU 非隨動 → 應急操舵(泵 both)']);
  });
});

// 第三十九輪之二(審查 REV39b-1):簡化模式執行中,頁首 .alarms 不重複頂列徽章已經顯示的六種狀態(已凍結、擱淺、故障、階段、警報未確認、BNWAS);
// 頂列沒有的項目(錄影中、碰撞、硬性失敗、練習已結束、資料可疑)照舊在頁首;簡化模式的簡報 / 已結束階段與完整教官站六種都還在頁首。
// 端對端 02 頂列案例的真實流程碰不到 BNWAS ≥ 1(要等休眠期 180 s 以上),這裡以示範模式的真元件、直接給狀態涵蓋六種。
describe('簡化教官模式執行中的頁首不重複頂列的狀態(第三十九輪之二)', () => {
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  type Inner = App & { shipState: unknown; issues: string[]; recStatus: { state: string } };
  const STRIP_STATES = /^(已凍結|擱淺|故障:|階段 |警報未確認 |BNWAS 第)/;
  const SIX = ['已凍結', '擱淺', '故障:gyroFailure', '故障:mainEngineFailure', '階段 emergency', '警報未確認 1', 'BNWAS 第 2 階段'];
  /** 六種狀態都成立,另加頂列沒有、只在頁首的碰撞 / 硬性失敗 / 練習已結束 / 資料可疑 / 錄影中。示範核心收到指令時會推新狀態,所以每次量之前重新給 */
  const inject = async (app: App) => {
    const inner = app as Inner;
    const base = defaultState('FSB1');
    inner.shipState = {
      ...base,
      t: 120,
      flags: { ...base.flags, frozen: true, aground: true, collision: true },
      faults: ['gyroFailure', 'mainEngineFailure'],
      scenario: { id: 'E09_blackout', phase: 'emergency', hardFailed: true, ended: true },
      alerts: [{ id: 'startAirLow', number: 1, priority: 'alarm', category: 'B', source: 'engine', state: 'activeUnacknowledged', text: '起動空氣低壓', raisedAt_s: 100, escalated: false, count: 1, audible: true }],
      bnwas: { mode: 'on', active: true, stage: 2, dormant_s: 180 },
    };
    inner.issues = ['heading'];
    inner.recStatus = { ...inner.recStatus, state: 'recording' };
    await app.updateComplete;
  };
  const headerItems = (app: App) => Array.from(app.shadowRoot!.querySelectorAll('header .alarms > *')).map((e) => e.textContent!.trim());
  const stripKeys = (app: App) => Array.from(app.shadowRoot!.querySelectorAll<HTMLElement>('.stage.running .strip [data-strip-badge]')).map((e) => e.dataset.stripBadge);
  const ONLY_HEADER = ['● 錄影中', '碰撞', '硬性失敗', '練習已結束', '資料可疑 1'];

  it('執行中:頁首沒有六種狀態、頂列有六個徽章;頂列沒有的項目仍在頁首。已結束、簡報階段與完整教官站:六種都在頁首', async () => {
    const app = await mountApp('/?demo=1&mode=simple');
    const scenarioPanel = app.shadowRoot!.querySelector('brm-scenario-panel') as App;
    scenarioPanel.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!.click();
    await app.updateComplete;
    // 簡報階段(沒有頂列):六種都在頁首
    expect(app.shadowRoot!.querySelector('.stage.briefing')).not.toBeNull();
    await inject(app);
    expect(headerItems(app).filter((t) => STRIP_STATES.test(t)), '簡報階段的頁首').toEqual(SIX);

    app.shadowRoot!.querySelector<HTMLButtonElement>('button.start')!.click();
    await app.updateComplete;
    expect(app.shadowRoot!.querySelector('.stage.running')).not.toBeNull();
    await inject(app);
    const running = headerItems(app);
    expect(running.filter((t) => STRIP_STATES.test(t)), '執行中的頁首不重複頂列的狀態').toEqual([]);
    for (const t of ONLY_HEADER) expect(running, `執行中的頁首仍有「${t}」`).toContain(t);
    // 頂列徽章(單元測試的 DOM 量不到寬度:可用寬度視為無限,全部直接畫出、沒有「+N」)
    expect(stripKeys(app).sort(), '執行中頂列的徽章').toEqual(['aground', 'alerts', 'bnwas', 'faults', 'frozen', 'phase']);

    // 按兩次「結束練習」→ 已結束(沒有頂列):六種回到頁首
    const end = app.shadowRoot!.querySelector<HTMLButtonElement>('.stage.running .actions button.end')!;
    end.click();
    await app.updateComplete;
    app.shadowRoot!.querySelector<HTMLButtonElement>('.stage.running .actions button.end')!.click();
    await app.updateComplete;
    expect(app.shadowRoot!.querySelector('.stage.ended')).not.toBeNull();
    await inject(app);
    expect(headerItems(app).filter((t) => STRIP_STATES.test(t)), '已結束的頁首').toEqual(SIX);
  });

  it('完整教官站:六種狀態照舊在頁首', async () => {
    const app = await mountApp('/?demo=1');
    await inject(app);
    const items = headerItems(app);
    expect(items.filter((t) => STRIP_STATES.test(t))).toEqual(SIX);
    for (const t of ONLY_HEADER) expect(items).toContain(t);
  });
});

describe('簡化教官模式執行中頂列徽章的顏色與頁首原本的規則相同(第三十九輪之三)', () => {
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  type Inner = App & { stopSource(): void; shipState: unknown; hasReceived: boolean; simplePhase: string };
  type Pr = 'emergencyAlarm' | 'alarm' | 'warning' | 'caution';
  const alert = (id: string, priority: Pr, state = 'activeUnacknowledged') => ({ id, number: 1, priority, category: 'B', source: 'engine', state, text: id, raisedAt_s: 1, escalated: false, count: 1, audible: true });
  /** 示範模式的真元件:停掉示範資料來源、直接進執行階段,給狀態(警報清單與階段) */
  const running = async (pageMode: 'simple' | 'full' = 'simple') => {
    const app = await mountApp(pageMode === 'simple' ? '/?demo=1&mode=simple' : '/?demo=1');
    const inner = app as Inner;
    inner.stopSource();
    if (pageMode === 'simple') inner.simplePhase = 'running';
    inner.hasReceived = true;
    return app;
  };
  const give = async (app: App, alerts: unknown[], phase?: string) => {
    const base = defaultState('FSB1');
    (app as Inner).shipState = { ...base, t: 60, alerts, scenario: phase ? { id: 'E09_blackout', phase } : undefined };
    await app.updateComplete;
  };
  const badge = (app: App, key: string) => app.shadowRoot!.querySelector<HTMLElement>(`.stage.running .strip [data-strip-badge="${key}"]`);
  const tones = (el: HTMLElement | null) => (el ? [...el.classList].filter((c) => c !== 'sbadge') : null);

  it('只有一筆 warning 等級的未確認警報 → 「警報未確認 1」是 warning(沒有 alarm);再加一筆 alarm 等級 → alarm;確認掉 alarm 那一筆 → 回到 warning', async () => {
    const app = await running();
    await give(app, [alert('startAirLow', 'warning')]);
    let b = badge(app, 'alerts')!;
    expect(b.textContent!.trim()).toBe('警報未確認 1');
    expect(b.classList.contains('warning')).toBe(true);
    expect(b.classList.contains('alarm')).toBe(false);
    expect(b.title).toBe('警報未確認 1 筆(最高等級:警告)');
    await give(app, [alert('startAirLow', 'warning'), alert('gyroFailure', 'alarm')]);
    b = badge(app, 'alerts')!;
    expect(b.textContent!.trim()).toBe('警報未確認 2');
    expect(tones(b)).toEqual(['alarm']);
    expect(b.title).toBe('警報未確認 2 筆(最高等級:警報)');
    await give(app, [alert('startAirLow', 'warning'), alert('gyroFailure', 'alarm', 'activeAcknowledged')]);
    b = badge(app, 'alerts')!;
    expect(b.textContent!.trim()).toBe('警報未確認 1');
    expect(tones(b)).toEqual(['warning']);
    // 緊急警報 → alarm;只有 caution(不需確認、不算未確認)→ 沒有徽章
    await give(app, [alert('startAirLow', 'warning'), alert('fireEngineRoom', 'emergencyAlarm')]);
    expect(tones(badge(app, 'alerts'))).toEqual(['alarm']);
    expect(badge(app, 'alerts')!.title).toBe('警報未確認 2 筆(最高等級:緊急警報)');
    await give(app, [alert('lowBattery', 'caution')]);
    expect(badge(app, 'alerts')).toBeNull();
  });

  it('階段 emergency → 「階段」徽章 alarm;其他階段 → warning;normal 沒有徽章', async () => {
    const app = await running();
    await give(app, [], 'emergency');
    expect(tones(badge(app, 'phase'))).toEqual(['alarm']);
    expect(badge(app, 'phase')!.textContent!.trim()).toBe('階段 emergency');
    for (const phase of ['degraded', 'recovery']) {
      await give(app, [], phase);
      expect(tones(badge(app, 'phase')), phase).toEqual(['warning']);
    }
    await give(app, [], 'normal');
    expect(badge(app, 'phase')).toBeNull();
  });

  it('完整教官站的頁首規則不變:warning 等級 → warn-badge、alarm 等級 → alarm;階段 emergency → alarm、其他 → warning', async () => {
    const app = await running('full');
    const hdr = (sel: string) => app.shadowRoot!.querySelector<HTMLElement>(`header .alarms ${sel}`);
    await give(app, [alert('startAirLow', 'warning')], 'degraded');
    expect([...hdr('.alert-badge')!.classList].sort()).toEqual(['alert-badge', 'warn-badge']);
    expect([...hdr('.phase')!.classList].sort()).toEqual(['phase', 'warning']);
    await give(app, [alert('startAirLow', 'warning'), alert('gyroFailure', 'alarm')], 'emergency');
    expect([...hdr('.alert-badge')!.classList].sort()).toEqual(['alarm', 'alert-badge']);
    expect([...hdr('.phase')!.classList].sort()).toEqual(['alarm', 'phase']);
  });
});
