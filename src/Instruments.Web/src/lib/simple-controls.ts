// 簡化教官模式執行中精簡面板的出現規則(第四十三輪 B、C;docs/design/web-layout.md 第 2.3 節;船上帶領者手冊第 4.9 節)。
// 帶領者在船上扮演船艏 / 船艉 / 錨作業人員,照學員的口令按鈕;沒有用到的面板不出現,畫面維持簡單。
//  - 纜繩:核心狀態有泊位(state.berth)且有纜時出現;
//  - 錨:核心有回報錨,且「情境用得到錨」或「錨已不在收存」(學員自己下令拋錨的情境也接得住)。
//    「情境用得到錨」= 情境一開始就錨泊(anchors 區段),或評估的必要事件以錨的確認 / 事件為起點或期望
//    (acknowledge anchorReady / anchorDecision / anchorBroughtUp…、event anchorLetGo / anchorDragging…;不含錨地 anchorage 區域)。
//    38 個情境中出現的是 E09、E10、E12、E20(兩份)、E21(tests/simple-controls.test.ts 逐一檢查,與手冊的表一致)。

import type { ScenarioSummary } from './scenario.js';
import type { AnchorState, BerthState } from '../types/external.js';

const ANCHOR_KIND = /^anchor(?!age)/;

/** 情境用得到錨(見檔頭)。 */
export function scenarioUsesAnchors(sc: Pick<ScenarioSummary, 'anchorsInitial' | 'assessment'> | null | undefined): boolean {
  if (!sc) return false;
  if (sc.anchorsInitial === true) return true;
  return sc.assessment.required.some(
    (r) => (r.after !== null && ANCHOR_KIND.test(r.after.event)) || r.expect.some((e) => (e.type === 'acknowledge' || e.type === 'event') && ANCHOR_KIND.test(e.kind)),
  );
}

/** 簡化教官模式執行中是否出現精簡錨面板(見檔頭)。 */
export function simpleAnchorPanelVisible(sc: Pick<ScenarioSummary, 'anchorsInitial' | 'assessment'> | null | undefined, anchors: readonly AnchorState[] | undefined): boolean {
  if (!anchors || anchors.length === 0) return false;
  return scenarioUsesAnchors(sc) || anchors.some((a) => a.status !== 'stowed');
}

/** 簡化教官模式執行中是否出現精簡纜繩面板(見檔頭)。 */
export function simpleMooringPanelVisible(berth: BerthState | undefined): boolean {
  return !!berth && berth.lines.length > 0;
}
