// 學員操作紀錄:教官站收不到學員站送出的指令(指令直接進核心),因此由連續的狀態推導
// 舵令、車鐘、轉速令、側推令的變更,以及凍結/恢復、故障、擱淺/碰撞、時間倒退、操舵模式(state.steering;
// 核心的 steeringModeChanged 事件經 recordSteering() 記入,同一時刻的狀態變化不重複)等事件,並加上時間戳
// (模擬時間與本地時鐘)。規劃書第 9.1 節「警報與學員操作紀錄」、第 8.3 節操縱控制指標的資料來源。

import type { OwnShipState, SteeringStatus } from '../types/state.js';
import { formatRudder, formatThruster } from './format.js';
import { STEERING_MODE_LABEL } from './sim-event.js';
import { autoFreezeCauseLabel } from './auto-freeze.js';

export type OperationKind =
  | 'rudder'
  | 'telegraph'
  | 'rpm'
  | 'thruster'
  | 'freeze'
  | 'resume'
  | 'fault'
  | 'faultCleared'
  | 'aground'
  | 'collision'
  | 'timeReset'
  /** 教官站播放語音腳本(lib/voice-script.ts;非由狀態推導) */
  | 'voiceScript'
  /** 操舵模式/泵變更(state.steering 或 steeringModeChanged 事件);NFU 推桿推舵/放開亦記 */
  | 'steeringMode'
  /** 簡報後的規劃時間結束(教官站本地倒數計時器;規劃書第 9.1 節 R7;非由狀態推導) */
  | 'planningTime';

export interface OperationEvent {
  seq: number;
  /** 模擬時間(秒) */
  t: number;
  /** 本地時鐘 ISO 字串 */
  wall: string;
  kind: OperationKind;
  /** 顯示文字,例如「舵令 S 20°」 */
  label: string;
  /** 數值或文字(舵角、車鐘位置、故障名稱) */
  value?: number | string;
}

export interface OperationLogOptions {
  /** 連續舵令/側推變更在此秒數內視為同一次操作(舵輪拖曳會送出許多中間值) */
  coalesceWindow_s?: number;
  /** 舵令變化小於此角度不記錄 */
  rudderDeadband_deg?: number;
  /** 側推令變化小於此比例不記錄 */
  thrusterDeadband?: number;
  /** 取得本地時間(測試注入) */
  now?: () => Date;
  /** 筆數保險上限(預設 MAX_OPERATION_EVENTS);超過時丟最舊的事件,規劃時間結束紀錄不丟 */
  maxEvents?: number;
}

/**
 * 學員操作紀錄的筆數保險上限:積極操舵(每 400 ms 改舵令、每 4 s 改車鐘)約 2,500 筆/模擬小時,一次 2 小時練習約 5,000 筆;
 * 教官站每個新練習都會清除(第三十輪 W3),超過上限只在異常情況(例如整天不換練習)發生。
 */
export const MAX_OPERATION_EVENTS = 10_000;

/** 由狀態序列推導操作事件;push() 回傳本筆新增(或更新)的事件。 */
export class OperationLogDeriver {
  private prev: OwnShipState | null = null;
  private readonly events: OperationEvent[] = [];
  private seq = 0;
  private readonly window: number;
  private readonly rudderDeadband: number;
  private readonly thrusterDeadband: number;
  private readonly now: () => Date;
  private readonly maxEvents: number;

  constructor(options: OperationLogOptions = {}) {
    this.window = options.coalesceWindow_s ?? 1.0;
    this.rudderDeadband = options.rudderDeadband_deg ?? 0.5;
    this.thrusterDeadband = options.thrusterDeadband ?? 0.05;
    this.now = options.now ?? (() => new Date());
    this.maxEvents = Math.max(1, options.maxEvents ?? MAX_OPERATION_EVENTS);
  }

  /** 超過筆數上限時丟最舊的事件(規劃時間結束紀錄屬於練習的簡報段,講評報告據此判斷規劃時間已結束,不丟)。 */
  private trim(): void {
    while (this.events.length > this.maxEvents) {
      const i = this.events.findIndex((e) => e.kind !== 'planningTime');
      if (i < 0) break;
      this.events.splice(i, 1);
    }
  }

  all(): readonly OperationEvent[] {
    return this.events;
  }

  get length(): number {
    return this.events.length;
  }

  /**
   * 清空(新練習);`keep` 回傳 true 的事件保留(簡化教官模式按「開始練習」清掉簡報階段的推導事件,但保留規劃時間結束
   * 這類屬於本練習的紀錄)。
   */
  clear(keep?: (e: OperationEvent) => boolean): void {
    const kept = keep ? this.events.filter(keep) : [];
    this.events.length = 0;
    this.events.push(...kept);
    this.prev = null;
  }

  /** 重新開始(重設/換情境後),保留序號遞增。 */
  restart(): void {
    this.prev = null;
  }

  /** 加入非由狀態推導的事件(例如語音腳本播放),時間由呼叫者給。 */
  addExternal(kind: OperationKind, label: string, t: number, value?: number | string): OperationEvent {
    const ev: OperationEvent = { seq: ++this.seq, t, wall: this.now().toISOString(), kind, label };
    if (value !== undefined) ev.value = value;
    this.events.push(ev);
    this.trim();
    return ev;
  }

  /**
   * 記錄操舵模式/泵變更(核心事件 steeringModeChanged 的 from/to/pump,或狀態推導)。
   * 同一模式與泵在 coalesceWindow 內已記過(事件與狀態各來一次)時不重複,回傳 null。
   */
  recordSteering(to: SteeringStatus, t: number, from?: SteeringStatus): OperationEvent | null {
    const value = `${to.mode}/${to.pump}`;
    const last = [...this.events].reverse().find((e) => e.kind === 'steeringMode' && e.value !== undefined && typeof e.value === 'string' && !e.value.startsWith('nfu:'));
    if (last && last.value === value && Math.abs(t - last.t) <= this.window) return null;
    const toLabel = STEERING_MODE_LABEL[to.mode] ?? to.mode;
    let label: string;
    if (!from || from.mode !== to.mode) label = `操舵模式 ${from ? `${STEERING_MODE_LABEL[from.mode] ?? from.mode} → ` : ''}${toLabel}(泵 ${to.pump})`;
    else if (from.pump !== to.pump) label = `舵機泵 ${from.pump} → ${to.pump}`;
    else label = `操舵模式 ${toLabel}(泵 ${to.pump})`;
    return this.addExternal('steeringMode', label, t, value);
  }

  push(s: OwnShipState): OperationEvent[] {
    const out: OperationEvent[] = [];
    const p = this.prev;
    this.prev = s;
    if (!p) return out; // 第一筆只作基準

    const add = (kind: OperationKind, label: string, value?: number | string): OperationEvent => {
      const ev: OperationEvent = { seq: ++this.seq, t: s.t, wall: this.now().toISOString(), kind, label };
      if (value !== undefined) ev.value = value;
      this.events.push(ev);
      out.push(ev);
      return ev;
    };

    // 時間倒退:重設或還原快照
    if (s.t < p.t - 0.5) add('timeReset', `時間倒退 ${fmtT(p.t)} → ${fmtT(s.t)}(重設或還原)`);

    // 舵令(自動舵與人工都算;連續變更合併)
    if (Math.abs(s.rudderOrder - p.rudderOrder) >= this.rudderDeadband) {
      const last = this.events[this.events.length - 1];
      if (last && last.kind === 'rudder' && s.t - last.t <= this.window && s.t >= last.t) {
        last.value = s.rudderOrder;
        last.label = `舵令 ${formatRudder(s.rudderOrder)}`;
        out.push(last);
      } else {
        add('rudder', `舵令 ${formatRudder(s.rudderOrder)}`, s.rudderOrder);
      }
    }

    // 車鐘
    if (s.telegraph !== p.telegraph) add('telegraph', `車鐘 ${p.telegraph} → ${s.telegraph}`, s.telegraph);
    // 直接轉速令(車鐘不變而轉速令變)
    else if (Math.abs(s.rpmOrder - p.rpmOrder) >= 1) add('rpm', `轉速令 ${Math.round(s.rpmOrder)}`, Math.round(s.rpmOrder));

    // 側推
    const th = s.thruster?.order ?? 0;
    const pth = p.thruster?.order ?? 0;
    if (Math.abs(th - pth) >= this.thrusterDeadband) {
      const last = this.events[this.events.length - 1];
      if (last && last.kind === 'thruster' && s.t - last.t <= this.window && s.t >= last.t) {
        last.value = th;
        last.label = `側推 ${formatThruster(th)}`;
        out.push(last);
      } else add('thruster', `側推 ${formatThruster(th)}`, th);
    }

    // 凍結/恢復
    const fz = s.flags?.frozen ?? false;
    const pfz = p.flags?.frozen ?? false;
    // 自動凍結(第四十四輪;state.flags.autoFreezeCause):「自動凍結:擱淺」,不是帶領者按的
    if (fz !== pfz) add(fz ? 'freeze' : 'resume', fz ? (s.flags?.autoFreezeCause ? `自動凍結:${autoFreezeCauseLabel(s.flags.autoFreezeCause)}` : '凍結') : '恢復');

    // 故障
    const faults = s.faults ?? [];
    const pfaults = p.faults ?? [];
    for (const f of faults) if (!pfaults.includes(f)) add('fault', `故障注入 ${f}`, f);
    for (const f of pfaults) if (!faults.includes(f)) add('faultCleared', `故障清除 ${f}`, f);

    // 操舵模式(state.steering;核心事件已記過同一變更時 recordSteering 回 null)
    const st = s.steering;
    const pst = p.steering;
    if (st && (!pst || pst.mode !== st.mode || pst.pump !== st.pump)) {
      const ev = this.recordSteering(st, s.t, pst);
      if (ev) out.push(ev);
    }
    if (st && pst && st.mode === 'nfu' && pst.mode === 'nfu' && (st.nfuActive ?? false) !== (pst.nfuActive ?? false)) {
      add('steeringMode', st.nfuActive ? 'NFU 推桿推舵' : 'NFU 推桿放開', st.nfuActive ? 'nfu:push' : 'nfu:stop');
    }

    // 擱淺/碰撞(上升緣)
    if ((s.flags?.aground ?? false) && !(p.flags?.aground ?? false)) add('aground', '擱淺');
    if ((s.flags?.collision ?? false) && !(p.flags?.collision ?? false)) add('collision', '碰撞');

    this.trim();
    return out;
  }
}

function fmtT(t: number): string {
  const total = Math.max(0, Math.floor(t));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
