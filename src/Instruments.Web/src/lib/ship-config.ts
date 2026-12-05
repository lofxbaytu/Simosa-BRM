// 儀器顯示所需的船舶參數,直接取自 data\ships\<ID>\particulars.json(與核心共用同一份資料,CLAUDE.md)。
// 這裡只做「顯示與示範模式」用的摘要:量程、舵角上限、舵機速率、車鐘對應轉速與速度。

import fsb1 from '@data/ships/FSB1/particulars.json';
import fsb2 from '@data/ships/FSB2/particulars.json';
import { SHIP_IDS, type LoadingCondition, type ShipId, type TelegraphPosition } from '../types/state.js';

/** 車鐘位置對應的轉速與(滿載)參考速度;倒車速度無資料時以同轉速的前進速度打折估計。 */
export interface TelegraphStep {
  position: TelegraphPosition;
  /** 中文名稱 */
  label: string;
  rpm: number;
  /** 參考速度 (kn),倒車為負;僅供示範模式與顯示 */
  speedLoaded_kn: number;
  speedBallast_kn: number;
}

export interface ShipDisplayConfig {
  id: ShipId;
  name: string;
  loa_m: number;
  lpp_m: number;
  breadth_m: number;
  /** 舵角上限(FSB1 Schilling 舵 70°、FSB2 35°),舵角指示器量程 */
  rudderMax_deg: number;
  /** 一般操船的舵角上限(舵輪 FU 模式預設限制) */
  rudderNormalMax_deg: number;
  /** 舵機速率 (度/秒),由 35°→30° 另一舷(65°)的時間推得 */
  rudderRate_degPerS: number;
  /** 轉速量程(MCR,正負對稱) */
  rpmMax: number;
  /** 車鐘各段 */
  telegraph: TelegraphStep[];
  /** 艏側推:滿推時零速迴轉率 (度/分) 與達滿推力所需時間 (秒) */
  thrusterTurnRate_degPerMin: number;
  thrusterFullDelay_s: number;
  /** 側推在此速度以上無效 (kn) */
  thrusterIneffectiveAbove_kn: number;
  /** 滿載平均吃水 (m) */
  draftLoaded_m: number;
  draftBallast_m: number;
  /**
   * 各裝載狀態的最大吃水 (m) = max(艏、艉、平均),與核心 ShipParticulars.MaxDraft_m 相同(核心的 UKC/擱淺判定用此值,不是平均吃水;
   * 壓載艉傾時差距可達 1–2 m)。intermediate 依核心 GetLoading 以 full/ballast 各分量平均後再取最大。
   */
  draftMax_m: Readonly<Record<LoadingCondition, number>>;
  /** 各裝載狀態的 GM (m;particulars loadingConditions.*.gm_m;無資料的裝載狀態省略,intermediate 無資料時取 full/ballast 平均;情境編輯器估計橫搖自然週期用) */
  gm_m?: Readonly<Partial<Record<LoadingCondition, number>>>;
  /** 錨具(particulars anchors;錨鏈孔位置顯示錨鏈、示範模式的錨;無資料時省略) */
  anchors?: ShipAnchorConfig;
  /**
   * 主機起動空氣上限(次;第三十八輪):particulars engine.maxConsecutiveStarts(No.1 交船文件 19),缺值時 ASSUMED_MAX_CONSECUTIVE_STARTS。
   * 與核心 StartingAir.Capacity 相同(核心狀態只送剩餘次數 state.engine.startsRemaining,不送上限)。
   */
  maxConsecutiveStarts: number;
  /** 起動空氣上限是否為假設值(particulars 缺值,No.2) */
  maxConsecutiveStartsAssumed: boolean;
}

/**
 * particulars 沒有 engine.maxConsecutiveStarts 時的起動空氣上限(ASSUMED:No.2 交船文件與海報沒有,沿用 No.1 的 19 次;未經船上確認)。
 * 與核心 src/SimCore/Physics/StartingAir.cs AssumedMaxConsecutiveStarts、Python mmg.ASSUMED_MAX_CONSECUTIVE_STARTS 相同(pytest test_starting_air 以字面值核對)。
 */
export const ASSUMED_MAX_CONSECUTIVE_STARTS = 19;

/** 錨具顯示/示範所需欄位(particulars anchors;估計值依 particulars 的 source 註記)。 */
export interface ShipAnchorConfig {
  shacklesPort: number;
  shacklesStbd: number;
  shackleLength_m: number;
  /** 錨鏈單位質量 (kg/m) */
  chainMass_kgPerM: number;
  /** 錨重 (kg) */
  anchorMass_kg: number;
  heavingRate_mPerMin: number;
  /** 錨鏈孔(船體座標,m;x 向艏、|y| 半寬) */
  hawseX_m: number;
  hawseY_m: number;
}

type TelegraphEntry = { rpm: number; speedLoaded_kn?: number; speedBallast_kn?: number };
type TelegraphTable = Record<string, TelegraphEntry | undefined>;

const TELEGRAPH_KEYS: ReadonlyArray<readonly [TelegraphPosition, string, string]> = [
  ['EFAS', 'emergencyFullAstern', '緊急全速倒車'],
  ['FAS', 'fullAstern', '全速倒車'],
  ['HAS', 'halfAstern', '半速倒車'],
  ['SAS', 'slowAstern', '慢速倒車'],
  ['DSAS', 'deadSlowAstern', '微速倒車'],
  ['STOP', 'stop', '停車'],
  ['DSAH', 'deadSlowAhead', '微速前進'],
  ['SAH', 'slowAhead', '慢速前進'],
  ['HAH', 'halfAhead', '半速前進'],
  ['FAH', 'fullAhead', '全速前進'],
  ['NAVF', 'fullSea', '海上全速'],
];

/** 倒車速度估計:同轉速的前進速度 × 0.6 取負(倒車功率約 61%,particulars.asternPowerFraction)。 */
const ASTERN_SPEED_FACTOR = 0.6;

function aheadSpeedAtRpm(table: TelegraphTable, rpm: number, key: 'speedLoaded_kn' | 'speedBallast_kn'): number {
  // 以前進各段的 (rpm, speed) 線性內插/外插
  const pts = TELEGRAPH_KEYS.map(([, k]) => table[k])
    .filter((e): e is TelegraphEntry => !!e && e.rpm > 0 && typeof e[key] === 'number')
    .map((e) => ({ rpm: e.rpm, spd: e[key] as number }))
    .sort((a, b) => a.rpm - b.rpm);
  if (pts.length === 0) return 0;
  const first = pts[0]!;
  if (rpm <= first.rpm) return (first.spd * rpm) / first.rpm;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (rpm <= b.rpm) return a.spd + ((b.spd - a.spd) * (rpm - a.rpm)) / (b.rpm - a.rpm);
  }
  const last = pts[pts.length - 1]!;
  return (last.spd * rpm) / last.rpm;
}

function buildTelegraph(table: TelegraphTable): TelegraphStep[] {
  const fullAstern = table['fullAstern']?.rpm ?? -100;
  return TELEGRAPH_KEYS.map(([position, key, label]) => {
    if (position === 'STOP') return { position, label, rpm: 0, speedLoaded_kn: 0, speedBallast_kn: 0 };
    let entry = table[key];
    if (!entry && position === 'EFAS') entry = { rpm: fullAstern };
    const rpm = entry?.rpm ?? 0;
    const loaded =
      entry?.speedLoaded_kn ??
      (rpm < 0 ? -ASTERN_SPEED_FACTOR * aheadSpeedAtRpm(table, -rpm, 'speedLoaded_kn') : aheadSpeedAtRpm(table, rpm, 'speedLoaded_kn'));
    const ballast =
      entry?.speedBallast_kn ??
      (rpm < 0 ? -ASTERN_SPEED_FACTOR * aheadSpeedAtRpm(table, -rpm, 'speedBallast_kn') : aheadSpeedAtRpm(table, rpm, 'speedBallast_kn'));
    return { position, label, rpm, speedLoaded_kn: round1(loaded), speedBallast_kn: round1(ballast) };
  });
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

type Particulars = typeof fsb1 | typeof fsb2;

function hardOverTime(p: Particulars): number {
  const sg = p.rudder.steeringGear as Record<string, unknown>;
  const candidates = ['hardOverTime35_twoPumps_s', 'hardOverTime35_s', 'hardOverTime35_onePump_s'];
  for (const k of candidates) {
    const v = sg[k];
    if (typeof v === 'number' && v > 0) return v;
  }
  return 28; // SOLAS II-1/29 最低要求:35°→30° 另一舷 28 秒內
}

function anchorsFrom(p: Particulars): ShipAnchorConfig | undefined {
  const a = (p as { anchors?: Record<string, unknown> }).anchors;
  if (!a || typeof a !== 'object') return undefined;
  const n = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const chain = (a['chain'] ?? {}) as Record<string, unknown>;
  const hawse = (a['hawsePipe'] ?? {}) as Record<string, unknown>;
  const lpp = p.hull.lengthBetweenPerpendiculars_m;
  const d = n(a['chainDiameter_mm'], 42);
  return {
    shacklesPort: n(a['shacklesPort'], 9),
    shacklesStbd: n(a['shacklesStbd'], 9),
    shackleLength_m: n(a['shackleLength_m'], 27.5),
    chainMass_kgPerM: n(chain['mass_kgPerM'], 0.0219 * d * d),
    anchorMass_kg: n(a['mass_kg'], n(a['massEstimate_kg'], 2000)),
    heavingRate_mPerMin: n(a['heavingRate_mPerMin'], n(a['heavingRateEstimate_mPerMin'], 21.7)),
    hawseX_m: n(hawse['x_m'], 0.47 * lpp),
    hawseY_m: Math.abs(n(hawse['y_m'], 0.15 * p.hull.breadth_m)),
  };
}

type DraftTriple = { draftFore_m?: number | null | undefined; draftAft_m?: number | null | undefined; draftMean_m?: number | null | undefined };

/** 最大吃水(與核心 ShipParticulars.MaxDraft_m 相同:max(艏、艉、平均),缺值視為 0)。 */
function maxDraftOf(d: DraftTriple): number {
  return Math.max(d.draftFore_m ?? 0, d.draftAft_m ?? 0, d.draftMean_m ?? 0);
}

/** 各裝載狀態的最大吃水;intermediate 無資料時依核心 GetLoading 以 full 與 ballast 各分量平均估計。 */
function maxDraftsFrom(p: Particulars): Record<LoadingCondition, number> {
  const lc = p.loadingConditions as Record<string, DraftTriple | undefined>;
  const full = lc['full'] ?? {};
  const ballast = lc['ballast'] ?? {};
  const avg = (a: number | null | undefined, b: number | null | undefined): number | undefined => (a == null || b == null ? (a ?? b ?? undefined) : (a + b) / 2);
  const intermediate: DraftTriple = lc['intermediate'] ?? {
    draftFore_m: avg(full.draftFore_m, ballast.draftFore_m),
    draftAft_m: avg(full.draftAft_m, ballast.draftAft_m),
    draftMean_m: avg(full.draftMean_m, ballast.draftMean_m),
  };
  return { full: maxDraftOf(full), ballast: maxDraftOf(ballast), intermediate: maxDraftOf(intermediate) };
}

/** 裝載狀態的最大吃水 (m;核心擱淺/UKC 判定所用)。 */
export function maxDraft(cfg: ShipDisplayConfig, loading: LoadingCondition): number {
  return cfg.draftMax_m[loading];
}

/** 各裝載狀態的 GM(particulars gm_m;null/缺值略過;intermediate 無資料時取 full/ballast 平均);全無資料回 undefined。 */
function gmFrom(p: Particulars): Partial<Record<LoadingCondition, number>> | undefined {
  const lc = p.loadingConditions as Record<string, { gm_m?: number | null } | undefined>;
  const out: Partial<Record<LoadingCondition, number>> = {};
  for (const k of ['full', 'ballast', 'intermediate'] as const) {
    const v = lc[k]?.gm_m;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
  }
  if (out.full !== undefined && out.ballast !== undefined && out.intermediate === undefined) out.intermediate = Math.round(((out.full + out.ballast) / 2) * 100) / 100;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 起動空氣上限(核心 StartingAir.Capacity:> 0 的 particulars 值,否則 ASSUMED)。 */
function startCapacityFrom(p: Particulars): Pick<ShipDisplayConfig, 'maxConsecutiveStarts' | 'maxConsecutiveStartsAssumed'> {
  const v = (p.engine as { maxConsecutiveStarts?: number | null }).maxConsecutiveStarts;
  return typeof v === 'number' && Number.isFinite(v) && v > 0
    ? { maxConsecutiveStarts: Math.trunc(v), maxConsecutiveStartsAssumed: false }
    : { maxConsecutiveStarts: ASSUMED_MAX_CONSECUTIVE_STARTS, maxConsecutiveStartsAssumed: true };
}

function fromParticulars(p: Particulars): ShipDisplayConfig {
  const rudderMax = p.rudder.maxAngle_deg;
  const normalMax = (p.rudder as { normalMaxAngle_deg?: number }).normalMaxAngle_deg ?? rudderMax;
  const bt = p.bowThruster as { turningRateAtZeroSpeed_degPerMin?: number; fullThrustDelay_s?: number; notEffectiveAbove_kn?: number };
  const cfg: ShipDisplayConfig = {
    id: p.id as ShipId,
    name: p.name,
    loa_m: p.hull.lengthOverall_m,
    lpp_m: p.hull.lengthBetweenPerpendiculars_m,
    breadth_m: p.hull.breadth_m,
    rudderMax_deg: rudderMax,
    rudderNormalMax_deg: normalMax,
    rudderRate_degPerS: round1(65 / hardOverTime(p)),
    rpmMax: Math.ceil(p.engine.mcr_rpm / 10) * 10,
    telegraph: buildTelegraph(p.engine.telegraph as TelegraphTable),
    thrusterTurnRate_degPerMin: bt.turningRateAtZeroSpeed_degPerMin ?? 20,
    thrusterFullDelay_s: bt.fullThrustDelay_s ?? 30,
    thrusterIneffectiveAbove_kn: bt.notEffectiveAbove_kn ?? 5,
    draftLoaded_m: p.loadingConditions.full.draftMean_m,
    draftBallast_m: p.loadingConditions.ballast.draftMean_m,
    draftMax_m: maxDraftsFrom(p),
    ...startCapacityFrom(p),
  };
  const anchors = anchorsFrom(p);
  if (anchors) cfg.anchors = anchors;
  const gm = gmFrom(p);
  if (gm) cfg.gm_m = gm;
  return cfg;
}

const CONFIGS: Record<ShipId, ShipDisplayConfig> = {
  FSB1: fromParticulars(fsb1),
  FSB2: fromParticulars(fsb2),
};

export function getShipConfig(id: ShipId): ShipDisplayConfig {
  return CONFIGS[id];
}

export function isShipId(v: unknown): v is ShipId {
  return typeof v === 'string' && (SHIP_IDS as readonly string[]).includes(v);
}

export function telegraphStep(cfg: ShipDisplayConfig, position: TelegraphPosition): TelegraphStep {
  const step = cfg.telegraph.find((s) => s.position === position);
  if (!step) throw new RangeError(`車鐘位置不存在:${position}`);
  return step;
}
