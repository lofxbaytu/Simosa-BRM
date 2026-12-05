// 簡化 ECDIS 頁對三種只記錄故障的表現(lib/ecdis/fault-effects、ecdis-store;docs/design/ecdis-lite.md 第 6.1 節;第三十四輪):
//  - 警報氾濫:floodConditions 為 te 的純函數(起點、12 筆的成立時刻、再成立、180 s 後解除;不用亂數/牆上時間);EcdisStore 的發作起點
//    (faultInjected 事件時間、alreadyActive 重新開始、第一次看到故障、清除故障、倒帶)與真實警報混在同一清單時真實警報不受影響;
//  - 畫面凍結:不套用、清除後恢復、開啟時已成立、凍結期間重設/倒帶/換情境;
//  - 自船 AIS 失效:沒有目標(不退回真值)、AIS 無資料警報、清除後恢復、不留永遠不解除的項目。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AREA_FILES, parseScenario, type ScenarioSummary } from '../src/lib/scenario.js';
import { buildChart } from '../src/lib/ecdis/chart-data.js';
import { EcdisStore, ecdisTargets, evaluateConditions } from '../src/lib/ecdis/ecdis-store.js';
import { ECDIS_ALARM_PRIORITY } from '../src/lib/ecdis/alarms.js';
import { FLOOD_DURATION_S, FLOOD_ITEM_COUNT, floodConditions, floodItemActive } from '../src/lib/ecdis/fault-effects.js';
import { defaultState } from '../src/lib/state-parser.js';
import { latLonToEnu } from '../src/lib/timeline.js';
import { AlertSounder } from '../src/lib/alert-sound.js';
import type { OwnShipState } from '../src/types/state.js';
import type { TargetState } from '../src/types/target.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const e04Path = path.resolve(here, '../../../data/scenarios/E04_pilot_boarding_kaohsiung.yaml');
const e07Path = path.resolve(here, '../../../data/scenarios/E07_steering_failure.yaml');
const e04: ScenarioSummary = parseScenario(readFileSync(e04Path, 'utf-8'), e04Path);
const e07: ScenarioSummary = parseScenario(readFileSync(e07Path, 'utf-8'), e07Path);
const ORIGIN = { lat: 22.53, lon: 120.24 };
const FAULT_IDS = ['ecdisAlarmFlood', 'ecdisFreeze', 'aisFailure'];

function stateAt(t: number, extra: Partial<OwnShipState> = {}): OwnShipState {
  const s = defaultState('FSB2');
  const lat = 22.5 + t * 1e-5;
  const lon = 120.2;
  const p = latLonToEnu(ORIGIN, lat, lon);
  s.pos = { lat, lon, x: p.x, y: p.y };
  s.loading = 'full';
  s.heading = 45;
  s.cog = 45;
  s.sog = 10;
  s.stw = 10;
  s.waterDepth = 40;
  s.t = t;
  s.tick = Math.round(t * 50);
  s.scenario = { id: 'E04_pilot_boarding_kaohsiung', phase: 'normal' };
  return { ...s, ...extra };
}

function target(id: string, x: number, y: number, cpa: number, tcpa: number, ais?: TargetState['ais']): TargetState {
  const t: TargetState = { id, name: id, mmsi: 1, shipType: 'cargo', loa: 100, beam: 16, pos: { lat: 0, lon: 0, x, y }, heading: 180, cog: 180, sog: 8, rot: 0, range_nm: 1, bearing_deg: 0, cpa_nm: cpa, tcpa_min: tcpa, aisOn: true, lights: 'powerDriven', behaviour: 'hold' };
  if (ais) t.ais = ais;
  return t;
}

const newStore = () => new EcdisStore({ scenarios: () => [e04, e07], areaFiles: AREA_FILES, sounder: new AlertSounder({ storageKey: null, contextFactory: () => null }) });

const injected = (t: number, fault: string, alreadyActive = false) => ({ type: 'event', event: { kind: 'faultInjected', t, tick: Math.round(t * 50), source: 'instructor', data: { fault, alreadyActive } } });

const floodIds = (s: EcdisStore) => s.alarms.list().filter((a) => a.id.startsWith('f:'));
/**
 * 第三十五輪起 E04 的走廊半寬(${params:navigation.xtd.approach_m} = 900 m)會解析:本檔合成的航跡(lon 120.2 往北)在 t ≳ 430 s 起
 * 偏出 HOLD → CHARLIE 航段的走廊,多一筆真的「航跡偏差」警報。氾濫的檢查看其餘的警報(真的那一筆以 expectRealXtd 檢查)。
 */
const exceptXtd = (s: EcdisStore) => s.alarms.list().filter((a) => a.id !== 'xtd');
const expectRealXtd = (s: EcdisStore) => expect(s.alarms.get('xtd')?.text).toMatch(/^航跡偏差 \d+ m\(左\)超過走廊 900 m$/);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('警報氾濫:floodConditions(純函數)', () => {
  const ctx = { safety_m: 8.2, xtdLimit_m: 185 };

  it('12 筆不同項目、四類各 3 筆、有 alarm 也有 warning;第 i 筆在 te = 5·i 第一次成立', () => {
    const all = new Map<string, { kind: string; first: number }>();
    for (let k = 0; k <= 179 * 50; k++) {
      const te = k / 50;
      for (const c of floodConditions(te, ctx)) if (!all.has(c.id)) all.set(c.id, { kind: c.kind, first: te });
    }
    expect(all.size).toBe(12);
    expect(FLOOD_ITEM_COUNT).toBe(12);
    expect([...all.keys()]).toEqual(Array.from({ length: 12 }, (_, i) => `f:${i}`));
    expect([...all.values()].map((v) => v.first)).toEqual(Array.from({ length: 12 }, (_, i) => 5 * i));
    const kinds = [...all.values()].map((v) => v.kind);
    for (const k of ['safetyContour', 'xtd', 'zone', 'ais']) expect(kinds.filter((x) => x === k)).toHaveLength(3);
    const priorities = new Set(kinds.map((k) => ECDIS_ALARM_PRIORITY[k as keyof typeof ECDIS_ALARM_PRIORITY]));
    expect(priorities).toEqual(new Set(['alarm', 'warning']));
  });

  it('成立 12 s、消失 8 s 週期再成立;te ≥ 180 全部解除;te 為 null / 負 → 無', () => {
    expect(floodItemActive(0, 0)).toBe(true);
    expect(floodItemActive(0, 11.98)).toBe(true);
    expect(floodItemActive(0, 12)).toBe(false);
    expect(floodItemActive(0, 19.98)).toBe(false);
    expect(floodItemActive(0, 20)).toBe(true);
    expect(floodItemActive(3, 14.98)).toBe(false);
    expect(floodItemActive(3, 15)).toBe(true);
    expect(floodItemActive(3, 27)).toBe(false);
    expect(floodItemActive(3, 35)).toBe(true);
    expect(floodConditions(FLOOD_DURATION_S - 0.02, ctx).length).toBeGreaterThan(0);
    expect(floodConditions(FLOOD_DURATION_S, ctx)).toEqual([]);
    expect(floodConditions(1000, ctx)).toEqual([]);
    expect(floodConditions(null, ctx)).toEqual([]);
    expect(floodConditions(-0.5, ctx)).toEqual([]);
    expect(floodConditions(0, ctx).map((c) => c.id)).toEqual(['f:0']);
    expect(floodConditions(5, ctx).map((c) => c.id)).toEqual(['f:0', 'f:1']);
    // 發作期間每 5 s 內至少有一次新的或再成立(上升緣)
    const rises: number[] = [];
    for (let k = 0; k < 180 * 50; k++) {
      const te = k / 50;
      for (let i = 0; i < 12; i++) if (floodItemActive(i, te) && (k === 0 || !floodItemActive(i, (k - 1) / 50))) rises.push(te);
    }
    const gaps = rises.slice(1).map((v, i) => v - rises[i]!);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(5);
    expect(rises.length).toBeGreaterThan(80);
  });

  it('決定性:相同 te 相同輸出;不呼叫 Math.random / Date.now / performance.now', () => {
    const r = vi.spyOn(Math, 'random');
    const d = vi.spyOn(Date, 'now');
    const p = vi.spyOn(performance, 'now');
    const a = Array.from({ length: 400 }, (_, k) => floodConditions(k * 0.5, ctx));
    const b = Array.from({ length: 400 }, (_, k) => floodConditions(k * 0.5, ctx));
    expect(a).toEqual(b);
    expect(r).not.toHaveBeenCalled();
    expect(d).not.toHaveBeenCalled();
    expect(p).not.toHaveBeenCalled();
  });

  it('文字格式與真實條件相同,且不含故障 id 與「氾濫」「假」字樣', () => {
    const texts = Array.from({ length: 12 }, (_, i) => floodConditions(5 * i, ctx).find((c) => c.id === `f:${i}`)!);
    const fmt: Record<string, RegExp> = {
      safetyContour: /^安全等深線 [\d.]+ m:(前方 \d+ m\(約 \d+ 分\)|自船位置)有效水深 [\d.]+ m(「.+」)?$/,
      xtd: /^航跡偏差 \d+ m\((左|右)\)超過走廊 \d+ m$/,
      zone: /^進入禁區「.+」$/,
      ais: /^AIS 目標遺失:MMSI \d{9}$/,
    };
    for (const c of texts) {
      expect(c.text).toMatch(fmt[c.kind]!);
      for (const f of FAULT_IDS) expect(c.text).not.toContain(f);
      expect(c.text).not.toMatch(/氾濫|假|故障/);
    }
    // 真實條件的文字符合同一格式
    const s = stateAt(0);
    const chart = buildChart(e04, s, AREA_FILES);
    chart.zones.push({ id: 'ng', name: '禁區', type: 'noGo', polygon: [{ x: s.pos.x - 10, y: s.pos.y - 10 }, { x: s.pos.x + 10, y: s.pos.y - 10 }, { x: s.pos.x + 10, y: s.pos.y + 10 }, { x: s.pos.x - 10, y: s.pos.y + 10 }] });
    const real = evaluateConditions({
      state: s,
      chart,
      route: { legIndex: 0, legCount: 3, nextWaypoint: chart.route!.waypoints[1]!, nextIndex: 1, xtd_m: -1200, xtdLimit_m: 926, xtdLimitSource: 'route', xtdExceeded: true, dtg_m: 1, dtgTotal_m: 1, ttg_s: 1, plannedCourse_deg: 45, bearingToWaypoint_deg: 45, nextCourse_deg: 45, turn_deg: 0, complete: false },
      targets: [],
      ahead: { hit: true, distance_m: 800, time_s: 155, depth_m: 6, area: { id: 'x', name: '淺灘', kind: 'shoal', depth_m: 6, polygon: [] } },
    });
    for (const c of real) expect(c.text).toMatch(fmt[c.kind]!);
    expect(real.map((c) => c.kind)).toEqual(['safetyContour', 'xtd', 'zone']);
  });
});

describe('警報氾濫:EcdisStore', () => {
  /** t0 起每 0.5 s 一筆狀態到 t1(含),faults 由函數決定 */
  function run(store: EcdisStore, t0: number, t1: number, faults: (t: number) => string[], extra: (t: number) => Partial<OwnShipState> = () => ({}), each?: (t: number) => void): void {
    for (let k = 0; t0 + k * 0.5 <= t1 + 1e-9; k++) {
      const t = t0 + k * 0.5;
      store.onState(stateAt(t, { faults: faults(t), ...extra(t) }));
      each?.(t);
    }
  }

  it('注入事件時間為起點:一分鐘內 12 筆未確認;全部確認後又有再成立;180 s 後全部解除;不用亂數或牆上時間', () => {
    const rnd = vi.spyOn(Math, 'random');
    const dn = vi.spyOn(Date, 'now');
    const s = newStore();
    run(s, 90, 100, () => []);
    expect(s.alarms.size).toBe(0);
    s.onMessage(injected(100.2, 'ecdisAlarmFlood'));
    expect(s.floodStart_t).toBe(100.2);
    run(s, 100.5, 160, () => ['ecdisAlarmFlood']);
    expect(floodIds(s)).toHaveLength(12);
    expect(s.alarms.unacknowledged).toBe(12);
    expect(s.alarms.soundPriority()).toBe('alarm');
    s.acknowledgeAll();
    const afterAck = s.alarms.unacknowledged;
    expect(afterAck).toBe(0);
    run(s, 160.5, 170, () => ['ecdisAlarmFlood']);
    expect(s.alarms.unacknowledged).toBeGreaterThan(0); // 已確認後消失的被移除,再成立 = 新的未確認
    run(s, 170.5, 100.2 + FLOOD_DURATION_S + 1, () => ['ecdisAlarmFlood']);
    expect(floodIds(s).every((a) => !a.active)).toBe(true);
    expect(s.alarms.soundPriority()).toBeNull();
    s.acknowledgeAll();
    expect(s.alarms.size).toBe(0);
    // 發作結束後 10 分鐘:沒有任何再成立
    run(s, 282, 900, () => ['ecdisAlarmFlood']);
    expect(exceptXtd(s)).toEqual([]);
    expectRealXtd(s);
    expect(rnd).not.toHaveBeenCalled();
    expect(dn).not.toHaveBeenCalled();
    s.dispose();
  });

  it('未確認的項目消失後再成立:次數累加(既有規則)', () => {
    const s = newStore();
    s.onMessage(injected(0, 'ecdisAlarmFlood'));
    run(s, 0, 21, () => ['ecdisAlarmFlood']);
    expect(s.alarms.get('f:0')).toMatchObject({ active: true, acknowledged: false, count: 2, raisedAt_s: 20 });
    s.dispose();
  });

  it('alreadyActive 再注入重新開始一段發作;清除故障 → 假條件立刻全部解除', () => {
    const s = newStore();
    s.onMessage(injected(10, 'ecdisAlarmFlood'));
    run(s, 10, 250, () => ['ecdisAlarmFlood']);
    s.acknowledgeAll();
    expect(s.alarms.size).toBe(0);
    s.onMessage(injected(250.3, 'ecdisAlarmFlood', true));
    expect(s.floodStart_t).toBe(250.3);
    run(s, 250.5, 270, () => ['ecdisAlarmFlood']);
    expect(floodIds(s).filter((a) => a.active).map((a) => a.id).sort()).toEqual(['f:2', 'f:3']); // te = 19.7:f:0、f:1 在消失段
    // 清除
    s.onState(stateAt(270.5, { faults: [] }));
    expect(s.floodStart_t).toBeNull();
    expect(floodIds(s).every((a) => !a.active)).toBe(true);
    run(s, 271, 400, () => []);
    expect(floodIds(s).every((a) => !a.active)).toBe(true);
    s.dispose();
  });

  it('頁面在故障成立後才開啟:以第一次看到的 state.t 為起點;事件比含故障的狀態早到時保留起點', () => {
    const s = newStore();
    run(s, 500, 506, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(500);
    expect(floodIds(s).map((a) => a.id)).toEqual(['f:0', 'f:1']);
    const s2 = newStore();
    s2.onState(stateAt(10, { faults: [] }));
    s2.onMessage(injected(10.4, 'ecdisAlarmFlood'));
    s2.onState(stateAt(10.38, { faults: [] })); // 先到的上一筆狀態(還沒有故障)
    expect(s2.floodStart_t).toBe(10.4);
    s2.onState(stateAt(10.42, { faults: ['ecdisAlarmFlood'] }));
    expect(s2.floodStart_t).toBe(10.4);
    expect(s2.alarms.get('f:0')?.active).toBe(true);
    s.dispose();
    s2.dispose();
  });

  it('倒帶到發作中途:清掉清單(既有邏輯),發作接續原本的起點(不從 te = 0 重來);重設 → 結束', () => {
    const s = newStore();
    s.onMessage(injected(100, 'ecdisAlarmFlood'));
    run(s, 100, 140, () => ['ecdisAlarmFlood']);
    expect(floodIds(s).length).toBe(9); // te = 40:第 0–8 筆已出現過
    s.onState(stateAt(120, { faults: ['ecdisAlarmFlood'] }));
    expect(s.floodStart_t).toBe(100);
    // te = 20:f:0(第二次成立段)、f:2、f:3、f:4 成立,f:1 在消失段;清單已清空所以都是新的未確認(從 te = 0 重來的話只有 f:0)
    expect(floodIds(s).map((a) => a.id).sort()).toEqual(['f:0', 'f:2', 'f:3', 'f:4']);
    expect(floodIds(s).every((a) => a.active && !a.acknowledged && a.count === 1)).toBe(true);
    run(s, 120.5, 160, () => ['ecdisAlarmFlood']);
    expect(floodIds(s)).toHaveLength(12); // 照原本的節奏:te = 55 時 12 筆都出現過
    s.onState(stateAt(0, { faults: [] }));
    expect(s.floodStart_t).toBeNull();
    expect(s.alarms.size).toBe(0);
    s.dispose();
  });

  it('倒帶不會多出時間表上沒有的發作(審查 R34-REV-1):發作結束後倒帶、倒回第二次注入之前;時間表再注入時照常發作', () => {
    const s = newStore();
    // E15 的樣子:480 注入、故障整場不清除、1200 再注入(alreadyActive)
    s.onMessage(injected(480, 'ecdisAlarmFlood'));
    run(s, 480, 760, () => ['ecdisAlarmFlood']);
    s.acknowledgeAll();
    expect(exceptXtd(s)).toEqual([]);
    expectRealXtd(s);
    // 760 倒帶回 700(快照裡故障仍成立):第一段已結束,不再發作
    run(s, 700, 900, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(480);
    expect(exceptXtd(s)).toEqual([]);
    expectRealXtd(s);
    // 倒帶清掉清單後真的 xtd 重新成立(未確認、warning);確認它之後沒有任何聲響(沒有假警報)
    expect(s.alarms.soundPriority()).toBe('warning');
    s.acknowledge('xtd');
    expect(s.alarms.soundPriority()).toBeNull();
    // 1200 再注入 → 第二段
    run(s, 900.5, 1199.5, () => ['ecdisAlarmFlood']);
    s.onMessage(injected(1200, 'ecdisAlarmFlood', true));
    run(s, 1200, 1260, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(1200);
    expect(floodIds(s)).toHaveLength(12);
    // 第二段中倒回 850:不在任何發作內(起點取 480,te = 370)
    run(s, 850, 1000, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(480);
    expect(exceptXtd(s)).toEqual([]);
    expectRealXtd(s);
    // 時間表再到 1200,核心再送注入事件 → 照常發作
    run(s, 1000.5, 1199.5, () => ['ecdisAlarmFlood']);
    expect(exceptXtd(s)).toEqual([]);
    expectRealXtd(s);
    s.onMessage(injected(1200, 'ecdisAlarmFlood', true));
    run(s, 1200, 1210, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(1200);
    expect(floodIds(s).map((a) => a.id).sort()).toEqual(['f:0', 'f:1', 'f:2']);
    s.dispose();
  });

  it('清除後倒回清除之前:接續原本的發作;清除後沒收到事件又成立(例如斷線期間再注入):以第一次看到的時間新開一段', () => {
    const s = newStore();
    s.onMessage(injected(100, 'ecdisAlarmFlood'));
    run(s, 100, 130, () => ['ecdisAlarmFlood']);
    run(s, 130.5, 150, () => []);
    expect(s.floodStart_t).toBeNull();
    // 倒回 125(快照裡故障仍成立)→ te = 25;這一次沒有清除,繼續走過原本清除的時間也接續同一段
    s.onState(stateAt(125, { faults: ['ecdisAlarmFlood'] }));
    expect(s.floodStart_t).toBe(100);
    run(s, 125.5, 150, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(100);
    expect(floodIds(s)).toHaveLength(11); // te = 50:第 0–10 筆出現過
    // 沒收到注入事件就又看到故障 → 以 200 為起點
    run(s, 150.5, 199.5, () => []);
    run(s, 200, 206, () => ['ecdisAlarmFlood']);
    expect(s.floodStart_t).toBe(200);
    expect(floodIds(s).filter((a) => a.active).map((a) => a.id)).toEqual(['f:0', 'f:1']);
    s.dispose();
  });

  it('換情境:舊情境的發作起點不沿用', () => {
    const s = newStore();
    s.onMessage(injected(100, 'ecdisAlarmFlood'));
    run(s, 100, 150, () => ['ecdisAlarmFlood']);
    // 換成 E07(時間沒有倒退),故障成立而沒有收到事件 → 以第一次看到的時間為起點
    const e07State = (t: number) => ({ scenario: { id: 'E07_steering_failure', phase: 'normal' } });
    run(s, 160, 166, () => ['ecdisAlarmFlood'], e07State);
    expect(s.floodStart_t).toBe(160);
    expect(floodIds(s).filter((a) => a.active).map((a) => a.id)).toEqual(['f:0', 'f:1']);
    s.dispose();
  });

  it('與真實警報混在同一清單:真實警報的成立 / 確認 / 解除不受影響', () => {
    const dangerous = (t: number): Partial<OwnShipState> => {
      const p = stateAt(t).pos;
      return t >= 120 && t < 150 ? { targets: [target('T1', p.x + 800, p.y + 800, 0.2, 6)] } : { targets: [] };
    };
    const ackAt = 130;
    const trace = (flood: boolean) => {
      const s = newStore();
      if (flood) s.onMessage(injected(100, 'ecdisAlarmFlood'));
      const out: string[] = [];
      run(s, 100, 200, () => (flood ? ['ecdisAlarmFlood'] : []), dangerous, (t) => {
        if (t === ackAt) s.acknowledge('cpa:T1');
        const a = s.alarms.get('cpa:T1');
        out.push(a ? `${t}:${a.priority}:${a.active}:${a.acknowledged}:${a.count}:${a.raisedAt_s}` : `${t}:-`);
      });
      s.dispose();
      return out;
    };
    const withFlood = trace(true);
    expect(withFlood).toEqual(trace(false));
    expect(withFlood).toContain('120:alarm:true:false:1:120');
    expect(withFlood).toContain('140:alarm:true:true:1:120');
    expect(withFlood).toContain('150:-');
  });
});

describe('畫面凍結(EcdisStore)', () => {
  it('不套用新的狀態(時間、位置、航跡、警報評估);狀態幀計數照常;清除後從當下恢復', () => {
    const s = newStore();
    let notified = 0;
    s.subscribe(() => notified++);
    s.onState(stateAt(10));
    const pos = { ...s.state!.pos };
    const trail = s.trail.length;
    const n0 = notified;
    s.onState(stateAt(11, { faults: ['ecdisFreeze'] }));
    s.onState(stateAt(12, { faults: ['ecdisFreeze'], sensors: { headingValid: true, positionValid: false, depthValid: true, stwValid: true, magneticHeading: 45 } }));
    expect(s.state!.t).toBe(10);
    expect(s.state!.pos).toEqual(pos);
    expect(s.trail.length).toBe(trail);
    expect(s.alarms.get('gnss')).toBeUndefined();
    expect(s.displayFrozen).toBe(true);
    expect(s.frames).toBe(3);
    expect(notified).toBe(n0); // 不重繪
    // 清除:從當下恢復,航跡直接接上
    s.onState(stateAt(40, { faults: [] }));
    expect(s.state!.t).toBe(40);
    expect(s.displayFrozen).toBe(false);
    expect(s.trail.length).toBe(trail + 1);
    s.dispose();
  });

  it('凍結期間已在清單上的警報可確認;警報氾濫不產生新的', () => {
    const s = newStore();
    s.onState(stateAt(10, { sensors: { headingValid: true, positionValid: false, depthValid: true, stwValid: true, magneticHeading: 45 } }));
    expect(s.alarms.get('gnss')?.acknowledged).toBe(false);
    s.onState(stateAt(11, { faults: ['ecdisFreeze'] }));
    s.acknowledge('gnss');
    expect(s.alarms.get('gnss')?.acknowledged).toBe(true);
    s.onMessage(injected(12, 'ecdisAlarmFlood'));
    for (let t = 12; t <= 60; t += 0.5) s.onState(stateAt(t, { faults: ['ecdisFreeze', 'ecdisAlarmFlood'] }));
    expect(floodIds(s)).toHaveLength(0);
    s.dispose();
  });

  it('頁面開啟時故障已成立:套用第一筆後停住(凍在開啟當下)', () => {
    const s = newStore();
    s.onState(stateAt(50, { faults: ['ecdisFreeze'] }));
    expect(s.state!.t).toBe(50);
    s.onState(stateAt(51, { faults: ['ecdisFreeze'] }));
    expect(s.state!.t).toBe(50);
    s.dispose();
  });

  it('凍結期間重設 / 倒帶(時間倒退)或換情境:套用該筆(清除既有內容)後再停住;重載情境(故障清掉)→ 恢復', () => {
    const s = newStore();
    s.onState(stateAt(100, { sensors: { headingValid: true, positionValid: false, depthValid: true, stwValid: true, magneticHeading: 45 } }));
    s.onState(stateAt(101, { faults: ['ecdisFreeze'] }));
    expect(s.state!.t).toBe(100);
    // 倒帶到故障仍成立的時間點
    s.onState(stateAt(30, { faults: ['ecdisFreeze'] }));
    expect(s.state!.t).toBe(30);
    expect(s.alarms.size).toBe(0);
    s.onState(stateAt(31, { faults: ['ecdisFreeze'] }));
    expect(s.state!.t).toBe(30);
    // 換情境(故障仍在):套用,底圖換成新情境
    s.onState(stateAt(31, { faults: ['ecdisFreeze'], scenario: { id: 'E07_steering_failure', phase: 'normal' } }));
    expect(s.chart.scenarioId).toBe('E07_steering_failure');
    s.onState(stateAt(32, { faults: ['ecdisFreeze'], scenario: { id: 'E07_steering_failure', phase: 'normal' } }));
    expect(s.state!.t).toBe(31);
    // 重載情境:核心清掉故障,時間回到 0
    s.onState(stateAt(0, { faults: [] }));
    expect(s.state!.t).toBe(0);
    expect(s.chart.scenarioId).toBe('E04_pilot_boarding_kaohsiung');
    s.onState(stateAt(1, { faults: [] }));
    expect(s.state!.t).toBe(1);
    s.dispose();
  });
});

describe('自船 AIS 失效', () => {
  it('ecdisTargets:沒有任何目標(有 AIS 報告者與沒有報告、原本退回真值者皆不顯示)', () => {
    const s = stateAt(0);
    s.targets = [target('A', 500, 500, 0.3, 5, { lat: 22.51, lon: 120.21, name: 'ALPHA', cog: 90, sog: 12 }), target('B', 1000, 0, 0.3, 4)];
    expect(ecdisTargets(s, ORIGIN, 0.5, 12).map((t) => t.id)).toEqual(['A', 'B']);
    expect(ecdisTargets({ ...s, faults: ['aisFailure'] }, ORIGIN, 0.5, 12)).toEqual([]);
  });

  it('EcdisStore:目標消失、AIS 無資料警報(warning)、CPA 警報轉為已解除待確認;清除後目標回來、警報解除;不留永遠成立的項目', () => {
    const s = newStore();
    const withTarget = (t: number, faults: string[] = []) => {
      const st = stateAt(t, { faults });
      st.targets = [target('T1', st.pos.x + 800, st.pos.y + 800, 0.2, 6)];
      return st;
    };
    s.onState(withTarget(1));
    expect(s.targets.map((t) => t.id)).toEqual(['T1']);
    expect(s.aisAvailable).toBe(true);
    s.selectTarget('T1');
    s.onState(withTarget(2, ['aisFailure']));
    expect(s.targets).toEqual([]);
    expect(s.selectedTargetId).toBeNull();
    expect(s.aisAvailable).toBe(false);
    expect(s.alarms.get('ais')).toMatchObject({ kind: 'ais', priority: 'warning', active: true, acknowledged: false });
    expect(s.alarms.get('ais')!.text).toContain('AIS 無資料');
    expect(s.alarms.get('cpa:T1')).toMatchObject({ active: false });
    s.acknowledgeAll();
    expect(s.alarms.list().map((a) => a.id)).toEqual(['ais']);
    for (let t = 3; t < 60; t++) s.onState(withTarget(t, ['aisFailure']));
    expect(s.alarms.list().map((a) => `${a.id}:${a.active}`)).toEqual(['ais:true']);
    s.onState(withTarget(60));
    expect(s.targets.map((t) => t.id)).toEqual(['T1']);
    expect(s.aisAvailable).toBe(true);
    expect(s.alarms.get('ais')).toBeUndefined(); // 已確認且解除 → 移除
    s.dispose();
  });

  it('核心 CPA 來源:故障期間危險目標為 0(沒有目標),清除後依核心事件恢復', () => {
    const s = newStore();
    s.cpaSource = 'core';
    s.onMessage({ type: 'event', event: { kind: 'cpaAlarm', t: 1, tick: 50, targetId: 'T1', source: 'traffic' } });
    const st = (t: number, faults: string[]) => {
      const x = stateAt(t, { faults });
      x.targets = [target('T1', x.pos.x + 800, x.pos.y + 800, 0.2, 6)];
      return x;
    };
    s.onState(st(1, []));
    expect(s.targets.filter((t) => t.dangerous)).toHaveLength(1);
    s.onState(st(2, ['aisFailure']));
    expect(s.targets.filter((t) => t.dangerous)).toHaveLength(0);
    s.onState(st(3, []));
    expect(s.targets.filter((t) => t.dangerous)).toHaveLength(1);
    s.dispose();
  });
});
