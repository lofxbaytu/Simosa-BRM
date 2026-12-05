// 簡化 ECDIS 頁對三種「只記錄」故障的表現(docs/design/ecdis-lite.md 第 6.1 節;第三十四輪):
// 核心只把故障名稱放進 state.faults[](不改狀態、不改雜湊),本頁依 state.faults 反應(與雷達服務 RadarConfig.FailureFaults 的先例相同):
//  - 警報氾濫:在本頁本地警報清單產生一段 180 s 的假警報「發作」(本檔 floodConditions 為 te 的純函數,不用亂數或牆上時間);
//  - 畫面凍結:停止套用新的狀態(ecdis-store.ts);
//  - 自船 AIS 失效:不顯示任何 AIS 目標(不退回真值)、頂列「AIS 無資料」、本地警報一筆(ecdis-store.ts 的 ecdisTargets / evaluateConditions)。
// 畫面上的文字一律不出現故障 id(學員要自己判斷;第三十三輪起學員端不顯示故障名稱)。

import type { EcdisCondition } from './alarms.js';

/** 故障名稱(src/Contracts/fault-catalogue.json;只在程式內比對,不顯示) */
export const FLOOD_FAULT = 'ecdisAlarmFlood';
export const FREEZE_FAULT = 'ecdisFreeze';
export const AIS_FAILURE_FAULT = 'aisFailure';

/** 一次氾濫(發作)的長度 (s):te ≥ 此值後假條件全部解除 */
export const FLOOD_DURATION_S = 180;
/** 第 i 筆第一次成立的時刻 = i × 此值 (s) */
export const FLOOD_STAGGER_S = 5;
/** 每筆成立 FLOOD_ON_S 秒、消失 FLOOD_OFF_S 秒,週期重複(相位依 i 錯開) */
export const FLOOD_ON_S = 12;
export const FLOOD_OFF_S = 8;
/** 假警報 id 前綴(與真實條件的 xtd / safetyContour / zone:* / cpa:* / ais 不衝突;不含故障 id) */
export const FLOOD_ID_PREFIX = 'f:';

export function hasFault(faults: readonly string[] | undefined, name: string): boolean {
  return !!faults && faults.includes(name);
}

/** 文字格式所需的海圖值(與真實條件同一格式:安全等深線值、走廊半寬)。 */
export interface FloodContext {
  safety_m: number;
  /**
   * 航線走廊半寬 (m;目前航段,與真的「航跡偏差」警報同一個門檻:route-monitor 的 RouteLegStatus.xtdLimit_m);未知時用 100。
   * 第三十五輪起情境的參數引用 `${params:…}` 以建置時匯入的參數集解析(與核心同航段時用核心 state.route.xtdLimit_m),
   * 附航線的情境用的是真的半寬(例如 E15 450 m);只有沒有航線或走廊未知時才是 100(docs/design/ecdis-lite.md 第 6.1、9 節)。
   */
  xtdLimit_m?: number | undefined;
}

interface FloodItem {
  kind: EcdisCondition['kind'];
  text: (c: FloodContext) => string;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** 12 筆固定內容(E15 訊息列的四類:安全等深線、偏航、區域進入、AIS 目標遺失;各 3 筆,交錯排列)。文字格式與真實條件相同。 */
const FLOOD_ITEMS: readonly FloodItem[] = [
  { kind: 'safetyContour', text: (c) => `安全等深線 ${c.safety_m} m:前方 420 m(約 2 分)有效水深 ${round1(c.safety_m - 1.4)} m` },
  { kind: 'xtd', text: (c) => `航跡偏差 ${(c.xtdLimit_m ?? 100) + 38} m(左)超過走廊 ${c.xtdLimit_m ?? 100} m` },
  { kind: 'zone', text: () => '進入禁區「禁止錨泊區」' },
  { kind: 'ais', text: () => 'AIS 目標遺失:MMSI 416002731' },
  { kind: 'safetyContour', text: (c) => `安全等深線 ${c.safety_m} m:前方 960 m(約 4 分)有效水深 ${round1(c.safety_m - 0.6)} m` },
  { kind: 'xtd', text: (c) => `航跡偏差 ${(c.xtdLimit_m ?? 100) + 12} m(右)超過走廊 ${c.xtdLimit_m ?? 100} m` },
  { kind: 'zone', text: () => '進入禁區「管制水域」' },
  { kind: 'ais', text: () => 'AIS 目標遺失:MMSI 416118204' },
  { kind: 'safetyContour', text: (c) => `安全等深線 ${c.safety_m} m:自船位置有效水深 ${round1(c.safety_m - 0.2)} m` },
  { kind: 'xtd', text: (c) => `航跡偏差 ${(c.xtdLimit_m ?? 100) + 75} m(左)超過走廊 ${c.xtdLimit_m ?? 100} m` },
  { kind: 'zone', text: () => '進入禁區「施工區」' },
  { kind: 'ais', text: () => 'AIS 目標遺失:MMSI 352004418' },
];

export const FLOOD_ITEM_COUNT = FLOOD_ITEMS.length;

/** 第 i 筆在發作內 te 秒時是否成立(純函數)。 */
export function floodItemActive(i: number, te_s: number): boolean {
  if (!(te_s >= 0) || te_s >= FLOOD_DURATION_S) return false;
  const since = te_s - i * FLOOD_STAGGER_S;
  if (since < 0) return false;
  return since % (FLOOD_ON_S + FLOOD_OFF_S) < FLOOD_ON_S;
}

/**
 * 氾濫發作中 te 秒(距發作起點)成立的假警報條件(純函數;te = null 或 < 0 → 無)。
 * 第 i 筆(i = 0…11)在 te = 5·i 第一次成立,之後成立 12 s、消失 8 s 週期重複;te ≥ 180 全部解除。
 */
export function floodConditions(te_s: number | null, ctx: FloodContext): EcdisCondition[] {
  if (te_s === null) return [];
  const out: EcdisCondition[] = [];
  FLOOD_ITEMS.forEach((item, i) => {
    if (floodItemActive(i, te_s)) out.push({ id: `${FLOOD_ID_PREFIX}${i}`, kind: item.kind, text: item.text(ctx) });
  });
  return out;
}

/** AIS 無資料的本地警報(自船 AIS 失效時)。 */
export const AIS_NO_DATA_CONDITION: EcdisCondition = { id: 'ais', kind: 'ais', text: 'AIS 無資料:未收到 AIS 報告,AIS 目標不顯示' };
