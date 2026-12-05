// 主機起動空氣的教官站顯示(第三十八輪;核心 src/SimCore/Physics/StartingAir.cs):state.engine.startsRemaining 是剩餘次數,
// 上限不在狀態裡,由船舶資料推得(ship-config.ts maxConsecutiveStarts;No.2 缺值用 ASSUMED 19)。學員駕駛台不顯示數值
// (主機方塊已經最緊;學員靠「起動空氣低壓」警報與主機方塊的「故障」指示)。

import type { OwnShipState } from '../types/state.js';
import { getShipConfig, isShipId } from './ship-config.js';

/** 低壓警報門檻(核心 StartingAir.LowThreshold:ceil(上限 / 3),ASSUMED)。 */
export function startAirLowThreshold(capacity: number): number {
  return Math.ceil(capacity / 3);
}

export interface StartAirReadout {
  remaining: number;
  capacity: number;
  /** 上限為假設值(particulars 缺值) */
  capacityAssumed: boolean;
  /** 剩餘 ≤ 門檻(與核心 startAirLow 警報同一條件) */
  low: boolean;
  /** 剩 0(需要起動的車令不會點火) */
  empty: boolean;
  /** 一行文字:「起動空氣:剩 N / 上限 次」 */
  text: string;
  /** 滑鼠提示:上限來源與門檻 */
  title: string;
}

/**
 * state → 起動空氣讀數;沒有 engine.startsRemaining(第三十八輪以前的 FSB2 紀錄、示範以外沒有這個欄位的來源)回 null(不顯示)。
 * Python 參考伺服器只輸出上限、不模擬消耗(reference = true 時文字加註)。
 */
export function startAirReadout(s: OwnShipState | null | undefined, opts: { reference?: boolean } = {}): StartAirReadout | null {
  const remaining = s?.engine?.startsRemaining;
  if (typeof remaining !== 'number' || !Number.isFinite(remaining) || !s) return null;
  const cfg = isShipId(s.shipId) ? getShipConfig(s.shipId) : null;
  const capacity = cfg?.maxConsecutiveStarts ?? Math.max(remaining, 1);
  const capacityAssumed = cfg?.maxConsecutiveStartsAssumed ?? true;
  const threshold = startAirLowThreshold(capacity);
  const n = Math.max(0, Math.trunc(remaining));
  return {
    remaining: n,
    capacity,
    capacityAssumed,
    low: n <= threshold,
    empty: n === 0,
    text: `起動空氣:剩 ${n} / ${capacity} 次${opts.reference ? '(參考伺服器不模擬消耗)' : ''}`,
    title:
      `主機剩餘起動次數(state.engine.startsRemaining);上限 ${capacity} 次${capacityAssumed ? '(假設值:船舶資料沒有,沿用 No.1 的 19 次)' : '(交船文件)'}` +
      `;剩 ≤ ${threshold} 次時駕駛台出現「起動空氣低壓」警報;空壓機約 60 分鐘由 0 補滿(假設值);剩 0 時需要起動的車令不會點火,須回 STOP、補回後再下令`,
  };
}
