// 簡化 ECDIS 的航線監控(docs/design/ecdis-lite.md 第 4 節;IEC 61174 航線監控的簡化):以情境 route(lib/plot-overlay 的 OverlayRoute,
// ENU 航點與各航段走廊半寬)與自船位置/COG/SOG 計算目前航段、XTD(右正左負)、到下一航點 DTG、以 SOG 的 TTG、預定航向、
// 轉向點倒數與下一航段轉向量;抵達航點(進入抵達半徑或越過航點的垂直線)自動切到下一航段,抵達終點標 complete。
// 頁面本地計算、不送核心指令;核心 state.route(legIndex/xtd_m)為評估依據,本模組只供顯示(兩者的航段切換規則可能略有不同)。
// 走廊半寬(第三十五輪):各航段的值來自 OverlayRoute(建置時匯入的參數集解析);頁面的目前航段與核心 state.route.legIndex 相同、
// 且核心有回報 state.route.xtdLimit_m 時,警報門檻改用核心的值(核心是評估依據;船上只換了參數檔而沒有重建網頁時仍與核心一致)。
// 審查後修正(R35-REV-1):核心的航線評估每 1 s 模擬時間才更新一次,而且換航段時先以舊航段算好 xtdLimit_m 才把 legIndex 加 1,
// 所以核心換航段後的 1 s 內 state.route 是「新航段的 legIndex 配舊航段的 xtdLimit_m」;這段時間(自頁面看到核心 legIndex 改變起算)
// 不用核心的值,改用航線該航段的值,寬 → 窄的航段交界才不會讓警報「成立 → 解除 → 再成立」。

import { M_PER_NM } from '../../radar/geometry.js';
import { normalizeHeading, normalizeRelative } from '../angles.js';
import type { OverlayRoute, OverlayWaypoint } from '../plot-overlay.js';
import { legCourse } from '../timeline.js';

export interface Pt {
  x: number;
  y: number;
}

/** 預設抵達半徑(m;航點未給 arrivalRadius_m 時;約 0.1 nm) */
export const DEFAULT_ARRIVAL_RADIUS_M = 185;

/** 沿航段(a → b)的投影距離(m;a 為 0,可為負或超過航段長)。 */
export function alongTrack(a: Pt, b: Pt, p: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return 0;
  return ((p.x - a.x) * dx + (p.y - a.y) * dy) / len;
}

/** 航跡偏差(m):相對航段 a → b,右舷正、左舷負(ENU x 東 y 北)。 */
export function crossTrackDistance(a: Pt, b: Pt, p: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return (dy * (p.x - a.x) - dx * (p.y - a.y)) / len;
}

export interface RouteLegStatus {
  /** 目前航段索引(航段 i 由 waypoints[i] 到 waypoints[i+1]) */
  legIndex: number;
  legCount: number;
  nextWaypoint: OverlayWaypoint;
  nextIndex: number;
  /** 航跡偏差 (m),右正左負 */
  xtd_m: number;
  /** 目前航段的走廊半寬 (m;與核心同一航段時為核心 state.route.xtdLimit_m(核心剛換航段的 1 s 內除外),否則航線的值;都沒有時 undefined = 不判) */
  xtdLimit_m: number | undefined;
  /** xtdLimit_m 的來源:core = 核心 state.route.xtdLimit_m、route = 航線(情境數值或建置時匯入的參數集)、null = 未知 */
  xtdLimitSource: 'core' | 'route' | null;
  xtdExceeded: boolean;
  /** 到下一航點 (m) */
  dtg_m: number;
  /** 到終點(含剩餘航段)(m) */
  dtgTotal_m: number;
  /** 以 SOG 到下一航點 (s;SOG < 0.1 kn 時 null) */
  ttg_s: number | null;
  /** 預定航向 = 航段航向(度) */
  plannedCourse_deg: number;
  bearingToWaypoint_deg: number;
  /** 下一航段航向(終點前為 null) */
  nextCourse_deg: number | null;
  /** 轉向量(度;右正左負;終點前為 null) */
  turn_deg: number | null;
  /** 已抵達終點 */
  complete: boolean;
}

/** 核心 state.route 中航線監控會用到的欄位(OwnShipState.route 的子集合)。 */
export interface CoreRouteInfo {
  legIndex?: number;
  xtdLimit_m?: number;
}

/**
 * 核心航線評估的更新週期(s,模擬時間):SimCore SimulationEngine 每秒(Tick % _stepsPerSecond == 0)才呼叫評估。
 * 2026.12.36 以前的核心(與它們錄的紀錄),RouteTracker.Update 先以舊航段算 xtdLimit_m / xtd_m、最後才把 legIndex 加 1 ——
 * 核心換航段後這段時間內的 xtdLimit_m 屬於上一航段。核心 2026.12.37(第三十七輪 S4)起換段的那一次 Update 就回報新航段的值,
 * 這個 1 s 窗對新核心無害(只是多用海圖的值幾筆),為了舊版核心與舊紀錄的重播保留。
 */
export const CORE_ROUTE_UPDATE_PERIOD_S = 1;

/**
 * 警報門檻:核心回報的航段與頁面目前航段相同、核心的 xtdLimit_m 為正的有限數、而且核心的值已是這個航段的(coreStale 為 false)時用核心的值,
 * 否則用航線該航段的值(可為 undefined)。航段不同步的那幾筆(頁面與核心的航段切換規則略有不同),以及核心剛換航段、
 * xtdLimit_m 還是上一航段的那 1 s(coreStale,由 RouteMonitor 判斷),都用頁面自己航段的值。
 */
export function effectiveXtdLimit(
  route: OverlayRoute,
  legIndex: number,
  core: CoreRouteInfo | null | undefined,
  coreStale = false,
): { limit: number | undefined; source: 'core' | 'route' | null } {
  const c = core?.xtdLimit_m;
  if (!coreStale && core && core.legIndex === legIndex && typeof c === 'number' && Number.isFinite(c) && c > 0) return { limit: c, source: 'core' };
  const own = legXtdLimit(route, legIndex);
  return { limit: own, source: own !== undefined ? 'route' : null };
}

export function legXtdLimit(route: OverlayRoute, legIndex: number): number | undefined {
  // 航點的 xtdLimit_m 為「到達此航點的航段」走廊半寬(plot-overlay 已把航線預設值填入各航點)
  return route.waypoints[legIndex + 1]?.xtdLimit_m;
}

/** 已抵達航點:在抵達半徑內,或已越過航點處與航段垂直的線(along ≥ 航段長)。 */
export function arrivedAt(prev: Pt, wp: OverlayWaypoint, pos: Pt): boolean {
  const radius = wp.arrivalRadius_m ?? DEFAULT_ARRIVAL_RADIUS_M;
  if (Math.hypot(pos.x - wp.x, pos.y - wp.y) <= radius) return true;
  const len = Math.hypot(wp.x - prev.x, wp.y - prev.y);
  return len > 0 && alongTrack(prev, wp, pos) >= len;
}

export class RouteMonitor {
  private _legIndex: number;
  private _complete = false;
  /** 上一筆看到的核心 legIndex(undefined = 還沒看過;監控重建時重來) */
  private _coreLeg: number | undefined;
  /** 看到核心 legIndex 改變的那一筆的 state.t(沒看過改變為 null) */
  private _coreLegChanged_t: number | null = null;

  constructor(
    readonly route: OverlayRoute,
    startLeg = 0,
  ) {
    this._legIndex = Math.min(Math.max(0, startLeg), Math.max(0, route.waypoints.length - 2));
  }

  get legIndex(): number {
    return this._legIndex;
  }

  get complete(): boolean {
    return this._complete;
  }

  /** 教官/操作員手動指定航段(0 起算)。 */
  setLeg(i: number): void {
    this._legIndex = Math.min(Math.max(0, Math.trunc(i)), Math.max(0, this.route.waypoints.length - 2));
    this._complete = false;
  }

  /**
   * 核心的 xtdLimit_m 是否還是上一航段的:看到核心 legIndex 由一個數值變成另一個數值的那一筆起,CORE_ROUTE_UPDATE_PERIOD_S 內為 true。
   * 看到改變的時間不早於核心實際換段的時間,所以等滿一個週期一定已是新航段的值(寧可多用航線的值幾筆)。
   * 監控建立後的第一筆(頁面開啟、倒帶 / 重設、換情境)不算改變。
   */
  private coreLimitStale(core: CoreRouteInfo | null | undefined, t: number): boolean {
    const leg = core?.legIndex;
    if (typeof leg === 'number') {
      if (this._coreLeg !== undefined && leg !== this._coreLeg) this._coreLegChanged_t = t;
      this._coreLeg = leg;
    }
    // 時間倒退(不應發生:倒帶 / 重設時 store 會重建監控)→ 不再視為剛換段
    if (this._coreLegChanged_t !== null && (t < this._coreLegChanged_t || t - this._coreLegChanged_t >= CORE_ROUTE_UPDATE_PERIOD_S - 1e-6)) this._coreLegChanged_t = null;
    return this._coreLegChanged_t !== null;
  }

  /**
   * 每筆狀態呼叫:先處理抵達切換(可連續跳過多個已過的航點),再計算目前航段的數值;航點少於 2 回傳 null。
   * core = 同一筆狀態的核心 state.route(走廊半寬的警報門檻,見 effectiveXtdLimit;沒有傳 null);t = 同一筆的 state.t(判斷核心剛換航段)。
   */
  update(pos: Pt, sogKn: number, core: CoreRouteInfo | null | undefined, t: number): RouteLegStatus | null {
    const stale = this.coreLimitStale(core, t);
    const wps = this.route.waypoints;
    if (wps.length < 2) return null;
    const lastLeg = wps.length - 2;
    while (!this._complete) {
      const a = wps[this._legIndex]!;
      const b = wps[this._legIndex + 1]!;
      if (!arrivedAt(a, b, pos)) break;
      if (this._legIndex >= lastLeg) {
        this._complete = true;
        break;
      }
      this._legIndex++;
    }
    const a = wps[this._legIndex]!;
    const b = wps[this._legIndex + 1]!;
    const xtd = crossTrackDistance(a, b, pos);
    const { limit, source } = effectiveXtdLimit(this.route, this._legIndex, core, stale);
    const dtg = Math.hypot(b.x - pos.x, b.y - pos.y);
    let total = dtg;
    for (let i = this._legIndex + 1; i < wps.length - 1; i++) total += Math.hypot(wps[i + 1]!.x - wps[i]!.x, wps[i + 1]!.y - wps[i]!.y);
    const speed_mps = sogKn * (M_PER_NM / 3600);
    const course = legCourse(a, b);
    const next = wps[this._legIndex + 2];
    const nextCourse = next ? legCourse(b, next) : null;
    return {
      legIndex: this._legIndex,
      legCount: wps.length - 1,
      nextWaypoint: b,
      nextIndex: this._legIndex + 1,
      xtd_m: xtd,
      xtdLimit_m: limit,
      xtdLimitSource: source,
      xtdExceeded: limit !== undefined && Math.abs(xtd) > limit,
      dtg_m: dtg,
      dtgTotal_m: total,
      ttg_s: sogKn >= 0.1 ? dtg / speed_mps : null,
      plannedCourse_deg: course,
      bearingToWaypoint_deg: dtg === 0 ? course : normalizeHeading((Math.atan2(b.x - pos.x, b.y - pos.y) * 180) / Math.PI),
      nextCourse_deg: nextCourse,
      turn_deg: nextCourse === null ? null : normalizeRelative(nextCourse - course),
      complete: this._complete,
    };
  }
}

/** 秒 → "mm:ss"(≥ 1 小時 "h:mm:ss");null → "--:--"。 */
export function formatTtg(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return '--:--';
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
