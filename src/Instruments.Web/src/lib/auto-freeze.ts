// 擱淺 / 碰撞自動凍結(第四十四輪;規劃書第 9 章教官站「擱淺/碰撞偵測與自動凍結」、評估者指引 4.2「安全凍結」):
// 核心(SimCore EngineOptions.AutoFreeze)在擱淺、與目標船碰撞、碰觸碼頭(硬接觸)的那一步自動凍結,state.flags.autoFreezeCause 帶原因,
// frozen 事件 message / data.reason = 'autoFreeze'、data.cause = 原因。這裡放原因的顯示文字,教官站、學員駕駛台、事件列表與講評共用。
// 擱淺 / 碰撞 / 碰觸碼頭不是故障名稱(學員本來就看得到 UKC、碰撞與碰墊),學員駕駛台可以顯示(第三十三輪「學員端不顯示故障名稱」不受影響)。

/** frozen 事件的 reason:自動凍結 */
export const AUTO_FREEZE_REASON = 'autoFreeze';
/** frozen 事件的 reason:簡化教官模式載入情境後自動送的凍結(講評的凍結次數不算) */
export const SCENARIO_LOAD_FREEZE_REASON = 'scenarioLoad';

/** 原因 → 短字 */
export const AUTO_FREEZE_CAUSE_LABEL: Readonly<Record<string, string>> = {
  grounding: '擱淺',
  collision: '碰撞',
  quayContact: '碰觸碼頭',
};

/**
 * 學員駕駛台時鐘方塊用的兩字原因(第四十四輪):時鐘方塊在 1093×614 兩列 13 格時只多放得下兩個字,
 * 「凍結:碰觸碼頭」會被方塊邊界裁掉約 15 px(端對端 01-bridge 量測),所以碰觸碼頭寫「碰岸」;完整的字在方塊的 title
 */
export const AUTO_FREEZE_CAUSE_TILE_LABEL: Readonly<Record<string, string>> = {
  grounding: '擱淺',
  collision: '碰撞',
  quayContact: '碰岸',
};

/** 時鐘方塊的兩字原因(未知的原因照 autoFreezeCauseLabel;空值 → '') */
export function autoFreezeTileLabel(cause: string | null | undefined): string {
  if (!cause) return '';
  return AUTO_FREEZE_CAUSE_TILE_LABEL[cause] ?? autoFreezeCauseLabel(cause);
}

/** 原因的短字(未知的原因照原字;空值 → '') */
export function autoFreezeCauseLabel(cause: string | null | undefined): string {
  if (!cause) return '';
  return AUTO_FREEZE_CAUSE_LABEL[cause] ?? cause;
}

/** 「擱淺,自動凍結」(沒有原因時 '') */
export function autoFreezeText(cause: string | null | undefined): string {
  const label = autoFreezeCauseLabel(cause);
  return label ? `${label},自動凍結` : '';
}

/** 講評摘要的「自動凍結 M 次(擱淺 1、碰撞 1)」;沒有自動凍結時 '' */
export function autoFreezeSummaryText(total: number | undefined, causes: Readonly<Record<string, number>> | undefined): string {
  if (!total || total <= 0) return '';
  const parts = Object.entries(causes ?? {})
    .filter(([, n]) => typeof n === 'number' && n > 0)
    .map(([c, n]) => `${autoFreezeCauseLabel(c)} ${n}`);
  return `自動凍結 ${total} 次${parts.length ? `(${parts.join('、')})` : ''}`;
}
