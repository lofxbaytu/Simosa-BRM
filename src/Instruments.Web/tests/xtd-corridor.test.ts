// 第三十五輪:網頁解析航線走廊半寬(參數引用 ${params:navigation.xtd.*})—— 參數集模組(lib/parameter-set.ts)、overlayRoute 的解析與
// 各呼叫端(教官站航跡圖、ECDIS 底圖、情境編輯器內嵌圖、重播檢視的兩種紀錄)、ECDIS 真的「航跡偏差」警報(建置時匯入的真實 E15)、
// 核心值優先(X3-3)、警報氾濫與真的 XTD 同時存在、重播的標頭值優先(X3-1)、教官站「參數集不一致」徽章(X4)。
// @vitest-environment happy-dom
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMETER_SET_PATH,
  builtinLookup,
  builtinParameterSet,
  builtinParameterSets,
  findParameterSet,
  parameterSetCandidates,
  parseParameterSet,
  parseParameterSetMap,
} from '../src/lib/parameter-set.js';
import { overlayFromHeaderScenario, overlayFromScenario, overlayRoute, resolveNumberOrParam, type OverlayRoute } from '../src/lib/plot-overlay.js';
import { loadScenarioList, parseScenario, AREA_FILES, type ScenarioSummary } from '../src/lib/scenario.js';
import { parseRoute } from '../src/lib/timeline.js';
import { buildChart } from '../src/lib/ecdis/chart-data.js';
import { EcdisStore } from '../src/lib/ecdis/ecdis-store.js';
import { effectiveXtdLimit } from '../src/lib/ecdis/route-monitor.js';
import { enuToLatLon } from '../src/lib/ecdis/projection.js';
import { FLOOD_DURATION_S } from '../src/lib/ecdis/fault-effects.js';
import { editorPlotOverlay } from '../src/lib/scenario-editor-plot.js';
import { fromYaml } from '../src/lib/scenario-editor.js';
import { parseReplay } from '../src/lib/record-replay.js';
import { buildSessionRecord } from '../src/lib/session-record.js';
import { defaultState } from '../src/lib/state-parser.js';
import { AlertSounder } from '../src/lib/alert-sound.js';
import type { OwnShipState, RouteStatus } from '../src/types/state.js';
import type { ReplayView } from '../src/components/instructor/replay-view.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const PARAMS_TEXT = readFileSync(path.join(root, DEFAULT_PARAMETER_SET_PATH), 'utf-8');
const E15_PATH = path.join(root, 'data/scenarios/E15_distraction_workload_kaohsiung.yaml');
const E15_TEXT = readFileSync(E15_PATH, 'utf-8');
const e15: ScenarioSummary = parseScenario(E15_TEXT, E15_PATH);
const E06_TEXT = readFileSync(path.join(root, 'data/scenarios/E06_taichung_channel_ebb.yaml'), 'utf-8');
const limits = (r: OverlayRoute | null | undefined) => r?.waypoints.map((w) => w.xtdLimit_m ?? null) ?? null;

describe('參數集模組(lib/parameter-set.ts)', () => {
  it('解析真實的公司程序參數集:id / 版次 / 數值查詢;查不到的鍵 → undefined', () => {
    const set = parseParameterSet(PARAMS_TEXT, DEFAULT_PARAMETER_SET_PATH)!;
    expect(set.id).toBe('simosa-company-procedures');
    expect(set.version).toBe('2026.10.1');
    expect(set.numbers.get('navigation.xtd.pilotage_m')).toBe(450);
    expect(set.numbers.get('navigation.xtd.channel_m')).toBe(50);
    expect(set.numbers.get('navigation.xtd.nope_m')).toBeUndefined();
    // 建置時匯入的那一份與檔案相同
    expect(builtinParameterSet()).toEqual(set);
    expect(builtinParameterSet(DEFAULT_PARAMETER_SET_PATH)).toEqual(set);
    expect(builtinLookup()!('navigation.xtd.dredgedChannel_m')).toBe(70);
    expect([...builtinParameterSets().keys()]).toContain(DEFAULT_PARAMETER_SET_PATH);
  });

  it('非數值的參數不收;壞檔 / 不是物件 / 沒有 parameters → null(不丟例外)', () => {
    const set = parseParameterSet('id: x\nversion: 1.2\nparameters:\n  a.n_m: { value: 5, unit: m }\n  a.s: { value: "七", unit: m }\n  a.b: { value: true }\n  a.inf_m: { value: .inf }\n  a.bad: 3\n')!;
    expect(set.version).toBe('1.2');
    expect([...set.numbers.entries()]).toEqual([['a.n_m', 5]]);
    expect(parseParameterSet('id: [unclosed')).toBeNull();
    expect(parseParameterSet('- 1\n- 2')).toBeNull();
    expect(parseParameterSet('id: x\nversion: "1"')).toBeNull();
    expect(parseParameterSet('')).toBeNull();
  });

  it('用哪一份:情境 assessment.parameterSet(專案根目錄或 data/scenarios/ 相對),沒寫用預設;絕對路徑與找不到的 → null', () => {
    // 與核心 TryAutoLoadParameterSet 相同的順序:專案根目錄、情境目錄
    expect(parameterSetCandidates(undefined)).toEqual([DEFAULT_PARAMETER_SET_PATH, `data/scenarios/${DEFAULT_PARAMETER_SET_PATH}`]);
    expect(parameterSetCandidates('  ')).toEqual(parameterSetCandidates(undefined));
    expect(parameterSetCandidates('../parameters/x.yaml')).toEqual(['data/parameters/x.yaml']); // 相對情境目錄 data/scenarios/
    expect(parameterSetCandidates('data\\parameters\\x.yaml')).toEqual(['data/parameters/x.yaml', 'data/scenarios/data/parameters/x.yaml']);
    expect(parameterSetCandidates('/abs/x.yaml')).toEqual([]);
    expect(parameterSetCandidates('D:/x.yaml')).toEqual([]);
    const sets = parseParameterSetMap({ '/repo/data/parameters/a.yaml': 'id: a\nversion: "1"\nparameters:\n  k_m: { value: 1 }\n', 'C:\\r\\data\\parameters\\broken.yaml': 'id: [' });
    expect(findParameterSet(sets, 'data/parameters/a.yaml')?.id).toBe('a');
    expect(findParameterSet(sets, '../parameters/a.yaml')?.id).toBe('a');
    expect(findParameterSet(sets, 'data/parameters/broken.yaml')).toBeNull();
    expect(findParameterSet(sets, 'data/parameters/missing.yaml')).toBeNull();
    expect(findParameterSet(sets, undefined)).toBeNull(); // 這份清單沒有預設參數集
    expect(builtinParameterSet('data/parameters/missing.yaml')).toBeNull();
  });

  it('一致性:所有情境裡的 ${params:…} 引用,都在該情境宣告的參數集(建置時匯入)查得到數值', () => {
    const list = loadScenarioList();
    expect(list.length).toBeGreaterThan(30);
    const missing: string[] = [];
    let refs = 0;
    for (const s of list) {
      const lookup = builtinLookup(s.assessment.parameterSet);
      for (const r of s.paramRefs) {
        refs++;
        if (lookup?.(r.key) === undefined) missing.push(`${s.id} ${r.path} → ${r.key}`);
      }
    }
    expect(refs).toBeGreaterThan(500);
    expect(missing).toEqual([]);
  });
});

describe('overlayRoute 的走廊半寬', () => {
  const routeOf = (text: string) => parseRoute((parseScenario(text) as unknown as { route: unknown }).route);
  const origin = { lat: 24.3, lon: 120.5 };
  const lookup = builtinLookup();

  it('航線預設與航點覆寫的參數引用都解析;航點優先於航線預設(E06:WP1 300 m、其餘 50 m)', () => {
    const r = overlayRoute(routeOf(E06_TEXT), origin, { byKey: lookup });
    expect(limits(r)).toEqual([50, 300, 50, 50]);
  });

  it('數字寫法照舊;sources 為 null 或查不到 → 沒有半寬(航點查不到時退回航線預設)', () => {
    const numeric = routeOf(E06_TEXT.replace('xtdLimit_m: "${params:navigation.xtd.channel_m}"', 'xtdLimit_m: 77'));
    expect(limits(overlayRoute(numeric, origin, null))).toEqual([77, 77, 77, 77]);
    expect(limits(overlayRoute(numeric, origin, { byKey: lookup }))).toEqual([77, 300, 77, 77]);
    expect(limits(overlayRoute(routeOf(E06_TEXT), origin, null))).toEqual([null, null, null, null]);
    expect(limits(overlayRoute(routeOf(E06_TEXT), origin, { byKey: () => undefined }))).toEqual([null, null, null, null]);
    expect(limits(overlayRoute(routeOf(E06_TEXT), origin, { byKey: (k) => (k === 'navigation.xtd.channel_m' ? 40 : undefined) }))).toEqual([40, 40, 40, 40]);
  });

  it('resolveNumberOrParam:byPath(標頭該路徑)優先於欄位本身的數值與 byKey(X3-1);byPath 沒有該路徑時數值照用、參數引用查 byKey', () => {
    const src = { byPath: (p: string) => (p === 'route.xtdLimit_m' ? 333 : undefined), byKey: () => 450 };
    expect(resolveNumberOrParam({ param: 'k' }, 'route.xtdLimit_m', src)).toBe(333);
    expect(resolveNumberOrParam({ param: 'k' }, 'route.waypoints[0].xtdLimit_m', src)).toBe(450);
    expect(resolveNumberOrParam({ value: 12 }, 'route.xtdLimit_m', src)).toBe(333);
    expect(resolveNumberOrParam({ value: 12 }, 'route.waypoints[0].xtdLimit_m', src)).toBe(12);
    expect(resolveNumberOrParam({ value: 12 }, 'route.xtdLimit_m', { byKey: () => 450 })).toBe(12);
    expect(resolveNumberOrParam(undefined, 'route.xtdLimit_m', src)).toBeUndefined();
  });
});

describe('各呼叫端都拿到走廊半寬(漏傳參數來源就會失敗)', () => {
  const E15 = [450, 450, 450, 450];

  it('教官站即時航跡圖(overlayFromScenario)、ECDIS 底圖(buildChart)、情境編輯器內嵌圖(editorPlotOverlay)', () => {
    expect(limits(overlayFromScenario(e15).route)).toEqual(E15);
    expect(limits(buildChart(e15, null, AREA_FILES).route)).toEqual(E15);
    expect(limits(editorPlotOverlay(fromYaml(E15_TEXT), e15.origin ?? null, {}).route)).toEqual(E15);
    // 情境編輯器:草稿改了 assessment.parameterSet 指到不存在的檔 → 查不到(與核心一樣找不到參數集;核心會拒絕載入)
    expect(limits(editorPlotOverlay(fromYaml(E15_TEXT.replace('parameterSet: data/parameters/company-procedures.yaml', 'parameterSet: data/parameters/none.yaml')), e15.origin ?? null, {}).route)).toEqual([null, null, null, null]);
  });

  it('重播檢視:核心紀錄(header.scenario 已是數值)與教官站紀錄(header.scenario 是情境摘要、沒有 header.parameterSet)', () => {
    const core = parseReplay(readFileSync(path.join(here, 'fixtures/record-E15_distraction_workload_kaohsiung-core.jsonl'), 'utf-8'));
    expect(limits(overlayFromHeaderScenario(core.header.scenario, core.header.parameterSet ?? null).route)).toEqual(E15);
    const rec = buildSessionRecord({ mode: 'full', source: 'ws://x', scenario: e15, shipId: 'FSB1', sampleInterval_s: 1, states: [defaultState('FSB1')], operations: [], markers: [], commands: [], summary: null, events: [], coreSummary: null });
    const session = parseReplay(JSON.stringify(rec));
    expect(session.header.parameterSet).toBeUndefined();
    expect(limits(overlayFromHeaderScenario(session.header.scenario, session.header.parameterSet ?? null).route)).toEqual(E15);
  });

  it('重播 / 報告的來源優先序(X3-1):標頭 resolved[] 同一路徑 > 標頭情境的數值 > 建置時匯入;路徑對不上只用後兩項', () => {
    const raw = { id: 'X', origin: e15.origin, assessment: { parameterSet: DEFAULT_PARAMETER_SET_PATH }, route: { name: 'r', xtdLimit_m: '${params:navigation.xtd.pilotage_m}', waypoints: [{ name: 'A', lat: 22.52736, lon: 120.23803 }, { name: 'B', lat: 22.53305, lon: 120.25496, xtdLimit_m: '${params:navigation.xtd.pilotage_m}' }, { name: 'C', lat: 22.54158, lon: 120.28035, xtdLimit_m: 777 }] } };
    const resolved = [
      { path: 'route.xtdLimit_m', key: 'navigation.xtd.pilotage_m', value: 333 },
      { path: 'route.waypoints[2].xtdLimit_m', key: 'navigation.xtd.pilotage_m', value: 111 },
    ];
    // A 取航線預設(標頭 333);B 是航點引用,標頭沒有它的路徑 → 建置時匯入 450;C 的標頭情境是數值 777,但 resolved[] 有它的路徑 111 → 111
    // (審查後修正 R35-REV-2:照定案設計,紀錄的 resolved[] 優先;以前是 777)
    expect(limits(overlayFromHeaderScenario(raw, { resolved }).route)).toEqual([333, 450, 111]);
    // resolved[] 沒有 C 的路徑 → 標頭情境的數值 777
    expect(limits(overlayFromHeaderScenario(raw, { resolved: resolved.slice(0, 1) }).route)).toEqual([333, 450, 777]);
    // 沒有標頭值 → 建置時匯入
    expect(limits(overlayFromHeaderScenario(raw, null).route)).toEqual([450, 450, 777]);
    // 標頭的 path 指到不存在的參數集、情境也沒宣告 → 查不到
    expect(limits(overlayFromHeaderScenario({ ...raw, assessment: {} }, { path: 'data/parameters/none.yaml', resolved: [] }).route)).toEqual([null, null, 777]);
  });
});

describe('與核心的載入結果逐段相符(38 份核心紀錄夾具)', () => {
  it('附航線的情境:網頁以建置時匯入的參數集解析的各航段半寬 = 核心寫進紀錄標頭的(已解析)情境;紀錄裡每筆 state.route.xtdLimit_m = 網頁同一航段的值', () => {
    const list = loadScenarioList();
    const dir = path.join(here, 'fixtures');
    const files = readdirSync(dir).filter((f) => /^record-.*-core\.jsonl$/.test(f));
    expect(files.length).toBe(38);
    let withRoute = 0;
    let states = 0;
    for (const f of files) {
      const rec = parseReplay(readFileSync(path.join(dir, f), 'utf-8'));
      const header = overlayFromHeaderScenario(rec.header.scenario, rec.header.parameterSet ?? null).route;
      const summary = list.find((s) => s.id === rec.header.scenarioId);
      expect(summary, f).toBeDefined();
      const web = overlayFromScenario(summary!).route;
      expect(limits(web), f).toEqual(limits(header));
      if (!web) continue;
      withRoute++;
      expect(web.waypoints.slice(1).every((w) => typeof w.xtdLimit_m === 'number' && w.xtdLimit_m > 0), f).toBe(true);
      for (const st of rec.states) {
        const r = st.route;
        if (typeof r?.xtdLimit_m !== 'number' || typeof r.legIndex !== 'number') continue;
        states++;
        expect(web.waypoints[r.legIndex + 1]?.xtdLimit_m, `${f} t=${st.t} leg ${r.legIndex}`).toBe(r.xtdLimit_m);
      }
    }
    expect(withRoute).toBe(19);
    expect(states).toBeGreaterThan(100);
  });
});

// ------------------------------------------------------------------ ECDIS:真的「航跡偏差」警報

const quietSounder = () => new AlertSounder({ storageKey: null, contextFactory: () => null });
const ORIGIN = e15.origin!;
const chart15 = buildChart(e15, null, AREA_FILES);
const [A, B] = [chart15.route!.waypoints[0]!, chart15.route!.waypoints[1]!];

/** E15 第一航段(START → FW1)中點,往右舷偏 off_m 公尺(負 = 左舷)的狀態。 */
function stateOff(t: number, off_m: number, route?: RouteStatus): OwnShipState {
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len = Math.hypot(dx, dy);
  const x = (A.x + B.x) / 2 + (dy / len) * off_m;
  const y = (A.y + B.y) / 2 - (dx / len) * off_m;
  const s = defaultState('FSB1');
  const ll = enuToLatLon(ORIGIN, x, y);
  s.pos = { lat: ll.lat, lon: ll.lon, x, y };
  s.heading = 70;
  s.cog = 70;
  s.sog = 8;
  s.stw = 8;
  s.waterDepth = 40;
  s.t = t;
  s.tick = Math.round(t * 50);
  s.scenario = { id: e15.id, phase: 'normal' };
  if (route) s.route = route;
  return s;
}

const newStore = (scenarios: ScenarioSummary[] = [e15]) => new EcdisStore({ scenarios: () => scenarios, areaFiles: AREA_FILES, sounder: quietSounder() });

describe('ECDIS 航跡偏差警報(建置時匯入的真實 E15,走廊 450 m)', () => {
  it('偏出 450 m 成立、文字寫真的半寬;回到走廊內解除', () => {
    const s = newStore();
    s.onState(stateOff(0, 100));
    expect(s.routeStatus).toMatchObject({ legIndex: 0, xtdLimit_m: 450, xtdLimitSource: 'route', xtdExceeded: false });
    expect(s.alarms.get('xtd')).toBeUndefined();
    s.onState(stateOff(1, 449));
    expect(s.alarms.get('xtd')).toBeUndefined();
    s.onState(stateOff(2, 451));
    expect(s.alarms.get('xtd')).toMatchObject({ active: true, acknowledged: false, priority: 'warning', text: '航跡偏差 451 m(右)超過走廊 450 m' });
    expect(s.sounder.pattern).not.toBeNull();
    s.onState(stateOff(3, -600));
    expect(s.alarms.get('xtd')?.text).toBe('航跡偏差 600 m(左)超過走廊 450 m');
    s.onState(stateOff(4, 50));
    // 回到走廊內:未確認的仍留在清單(既有規則:未確認的消失項目保留)但不再成立
    expect(s.alarms.get('xtd')?.active).toBe(false);
    s.acknowledge('xtd');
    expect(s.alarms.get('xtd')).toBeUndefined();
    s.dispose();
  });

  it('核心值優先(X3-3):同一航段用核心 state.route.xtdLimit_m;航段不同時不用核心值;核心沒有值時用航線的值', () => {
    const s = newStore();
    s.onState(stateOff(0, 400, { legIndex: 0, xtdLimit_m: 300 }));
    expect(s.routeStatus).toMatchObject({ xtdLimit_m: 300, xtdLimitSource: 'core', xtdExceeded: true });
    expect(s.alarms.get('xtd')?.text).toBe('航跡偏差 400 m(右)超過走廊 300 m');
    s.onState(stateOff(1, 400, { legIndex: 1, xtdLimit_m: 300 }));
    expect(s.routeStatus).toMatchObject({ legIndex: 0, xtdLimit_m: 450, xtdLimitSource: 'route', xtdExceeded: false });
    expect(s.alarms.get('xtd')?.active).toBe(false);
    s.onState(stateOff(2, 400, { legIndex: 0 }));
    expect(s.routeStatus).toMatchObject({ xtdLimit_m: 450, xtdLimitSource: 'route' });
    s.onState(stateOff(3, 400, { legIndex: 0, xtdLimit_m: 0 }));
    expect(s.routeStatus).toMatchObject({ xtdLimit_m: 450, xtdLimitSource: 'route' });
    // 核心值大於航線值:以核心為準(船上換了參數檔沒有重建網頁)
    s.onState(stateOff(4, 500, { legIndex: 0, xtdLimit_m: 600 }));
    expect(s.routeStatus).toMatchObject({ xtdLimit_m: 600, xtdLimitSource: 'core', xtdExceeded: false });
    // 海圖上的走廊照建置時匯入的值畫
    expect(limits(s.chart.route)).toEqual([450, 450, 450, 450]);
    s.dispose();
    expect(effectiveXtdLimit(chart15.route!, 0, null)).toEqual({ limit: 450, source: 'route' });
  });

  it('走廊未知(參數集找不到)照舊不判;核心同航段有值時用核心值', () => {
    const unknown: ScenarioSummary = { ...e15, assessment: { ...e15.assessment, parameterSet: 'data/parameters/none.yaml' } };
    const s = newStore([unknown]);
    s.onState(stateOff(0, 3000));
    expect(s.routeStatus).toMatchObject({ xtdLimit_m: undefined, xtdLimitSource: null, xtdExceeded: false });
    expect(s.alarms.get('xtd')).toBeUndefined();
    s.onState(stateOff(1, 3000, { legIndex: 0, xtdLimit_m: 450 }));
    expect(s.alarms.get('xtd')?.text).toBe('航跡偏差 3000 m(右)超過走廊 450 m');
    s.dispose();
  });

  it('倒帶 / 重設後航線監控在同一底圖上重來,真的 xtd 照常判(以前倒帶後監控消失)', () => {
    const s = newStore();
    s.onState(stateOff(100, 600));
    expect(s.alarms.get('xtd')?.active).toBe(true);
    s.onState(stateOff(50, 600));
    expect(s.routeStatus).not.toBeNull();
    expect(s.alarms.get('xtd')).toMatchObject({ active: true, acknowledged: false });
    s.dispose();
  });

  it('警報氾濫 + 真的 XTD:真的那一筆確認後不會被假的拉回未確認;假的「航跡偏差」用真的半寬', () => {
    const s = newStore();
    s.onState(stateOff(0, 700));
    s.acknowledge('xtd');
    expect(s.alarms.get('xtd')).toMatchObject({ active: true, acknowledged: true });
    s.onMessage({ type: 'event', event: { kind: 'faultInjected', t: 10, tick: 500, source: 'instructor', data: { fault: 'ecdisAlarmFlood', alreadyActive: false } } });
    for (let t = 10; t <= 10 + FLOOD_DURATION_S + 5; t += 0.5) {
      s.onState({ ...stateOff(t, 700), faults: ['ecdisAlarmFlood'] });
      expect(s.alarms.get('xtd')).toMatchObject({ active: true, acknowledged: true, count: 1 });
    }
    const fakeXtd = s.alarms.list().filter((a) => a.id.startsWith('f:') && a.kind === 'xtd');
    expect(fakeXtd.map((a) => a.text)).toEqual(['航跡偏差 488 m(左)超過走廊 450 m', '航跡偏差 462 m(右)超過走廊 450 m', '航跡偏差 525 m(左)超過走廊 450 m']);
    s.dispose();
  });

  // 審查後修正(R35-REV-1):核心的航線評估每 1 s 才更新,換航段後 1 s 內 state.route 是「新航段的 legIndex 配舊航段的 xtdLimit_m」。
  // 真實核心實測(E06 漲潮起點改在 WP1 前、偏右 250 m):頁面先換段 → 走廊 50 m 成立;核心換段但門檻仍是 300 → 以前會解除;1 s 後 50 → 再成立(第二次聲響)。
  describe('核心剛換航段的 1 s(xtdLimit_m 還是上一航段的)不用核心的值(真實 E06 漲潮:WP1 前走廊 300 m、之後 50 m)', () => {
    const E06F_PATH = path.join(root, 'data/scenarios/E06_taichung_channel_flood.yaml');
    const e06 = parseScenario(readFileSync(E06F_PATH, 'utf-8'), E06F_PATH);
    const chart06 = buildChart(e06, null, AREA_FILES);
    const [W0, W1, W2] = chart06.route!.waypoints as [OverlayRoute['waypoints'][number], OverlayRoute['waypoints'][number], OverlayRoute['waypoints'][number]];
    /** 航段 a → b 上沿航段 along m、往右舷偏 off m 的狀態(核心 state.route 由呼叫端給)。 */
    function stateOnLeg(t: number, a: { x: number; y: number }, b: { x: number; y: number }, along: number, off: number, route: RouteStatus): OwnShipState {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const x = a.x + ux * along + uy * off;
      const y = a.y + uy * along - ux * off;
      const st = defaultState('FSB1');
      const ll = enuToLatLon(e06.origin!, x, y);
      st.pos = { lat: ll.lat, lon: ll.lon, x, y };
      st.heading = 125;
      st.cog = 125;
      st.sog = 7;
      st.stw = 7;
      st.waterDepth = 20;
      st.t = t;
      st.tick = Math.round(t * 50);
      st.scenario = { id: e06.id, phase: 'normal' };
      st.route = route;
      return st;
    }
    const len0 = Math.hypot(W1.x - W0.x, W1.y - W0.y);
    /** 同一段偏航的狀態序列:t=0 頁面與核心都在航段 0(300 m);t=1 頁面越過 WP1 換段(核心仍在 0);t=2 核心換段但 xtdLimit_m 仍 300;t=3 起 50。 */
    function sequence(): Array<{ t: number; st: OwnShipState }> {
      const out: Array<{ t: number; st: OwnShipState }> = [{ t: 0, st: stateOnLeg(0, W0, W1, len0 - 300, 250, { legIndex: 0, xtdLimit_m: 300 }) }];
      for (let t = 1; t < 2 - 1e-9; t += 0.02) out.push({ t, st: stateOnLeg(t, W1, W2, 30 + (t - 1) * 3.6, 250, { legIndex: 0, xtdLimit_m: 300 }) });
      for (let t = 2; t < 3 - 1e-9; t += 0.02) out.push({ t, st: stateOnLeg(t, W1, W2, 30 + (t - 1) * 3.6, 250, { legIndex: 1, xtdLimit_m: 300 }) });
      for (let t = 3; t <= 5 + 1e-9; t += 0.02) out.push({ t, st: stateOnLeg(t, W1, W2, 30 + (t - 1) * 3.6, 250, { legIndex: 1, xtdLimit_m: 50 }) });
      return out;
    }

    it('警報不會「成立 → 解除 → 再成立」:count 一直是 1、文字不會出現上一航段的 300 m;門檻來源 route → core', () => {
      expect(limits(chart06.route)).toEqual([50, 300, 50, 50]);
      const s = newStore([e06]);
      const sources: Array<string | null> = [];
      for (const { t, st } of sequence()) {
        s.onState(st);
        const r = s.routeStatus!;
        if (t === 0) {
          expect(r).toMatchObject({ legIndex: 0, xtdLimit_m: 300, xtdLimitSource: 'core', xtdExceeded: false });
          continue;
        }
        expect(r.legIndex, `t=${t}`).toBe(1);
        expect(r.xtdLimit_m, `t=${t}`).toBe(50);
        expect(s.alarms.get('xtd'), `t=${t}`).toMatchObject({ active: true, count: 1 });
        expect(s.alarms.get('xtd')!.text, `t=${t}`).toMatch(/超過走廊 50 m$/);
        if (sources[sources.length - 1] !== r.xtdLimitSource) sources.push(r.xtdLimitSource);
      }
      // 核心換段那一秒(t 2.00–2.98)仍用航線的值,t=3.00 核心更新成 50 後才改用核心的值
      expect(sources).toEqual(['route', 'core']);
      s.dispose();
    });

    it('第一次成立後立刻確認:核心換段的那 1 s 不會刪掉已確認的警報、不會以未確認再出現', () => {
      const s = newStore([e06]);
      let acked = false;
      for (const { t, st } of sequence()) {
        s.onState(st);
        if (t >= 1 && !acked) {
          s.acknowledge('xtd');
          acked = true;
        }
        if (acked) expect(s.alarms.get('xtd'), `t=${t}`).toMatchObject({ active: true, acknowledged: true, count: 1 });
      }
      expect(s.sounder.pattern).toBeNull();
      s.dispose();
    });

    it('只有「看到核心 legIndex 改變」之後的 1 s 不用核心值:監控建立後第一筆就是新航段時照用核心值;時間邊界 0.98 s / 1.00 s', () => {
      const s = newStore([e06]);
      // 頁面開啟時核心已在航段 1(第一筆不算改變)
      s.onState(stateOnLeg(10, W1, W2, 100, 30, { legIndex: 1, xtdLimit_m: 55 }));
      expect(s.routeStatus).toMatchObject({ legIndex: 1, xtdLimit_m: 55, xtdLimitSource: 'core' });
      s.dispose();
      const m = newStore([e06]);
      m.onState(stateOnLeg(0, W0, W1, len0 - 300, 30, { legIndex: 0, xtdLimit_m: 300 }));
      m.onState(stateOnLeg(0.5, W1, W2, 30, 30, { legIndex: 1, xtdLimit_m: 300 }));
      expect(m.routeStatus).toMatchObject({ legIndex: 1, xtdLimit_m: 50, xtdLimitSource: 'route' });
      m.onState(stateOnLeg(1.48, W1, W2, 34, 30, { legIndex: 1, xtdLimit_m: 300 }));
      expect(m.routeStatus).toMatchObject({ xtdLimit_m: 50, xtdLimitSource: 'route' });
      m.onState(stateOnLeg(1.5, W1, W2, 34, 30, { legIndex: 1, xtdLimit_m: 50 }));
      expect(m.routeStatus).toMatchObject({ xtdLimit_m: 50, xtdLimitSource: 'core' });
      // 參數檔不同(核心 70)也在滿 1 s 後改用核心的值
      m.onState(stateOnLeg(1.52, W1, W2, 34, 30, { legIndex: 1, xtdLimit_m: 70 }));
      expect(m.routeStatus).toMatchObject({ xtdLimit_m: 70, xtdLimitSource: 'core' });
      m.dispose();
      // effectiveXtdLimit 的 coreStale 參數
      expect(effectiveXtdLimit(chart06.route!, 1, { legIndex: 1, xtdLimit_m: 300 }, true)).toEqual({ limit: 50, source: 'route' });
      expect(effectiveXtdLimit(chart06.route!, 1, { legIndex: 1, xtdLimit_m: 300 })).toEqual({ limit: 300, source: 'core' });
    });
  });
});

// ------------------------------------------------------------------ 重播檢視元件與教官站徽章

describe('重播檢視元件與教官站「參數集不一致」徽章', () => {
  type App = HTMLElement & { updateComplete: Promise<unknown> };
  type Internals = { onState(state: unknown, issues: string[]): void; stopSource(): void; restartExercise(): void; parameterSetWarning(): string; liveOverlay(): { route: OverlayRoute | null } | null };

  beforeAll(async () => {
    await import('../src/instructor-app.js');
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  async function mount(query: string): Promise<[App, Internals]> {
    history.replaceState(null, '', query);
    const el = document.createElement('brm-instructor-app') as App;
    document.body.appendChild(el);
    await el.updateComplete;
    const inner = el as unknown as Internals;
    inner.stopSource();
    inner.restartExercise();
    await el.updateComplete;
    return [el, inner];
  }

  it('重播檢視載入核心紀錄與教官站紀錄:疊圖都有 E15 的 450 m 走廊', async () => {
    const [app] = await mount('/?demo=1');
    const el = app.shadowRoot!.querySelector('brm-replay-view')!;
    const view = { loadText: (t: string, n: string) => (el as unknown as ReplayView).loadText(t, n), get overlay() { return (el as unknown as { overlay: { route: OverlayRoute | null } | null }).overlay; } };
    view.loadText(readFileSync(path.join(here, 'fixtures/record-E15_distraction_workload_kaohsiung-core.jsonl'), 'utf-8'), 'e15.jsonl');
    expect(limits(view.overlay?.route)).toEqual([450, 450, 450, 450]);
    // 標頭情境的欄位仍是參數引用(現有紀錄不會這樣,核心寫標頭前已解析)時,重播檢視用標頭 resolved[] 同一路徑的值
    const lines = readFileSync(path.join(here, 'fixtures/record-E15_distraction_workload_kaohsiung-core.jsonl'), 'utf-8').split('\n');
    const header = JSON.parse(lines[0]!) as { scenario: { route: Record<string, unknown> }; parameterSet: { resolved: Array<{ path: string; value: unknown }> } };
    header.scenario.route['xtdLimit_m'] = '${params:navigation.xtd.pilotage_m}';
    header.parameterSet.resolved.find((r) => r.path === 'route.xtdLimit_m')!.value = 333;
    view.loadText([JSON.stringify(header), ...lines.slice(1)].join('\n'), 'e15-ref.jsonl');
    expect(limits(view.overlay?.route)).toEqual([333, 333, 333, 333]);
    const rec = buildSessionRecord({ mode: 'full', source: 'ws://x', scenario: e15, shipId: 'FSB1', sampleInterval_s: 1, states: [defaultState('FSB1')], operations: [], markers: [], commands: [], summary: null, events: [], coreSummary: null });
    view.loadText(JSON.stringify(rec), 'session.json');
    expect(limits(view.overlay?.route)).toEqual([450, 450, 450, 450]);
  });

  it('內建參數集版次與核心回報的不同 → 既有徽章多一種成立條件;相同 → 沒有徽章;教官站航跡圖疊圖有走廊', async () => {
    const [app, inner] = await mount(`/?demo=1&scenario=${e15.id}`);
    const st = (v: string | undefined) => ({ ...defaultState('FSB1'), t: 1, tick: 50, scenario: { id: e15.id, phase: 'normal', ...(v ? { parameterSetVersion: v } : {}) } });
    inner.onState(st('2026.10.1'), []);
    await app.updateComplete;
    expect(inner.parameterSetWarning()).toBe('');
    expect(app.shadowRoot!.querySelector('header .param-warning')).toBeNull();
    expect(limits(inner.liveOverlay()?.route)).toEqual([450, 450, 450, 450]);
    inner.onState(st('2027.1.1'), []);
    await app.updateComplete;
    const text = '網頁內建的參數集版次 2026.10.1 與核心 2027.1.1 不同;航跡圖與 ECDIS 的走廊依網頁內建值';
    expect(inner.parameterSetWarning()).toBe(text);
    const badge = app.shadowRoot!.querySelector('header .param-warning')!;
    expect(badge.textContent).toBe('參數集不一致');
    expect(badge.getAttribute('title')).toBe(text);
  });
});
