// 情境載入被核心拒絕(交接紀錄待辦第 1 項):C# 核心對驗證錯誤的情境(檔案或 args.scenario 內嵌)發 scenarioLoadRejected
// 帶外事件、狀態不變;Python 參考伺服器以 ack ok=false 回報。教官站要顯示可讀的拒絕原因(含問題清單)、還原載入前的情境與
// 簡化模式階段、載入鈕回復,不得顯示為「已載入」。以假 WebSocket 餵事件框 / ack 框 / 狀態幀。
// 第三十六輪 R1-3:重載同一個情境 id、核心換好之前的原練習狀態(同 id)先於拒絕事件到達 —— 不得因帶到同 id 就判定成功、清掉原練習的資料;
// 送出時 tick 很小、已以第一筆同 id 狀態判定成功之後才收到拒絕,情境與簡化模式階段照樣還原(與拒絕先到時結果相同),
// 原練習的航跡、事件、抽樣、操作紀錄與開始時刻也都還在、之後照常累積,自動錄影沒有開始(審查後修正 R1-3-small-tick-reject:
// 原本判定成功時就清掉,被拒後無從還原)。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../src/lib/state-parser.js';
import { parseScenario, type ScenarioSummary } from '../src/lib/scenario.js';
import { eventFromFrame, eventLabel, scenarioLoadRejection, type ScenarioLoadRejection } from '../src/lib/sim-event.js';
import { SIM_EVENT_KINDS } from '../src/types/event.js';
import type { SimCommand } from '../src/types/command.js';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  /** 模擬連線成功並送一框 */
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  push(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

type Updatable = HTMLElement & { updateComplete: Promise<unknown> };
type AppInner = Updatable & {
  commandLog: ReadonlyArray<{ command: SimCommand; ack?: { ok: boolean; detail?: string } }>;
  activeScenario: ScenarioSummary | null;
  simplePhase: string;
  loadPending: boolean;
  scenarioRejection: ScenarioLoadRejection | null;
  history: { length: number };
  events: ReadonlyArray<{ kind: string }>;
  exerciseStartedUtc: string | null;
};

const REJECT_FRAME = {
  type: 'event',
  event: {
    kind: 'scenarioLoadRejected',
    tick: 250,
    t: 5,
    source: 'instructor',
    itemId: 'T_inline',
    message: '情境 T_inline 載入被拒:zones[0].polygon:多邊形至少需要 3 點;assessment.hardFail[0]:zoneEntered 引用不存在的區域:missing',
    phase: 'normal',
    visible: false,
    seq: -1,
    data: {
      scenarioId: 'T_inline',
      origin: 'inline',
      path: null,
      issueCount: 2,
      issues: [
        { path: 'zones[0].polygon', message: '多邊形至少需要 3 點', severity: 'error' },
        { path: 'assessment.hardFail[0]', message: 'zoneEntered 引用不存在的區域:missing', severity: 'error' },
      ],
    },
  },
};

const E01: ScenarioSummary = parseScenario(
  `id: E01_baseline
name: 基線
ship: { id: FSB1, loading: ballast }
initial: { position: { lat: 23.8, lon: 120.05 }, heading: 0, speed: 7.8, telegraph: HAH }
environment: { wind: { trueSpeed: 15, trueDir: 45 }, current: { set: 200, drift: 0.5 }, waterDepth: 30 }
`,
  'data/scenarios/E01_baseline.yaml',
);

async function mount<T extends HTMLElement>(tag: string, props: Record<string, unknown> = {}): Promise<T & Updatable> {
  const el = document.createElement(tag) as T & Updatable;
  Object.assign(el, props);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

function text(el: HTMLElement): string {
  return (el.shadowRoot?.textContent ?? '').replace(/\s+/g, ' ');
}

describe('scenarioLoadRejected 事件解析', () => {
  it('scenarioLoadRejection 取出 id、來源、訊息與問題清單;eventLabel 用核心訊息;kind 在 SIM_EVENT_KINDS 內', () => {
    const ev = eventFromFrame(REJECT_FRAME)!;
    expect(ev.kind).toBe('scenarioLoadRejected');
    expect(ev.source).toBe('instructor');
    expect((SIM_EVENT_KINDS as readonly string[]).includes('scenarioLoadRejected')).toBe(true);
    const r = scenarioLoadRejection(ev)!;
    expect(r.scenarioId).toBe('T_inline');
    expect(r.origin).toBe('inline');
    expect(r.t).toBe(5);
    expect(r.issues).toEqual([
      { path: 'zones[0].polygon', message: '多邊形至少需要 3 點', severity: 'error' },
      { path: 'assessment.hardFail[0]', message: 'zoneEntered 引用不存在的區域:missing', severity: 'error' },
    ]);
    expect(eventLabel(ev)).toContain('情境 T_inline 載入被拒');
    // 無 data 的精簡事件:仍有訊息、空清單;其他事件回 null
    const bare = eventFromFrame({ type: 'event', event: { kind: 'scenarioLoadRejected', tick: 1, t: 0.02, itemId: 'E07' } })!;
    expect(scenarioLoadRejection(bare)).toMatchObject({ scenarioId: 'E07', origin: 'command', issues: [] });
    expect(eventLabel(bare)).toBe('情境 E07 載入被拒');
    expect(scenarioLoadRejection(eventFromFrame({ type: 'event', event: { kind: 'frozen', tick: 1, t: 0.02 } })!)).toBeNull();
  });
});

describe('情境面板 / 靠離泊預演面板的拒絕顯示', () => {
  beforeAll(async () => {
    await import('../src/components/instructor/scenario-panel.js');
    await import('../src/components/instructor/berthing-rehearsal-panel.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('情境面板:rejection 顯示摘要與問題清單、無「已載入」標籤;busy 時載入鈕停用並顯示載入中,解除後回復', async () => {
    const rej = scenarioLoadRejection(eventFromFrame(REJECT_FRAME)!)!;
    const el = await mount<HTMLElement & { rejection: ScenarioLoadRejection | null; busy: boolean; activeId: string }>('brm-scenario-panel', { scenarios: [E01], rejection: rej, busy: true, activeId: '' });
    const t = text(el);
    expect(t).toContain('核心拒絕載入 T_inline(狀態不變,仍為原情境)');
    expect(t).toContain('zones[0].polygon:多邊形至少需要 3 點');
    expect(t).toContain('assessment.hardFail[0]:zoneEntered 引用不存在的區域:missing');
    expect(t).toContain('內嵌情境 · t=5 s');
    expect(el.shadowRoot!.querySelectorAll('.rejected li')).toHaveLength(2);
    expect(el.shadowRoot!.querySelector('.tag.ok')).toBeNull();
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain('載入中');
    el.busy = false;
    el.rejection = null;
    await el.updateComplete;
    expect(btn.disabled).toBe(false);
    expect(btn.textContent).toContain('載入 E01_baseline');
    expect(el.shadowRoot!.querySelector('.rejected')).toBeNull();
  });

  it('靠離泊預演面板:rejection 顯示在表單下方,busy 時「組題並載入」停用', async () => {
    const rej: ScenarioLoadRejection = { scenarioId: 'berthing-rehearsal-1', origin: 'ack', message: '內嵌情境載入失敗:berth.file 找不到', issues: [], t: 12 };
    const el = await mount<HTMLElement & { rejection: ScenarioLoadRejection | null; busy: boolean }>('brm-berthing-rehearsal-panel', { rejection: rej, busy: true });
    const t = text(el);
    expect(t).toContain('核心拒絕載入 berthing-rehearsal-1');
    expect(t).toContain('內嵌情境載入失敗:berth.file 找不到');
    expect(t).toContain('Python 參考伺服器 ack');
    expect(el.shadowRoot!.querySelector('.rejected ul')).toBeNull();
    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!;
    expect(btn.disabled).toBe(true);
    expect(btn.textContent).toContain('載入中');
  });
});

describe('教官站(簡化模式、live 來源)收到核心拒絕', () => {
  beforeAll(async () => {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    FakeWebSocket.instances = [];
  });

  async function mountApp(): Promise<{ app: AppInner; ws: FakeWebSocket }> {
    history.replaceState(null, '', '/?mode=simple&ws=ws://test:1/');
    const app = document.createElement('brm-instructor-app') as unknown as AppInner;
    document.body.appendChild(app);
    await app.updateComplete;
    const ws = FakeWebSocket.instances.at(-1)!;
    ws.open();
    return { app, ws };
  }

  async function clickLoad(app: AppInner): Promise<string> {
    const panel = app.shadowRoot!.querySelector('brm-scenario-panel') as Updatable;
    await panel.updateComplete;
    panel.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!.click();
    await app.updateComplete;
    const entry = [...app.commandLog].reverse().find((e) => e.command.type === 'loadScenario')!;
    return (entry.command.args as { id: string }).id;
  }

  it('scenarioLoadRejected 事件:回到選擇練習、還原情境、載入鈕回復、指令標為核心拒絕並顯示問題清單', async () => {
    const { app, ws } = await mountApp();
    expect(app.simplePhase).toBe('select');
    const id = await clickLoad(app);
    expect(id).toBeTruthy();
    expect(app.simplePhase).toBe('briefing'); // 樂觀切換
    expect(app.activeScenario?.id).toBe(id);
    expect(app.loadPending).toBe(true);
    expect(ws.sent.some((s) => s.includes('"loadScenario"'))).toBe(true);

    ws.push({ ...REJECT_FRAME, event: { ...REJECT_FRAME.event, itemId: id, data: { ...REJECT_FRAME.event.data, scenarioId: id, origin: 'file' } } });
    await app.updateComplete;
    expect(app.simplePhase).toBe('select');
    expect(app.activeScenario).toBeNull(); // 載入前沒有情境 → 不得顯示為已載入
    expect(app.loadPending).toBe(false);
    expect(app.scenarioRejection?.scenarioId).toBe(id);
    expect(app.scenarioRejection?.issues).toHaveLength(2);
    const entry = [...app.commandLog].reverse().find((e) => e.command.type === 'loadScenario')!;
    expect(entry.ack).toMatchObject({ ok: false });
    expect(entry.ack?.detail).toContain('載入被拒');
    const panel = app.shadowRoot!.querySelector('brm-scenario-panel') as Updatable;
    await panel.updateComplete;
    const t = text(panel);
    expect(t).toContain(`核心拒絕載入 ${id}`);
    expect(t).toContain('zones[0].polygon:多邊形至少需要 3 點');
    expect(t).toContain('情境檔');
    expect(panel.shadowRoot!.querySelector('.tag.ok')).toBeNull();
    expect(panel.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!.disabled).toBe(false);

    // 再次載入:拒絕訊息清除;狀態幀帶新情境 id → 視為成功,留在簡報
    const again = await clickLoad(app);
    expect(app.scenarioRejection).toBeNull();
    expect(app.loadPending).toBe(true);
    ws.push({ ...defaultState('FSB1'), t: 0, tick: 0, scenario: { id: again, phase: 'normal' } });
    await app.updateComplete;
    expect(app.loadPending).toBe(false);
    expect(app.simplePhase).toBe('briefing');
    expect(app.activeScenario?.id).toBe(again);
  });

  it('核心拒絕時保留載入前的航跡、事件流與練習開始時刻;成功時才重設(審查第十六輪 major)', async () => {
    const { app, ws } = await mountApp();
    for (let i = 1; i <= 5; i++) ws.push({ ...defaultState('FSB1'), t: i * 10, tick: i * 500, scenario: { id: 'E05', phase: 'normal' } });
    ws.push({ type: 'event', event: { kind: 'frozen', tick: 2500, t: 50, source: 'instructor', seq: 1 } });
    await app.updateComplete;
    // 簡化模式只在 running 階段抽樣;航跡與事件流則在任何階段累積
    const before = { history: app.history.length, events: app.events.length };
    expect(before.history).toBeGreaterThan(0);
    expect(before.events).toBe(1);

    const id = await clickLoad(app);
    expect(app.history.length).toBe(before.history); // 送出後、核心回覆前不清
    ws.push({ ...REJECT_FRAME, event: { ...REJECT_FRAME.event, itemId: id, data: { ...REJECT_FRAME.event.data, scenarioId: id, origin: 'file' } } });
    await app.updateComplete;
    expect(app.simplePhase).toBe('select');
    expect(app.history.length).toBe(before.history);
    expect(app.events.length).toBe(before.events);
    expect(app.events.some((e) => e.kind === 'scenarioLoadRejected')).toBe(false); // 帶外事件不進事件流/紀錄
    expect(app.scenarioRejection?.scenarioId).toBe(id);

    // 成功載入(狀態幀帶新情境 id)→ 重設本地練習資料
    const again = await clickLoad(app);
    ws.push({ ...defaultState('FSB1'), t: 0, tick: 0, scenario: { id: again, phase: 'normal' } });
    await app.updateComplete;
    expect(app.loadPending).toBe(false);
    expect(app.history.length).toBe(1); // 只剩新情境的第一幀
    expect(app.events.length).toBe(0);
    expect(app.exerciseStartedUtc).toBeNull();
  });

  it('Python 參考伺服器 ack ok=false:同樣視為拒絕(detail 為原因、無問題清單);ack ok 則結束載入中', async () => {
    const { app, ws } = await mountApp();
    const id = await clickLoad(app);
    ws.push({ type: 'ack', command: 'loadScenario', ok: false, detail: '內嵌情境載入失敗:initial 必須為物件', tick: 10 });
    await app.updateComplete;
    expect(app.simplePhase).toBe('select');
    expect(app.activeScenario).toBeNull();
    expect(app.scenarioRejection).toMatchObject({ scenarioId: id, origin: 'ack', message: '內嵌情境載入失敗:initial 必須為物件', issues: [] });
    const panel = app.shadowRoot!.querySelector('brm-scenario-panel') as Updatable;
    await panel.updateComplete;
    expect(text(panel)).toContain('內嵌情境載入失敗:initial 必須為物件');

    await clickLoad(app);
    ws.push({ type: 'ack', command: 'loadScenario', ok: true, detail: '已載入情境', tick: 0 });
    await app.updateComplete;
    expect(app.loadPending).toBe(false);
    expect(app.simplePhase).toBe('briefing');
    expect(app.scenarioRejection).toBeNull();
  });
});

describe('重載同一個情境 id 被核心拒絕(第三十六輪 R1-3)', () => {
  const DT = 0.02;
  const frame = (t: number, id: string) => ({ ...defaultState('FSB1'), t, tick: Math.round(t / DT), pos: { lat: 0, lon: 0, x: t * 3, y: t }, scenario: { id, phase: 'normal' } });
  type Live = AppInner & { scenarios: ScenarioSummary[]; sessionRecord(): { states: unknown[]; rewinds: unknown[]; operations: Array<{ kind: string }> } };
  const reject = (id: string) => ({ ...REJECT_FRAME, event: { ...REJECT_FRAME.event, itemId: id, data: { ...REJECT_FRAME.event.data, scenarioId: id, origin: 'inline' } } });

  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    FakeWebSocket.instances = [];
    vi.unstubAllGlobals();
  });

  async function mountLive(query: string): Promise<{ app: Live; ws: FakeWebSocket; sc: ScenarioSummary }> {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    FakeWebSocket.instances = [];
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(`http://localhost:3000/${query}`);
    const app = document.createElement('brm-instructor-app') as unknown as Live;
    document.body.appendChild(app);
    await app.updateComplete;
    const ws = FakeWebSocket.instances.find((w) => w.url === 'ws://test:1/')!;
    ws.open();
    return { app, ws, sc: app.scenarios[0]! };
  }
  const load = (app: Live, sc: ScenarioSummary) => app.dispatchEvent(new CustomEvent('scenario-load', { detail: sc }));

  it('完整模式:原練習的狀態(同 id、tick 比送出時大)先到、再來拒絕 → 原練習的航跡、事件、抽樣、操作與開始時刻都保留,情境仍是原情境', async () => {
    const { app, ws, sc } = await mountLive('?ws=ws://test:1/&vhf=0');
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    for (let t = 0.5; t <= 10; t += 0.5) ws.push({ ...frame(t, sc.id), rudderOrder: t > 5 ? 10 : 0, rudder: t > 5 ? 10 : 0 });
    ws.push({ type: 'event', event: { kind: 'frozen', tick: 500, t: 10, source: 'instructor', seq: 1 } });
    await app.updateComplete;
    const before = { history: app.history.length, events: app.events.length, states: app.sessionRecord().states.length, ops: app.sessionRecord().operations.map((o) => o.kind), started: app.exerciseStartedUtc };
    expect(before.events).toBeGreaterThan(0);
    expect(before.ops.length).toBeGreaterThan(0);

    load(app, sc); // 情境編輯器 / 情境面板以同 id 再載入
    ws.push(frame(10.04, sc.id)); // 核心處理載入之前的原練習狀態
    ws.push(frame(10.08, sc.id));
    expect(app.loadPending).toBe(true); // 修改前:帶到同 id 就判定成功、清掉原練習的資料
    ws.push(reject(sc.id));
    await app.updateComplete;
    expect(app.loadPending).toBe(false);
    expect(app.scenarioRejection?.scenarioId).toBe(sc.id);
    expect(app.activeScenario?.id).toBe(sc.id);
    expect(app.history.length).toBeGreaterThanOrEqual(before.history);
    expect(app.events.length).toBe(before.events);
    const r = app.sessionRecord();
    expect(r.states.length).toBeGreaterThanOrEqual(before.states);
    expect(r.operations.slice(0, before.ops.length).map((o) => o.kind)).toEqual(before.ops); // 原練習的操作還在(之後原練習的狀態可能再推導出新操作)
    expect(app.exerciseStartedUtc).toBe(before.started);
    // 核心照舊跑原練習:之後的狀態接著記,沒有倒帶
    for (let t = 10.5; t <= 12; t += 0.5) ws.push(frame(t, sc.id));
    expect(app.sessionRecord().rewinds).toEqual([]);
    expect(app.sessionRecord().operations.filter((o) => o.kind === 'timeReset')).toEqual([]);
  });

  it('完整模式剛載入就重載(送出時 tick 16 ≤ 50)、原練習的狀態先以小 tick 判定成功、之後才被拒:原練習的資料原封不動、之後照常累積,自動錄影沒有開始', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { app, ws, sc } = await mountLive('?ws=ws://test:1/&vhf=0');
      load(app, sc);
      ws.push(frame(0.04, sc.id));
      ws.push({ type: 'event', event: { kind: 'frozen', tick: 4, t: 0.08, source: 'instructor', seq: 1 } });
      for (const t of [0.12, 0.2, 0.28]) ws.push({ ...frame(t, sc.id), rudderOrder: 10, rudder: 10 });
      ws.push(frame(0.32, sc.id));
      await app.updateComplete;
      const snap = () => ({
        history: app.history.length,
        events: app.events.map((e) => e.kind),
        states: app.sessionRecord().states.map((x) => (x as { t: number }).t),
        ops: app.sessionRecord().operations.map((o) => o.kind),
        started: app.exerciseStartedUtc,
      });
      const before = snap();
      expect(before.ops).toContain('rudder');
      expect(before.events).toEqual(['frozen']);
      expect(before.states[0]).toBe(0.04);
      expect(before.started).not.toBeNull();
      const rec = vi.spyOn(app as unknown as { startRecording(): Promise<void> }, 'startRecording');

      load(app, sc); // tick 16 時重載(情境編輯器的同 id 草稿)
      ws.push(frame(0.36, sc.id)); // 原練習 tick 18:送出時 tick ≤ 50,以小 tick 判定已回應
      expect(app.loadPending).toBe(false);
      ws.push(frame(0.4, sc.id));
      ws.push(reject(sc.id));
      await app.updateComplete;
      expect(app.scenarioRejection?.scenarioId).toBe(sc.id);
      const after = snap();
      // 修改前(審查 early-300):操作 [] 、抽樣第一筆變成拒絕之後的、開始時刻換新、事件流換成拒絕後才到的
      expect(after.ops).toEqual(before.ops);
      expect(after.events).toEqual(before.events);
      expect(after.states[0]).toBe(0.04);
      expect(after.states.slice(0, before.states.length)).toEqual(before.states);
      expect(after.started).toBe(before.started);
      expect(after.history).toBeGreaterThanOrEqual(before.history);
      expect(rec).not.toHaveBeenCalled();
      // 核心照舊跑原練習:接著記,沒有倒帶;等待的上限到了也不會再清
      for (let t = 0.5; t <= 3; t += 0.5) ws.push({ ...frame(t, sc.id), rudderOrder: t >= 2 ? -10 : 10, rudder: t >= 2 ? -10 : 10 });
      vi.advanceTimersByTime(10_000);
      const r = app.sessionRecord();
      expect(r.states.map((x) => (x as { t: number }).t).slice(0, before.states.length)).toEqual(before.states);
      expect(r.operations.filter((o) => o.kind === 'rudder').length).toBe(before.ops.filter((k) => k === 'rudder').length + 1);
      expect(r.rewinds).toEqual([]);
      expect(r.operations.filter((o) => o.kind === 'timeReset')).toEqual([]);
      expect(app.exerciseStartedUtc).toBe(before.started);
      expect(rec).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('簡化模式簡報階段剛載入就重載(送出時 tick 很小、第一筆同 id 狀態已判定成功)之後才被拒:情境與階段的還原與拒絕先到時相同,簡報階段的航跡與事件也都還在', async () => {
    const outcome = async (rejectFirst: boolean) => {
      const { app, ws, sc } = await mountLive('?mode=simple&ws=ws://test:1/&vhf=0');
      load(app, sc);
      ws.push(frame(0.04, sc.id));
      ws.push({ type: 'event', event: { kind: 'fenderContact', tick: 3, t: 0.06, source: 'engine', itemId: 'S03', seq: 1, data: { fenderId: 'S03' } } });
      for (const t of [0.08, 0.12, 0.16]) ws.push(frame(t, sc.id));
      expect(app.simplePhase).toBe('briefing');
      const kept = { events: app.events.map((e) => e.kind), history: app.history.length };
      expect(kept.events).toEqual(['fenderContact']);
      load(app, sc); // tick 8 時重載
      if (rejectFirst) {
        ws.push(reject(sc.id));
        ws.push(frame(0.2, sc.id));
      } else {
        ws.push(frame(0.2, sc.id)); // 原練習 tick 10:以小 tick 判定成功
        expect(app.loadPending).toBe(false);
        ws.push(reject(sc.id));
      }
      for (const t of [0.24, 0.28]) ws.push(frame(t, sc.id));
      // 原練習簡報階段的事件與航跡還在(修改前:以小 tick 判定成功時已清掉)
      expect(app.events.map((e) => e.kind)).toEqual(kept.events);
      expect(app.history.length).toBeGreaterThanOrEqual(kept.history);
      ws.push(frame(0.04, sc.id)); // 之後別的站按重設:照一般的重設處理(不再當成這次載入)
      await app.updateComplete;
      const res = { phase: app.simplePhase, active: app.activeScenario?.id ?? null, rejected: app.scenarioRejection?.scenarioId ?? null, pending: app.loadPending };
      document.body.innerHTML = '';
      return res;
    };
    const first = await outcome(true);
    expect(first).toMatchObject({ phase: 'select', rejected: expect.any(String) as unknown as string, pending: false });
    expect(await outcome(false)).toEqual(first); // 修改前:先判定成功、拒絕時已沒有可還原的,停在簡報
  });
});

describe('內嵌情境超過核心單則訊息上限(第三十七輪 S1)', () => {
  // 核心(C# 狀態 WebSocket、Python 參考伺服器)單則訊息上限 1 MiB,超過時以 1009 關閉連線、指令不執行。
  // 修改前教官站照送:載入中 8 s 後逾時當成成功(切到新情境、清掉原練習的資料),核心其實仍在原情境。
  // 送出前檢查:不送、不進載入中、原練習的資料與情境都不動,顯示 origin 'station' 的原因;1 MiB 以內照送。
  const DT = 0.02;
  const frame = (t: number, id: string) => ({ ...defaultState('FSB1'), t, tick: Math.round(t / DT), pos: { lat: 0, lon: 0, x: t * 3, y: t }, scenario: { id, phase: 'normal' } });
  type Live = AppInner & { scenarios: ScenarioSummary[]; sessionRecord(): { states: unknown[]; operations: Array<{ kind: string }> } };

  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    FakeWebSocket.instances = [];
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function mountLive(query: string): Promise<{ app: Live; ws: FakeWebSocket; sc: ScenarioSummary }> {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    FakeWebSocket.instances = [];
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(`http://localhost:3000/${query}`);
    const app = document.createElement('brm-instructor-app') as unknown as Live;
    document.body.appendChild(app);
    await app.updateComplete;
    const ws = FakeWebSocket.instances.find((w) => w.url === 'ws://test:1/')!;
    ws.open();
    return { app, ws, sc: app.scenarios[0]! };
  }

  /** 序列化後的 loadScenario 指令剛好 totalBytes 位元組的內嵌情境(以 ASCII 補長 description)。 */
  function editorLoad(app: Live, sc: ScenarioSummary, id: string, totalBytes: number): void {
    const base = { type: 'loadScenario', args: { id, scenario: { id, description: '' } } };
    const pad = totalBytes - new TextEncoder().encode(JSON.stringify(base)).length;
    const scenario = { id, description: 'x'.repeat(pad) };
    expect(new TextEncoder().encode(JSON.stringify({ type: 'loadScenario', args: { id, scenario } })).length).toBe(totalBytes);
    app.dispatchEvent(new CustomEvent('scenario-editor-load', { detail: { id, scenario, yaml: '', summary: { ...sc, id } } }));
  }
  const loadSent = (ws: FakeWebSocket) => ws.sent.filter((s) => s.includes('"loadScenario"'));

  it('完整模式:超過 1 MiB 不送、不進載入中;原練習的情境、航跡、事件、操作與開始時刻都不動,8 s 之後也一樣;顯示教官站未送出的原因', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { app, ws, sc } = await mountLive('?ws=ws://test:1/&vhf=0');
    app.dispatchEvent(new CustomEvent('scenario-load', { detail: sc }));
    for (let t = 0.04; t <= 10; t += 0.5) ws.push({ ...frame(t, sc.id), rudderOrder: t > 5 ? 10 : 0, rudder: t > 5 ? 10 : 0 });
    ws.push({ type: 'event', event: { kind: 'frozen', tick: 500, t: 10, source: 'instructor', seq: 1 } });
    await app.updateComplete;
    expect(app.loadPending).toBe(false);
    const before = { history: app.history.length, events: app.events.length, states: app.sessionRecord().states.length, ops: app.sessionRecord().operations.map((o) => o.kind), started: app.exerciseStartedUtc, sent: ws.sent.length, log: app.commandLog.length };
    expect(before.ops.length).toBeGreaterThan(0);

    editorLoad(app, sc, 'BIG', (1 << 20) + 1);
    await app.updateComplete;
    expect(ws.sent.length).toBe(before.sent); // 修改前:送出 1 MiB + 1 的 loadScenario(核心以 1009 關閉連線)
    expect(app.commandLog.length).toBe(before.log);
    expect(app.loadPending).toBe(false);
    expect(app.activeScenario?.id).toBe(sc.id);
    expect(app.scenarioRejection).toMatchObject({ scenarioId: 'BIG', origin: 'station' });
    expect(app.scenarioRejection?.message).toContain(`${(1 << 20) + 1} bytes`);
    vi.advanceTimersByTime(10_000); // 修改前:8 s 逾時 finishLoad(true) → 切到 BIG、清掉原練習的資料
    await app.updateComplete;
    expect(app.activeScenario?.id).toBe(sc.id);
    expect(app.history.length).toBe(before.history);
    expect(app.events.length).toBe(before.events);
    expect(app.sessionRecord().states.length).toBe(before.states);
    expect(app.sessionRecord().operations.map((o) => o.kind)).toEqual(before.ops);
    expect(app.exerciseStartedUtc).toBe(before.started);
    const editor = app.shadowRoot!.querySelector('brm-scenario-editor') as Updatable; // 情境編輯器顯示原因
    await editor.updateComplete;
    const t = text(editor);
    expect(t).toContain('教官站未送出 BIG');
    expect(t).toContain('超過核心單則訊息上限 1 MiB');
    expect(editor.shadowRoot!.querySelector('.rejected')?.getAttribute('data-origin')).toBe('station');

    // 剛好 1 MiB:照送(進載入中);拒絕訊息清除
    editorLoad(app, sc, 'EXACT', 1 << 20);
    await app.updateComplete;
    expect(loadSent(ws).at(-1)?.length).toBe(1 << 20);
    expect(app.loadPending).toBe(true);
    expect(app.scenarioRejection).toBeNull();
    expect(app.activeScenario?.id).toBe('EXACT');
  });

  it('以 UTF-8 位元組數判定:中文情境字數不到 1 MiB、位元組數超過 1 MiB 也不送(第三十七輪審查 R37-REV-2)', async () => {
    // 修改前若改成算字串長度(UTF-16 字數),這份約 40 萬字的中文情境會照送,核心以 1009 關閉連線,教官站 8 s 後逾時當成已載入
    const { app, ws, sc } = await mountLive('?ws=ws://test:1/&vhf=0');
    app.dispatchEvent(new CustomEvent('scenario-load', { detail: sc }));
    for (let t = 0.04; t <= 3; t += 0.5) ws.push(frame(t, sc.id));
    await app.updateComplete;
    expect(app.loadPending).toBe(false);
    const sent = ws.sent.length;
    const id = 'ZH';
    const scenario = { id, description: '本船保持航向航速。'.repeat(45_000) };
    const json = JSON.stringify({ type: 'loadScenario', args: { id, scenario } });
    const bytes = new TextEncoder().encode(json).length;
    expect(json.length).toBeLessThan(1 << 20);
    expect(bytes).toBeGreaterThan(1 << 20);
    app.dispatchEvent(new CustomEvent('scenario-editor-load', { detail: { id, scenario, yaml: '', summary: { ...sc, id } } }));
    await app.updateComplete;
    expect(ws.sent.length).toBe(sent);
    expect(loadSent(ws).some((s) => s.includes('"ZH"'))).toBe(false);
    expect(app.loadPending).toBe(false);
    expect(app.activeScenario?.id).toBe(sc.id);
    expect(app.scenarioRejection).toMatchObject({ scenarioId: id, origin: 'station' });
    expect(app.scenarioRejection?.message).toContain(`${bytes} bytes`);
  });

  it('簡化模式:超過 1 MiB 不送 loadScenario、也不送凍結,停在選擇練習;情境面板顯示教官站未送出', async () => {
    const { app, ws, sc } = await mountLive('?mode=simple&ws=ws://test:1/&vhf=0');
    expect(app.simplePhase).toBe('select');
    const sent = ws.sent.length;
    editorLoad(app, sc, 'BIG', 2 << 20);
    await app.updateComplete;
    expect(ws.sent.length).toBe(sent);
    expect(app.simplePhase).toBe('select');
    expect(app.loadPending).toBe(false);
    expect(app.activeScenario).toBeNull();
    const panel = app.shadowRoot!.querySelector('brm-scenario-panel') as Updatable;
    await panel.updateComplete;
    const t = text(panel);
    expect(t).toContain('教官站未送出 BIG(情境太大;核心仍為原情境)');
    expect(t).toContain('教官站送出前檢查');
    expect(t).not.toContain('核心拒絕載入');
  });
});
