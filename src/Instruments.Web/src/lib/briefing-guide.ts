// 紀錄標頭裡情境簡報的講評引導結構(規劃書第 9.1 節同儕評估提示、第 8.4 節講評引導問題;R7)。
// 講評報告頁(report/debrief-report.ts)與重播檢視(components/instructor/replay-view.ts)同源:兩邊都由這裡取出,內容一定相同。
// 第三十六輪由 report/debrief-report.ts 搬來(教官站的重播檢視不必引入報告模組)。

import { parseBriefing, type ScenarioBriefing } from './timeline.js';

/** 講評引導結構:紀錄標頭 header.scenario 的簡報裡的講評引導問題、同儕評估提示與規劃時間(不含簡報正文)。 */
export interface BriefingGuide {
  debriefQuestions: string[];
  peerAssessmentPrompts: string[];
  /** 簡報後的規劃時間(分鐘;有設定時列在練習資訊) */
  planningTimeMin?: number;
  /** 教官站紀錄的學員操作紀錄有「規劃時間結束」那筆(教官站本地倒數已計時結束);核心 JSON Lines 紀錄沒有這筆,恆為 undefined */
  planningEnded?: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * 由紀錄標頭的情境物件取出簡報(parseBriefing 的結果);沒有講評引導結構(引導問題、同儕評估提示、規劃時間都沒有)時 null。
 * 兩種來源:核心 JSON Lines 標頭的 header.scenario.briefing 是物件;教官站紀錄(SessionRecord)的 header.scenario 是 ScenarioSummary,
 * briefing 為純文字、結構欄位在 briefingDoc(鍵名與 YAML 相同;審查第二十六輪)。
 */
export function scenarioBriefingOf(scenario: unknown): ScenarioBriefing | null {
  if (!isRecord(scenario)) return null;
  const raw = isRecord(scenario['briefing']) ? scenario['briefing'] : isRecord(scenario['briefingDoc']) ? scenario['briefingDoc'] : scenario['briefing'];
  const b = parseBriefing(raw);
  if (b.debriefQuestions.length === 0 && b.peerAssessmentPrompts.length === 0 && (b.planningTimeMin ?? 0) <= 0) return null;
  return b;
}

/** 由簡報取出講評引導結構(scenarioBriefingOf 已確認至少有一項)。 */
export function guideFromBriefing(b: ScenarioBriefing): BriefingGuide {
  const guide: BriefingGuide = { debriefQuestions: b.debriefQuestions, peerAssessmentPrompts: b.peerAssessmentPrompts };
  const planning = b.planningTimeMin;
  if (planning !== undefined && planning > 0) guide.planningTimeMin = planning;
  return guide;
}

/**
 * 由紀錄標頭的情境物件取出講評引導結構;沒有 briefing 或三個欄位皆空時 null(舊紀錄/未補的情境不顯示該段)。
 */
export function briefingGuideOf(scenario: unknown): BriefingGuide | null {
  const b = scenarioBriefingOf(scenario);
  return b ? guideFromBriefing(b) : null;
}

/** 教官站紀錄的 operations[] 有 kind = planningTime 的項目時,在引導結構標記規劃時間已計時結束。 */
export function withPlanningEnded(guide: BriefingGuide | null, operations: readonly unknown[]): BriefingGuide | null {
  if (!guide || guide.planningTimeMin === undefined) return guide;
  const ended = operations.some((o) => isRecord(o) && o['kind'] === 'planningTime');
  return ended ? { ...guide, planningEnded: true } : guide;
}

/** 重播檢視「講評引導」摺疊段的標題:「講評引導(情境簡報)N 題 · 提示 M 條」(沒有的部分不寫;兩者都沒有時寫規劃時間)。 */
export function briefingGuideTitle(g: BriefingGuide): string {
  const parts: string[] = [];
  if (g.debriefQuestions.length > 0) parts.push(`${g.debriefQuestions.length} 題`);
  if (g.peerAssessmentPrompts.length > 0) parts.push(`提示 ${g.peerAssessmentPrompts.length} 條`);
  if (parts.length === 0 && g.planningTimeMin !== undefined) parts.push(`規劃時間 ${g.planningTimeMin} 分鐘`);
  return `講評引導(情境簡報)${parts.join(' · ')}`;
}
