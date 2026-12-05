// 教官站指令建構(規劃書第 9.1 節執行控制、環境即時變化、故障注入、自船覆寫),
// 輸出符合 src/Contracts/command.schema.json 的 SimCommand。
// 各欄位同時相容兩個核心:C# SimCore.Host(src/SimCore/README.md 第 3 節)與 Python 參考伺服器
// (src/Tools.Calibration/simosa_brm/server.py);核心尚未支援的欄位仍照送,由 UI 標示「核心未實作」。

import type { SessionInfoCommand, SimCommand } from '../types/command.js';
import { ACKNOWLEDGE_KINDS, type AcknowledgeKind } from '../types/event.js';
import { WAVE_SPECTRA, type LoadingCondition, type WaveSpectrum } from '../types/state.js';
import { clamp, normalizeHeading } from './angles.js';
import { serializeCommand } from './command.js';
import { isSessionRole, type SessionInfo } from './session-info.js';

// ------------------------------------------------------------------ 參與者與休息時間確認(規劃書第 5.5 節)

/**
 * sessionInfo:練習開始前送出參與者清單與休息時間確認,核心依同一契約寫入紀錄標頭(participants / restHoursConfirmation / course)。
 * 契約:{ "type": "sessionInfo", "args": { participants: [{ name, role, rank?, certificateNo? }],
 *   restHoursConfirmation: { confirmedBy, confirmedAtUtc(ISO-8601), compliant, note? }, course?: { id?, title?, instructor? } } }。
 * 參與者姓名與職務、確認人與確認時刻為必填(缺少時丟 RangeError;畫面先以 validateSessionInfoDraft 提示);
 * 選填欄位空白時不放進 args。
 */
export function sessionInfoCommand(info: SessionInfo): SessionInfoCommand {
  const rest = info.restHoursConfirmation;
  if (!rest || !rest.confirmedBy.trim() || !rest.confirmedAtUtc.trim()) throw new RangeError('休息時間確認需有確認人與確認時刻');
  if (Number.isNaN(new Date(rest.confirmedAtUtc).getTime())) throw new RangeError('confirmedAtUtc 不是 ISO-8601 時刻');
  const participants = info.participants.map((p, i) => {
    const name = p.name.trim();
    const role = p.role.trim();
    if (!name) throw new RangeError(`參與者 ${i + 1} 未填姓名`);
    if (!isSessionRole(role)) throw new RangeError(`參與者 ${i + 1} 職務 ${role || '(空白)'} 不在列舉內`);
    const out: SessionInfoCommand['args']['participants'][number] = { name, role };
    if (p.rank?.trim()) out.rank = p.rank.trim();
    if (p.certificateNo?.trim()) out.certificateNo = p.certificateNo.trim();
    return out;
  });
  if (participants.length === 0) throw new RangeError('至少一位參與者');
  const confirmation: SessionInfoCommand['args']['restHoursConfirmation'] = { confirmedBy: rest.confirmedBy.trim(), confirmedAtUtc: new Date(rest.confirmedAtUtc).toISOString(), compliant: rest.compliant === true };
  if (rest.note?.trim()) confirmation.note = rest.note.trim();
  const args: SessionInfoCommand['args'] = { participants, restHoursConfirmation: confirmation };
  if (info.course) {
    const course: NonNullable<SessionInfoCommand['args']['course']> = {};
    if (info.course.id?.trim()) course.id = info.course.id.trim();
    if (info.course.title?.trim()) course.title = info.course.title.trim();
    if (info.course.instructor?.trim()) course.instructor = info.course.instructor.trim();
    if (Object.keys(course).length > 0) args.course = course;
  }
  return { type: 'sessionInfo', args };
}

// ------------------------------------------------------------------ 情境

/** loadScenario:C# 核心讀 value(路徑)或 args.path;args.id 供紀錄與 Python 伺服器辨識(兩核心皆支援)。 */
export function loadScenarioCommand(id: string, path: string): SimCommand {
  return { type: 'loadScenario', value: path, args: { id, path } };
}

/**
 * loadScenario 內嵌情境(規劃書第 9.1 節靠離泊預演自動組題):args.scenario 為完整情境物件(與 YAML 結構相同),
 * 兩核心以與檔案相同的載入路徑解析(參數引用、berth.file 參照照常);args.id 為紀錄用名稱(情境自帶 id 優先)。不送 value/path。
 */
export function loadScenarioInlineCommand(id: string, scenario: Record<string, unknown>): SimCommand {
  return { type: 'loadScenario', args: { id, scenario } };
}

/**
 * 核心狀態 WebSocket 的單則訊息上限(位元組;C# WebSocketStateServer.MaxMessageBytes,與 VHF、雷達伺服器及 Python 參考伺服器 websockets 的預設 max_size 相同)。
 * 超過時核心以 1009(message too big)關閉這條連線,指令不會執行;教官站送內嵌情境前以 {@link commandByteLength} 先擋(第三十七輪 S1)。
 */
export const CORE_MAX_MESSAGE_BYTES = 1 << 20;

/** 指令序列化後(與 WsClient.send 送出的字串相同)的 UTF-8 位元組數。 */
export function commandByteLength(cmd: SimCommand): number {
  return new TextEncoder().encode(serializeCommand(cmd)).length;
}

/** 位元組數的可讀寫法(MiB 取兩位小數,KB 取整數)。 */
export function formatBytes(bytes: number): string {
  return bytes >= 1 << 20 ? `${(bytes / (1 << 20)).toFixed(2)} MiB` : `${Math.round(bytes / 1024)} KB`;
}

// ------------------------------------------------------------------ 快照/還原

/** 快照名稱:snap-<tick>,兩個核心都接受(C# 忽略 value、Python 以 value 為鍵)。 */
export function snapshotName(tick: number): string {
  return `snap-${Math.trunc(tick)}`;
}

/** snapshot:C# 只需 type;Python 以 value 為快照名稱。args 附模擬時間供教官站列表。 */
export function snapshotCommand(tick: number, t: number): SimCommand {
  return { type: 'snapshot', value: snapshotName(tick), args: { tick: Math.trunc(tick), t } };
}

/** restore:C# 讀 args.tick(回到記憶體中該 tick 之前最近的快照);Python 以 value 為名稱。 */
export function restoreCommand(tick: number): SimCommand {
  return { type: 'restore', value: snapshotName(tick), args: { tick: Math.trunc(tick) } };
}

// ------------------------------------------------------------------ 環境

export interface EnvironmentChange {
  wind?: { trueSpeed?: number; trueDir?: number; gustiness?: number };
  current?: { set?: number; drift?: number };
  waterDepth?: number;
  /** 能見度 (nm):C# 核心保存/漸變/廣播(無物理效果);Python 參考伺服器照收無作用 */
  visibility_nm?: number;
  /** 漸變秒數(設計文件第 3.5 節):自目前值線性漸變到目標值;0 或省略為立即(浪只對 Hs 漸變) */
  ramp_s?: number;
  /**
   * 浪(docs/design/physics-waves.md「練習中變更」):物件 = 建立/更新(缺的欄位核心沿用目前值;無浪時 peakPeriod_s 與 direction_deg 必填),
   * null = 關閉(significantHeight_m 0 亦為關閉);undefined = 不變
   */
  waves?: WaveChange | null;
}

export interface WaveChange {
  significantHeight_m?: number;
  peakPeriod_s?: number;
  direction_deg?: number;
  spectrum?: WaveSpectrum | string;
  gamma?: number;
}

/** 核心對 setEnvironment 各欄位的支援情形(供 UI 標示;依兩核心原始碼與設計文件整理,2026-10)。 */
export type CoreSupport = 'both' | 'csharp' | 'python' | 'none';

export const ENVIRONMENT_FIELD_SUPPORT: Readonly<Record<'wind' | 'gustiness' | 'current' | 'waterDepth' | 'visibility' | 'ramp' | 'waves', CoreSupport>> = {
  wind: 'both',
  gustiness: 'csharp',
  current: 'both',
  waterDepth: 'both',
  visibility: 'csharp',
  ramp: 'csharp',
  waves: 'both',
};

export const CORE_SUPPORT_LABEL: Readonly<Record<CoreSupport, string>> = {
  both: '',
  csharp: '僅 C# 核心',
  python: '僅 Python 參考伺服器',
  none: '核心未實作',
};

function finite(v: number | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * setEnvironment:只放有給的欄位(部分更新),角度正規化、速度與水深不為負。
 * 全部欄位都沒給時回傳 null(不送空指令)。
 */
export function setEnvironmentCommand(change: EnvironmentChange): SimCommand | null {
  const args: Record<string, unknown> = {};
  if (change.wind) {
    const w: Record<string, number> = {};
    if (finite(change.wind.trueSpeed)) w['trueSpeed'] = Math.max(0, round1(change.wind.trueSpeed));
    if (finite(change.wind.trueDir)) w['trueDir'] = round1(normalizeHeading(change.wind.trueDir));
    if (finite(change.wind.gustiness)) w['gustiness'] = Math.round(clamp(change.wind.gustiness, 0, 1) * 100) / 100;
    if (Object.keys(w).length > 0) args['wind'] = w;
  }
  if (change.current) {
    const c: Record<string, number> = {};
    if (finite(change.current.set)) c['set'] = round1(normalizeHeading(change.current.set));
    if (finite(change.current.drift)) c['drift'] = Math.max(0, round1(change.current.drift));
    if (Object.keys(c).length > 0) args['current'] = c;
  }
  if (finite(change.waterDepth) && change.waterDepth > 0) args['waterDepth'] = round1(change.waterDepth);
  if (finite(change.visibility_nm)) args['visibility_nm'] = Math.max(0, round1(change.visibility_nm));
  if (change.waves === null) args['waves'] = null;
  else if (change.waves) {
    const w = waveArgs(change.waves);
    if (w) args['waves'] = w;
  }
  if (Object.keys(args).length === 0) return null;
  // ramp_s 只在有其他欄位時附上(單獨的漸變秒數沒有意義)
  if (finite(change.ramp_s) && change.ramp_s > 0) args['ramp_s'] = Math.round(change.ramp_s);
  return { type: 'setEnvironment', args };
}

/**
 * setEnvironment args.waves 的內容:Hs 不為負(兩位小數)、Tp 須為正(一位小數)、來向正規化至 [0, 360)(整數度)、浪譜 pm|jonswap、γ ≥ 1;
 * 不合規的欄位略過;一個欄位都沒有時回傳 null(不送空物件)。
 */
export function waveArgs(w: WaveChange): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (finite(w.significantHeight_m)) out['significantHeight_m'] = Math.max(0, Math.round(w.significantHeight_m * 100) / 100);
  if (finite(w.peakPeriod_s) && w.peakPeriod_s > 0) out['peakPeriod_s'] = round1(w.peakPeriod_s);
  if (finite(w.direction_deg)) out['direction_deg'] = Math.round(normalizeHeading(w.direction_deg)) % 360;
  if (typeof w.spectrum === 'string' && (WAVE_SPECTRA as readonly string[]).includes(w.spectrum.trim().toLowerCase())) out['spectrum'] = w.spectrum.trim().toLowerCase();
  if (finite(w.gamma) && w.gamma >= 1) out['gamma'] = Math.round(w.gamma * 100) / 100;
  return Object.keys(out).length > 0 ? out : null;
}

/** 設定/變更浪(setEnvironment { waves });ramp_s > 0 時 Hs 漸變、其餘立即。欄位皆不合規時回傳 null。 */
export function setWavesCommand(waves: WaveChange, rampS?: number): SimCommand | null {
  return setEnvironmentCommand(rampS !== undefined ? { waves, ramp_s: rampS } : { waves });
}

/** 關閉浪(setEnvironment { waves: null });ramp_s > 0 時 C# 核心先把 Hs 漸變到 0 再關閉。 */
export function clearWavesCommand(rampS?: number): SimCommand {
  return setEnvironmentCommand(rampS !== undefined ? { waves: null, ramp_s: rampS } : { waves: null })!;
}

// ------------------------------------------------------------------ 時間表、確認、結束練習、評估查詢(設計文件第 5.2 節)

/** triggerTimeline:手動觸發時間表項目;force 跳過條件(非 manual 項目或 once 已觸發者需 force)。 */
export function triggerTimelineCommand(id: string, force = false): SimCommand {
  const trimmed = id.trim();
  if (!trimmed) throw new RangeError('時間表項目 id 不可為空');
  const args: Record<string, unknown> = { id: trimmed };
  if (force) args['force'] = true;
  return { type: 'triggerTimeline', args };
}

export interface AcknowledgeInput {
  kind: AcknowledgeKind | string;
  /** 明確對應的時間表項目/故障(不帶時核心對應最近 120 s 內注入且未確認的故障) */
  itemId?: string;
  /** 做出該動作的角色(officer/master/pilot/…) */
  role?: string;
  note?: string;
}

/** acknowledge:教官/帶領者記錄核心偵測不到的口頭辨識、通知等;只放有給的欄位。 */
export function acknowledgeCommand(input: AcknowledgeInput): SimCommand {
  const kind = (ACKNOWLEDGE_KINDS as readonly string[]).includes(input.kind) ? input.kind : 'other';
  const args: Record<string, unknown> = { kind };
  if (input.itemId && input.itemId.trim()) args['itemId'] = input.itemId.trim();
  if (input.role && input.role.trim()) args['role'] = input.role.trim();
  if (input.note && input.note.trim()) {
    args['note'] = input.note.trim();
    if (kind !== input.kind) args['note'] = `${input.kind}:${args['note'] as string}`;
  } else if (kind !== input.kind) args['note'] = input.kind;
  return { type: 'acknowledge', args };
}

/** endExercise:凍結並定稿 summary;核心之後推送 {"type":"assessment","final":true,…}。 */
export function endExerciseCommand(reason?: string): SimCommand {
  return reason && reason.trim() ? { type: 'endExercise', args: { reason: reason.trim() } } : { type: 'endExercise' };
}

/** getAssessment:查詢最新 summary(主控程序直接回覆,不進引擎佇列、不寫 input 行)。 */
export function getAssessmentCommand(): SimCommand {
  return { type: 'getAssessment' };
}

// ------------------------------------------------------------------ 故障

export interface FaultDefinition {
  /** 送給核心的名稱(value) */
  name: string;
  label: string;
  /** 對應規劃書第 8.1 節練習 */
  exercise?: string;
  /** 核心是否真的改變行為(SimCore FaultNames);否則只記錄與廣播 */
  modelled: boolean;
  /** 故障成立時的 BAM 警報優先序(fault-catalogue.json alert;無警報時省略) */
  alert?: string;
  /** injectFault {name, args} 可給的參數與預設值(null = 無預設;fault-catalogue.json args) */
  args?: Record<string, number | null>;
  /** 行為說明(fault-catalogue.json effect) */
  effect?: string;
}

/** 故障目錄 alert 欄位(BAM 優先序)的短名詞:warning → 警告、caution → 注意,其餘(alarm、emergencyAlarm)→ 警報。 */
export function alertNoun(alert: string): string {
  return alert === 'warning' ? '警告' : alert === 'caution' ? '注意' : '警報';
}

/**
 * 故障選單裡接在名稱後面的說明:核心改變行為者不加;只記錄者「(只記錄)」;只記錄但故障成立時有 BAM 警報者
 * (fireAlarmEngineRoom、cargoHeatingFailure;第三十三輪)「(只記錄 · 觸發警報 / 警告)」。
 */
export function faultKindNote(f: Pick<FaultDefinition, 'modelled' | 'alert'>): string {
  if (f.modelled) return '';
  return f.alert ? `(只記錄 · 觸發${alertNoun(f.alert)})` : '(只記錄)';
}

/** 內建故障目錄(規劃書第 7.2 節故障欄);前三項名稱來自 SimCore FaultNames.cs,其餘為教官站自定。 */
export const DEFAULT_FAULTS: readonly FaultDefinition[] = [
  { name: 'steeringGear', label: '舵機失效(卡舵)', exercise: 'E07', modelled: true },
  { name: 'mainEngine', label: '主機失效', exercise: 'E10', modelled: true },
  { name: 'bowThruster', label: '側推失效', exercise: 'F02', modelled: true },
  { name: 'gyroDrift', label: '電羅經漂移', exercise: 'E08', modelled: false },
  { name: 'gpsJump', label: 'GPS 跳點', exercise: 'E08', modelled: false },
  { name: 'radarFailure', label: '雷達失效', exercise: 'E03', modelled: false },
  { name: 'blackout', label: '全船失電', exercise: 'E09', modelled: false },
];

/**
 * 由 SimCore 的 FaultNames.cs 原始碼取出 `public const string X = "name";`(建置時以 ?raw 匯入)。
 * 回傳 名稱 → 摘要註解 的對應;讀不到或格式不符時回傳空物件。
 */
export function parseFaultNamesCs(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(?:\/\/\/\s*<summary>([^<]*)<\/summary>\s*)?public\s+const\s+string\s+\w+\s*=\s*"([A-Za-z0-9_]+)"\s*;/g;
  for (const m of source.matchAll(re)) {
    const name = m[2];
    if (name) out[name] = (m[1] ?? '').trim();
  }
  return out;
}

/**
 * 合併 SimCore 的名稱與內建目錄:SimCore 有的標為 modelled、保留其註解作標籤;
 * 內建目錄其餘項目保留(標為僅記錄)。
 */
export function mergeFaultCatalogue(fromCore: Record<string, string>, defaults: readonly FaultDefinition[] = DEFAULT_FAULTS): FaultDefinition[] {
  const coreNames = Object.keys(fromCore);
  const list: FaultDefinition[] = defaults.map((d) => {
    const inCore = coreNames.includes(d.name);
    return inCore ? { ...d, modelled: true } : { ...d, modelled: false };
  });
  for (const name of coreNames) {
    if (!list.some((d) => d.name === name)) {
      const def: FaultDefinition = { name, label: fromCore[name] || name, modelled: true };
      list.push(def);
    }
  }
  return list;
}

const FAULT_NAMES_CS = import.meta.glob('../../../SimCore/Engine/FaultNames.cs', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const FAULT_CATALOGUE_JSON = import.meta.glob('../../../Contracts/fault-catalogue.json', { import: 'default', eager: true }) as Record<string, unknown>;

/**
 * 解析 src/Contracts/fault-catalogue.json(故障目錄的單一來源:名稱、標籤、練習、modelled、alert、args、effect)。
 * 格式不符的項目略過;不是物件或沒有 faults[] 時回傳空陣列。
 */
export function parseFaultCatalogueJson(raw: unknown): FaultDefinition[] {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as Record<string, unknown>)['faults'])) return [];
  const out: FaultDefinition[] = [];
  for (const f of (raw as { faults: unknown[] }).faults) {
    if (typeof f !== 'object' || f === null) continue;
    const r = f as Record<string, unknown>;
    const name = typeof r['name'] === 'string' ? r['name'].trim() : '';
    if (!name) continue;
    const def: FaultDefinition = { name, label: typeof r['label'] === 'string' && r['label'] ? r['label'] : name, modelled: r['modelled'] === true };
    if (typeof r['exercise'] === 'string' && r['exercise']) def.exercise = r['exercise'];
    if (typeof r['alert'] === 'string' && r['alert']) def.alert = r['alert'];
    if (typeof r['effect'] === 'string' && r['effect']) def.effect = r['effect'];
    if (typeof r['args'] === 'object' && r['args'] !== null && !Array.isArray(r['args'])) {
      const args: Record<string, number | null> = {};
      for (const [k, v] of Object.entries(r['args'] as Record<string, unknown>)) args[k] = typeof v === 'number' && Number.isFinite(v) ? v : null;
      if (Object.keys(args).length > 0) def.args = args;
    }
    out.push(def);
  }
  return out;
}

/**
 * 故障目錄與名稱來源:
 *  - contracts:src/Contracts/fault-catalogue.json 讀得到時以其為準(標籤、警報、參數);SimCore FaultNames.cs 有的名稱也標 modelled,
 *    FaultNames.cs 有而目錄沒有的名稱補到尾端;
 *  - simcore:只讀到 FaultNames.cs(合併內建預設);
 *  - builtin:都讀不到,用內建 DEFAULT_FAULTS。
 */
export function faultCatalogue(): { faults: FaultDefinition[]; source: 'contracts' | 'simcore' | 'builtin' } {
  const text = Object.values(FAULT_NAMES_CS)[0];
  const fromCore = text ? parseFaultNamesCs(text) : {};
  const fromJson = parseFaultCatalogueJson(Object.values(FAULT_CATALOGUE_JSON)[0]);
  if (fromJson.length > 0) {
    const coreNames = Object.keys(fromCore);
    const list = fromJson.map((d) => (coreNames.includes(d.name) ? { ...d, modelled: true } : d));
    for (const name of coreNames) if (!list.some((d) => d.name === name)) list.push({ name, label: fromCore[name] || name, modelled: true });
    return { faults: list, source: 'contracts' };
  }
  if (Object.keys(fromCore).length === 0) return { faults: [...DEFAULT_FAULTS], source: 'builtin' };
  return { faults: mergeFaultCatalogue(fromCore), source: 'simcore' };
}

/**
 * injectFault:沒有參數時送 value 字串(兩核心皆相容);有參數時送 args {name, args}(C# 核心;感測器故障的漂移率、跳點距離等,
 * sensors-alerts.md 第 2.2 節)。非有限數值的參數略過。
 */
export function injectFaultCommand(name: string, args?: Record<string, number | undefined>): SimCommand {
  if (!name.trim()) throw new RangeError('故障名稱不可為空');
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(args ?? {})) if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
  if (Object.keys(clean).length === 0) return { type: 'injectFault', value: name.trim() };
  return { type: 'injectFault', args: { name: name.trim(), args: clean } };
}

/** clearFault:給名稱清除該項;不給名稱時 C# 核心清除全部(Python 參考伺服器則無作用)。 */
export function clearFaultCommand(name?: string): SimCommand {
  return name && name.trim() ? { type: 'clearFault', value: name.trim() } : { type: 'clearFault' };
}

// ------------------------------------------------------------------ 自船覆寫

export interface OwnShipOverride {
  x?: number;
  y?: number;
  lat?: number;
  lon?: number;
  heading?: number;
  /** 對水速度 (kn) */
  speed?: number;
  loading?: LoadingCondition;
  /** 拖船數量(核心未實作,照送) */
  tugs?: number;
}

/**
 * 自船覆寫:command.schema.json 沒有專用指令,以 reset 附 args 送出(Python 參考伺服器的 reset
 * 讀 args.x/y/heading/speed;C# 核心的 reset 目前忽略 args、回到情境初始狀態)。loading 與 tugs 兩核心皆未實作。
 */
export function ownShipOverrideCommand(o: OwnShipOverride): SimCommand {
  const args: Record<string, unknown> = {};
  if (finite(o.x)) args['x'] = round1(o.x);
  if (finite(o.y)) args['y'] = round1(o.y);
  if (finite(o.lat)) args['lat'] = o.lat;
  if (finite(o.lon)) args['lon'] = o.lon;
  if (finite(o.heading)) args['heading'] = round1(normalizeHeading(o.heading));
  if (finite(o.speed)) args['speed'] = round1(o.speed);
  if (o.loading) args['loading'] = o.loading;
  if (finite(o.tugs)) args['tugs'] = Math.max(0, Math.trunc(o.tugs));
  return { type: 'reset', args };
}

export const OWNSHIP_FIELD_SUPPORT: Readonly<Record<'position' | 'heading' | 'speed' | 'loading' | 'tugs', CoreSupport>> = {
  position: 'python',
  heading: 'python',
  speed: 'python',
  loading: 'none',
  tugs: 'none',
};

// ------------------------------------------------------------------ 時間倍率

/** 教官站提供的時間倍率選項(規劃書第 9.1 節:即時預設、×2 至 ×10 快轉、慢動作) */
export const TIME_SCALES: readonly number[] = [0.5, 1, 2, 5, 10];

function round1(v: number): number {
  const r = Math.round(v * 10) / 10;
  return r === 0 ? 0 : r;
}
