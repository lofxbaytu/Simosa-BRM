// 教官站練習紀錄的記憶體上限(第三十輪 W1–W3;happy-dom):
//  W1 restore 倒帶後,狀態抽樣截掉倒帶點(restore tick × dt)之後的舊分支,倒帶點記入紀錄 rewinds,紀錄讀回時 t 單調、倒帶次數不變;
//  W2「下載紀錄 JSON」的 Blob 與 JSON.stringify(紀錄)(修正前的下載內容)位元組相同;「講評報告」交接存 Blob;
//  W3 完整模式重設/載入情境時清學員操作紀錄(修正前只 restart、跨練習累積),只保留本練習情境的「規劃時間結束」。
// 第三十六輪 R1(live 來源、假 WebSocket):重載同一個情境 id —— 核心換好之前的原練習狀態也帶這個 id,要看到 tick 比送出時小才算成功;
//  送出時的 tick 不超過 1 s(RESET_TICK_MAX)時以第一筆同 id 狀態判定成功,之後真正換好時的倒退併入這次載入。不論哪一種到達順序,
//  紀錄的倒帶次數 0、操作紀錄沒有「時間倒退」、抽樣與講評累計從新練習開始;凍結中重載、連按兩次也一樣。
//  審查後修正:以小 tick 判定之後,本地資料等核心真正換好(倒退)才清,等待上限是牆鐘 3 s(LOAD_ABSORB_MS)—— 頁面或連線落後、
//  原練習的狀態送到超過 1 s 才換好也不記倒帶(R1-absorb-window-lag);上限到了仍沒有倒退就在那時清(之後的倒退照重設處理)。
// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeWebSocket } from './support/fake-websocket.js';
import { parseReplay } from '../src/lib/record-replay.js';
import type { OperationEvent, OperationLogDeriver } from '../src/lib/operation-log.js';
import type { ScenarioSummary } from '../src/lib/scenario.js';
import type { SessionRecord, StateSampler } from '../src/lib/session-record.js';
import { defaultState } from '../src/lib/state-parser.js';
import { HANDOFF_KEY, openReportStore, resetReportStoreForTest } from '../src/report/report-store.js';

type App = HTMLElement & { updateComplete: Promise<unknown> };
type Inner = {
  onState(state: unknown, issues: string[]): void;
  stopSource(): void;
  restartExercise(): void;
  sessionRecord(): SessionRecord;
  downloadRecord(): void;
  openReport(): Promise<void>;
  sampler: StateSampler;
  opLog: OperationLogDeriver;
  opEvents: readonly OperationEvent[];
  scenarios: ScenarioSummary[];
  activeScenario: ScenarioSummary | null;
  simplePhase: 'select' | 'briefing' | 'running' | 'ended';
};

async function mountQuiet(query = '/?demo=1'): Promise<[App, Inner]> {
  history.replaceState(null, '', query); // 示範模式:不開 WebSocket
  const app = document.createElement('brm-instructor-app') as App;
  document.body.appendChild(app);
  await app.updateComplete;
  const inner = app as unknown as Inner;
  inner.stopSource();
  inner.restartExercise();
  await app.updateComplete;
  return [app, inner];
}

const state = (t: number, rudderOrder = 0) => ({ ...defaultState('FSB1'), t, tick: Math.round(t / 0.02), pos: { lat: 0, lon: 0, x: t * 3, y: t }, rudderOrder, rudder: rudderOrder });
const command = (app: App, detail: unknown) => app.dispatchEvent(new CustomEvent('sim-command', { detail, bubbles: true, composed: true }));

describe('教官站紀錄(第三十輪 W1–W3)', () => {
  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetReportStoreForTest();
  });

  it('W1:restore 倒帶後抽樣截掉倒帶點之後的舊分支;紀錄 rewinds 記倒帶點,讀回 t 單調、倒帶次數 1', async () => {
    const [app, inner] = await mountQuiet();
    for (let t = 0; t <= 200; t += 0.5) inner.onState(state(t), []);
    expect(inner.sampler.all()).toHaveLength(201);
    command(app, { type: 'restore', args: { tick: 5000 } });
    inner.onState(state(100.04), []); // 核心倒帶後第一筆廣播(tick 5002)
    for (let t = 100.5; t <= 150; t += 0.5) inner.onState(state(t), []);
    const ts = inner.sampler.all().map((s) => s.t);
    expect(ts.every((t, i) => i === 0 || t > ts[i - 1]!)).toBe(true);
    expect(ts.slice(99, 103)).toEqual([99, 100, 100.04, 101.5]); // 倒帶點(t = 100)以前保留,倒帶後第一筆一律抽樣
    expect(inner.sampler.all().length).toBe(101 + 1 + 49);
    const record = inner.sessionRecord();
    expect(record.rewinds).toEqual([{ t: 100, tick: 5000, from: 200, droppedStates: 100, droppedEvents: 0 }]);
    const r = parseReplay(JSON.stringify(record));
    expect(r.rewinds).toHaveLength(1);
    expect(r.rewinds[0]).toMatchObject({ t: 100, tick: 5000, from: 200, droppedStates: 100 });
    expect(r.states.map((s) => s.t)).toEqual(ts);
  });

  it('W1:簡化模式「結束練習」後(不再抽樣)核心 tick 倒退(核心重啟/他站重設),已結束練習的抽樣不截、不記倒帶(審查 WR1)', async () => {
    const [, inner] = await mountQuiet('/?mode=simple&demo=1');
    inner.simplePhase = 'running';
    for (let t = 0; t <= 600; t += 0.5) inner.onState(state(t), []);
    expect(inner.sampler.all()).toHaveLength(601);
    inner.simplePhase = 'ended';
    inner.onState(state(600.5), []);
    inner.onState(state(0.04), []); // 核心重啟後 WsClient 重連的第一筆(tick 2)
    for (let t = 0.5; t < 30; t += 0.5) inner.onState(state(t), []);
    // 修正前(HEAD)抽樣不受倒帶影響:601 筆;W1 第一版在這裡截成 1 筆並多記一筆 rewinds
    expect(inner.sampler.all()).toHaveLength(601);
    expect(inner.sampler.all().at(-1)!.t).toBe(600);
    const record = inner.sessionRecord();
    expect(record.states).toHaveLength(601);
    expect(record.rewinds).toEqual([]);
    // 「新練習」→ 選情境 → 「開始練習」都經 restartExercise 清抽樣,之後倒帶照常截斷
    inner.restartExercise();
    inner.simplePhase = 'running';
    for (let t = 0; t <= 20; t += 0.5) inner.onState(state(t), []);
    inner.onState(state(5.04), []);
    expect(inner.sampler.all().map((s) => s.t)).toEqual([0, 1, 2, 3, 4, 5, 5.04]);
    expect(inner.sampler.rewinds()).toEqual([{ t: 5.04, tick: 252, from: 20, droppedStates: 15, droppedEvents: 0 }]);
  });

  it('W2:下載紀錄 JSON 的 Blob 與 JSON.stringify(紀錄) 位元組相同;講評報告交接存 Blob(內容相同)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.UTC(2026, 10, 22, 8, 0, 0)));
    const [app, inner] = await mountQuiet();
    for (let t = 0; t <= 30; t += 0.25) inner.onState(state(t, t > 10 ? 15 : 0), []);
    app.dispatchEvent(new CustomEvent('brm-mark', { detail: { category: 'communication', note: '未複誦「右舵 15」' } }));
    let captured: Blob | null = null;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b: Blob | MediaSource) => {
      captured = b as Blob;
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    inner.downloadRecord();
    expect(captured).not.toBeNull();
    const expected = new TextEncoder().encode(JSON.stringify(inner.sessionRecord()));
    const got = new Uint8Array(await captured!.arrayBuffer());
    expect(got.length).toBe(expected.length);
    expect(Buffer.compare(Buffer.from(got), Buffer.from(expected))).toBe(0);
    expect(captured!.type).toBe('application/json;charset=utf-8');

    const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
    await inner.openReport();
    expect(opened).toHaveBeenCalledWith('./report.html?from=instructor', '_blank');
    const raw = await (await openReportStore()).get<{ blob?: Blob; text?: string }>(HANDOFF_KEY);
    expect(raw?.text).toBeUndefined();
    expect(raw?.blob).toBeDefined();
  });

  it('W3:完整模式重設/載入情境清學員操作紀錄(同步面板),只保留本練習情境的「規劃時間結束」;紀錄 operations 不混入前一個練習', async () => {
    const [app, inner] = await mountQuiet();
    const [a, b] = inner.scenarios;
    expect(a && b).toBeTruthy();
    /** 送 loadScenario,並以帶新情境 id 的狀態幀確認載入成功(核心換好情境後的第一筆廣播) */
    const load = async (sc: ScenarioSummary) => {
      app.dispatchEvent(new CustomEvent('scenario-load', { detail: sc }));
      inner.stopSource(); // 示範模式載入會重啟示範來源;改由測試餵狀態
      inner.onState({ ...state(0), scenario: { id: sc.id, phase: 'normal' } }, []);
      await app.updateComplete;
      expect(inner.activeScenario?.id).toBe(sc.id);
    };
    const planning = (scenarioId?: string) => app.dispatchEvent(new CustomEvent('planning-time-ended', { detail: { planningTimeMin: 5, ...(scenarioId ? { scenarioId } : {}) }, bubbles: true, composed: true }));
    const kinds = () => inner.opLog.all().map((e) => e.kind);
    await load(a!);
    planning(a!.id);
    for (let i = 1; i <= 40; i++) inner.onState(state(i * 2, i % 2 === 0 ? 10 : -10), []);
    expect(inner.opLog.all().filter((e) => e.kind === 'rudder').length).toBeGreaterThan(30);
    command(app, { type: 'reset' });
    await app.updateComplete;
    expect(kinds()).toEqual(['planningTime']); // 修正前:舵令仍在(完整模式只 restart)
    expect(inner.opEvents.map((e) => e.kind)).toEqual(['planningTime']);
    const panel = app.shadowRoot!.querySelector('brm-operation-log') as HTMLElement & { events: readonly OperationEvent[] };
    expect(panel.events.map((e) => e.kind)).toEqual(['planningTime']);
    // 在情境面板選了下一個情境 b 並跑完它的規劃時間,再載入 b:a 的規劃時間紀錄不帶到新練習,b 的保留
    for (let i = 0; i < 10; i++) inner.onState(state(i * 2, i % 2 === 0 ? 10 : -10), []);
    planning(b!.id);
    const seqB = inner.opLog.all().at(-1)!.seq;
    await load(b!);
    expect(inner.opLog.all().map((e) => [e.kind, e.seq])).toEqual([['planningTime', seqB]]);
    // 未帶 scenarioId 的事件歸目前情境
    planning();
    inner.onState(state(2, 20), []);
    command(app, { type: 'reset' });
    expect(kinds()).toEqual(['planningTime', 'planningTime']);
    expect(inner.sessionRecord().operations.map((e) => e.kind)).toEqual(['planningTime', 'planningTime']);
    await load(a!);
    expect(kinds()).toEqual([]);
  });

  it('W3:完整模式尚未載入任何情境時,由情境面板的簡報區塊跑完規劃時間,再載入該情境:「規劃時間結束」保留(審查 WR2,端對端)', async () => {
    const [app, inner] = await mountQuiet();
    expect(inner.activeScenario).toBeNull();
    // 取最後一個有規劃時間的情境(不是清單第一個:面板要先點選才換到它)
    const idx = inner.scenarios.map((s) => (s.briefingDoc.planningTimeMin ?? 0) > 0).lastIndexOf(true);
    expect(idx).toBeGreaterThan(0);
    const sc = inner.scenarios[idx]!;
    const panel = app.shadowRoot!.querySelector('brm-scenario-panel') as HTMLElement & { updateComplete: Promise<unknown> };
    (panel.shadowRoot!.querySelectorAll('.item')[idx] as HTMLElement).click();
    await panel.updateComplete;
    type Block = HTMLElement & { updateComplete: Promise<unknown>; now: () => number; tick(): void };
    const block = panel.shadowRoot!.querySelector('brm-briefing-block') as Block;
    await block.updateComplete;
    let clock = 1_000_000;
    block.now = () => clock;
    (block.shadowRoot!.querySelector('button.start') as HTMLButtonElement).click();
    clock += (sc.briefingDoc.planningTimeMin ?? 0) * 60_000;
    block.tick();
    expect(inner.opLog.all().map((e) => e.kind)).toEqual(['planningTime']);
    app.dispatchEvent(new CustomEvent('scenario-load', { detail: sc }));
    inner.stopSource();
    inner.onState({ ...state(0), scenario: { id: sc.id, phase: 'normal' } }, []);
    await app.updateComplete;
    expect(inner.activeScenario?.id).toBe(sc.id);
    // 面板沒把 .scenarioId 傳給簡報區塊時,這筆歸「尚未載入情境」(''),載入後就被清掉
    expect(inner.opLog.all().map((e) => e.kind)).toEqual(['planningTime']);
    expect(inner.sessionRecord().operations.map((e) => e.kind)).toEqual(['planningTime']);
  });
});

describe('重載同一個情境 id(第三十六輪 R1;live 來源)', () => {
  type Live = App & Inner & { history: { length: number }; loadPending: boolean; events: ReadonlyArray<{ kind: string; t: number; itemId?: string }> };
  const DT = 0.02;
  /** 核心狀態幀:t 秒、情境 id、舵令(操作紀錄用)與凍結旗標 */
  const frame = (t: number, id: string, rudderOrder = 0, frozen = false) => ({
    ...defaultState('FSB1'),
    t,
    tick: Math.round(t / DT),
    pos: { lat: 0, lon: 0, x: t * 3, y: t },
    rudderOrder,
    rudder: rudderOrder,
    scenario: { id, phase: 'normal' },
    flags: { frozen, aground: false, collision: false },
  });
  const eventFrame = (t: number, itemId: string) => ({
    type: 'event',
    event: { kind: 'fenderContact', tick: Math.round(t / DT), t, source: 'engine', itemId, message: `碰墊 ${itemId} 接觸`, phase: 'normal', visible: true, seq: 1, data: { fenderId: itemId } },
  });

  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
    FakeWebSocket.instances = [];
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function mountLive(): Promise<{ app: Live; ws: FakeWebSocket; sc: ScenarioSummary }> {
    vi.stubGlobal('WebSocket', FakeWebSocket);
    FakeWebSocket.instances = [];
    // 前面的 W2 案例點過下載連結,happy-dom 的網址會變成 about:blank(replaceState 改不動):直接設網址
    (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL('http://localhost:3000/?ws=ws://test:1/&vhf=0');
    const app = document.createElement('brm-instructor-app') as unknown as Live;
    document.body.appendChild(app);
    await app.updateComplete;
    const ws = FakeWebSocket.instances.find((w) => w.url === 'ws://test:1/')!;
    ws.open();
    const sc = app.scenarios[0]!;
    return { app, ws, sc };
  }
  const load = (app: Live, sc: ScenarioSummary) => app.dispatchEvent(new CustomEvent('scenario-load', { detail: sc }));
  /** 原練習:載入 sc(核心換好的第一筆是 tick 2),跑到 untilT 秒,每 0.5 s 一筆、每 2 s 換一次舵令 */
  function runOriginal(app: Live, ws: FakeWebSocket, sc: ScenarioSummary, untilT: number): void {
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    expect(app.loadPending).toBe(false);
    for (let t = 0.5; t <= untilT + 1e-9; t += 0.5) ws.push(frame(t, sc.id, Math.floor(t / 2) % 2 === 0 ? 10 : -10));
    ws.push(eventFrame(untilT, 'S03'));
  }
  /** 紀錄的倒帶、時間倒退、抽樣第一筆與講評累計 */
  function recordFacts(app: Live) {
    const r = app.sessionRecord();
    return { rewinds: (r.rewinds ?? []).length, timeReset: r.operations.filter((o) => o.kind === 'timeReset').length, firstT: r.states[0]?.t, duration: r.summary?.duration_s };
  }

  it('練習中重載:原練習的狀態先到(同 id、tick 比送出時大)不算成功;tick 倒退的第一筆才算;倒帶 0、沒有時間倒退、抽樣與講評從新練習開始', async () => {
    const { app, ws, sc } = await mountLive();
    runOriginal(app, ws, sc, 10);
    expect(app.sessionRecord().operations.some((o) => o.kind === 'rudder')).toBe(true);
    const h0 = app.history.length;
    const n0 = app.sessionRecord().states.length;
    load(app, sc);
    expect(app.loadPending).toBe(true);
    ws.push(frame(10.04, sc.id, 15)); // 核心處理載入之前的原練習狀態(tick 502)
    ws.push(frame(10.08, sc.id, 15));
    expect(app.loadPending).toBe(true); // 修改前:帶到同 id 就判定成功、清掉本地資料
    expect(app.history.length).toBeGreaterThanOrEqual(h0); // 原練習的航跡與抽樣還在
    expect(app.sessionRecord().states.length).toBeGreaterThanOrEqual(n0);
    ws.push(eventFrame(0.04, 'S04')); // 新練習 tick 2 的事件先於狀態幀
    ws.push(frame(0.04, sc.id));
    expect(app.loadPending).toBe(false);
    for (let t = 0.5; t <= 3; t += 0.5) ws.push(frame(t, sc.id, t >= 2 ? 5 : 0));
    const f = recordFacts(app);
    expect(f).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
    expect(f.duration).toBeCloseTo(2.96, 6);
    expect(app.sessionRecord().operations.map((o) => o.t)).toEqual([2]); // 只有新練習 t = 2 的舵令
    expect(app.events.map((e) => e.itemId)).toEqual(['S04']);
  });

  it('送出時的 tick 很小(剛載入就重載):第一筆同 id 狀態即判定成功(不等 8 秒逾時);核心真正換好時的倒退併入這次載入,不記倒帶', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { app, ws, sc } = await mountLive();
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    for (const t of [0.08, 0.12, 0.16]) ws.push(frame(t, sc.id));
    load(app, sc); // tick 8 時重載
    ws.push(frame(0.2, sc.id, 20)); // 原練習 tick 10(帶舵令)
    expect(app.loadPending).toBe(false); // 不等逾時
    ws.push(frame(0.24, sc.id, 20)); // 原練習 tick 12
    ws.push(eventFrame(0.04, 'S05'));
    ws.push(frame(0.04, sc.id)); // 核心換好:tick 2
    for (let t = 0.5; t <= 3; t += 0.5) ws.push(frame(t, sc.id));
    vi.advanceTimersByTime(10_000); // 逾時計時器已解除,不會再清一次
    const f = recordFacts(app);
    expect(f).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
    expect(f.duration).toBeCloseTo(2.96, 6);
    expect(app.sessionRecord().operations.filter((o) => o.kind === 'rudder')).toEqual([]); // 原練習的舵令不留
    expect(app.events.map((e) => e.itemId)).toEqual(['S05']);
    expect(app.sessionRecord().states.map((x) => x.t)).toEqual([0.04, 1.5, 2.5]);
  });

  it('送出時的 tick 很小、頁面或連線落後:換好之前原練習的狀態又送到 37 筆(超過 1 s、tick 到 86)才倒退 → 仍併入這次載入,倒帶 0、沒有時間倒退', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { app, ws, sc } = await mountLive();
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    for (const t of [0.08, 0.12, 0.16, 0.2, 0.24]) ws.push(frame(t, sc.id));
    load(app, sc); // tick 12 時重載(審查 earlySlow:送出時 tick 14、指令延後 1.5 s)
    for (let k = 1; k <= 37; k++) {
      ws.push(frame(0.24 + k * 0.04, sc.id, 20)); // 原練習 tick 14..86(帶舵令)
      vi.advanceTimersByTime(40);
    }
    expect(app.loadPending).toBe(false);
    expect(app.sessionRecord().states[0]?.t).toBe(0.04); // 還在等核心換好:原練習的資料沒有先清
    ws.push(eventFrame(0.04, 'S05'));
    ws.push(frame(0.04, sc.id)); // 核心換好:tick 2(修改前:以 tick 計的窗口 12 + 50 已過,記成倒帶與「時間倒退」)
    for (let t = 0.5; t <= 3; t += 0.5) ws.push(frame(t, sc.id));
    const f = recordFacts(app);
    expect(f).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
    expect(f.duration).toBeCloseTo(2.96, 6);
    expect(app.sessionRecord().operations.filter((o) => o.kind === 'rudder')).toEqual([]);
    expect(app.events.map((e) => e.itemId)).toEqual(['S05']);
  });

  it('送出時的 tick 很小、等待上限 3 s 到了仍沒有倒退:到期之前不清;到期時新練習從判定那一筆算起(之前的清掉、等待期間的狀態與事件放回);之後的倒退照別的站重設處理、記一筆倒帶', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { app, ws, sc } = await mountLive();
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    for (const t of [0.08, 0.12]) ws.push(frame(t, sc.id));
    ws.push(frame(0.16, sc.id, 20)); // 判定之前的舵令
    load(app, sc); // tick 8
    ws.push(frame(0.2, sc.id, 20)); // 第一筆同 id 狀態:載入鈕恢復
    expect(app.loadPending).toBe(false);
    for (let t = 0.5; t <= 2.5; t += 0.5) {
      ws.push(frame(t, sc.id, t >= 2 ? 0 : 20)); // t = 2 回正舵(等待期間的操作)
      if (t === 1) ws.push(eventFrame(1, 'S05')); // 等待期間的事件
    }
    vi.advanceTimersByTime(2999);
    expect(app.sessionRecord().states[0]?.t).toBe(0.04); // 上限之前不清
    expect(app.sessionRecord().operations.filter((o) => o.kind === 'rudder').map((o) => o.t)).toEqual([0.16, 2]);
    vi.advanceTimersByTime(1);
    // 到期:判定之前的(t ≤ 0.16 的抽樣、t = 0.16 的舵令)清掉;判定那一筆起的狀態、操作與事件留著(與判定時就清相同)
    expect(recordFacts(app)).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.2 });
    expect(app.sessionRecord().operations.filter((o) => o.kind === 'rudder').map((o) => o.t)).toEqual([2]);
    expect(app.events.map((e) => e.itemId)).toEqual(['S05']);
    expect(app.history.length).toBeGreaterThanOrEqual(2);
    for (let t = 3; t <= 5; t += 0.5) ws.push(frame(t, sc.id));
    expect(recordFacts(app)).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.2 });
    ws.push(frame(0.04, sc.id)); // 之後的倒退不再併入載入:照別的站重設處理
    expect(recordFacts(app).rewinds).toBe(1);
  });

  it('凍結在 tick 2 時重載、新練習第一筆也是 tick 2(看不到倒退;真實核心實測 10 次中 3 次):到期時新練習從判定那一筆算起,頭 3 s 的抽樣與 t = 1 的事件都在、開始時刻是判定時刻', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-12-05T08:00:00.000Z'));
    const { app, ws, sc } = await mountLive();
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    ws.push(frame(0.04, sc.id)); // 凍結中(tick 停在 2)
    load(app, sc); // 送出時 tick 2
    ws.push(frame(0.04, sc.id)); // 新練習第一筆,tick 也是 2:判定成功
    expect(app.loadPending).toBe(false);
    for (let t = 0.08; t <= 2.8 + 1e-9; t += 0.04) {
      ws.push(frame(+t.toFixed(2), sc.id));
      if (Math.abs(t - 1) < 1e-9) ws.push(eventFrame(1, 'S05'));
      vi.advanceTimersByTime(40);
    }
    vi.advanceTimersByTime(3000);
    const f = recordFacts(app);
    expect(f).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 }); // 修正前(到期只清不放回):firstT 3、事件 0
    expect(app.events.map((e) => e.itemId)).toEqual(['S05']);
    expect(app.sessionRecord().startedUtc).toBe('2026-12-05T08:00:00.000Z'); // 判定時刻,不是到期時刻
  });

  it('送出時的 tick 很小、等待期間別的站還原到 1 s 以後的快照(門檻以外的倒退):這次載入先從判定那一筆算起生效,再照倒帶處理(記一筆倒帶,抽樣不倒退)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { app, ws, sc } = await mountLive();
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    for (const t of [0.08, 0.12, 0.16]) ws.push(frame(t, sc.id));
    load(app, sc); // tick 8
    ws.push(frame(0.2, sc.id)); // 第一筆同 id 狀態:判定
    for (let t = 0.5; t <= 2.5; t += 0.5) {
      ws.push(frame(t, sc.id));
      if (t === 1) ws.push(eventFrame(1, 'S04'));
      if (t === 2) ws.push(eventFrame(2, 'S05')); // 還原點之後的事件:倒帶時截掉
    }
    ws.push(frame(1.2, sc.id)); // 別的站還原到 tick 60 的快照
    for (let t = 1.5; t <= 2.5; t += 0.5) ws.push(frame(t, sc.id));
    vi.advanceTimersByTime(3000);
    const r = app.sessionRecord();
    expect(r.rewinds?.map((x) => x.tick)).toEqual([60]);
    expect(r.states[0]?.t).toBe(0.2);
    const ts = r.states.map((x) => x.t);
    expect(ts).toEqual([...ts].sort((a, b) => a - b)); // 抽樣沒有時間倒退
    expect(app.events.map((e) => e.itemId)).toEqual(['S04']); // 沒有先生效時,到期放回會把已截掉的 t = 2 事件又放回來
  });

  it('送出時的 tick 很小、第一筆就是新練習的(tick 比送出時小):照舊判定成功,之後沒有要併入的倒退', async () => {
    const { app, ws, sc } = await mountLive();
    load(app, sc);
    ws.push(frame(0.04, sc.id));
    for (let t = 0.08; t <= 0.4 + 1e-9; t += 0.04) ws.push(frame(t, sc.id));
    load(app, sc); // tick 20
    ws.push(frame(0.04, sc.id));
    expect(app.loadPending).toBe(false);
    for (let t = 0.5; t <= 2; t += 0.5) ws.push(frame(t, sc.id));
    expect(recordFacts(app)).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
  });

  it('門檻 RESET_TICK_MAX = 50 的兩側:送出時 tick 50 以第一筆同 id 狀態判定成功;tick 52 要等 tick 倒退', async () => {
    for (const [sendTick, immediate] of [[50, true], [52, false]] as const) {
      const { app, ws, sc } = await mountLive();
      load(app, sc);
      ws.push(frame(0.04, sc.id));
      ws.push(frame(sendTick * DT, sc.id));
      load(app, sc);
      ws.push(frame((sendTick + 2) * DT, sc.id));
      expect(app.loadPending).toBe(!immediate);
      ws.push(frame(0.04, sc.id));
      expect(app.loadPending).toBe(false);
      for (let t = 0.5; t <= 2; t += 0.5) ws.push(frame(t, sc.id));
      expect(recordFacts(app)).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
      document.body.innerHTML = '';
    }
  });

  it('凍結中重載:凍結期間的原練習狀態(tick 不變)不算成功;核心換好(tick 倒退)才算;倒帶 0', async () => {
    const { app, ws, sc } = await mountLive();
    runOriginal(app, ws, sc, 8);
    for (let k = 0; k < 3; k++) ws.push(frame(8, sc.id, 0, true)); // 凍結中每 200 ms 重送同一個 tick
    load(app, sc);
    for (let k = 0; k < 3; k++) ws.push(frame(8, sc.id, 0, true));
    expect(app.loadPending).toBe(true);
    ws.push(frame(0.04, sc.id)); // 核心載入時解除凍結
    expect(app.loadPending).toBe(false);
    for (let t = 0.5; t <= 2; t += 0.5) ws.push(frame(t, sc.id));
    expect(recordFacts(app)).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
  });

  it('連按兩次:載入中按鈕停用,第二下不送指令;成功後馬上再載入一次(送出時 tick 很小)也是倒帶 0', async () => {
    const { app, ws, sc } = await mountLive();
    runOriginal(app, ws, sc, 6);
    const panel = app.shadowRoot!.querySelector('brm-scenario-panel') as HTMLElement & { updateComplete: Promise<unknown> };
    await panel.updateComplete;
    const idx = app.scenarios.findIndex((s) => s.id === sc.id);
    (panel.shadowRoot!.querySelectorAll('.item')[idx] as HTMLElement).click();
    await panel.updateComplete;
    const btn = () => panel.shadowRoot!.querySelector<HTMLButtonElement>('button.load')!;
    btn().click();
    await app.updateComplete;
    await panel.updateComplete;
    btn().click();
    expect(ws.sentCount('loadScenario')).toBe(2); // runOriginal 一次 + 這次一次
    ws.push(frame(6.04, sc.id));
    ws.push(frame(0.04, sc.id));
    for (const t of [0.08, 0.12]) ws.push(frame(t, sc.id));
    await app.updateComplete;
    await panel.updateComplete;
    btn().click(); // 成功後再按:tick 6
    expect(ws.sentCount('loadScenario')).toBe(3);
    ws.push(frame(0.16, sc.id)); // 原練習
    ws.push(frame(0.04, sc.id)); // 新練習
    for (let t = 0.5; t <= 2; t += 0.5) ws.push(frame(t, sc.id));
    expect(recordFacts(app)).toMatchObject({ rewinds: 0, timeReset: 0, firstT: 0.04 });
  });

  it('不同 id 的載入照舊:帶新 id 的第一筆狀態即成功(不看 tick)', async () => {
    const { app, ws, sc } = await mountLive();
    runOriginal(app, ws, sc, 4);
    const other = app.scenarios.find((s) => s.id !== sc.id)!;
    load(app, other);
    ws.push(frame(4.04, sc.id));
    expect(app.loadPending).toBe(true);
    ws.push(frame(4.08, other.id)); // 新情境 id(tick 不必倒退)
    expect(app.loadPending).toBe(false);
    expect(app.activeScenario?.id).toBe(other.id);
    expect(app.history.length).toBe(1);
  });
});
