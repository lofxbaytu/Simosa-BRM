// 鳥瞰航跡圖的疊圖資料(設計文件第 6 節 W8):由情境摘要(教官站即時)或紀錄 header.scenario(重播檢視)
// 轉成本地 ENU 的航線(航點、走廊半寬)、區域多邊形與事件標記;座標換算用情境 origin(無 origin 時只有 x/y 點可畫)。
// 第二十一輪(docs/design/instructor-plot.md):加流場網格層(環境 current.field 解析後的 CurrentFieldSpec;箭頭由 track-plot 取樣繪製)
// 與示意幾何層(data/areas/*.json 的海岸線/防波堤/淺灘/錨地/速限區/岸壁;情境編輯器內嵌圖無 ENC 時的底圖)。
// 第三十五輪:航線走廊半寬(route.xtdLimit_m 與 waypoints[].xtdLimit_m)是參數引用 ${params:…} 時,以建置時匯入的參數集
// (lib/parameter-set.ts)解析成數值;重播檢視先用紀錄標頭 parameterSet.resolved[] 同一路徑的值(紀錄自帶當時的值;
// 定案設計 X3-1:標頭 resolved[] > 標頭情境本身的數值 > 建置時匯入)。
// overlayRoute 的參數來源是必填參數(呼叫端不可漏;tests/xtd-corridor.test.ts 的「各呼叫端都拿到走廊半寬」逐一檢查各呼叫端)。

import type { SimEvent } from '../types/event.js';
import type { OwnShipState } from '../types/state.js';
import { geoPointToEnu, parseRoute, parseZones, type ScenarioRoute, type ScenarioZone } from './timeline.js';
import type { ScenarioSummary } from './scenario.js';
import { eventSeverity, type EventSeverity } from './sim-event.js';
import { stateIndexAt } from './record-replay.js';
import { berthGeometry, parseScenarioTugs, resolveScenarioBerth, type BerthGeometry, type ScenarioMooringLineDef, type ScenarioTugDef } from './external-forces.js';
import { currentFieldOfScenario, type CurrentFieldSpec } from './current-field-plot.js';
import { latLonToEnu, type NumberOrParam } from './timeline.js';
import { builtinLookup, declaredParameterSet, type ParamLookup } from './parameter-set.js';

export interface OverlayWaypoint {
  name: string;
  x: number;
  y: number;
  /** 到達此航點的航段走廊半寬(m;航點的值,否則航線預設;參數引用已解析);未知為 undefined(參數集查不到該鍵) */
  xtdLimit_m?: number;
  checkpoint: boolean;
  report: boolean;
  arrivalRadius_m?: number;
}

export interface OverlayRoute {
  name: string;
  waypoints: OverlayWaypoint[];
}

export interface OverlayZone {
  id: string;
  name: string;
  type: string;
  polygon: Array<{ x: number; y: number }>;
}

export interface OverlayEventMark {
  x: number;
  y: number;
  t: number;
  severity: EventSeverity;
  kind: string;
}

export interface PlotOverlay {
  route: OverlayRoute | null;
  zones: OverlayZone[];
  events: OverlayEventMark[];
  /** 泊位幾何(碼頭線、碰墊、繫船柱;情境 berth;docs/design/physics-tugs-anchors-mooring.md 第 4 節) */
  berth?: BerthGeometry | null;
  /** 繫纜定義(導纜孔具名點、預設繫船柱;畫纜繩線段用) */
  mooringLines?: ScenarioMooringLineDef[];
  /** 拖船定義(連接點;畫拖纜/推頂點用) */
  tugDefs?: ScenarioTugDef[];
  /** 空間流場網格(情境 environment.current.field;track-plot 的流場層取樣畫箭頭;無/不合法則省略) */
  currentField?: CurrentFieldSpec | null;
  /** 示意幾何(data/areas 的海岸線等;情境編輯器內嵌圖底圖;即時/重播不帶) */
  sketch?: OverlaySketch | null;
}

/** 示意幾何形狀種類(對應 data/areas/*.json 的陣列鍵)。 */
export type SketchKind = 'land' | 'breakwater' | 'shoal' | 'anchorage' | 'speedLimit' | 'bank';

export interface OverlaySketchShape {
  kind: SketchKind;
  name: string;
  /** 多邊形(land/breakwater/shoal/anchorage/speedLimit)或折線(bank)的 ENU 點 */
  points: Array<{ x: number; y: number }>;
}

export interface OverlaySketch {
  shapes: OverlaySketchShape[];
  /** 使用到的區域檔名(顯示來源) */
  files: string[];
}

/** 疊圖是否有任何可畫的內容(航線、區域、事件、泊位、拖船、流場網格、示意幾何)。 */
export function overlayHasContent(o: PlotOverlay): boolean {
  return o.route !== null || o.zones.length > 0 || o.events.length > 0 || !!o.berth || (o.tugDefs?.length ?? 0) > 0 || !!o.currentField || (o.sketch?.shapes.length ?? 0) > 0;
}

const SKETCH_KEYS: ReadonlyArray<readonly [key: string, kind: SketchKind, member: 'polygon' | 'line' | 'points']> = [
  ['land', 'land', 'points'],
  ['breakwaters', 'breakwater', 'polygon'],
  ['shoals', 'shoal', 'polygon'],
  ['anchorages', 'anchorage', 'polygon'],
  ['speedLimitZones', 'speedLimit', 'polygon'],
  ['banks', 'bank', 'line'],
] as const;

function sketchPoints(raw: unknown, member: 'polygon' | 'line' | 'points', origin: { lat: number; lon: number }): Array<{ x: number; y: number }> {
  if (!isRecord(raw) || !Array.isArray(raw[member])) return [];
  const out: Array<{ x: number; y: number }> = [];
  for (const p of raw[member] as unknown[]) {
    if (Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number') out.push(latLonToEnu(origin, p[0], p[1]));
    else if (isRecord(p)) {
      if (typeof p['x'] === 'number' && typeof p['y'] === 'number') out.push({ x: p['x'], y: p['y'] });
      else if (typeof p['lat'] === 'number' && typeof p['lon'] === 'number') out.push(latLonToEnu(origin, p['lat'], p['lon']));
    }
  }
  return out;
}

/**
 * 由建置時匯入的區域檔(鍵 = 路徑、值 = JSON)收集 origin 周圍 radius_m 內的示意幾何(任一頂點在範圍內即收錄;
 * land 的 points 為 [lat, lon] 對,其餘為 {lat, lon} 或 {x, y} 物件)。無 origin 或沒有形狀時回傳 null。
 */
export function sketchFromAreas(areaFiles: Readonly<Record<string, unknown>>, origin: { lat: number; lon: number } | null, radius_m = 30_000): OverlaySketch | null {
  if (!origin) return null;
  const shapes: OverlaySketchShape[] = [];
  const files: string[] = [];
  for (const key of Object.keys(areaFiles).sort()) {
    const doc = areaFiles[key];
    if (!isRecord(doc)) continue;
    let used = false;
    for (const [arrayKey, kind, member] of SKETCH_KEYS) {
      const list = doc[arrayKey];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const points = sketchPoints(item, member, origin);
        if (points.length < 2 || !points.some((p) => Math.hypot(p.x, p.y) <= radius_m)) continue;
        shapes.push({ kind, name: isRecord(item) ? String(item['name'] ?? item['id'] ?? '') : '', points });
        used = true;
      }
    }
    if (used) files.push(key.replace(/\\/g, '/').split('/').pop() ?? key);
  }
  return shapes.length > 0 ? { shapes, files } : null;
}

function withExternal(base: PlotOverlay, berthRaw: unknown, tugsRaw: unknown, origin: { lat: number; lon: number } | null, resolved?: { definition: Record<string, unknown> | null; lines: ScenarioMooringLineDef[] } | null, tugDefs?: ScenarioTugDef[]): PlotOverlay {
  const berth = resolved !== undefined ? resolved : resolveScenarioBerth(berthRaw);
  const geo = berth?.definition ? berthGeometry(berth.definition, origin) : null;
  if (geo) base.berth = geo;
  if (berth && berth.lines.length > 0) base.mooringLines = berth.lines;
  const tugs = tugDefs ?? parseScenarioTugs(tugsRaw);
  if (tugs.length > 0) base.tugDefs = tugs;
  return base;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function originOf(raw: Record<string, unknown>): { lat: number; lon: number } | null {
  const o = raw['origin'];
  if (isRecord(o) && typeof o['lat'] === 'number' && typeof o['lon'] === 'number') return { lat: o['lat'], lon: o['lon'] };
  const init = raw['initial'];
  if (isRecord(init) && isRecord(init['position']) && typeof init['position']['lat'] === 'number' && typeof init['position']['lon'] === 'number') return { lat: init['position']['lat'], lon: init['position']['lon'] };
  return null;
}

/**
 * 參數引用的數值來源(overlayRoute 用):byPath = 紀錄標頭 parameterSet.resolved[] 依情境欄位路徑(重播檢視;最優先,欄位本身是數值時也是),
 * byKey = 參數鍵查詢(建置時匯入的參數集)。
 */
export interface ParamSources {
  byPath?: ((path: string) => number | undefined) | null;
  byKey: ParamLookup | null;
}

/**
 * 數值欄位(欄位本身要存在):先查 byPath(紀錄標頭 resolved[] 該路徑;有值時優先,即使欄位本身已是數值 —— 定案設計 X3-1),
 * 再用欄位本身的數值,參數引用最後查 byKey(該鍵);都查不到或沒有來源 → undefined。
 */
export function resolveNumberOrParam(np: NumberOrParam | undefined, path: string, sources: ParamSources | null): number | undefined {
  if (!np) return undefined;
  const fromRecord = sources?.byPath?.(path);
  if (fromRecord !== undefined) return fromRecord;
  if (np.value !== undefined) return np.value;
  if (!np.param || !sources) return undefined;
  return sources.byKey?.(np.param);
}

/** 情境物件(YAML 解析後、ScenarioSummary 或草稿轉成的物件)宣告的參數集(assessment.parameterSet;沒寫用預設)在建置時匯入的那一份。 */
export function scenarioParamSources(scenario: unknown): ParamSources {
  return { byKey: builtinLookup(declaredParameterSet(scenario)) };
}

/**
 * 航線 → ENU 航點與各航段走廊半寬。走廊半寬:航點的值優先,否則航線預設(既有規則);參數引用以 sources 解析
 * (路徑 route.xtdLimit_m / route.waypoints[i].xtdLimit_m,i 為解析後航點的索引)。sources 為 null → 參數引用不解析(沒有半寬)。
 */
export function overlayRoute(route: ScenarioRoute | null, origin: { lat: number; lon: number } | null, sources: ParamSources | null): OverlayRoute | null {
  if (!route) return null;
  const waypoints: OverlayWaypoint[] = [];
  const routeLimit = resolveNumberOrParam(route.xtdLimit_m, 'route.xtdLimit_m', sources);
  for (const [i, w] of route.waypoints.entries()) {
    const p = geoPointToEnu(w, origin);
    if (!p) continue;
    const wp: OverlayWaypoint = { name: w.name, x: p.x, y: p.y, checkpoint: w.checkpoint, report: w.report !== undefined };
    const limit = resolveNumberOrParam(w.xtdLimit_m, `route.waypoints[${i}].xtdLimit_m`, sources) ?? routeLimit;
    if (limit !== undefined) wp.xtdLimit_m = limit;
    if (w.arrivalRadius_m !== undefined) wp.arrivalRadius_m = w.arrivalRadius_m;
    waypoints.push(wp);
  }
  return waypoints.length >= 2 ? { name: route.name, waypoints } : null;
}

export function overlayZones(zones: readonly ScenarioZone[], origin: { lat: number; lon: number } | null): OverlayZone[] {
  const out: OverlayZone[] = [];
  for (const z of zones) {
    const polygon = z.polygon.map((p) => geoPointToEnu(p, origin)).filter((p): p is { x: number; y: number } => p !== null);
    if (polygon.length >= 3) out.push({ id: z.id, name: z.name, type: z.type, polygon });
  }
  return out;
}

/** 由教官站的情境摘要建立疊圖(即時模式);流場網格取摘要 currentField;走廊半寬的參數引用以建置時匯入的參數集解析。 */
export function overlayFromScenario(s: ScenarioSummary | null): PlotOverlay {
  if (!s) return { route: null, zones: [], events: [] };
  const origin = s.origin ?? null;
  const base = withExternal({ route: overlayRoute(s.route, origin, scenarioParamSources(s)), zones: overlayZones(s.zones, origin), events: [] }, undefined, undefined, origin, s.berth ?? null, s.tugs ?? []);
  if (s.currentField) base.currentField = s.currentField;
  return base;
}

/**
 * 紀錄標頭的參數來源:byPath = header.parameterSet.resolved[] 同一路徑的數值(紀錄自帶當時的值;優先於標頭情境本身的數值),
 * byKey = 建置時匯入的參數集(標頭 parameterSet.path,沒有時情境宣告的 assessment.parameterSet,再沒有用預設)。
 * 核心 JSON Lines 紀錄的 header.scenario 已是解析後的數值,與 resolved[] 同一路徑的值相同(只有手改過的紀錄會不同,這時用 resolved[]);教官站紀錄的 header.scenario 是情境摘要
 * (走廊半寬為參數引用)且沒有 header.parameterSet,只用 byKey。
 */
export function headerParamSources(raw: unknown, parameterSet: { path?: string; resolved?: ReadonlyArray<{ path: string; value?: unknown }> } | null | undefined): ParamSources {
  const byPathMap = new Map<string, number>();
  for (const r of parameterSet?.resolved ?? []) if (typeof r.value === 'number' && Number.isFinite(r.value) && r.path && !byPathMap.has(r.path)) byPathMap.set(r.path, r.value);
  const declared = (typeof parameterSet?.path === 'string' && parameterSet.path.trim()) || declaredParameterSet(raw);
  return { byPath: byPathMap.size > 0 ? (p) => byPathMap.get(p) : null, byKey: builtinLookup(declared) };
}

/**
 * 由紀錄 header.scenario(解析後的完整情境物件,或教官站紀錄的情境摘要)建立疊圖(重播檢視);流場網格由 environment.current.field 解析。
 * parameterSet = 紀錄 header.parameterSet(沒有傳 null;走廊半寬參數引用的解析來源,見 headerParamSources)。
 */
export function overlayFromHeaderScenario(raw: unknown, parameterSet: { path?: string; resolved?: ReadonlyArray<{ path: string; value?: unknown }> } | null | undefined): PlotOverlay {
  if (!isRecord(raw)) return { route: null, zones: [], events: [] };
  const origin = originOf(raw);
  // 紀錄 header 的情境在載入時已內嵌 berth.definition(重播不讀檔)
  const base = withExternal({ route: overlayRoute(parseRoute(raw['route']), origin, headerParamSources(raw, parameterSet)), zones: overlayZones(parseZones(raw['zones']), origin), events: [] }, raw['berth'], raw['tugs'], origin);
  const field = currentFieldOfScenario(raw);
  if (field) base.currentField = field;
  return base;
}

/** 航跡圖上要標的事件:warning / alarm 與時間表觸發、檢查點、報告點;其餘(info)不標。回傳嚴重度,不標的回傳 null。 */
function markSeverity(e: SimEvent): EventSeverity | null {
  const sev = eventSeverity(e);
  if (sev === 'info' && e.kind !== 'timelineTriggered' && e.kind !== 'checkpointPassed' && e.kind !== 'reportPointPassed') return null;
  return sev;
}

/** 事件標記:以事件時刻的自船位置(狀態序列內插前一筆)為座標;只標 warning/alarm 與時間表觸發。 */
export function eventMarks(events: readonly SimEvent[], states: readonly Pick<OwnShipState, 't' | 'pos'>[], tMax = Number.POSITIVE_INFINITY): OverlayEventMark[] {
  const out: OverlayEventMark[] = [];
  if (states.length === 0) return out;
  for (const e of events) {
    if (e.t > tMax) continue;
    const sev = markSeverity(e);
    if (sev === null) continue;
    const i = stateIndexAt(states, e.t);
    if (i < 0) continue;
    const s = states[i]!;
    out.push({ x: s.pos.x, y: s.pos.y, t: e.t, severity: sev, kind: e.kind });
  }
  return out;
}

/**
 * 事件標記,事件發生時的自船位置已另外算好(positions 與 events 同索引;null = 沒有位置,不標):重播檢視的狀態可能已降採樣,
 * 位置在載入時由全部狀態查出(lib/replay-states.ts eventPositions),結果與 eventMarks(events, 全部狀態, tMax) 相同。
 */
export function eventMarksAt(events: readonly SimEvent[], positions: readonly ({ x: number; y: number } | null)[], tMax = Number.POSITIVE_INFINITY): OverlayEventMark[] {
  const out: OverlayEventMark[] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    if (e.t > tMax) continue;
    const sev = markSeverity(e);
    if (sev === null) continue;
    const p = positions[i];
    if (!p) continue;
    out.push({ x: p.x, y: p.y, t: e.t, severity: sev, kind: e.kind });
  }
  return out;
}
