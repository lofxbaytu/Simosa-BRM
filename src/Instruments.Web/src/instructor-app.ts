// <brm-instructor-app>:教官站(規劃書第 9.1 節)第一版,三種版面:
//  - full(預設):訪船船長直連時用。連線狀態與自船摘要(共用 conning 條)、情境選擇與載入、時間表面板
//    (手動觸發、確認鈕、必要事件倒數)、執行控制(凍結/恢復/重設/結束練習、時間倍率、快照/還原)、環境即時改變
//    (含漸變)、故障注入、自船覆寫、操舵模式(FU/NFU/自動舵/應急,送 steeringMode)、鳥瞰航跡圖(疊航線/區域)、核心事件流、學員操作紀錄(由狀態推導)、
//    教官指令與核心回應、BRM 快速標記(第 8.2 節五大類)、警報與 BNWAS 監看(代為確認、BNWAS 模式)、真值 vs 指示值比較
//    (docs/design/sensors-alerts.md)、拖船/錨/繫纜面板與航跡圖的泊位/拖船/錨鏈疊圖(docs/design/physics-tugs-anchors-mooring.md;
//    state.tugs / anchors / berth 有欄位才顯示;簡化模式另有精簡拖船令面板)。
//    核心推送的事件框 {"type":"event"} 與評估框 {"type":"assessment"}(設計文件 docs/design/scenario-engine.md 第 5.2 節)
//    經 onMessage 收下;語音腳本事件由 VoiceScriptPlayer 播放(簡化模式自動、完整模式按「播放」)。
//  - simple(?mode=simple):船上簡化教官模式(第 9.1 節 R13):選擇練習 → 簡報 → 開始(含精簡版操舵面板)→ 凍結/結束 →
//    自動講評摘要與紀錄下載。
//  - replay(?mode=replay):講評站雛型(第 9.2 節),載入 JSON Lines 紀錄檔離線重播,不需核心。
// 指令與狀態格式同儀器頁(src/Contracts);資料來源可為 WebSocket 核心或示範模式。

import { LitElement, html, css, nothing } from 'lit';
import { customElement, query, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import type { OwnShipState, ShipId } from './types/state.js';
import type { SimCommand } from './types/command.js';
import type { ConnectionStatus, SimSource } from './net/sim-source.js';
import { DEFAULT_WS_URL, WsClient } from './net/ws-client.js';
import { DemoSource } from './demo/demo-source.js';
import type { DemoOptions } from './demo/demo-sim.js';
import { demoOptionsFromScenario } from './demo/demo-scenario.js';
import { defaultState } from './lib/state-parser.js';
import { SHIP_WEB_PARAM, shipWebBaseUrl } from './lib/release-status.js';
import { getShipConfig, isShipId, type ShipDisplayConfig } from './lib/ship-config.js';
import { TrackHistory } from './lib/track-history.js';
import { THEMES, applyTheme, isTheme, readTheme, type Theme } from './lib/theme.js';
import { COMMAND_EVENT, tileStyles, type CommandEvent } from './components/shared.js';
import { briefingText, loadScenarioList, loadingLabel, type ScenarioSummary } from './lib/scenario.js';
import { CORE_MAX_MESSAGE_BYTES, commandByteLength, endExerciseCommand, faultCatalogue, formatBytes, getAssessmentCommand, loadScenarioCommand, loadScenarioInlineCommand } from './lib/instructor-command.js';
import type { BerthingRehearsalResult } from './lib/berthing-rehearsal.js';
import type { ScenarioEditorResult } from './components/instructor/scenario-editor.js';
import { freezeCommand, simpleCommand } from './lib/command.js';
import { SCENARIO_LOAD_FREEZE_REASON, autoFreezeCauseLabel, autoFreezeText } from './lib/auto-freeze.js';
import { OperationLogDeriver, type OperationEvent } from './lib/operation-log.js';
import { DebriefAccumulator, type DebriefSummary } from './lib/debrief.js';
import { BRM_CATEGORIES, BrmMarkerStore, type BrmMarker } from './lib/brm-markers.js';
import { StateSampler, buildSessionRecord, sessionRecordBlob, type CommandLogEntry, type SessionRecord } from './lib/session-record.js';
import type { SessionInfo } from './lib/session-info.js';
import {
  ScreenRecordingController,
  defaultRecordingSettings,
  idleRecordingStatus,
  loadRecordingSettings,
  mediaBaseUrl,
  recordingDepsProvider,
  saveRecordingSettings,
  type RecordingSettings,
  type RecordingStatus,
  type RecordingSummary,
} from './lib/screen-recording.js';
import { saveHandoff } from './report/report-store.js';
import { downloadBlob, downloadText, fileStamp } from './lib/download.js';
import { formatHeading, formatKnots, formatMeters, formatRot, formatRudder, formatSimTime } from './lib/format.js';
import type { SimEvent } from './types/event.js';
import { EventStore, eventFromFrame, eventLabel, restartBranchEvents, scenarioLoadRejection, voiceScriptData, type ScenarioLoadRejection } from './lib/sim-event.js';
import { assessmentFromFrame, type AssessmentSummary } from './lib/assessment.js';
import { VoiceScriptPlayer, voiceLine, voiceRecordLabel } from './lib/voice-script.js';
import { eventMarks, overlayFromScenario, overlayHasContent, type PlotOverlay } from './lib/plot-overlay.js';
import { builtinParameterSet } from './lib/parameter-set.js';
import { berthGeometry, type ScenarioMooringLineDef, type ScenarioTugDef } from './lib/external-forces.js';
import { simpleAnchorPanelVisible, simpleMooringPanelVisible } from './lib/simple-controls.js';
import { CpaAlarmTracker } from './lib/targets.js';
import { parseSteering } from './lib/steering.js';
import { PLAYED_BY_LABEL } from './lib/timeline.js';
import { REJECT_REASON_LABEL, ROLE_LABEL } from './lib/sim-event.js';
import { alertCounts } from './lib/alerts.js';
import { fitStripBadges, stripBadgeItems, stripBadges, stripBadgesMinWidth, type StripBadgeItem } from './lib/strip-badges.js';
import { instructorStyles } from './components/instructor/instructor-shared.js';
import type { BrmMarkDetail } from './components/instructor/brm-marker-bar.js';
import type { SnapshotEntry } from './components/instructor/run-control-panel.js';
import type { ReplayView } from './components/instructor/replay-view.js';
import './components/conning-bar.js';
import './components/track-plot.js';
import './components/instructor/scenario-panel.js';
import './components/instructor/session-info-panel.js';
import './components/vhf-panel.js';
import { defaultVhfUrl } from './lib/vhf.js';
import './components/instructor/berthing-rehearsal-panel.js';
import './components/instructor/scenario-editor.js';
import './components/instructor/run-control-panel.js';
import './components/instructor/environment-panel.js';
import './components/instructor/fault-panel.js';
import './components/instructor/ownship-panel.js';
import './components/instructor/steering-panel.js';
import './components/instructor/operation-log-view.js';
import './components/instructor/briefing-block.js';
import type { PlanningTimeEndedEvent } from './components/instructor/briefing-block.js';
import './components/instructor/command-log-view.js';
import './components/instructor/brm-marker-bar.js';
import './components/instructor/debrief-summary.js';
import './components/instructor/replay-view.js';
import { rowTime } from './components/instructor/event-stream.js';
import './components/instructor/alert-monitor.js';
import './components/instructor/sensor-truth-panel.js';
import './components/instructor/tug-panel.js';
import './components/instructor/anchor-panel.js';
import './components/instructor/mooring-panel.js';
import './components/instructor/recording-panel.js';
import './components/instructor/release-status.js';
import { requiredCountdowns } from './components/instructor/timeline-panel.js';
import { startAirReadout } from './lib/starting-air.js';

export type PageMode = 'full' | 'simple' | 'replay';
export type SourceMode = 'live' | 'demo';
type SimplePhase = 'select' | 'briefing' | 'running' | 'ended';
/** loadScenario 送出後等待核心結果的上限(ms);逾時只解除載入鈕的停用,不改變情境顯示 */
const LOAD_PENDING_TIMEOUT_MS = 8000;
/**
 * 「練習從頭開始」的 tick 門檻(第三十六輪;50 Hz 時 1 s)。核心的狀態沒有練習序號,教官站只看得到 tick 倒退,以倒退後第一筆狀態的 tick 分辨:
 *  - 不是本站還原快照造成、而且 tick 不超過門檻的倒退視為重設型(別的站按重設、核心重啟、別的站載入情境):事件流比照核心紀錄的重播
 *    清掉舊分支的全部事件(rewindEvents);別的站還原到很靠近 0 的快照也會被當成重設型(效果相同)。
 *    核心重啟後重連也要倒退後的第一筆 tick 不超過門檻才算(核心啟動後 1 s 內就重連);頁面較晚才重連(ws-client 的重連退避最長 5 s)時
 *    第一筆的 tick 已超過門檻,照一般的倒帶處理(只截掉那一刻以後的事件,舊分支較早的事件留著;審查 core-restart-not-reset-type)。
 *  - 同一個情境 id 重載時,送出時的 tick 不超過門檻(剛載入就重載,新練習的 tick 不會比它小)就以第一筆同 id 的狀態判定載入已回應(載入鈕恢復),
 *    新練習從哪一筆開始則等核心真正換好(tick 倒退到門檻內)或 LOAD_ABSORB_MS 到期才決定(loadAbsorb),那一次倒退不記成倒帶。
 * 門檻取 1 s:重設 / 載入後客戶端收到的第一筆狀態,1 倍速是 tick 2、4 倍速常是 tick 4(核心一個週期推進數步、每個客戶端的狀態通道只留最新一筆),
 * 最高 10 倍速約 tick 10,機器滿載時再晚幾筆;要明顯大於這些數字(否則送出時的 tick 落在兩者之間時永遠等不到倒退、要等 8 秒逾時),
 * 又要遠小於一般的練習長度(還原到 1 s 以內的快照在實務上很少,而且效果與重設相同)。
 */
const RESET_TICK_MAX = 50;
/**
 * 同 id 重載以第一筆同 id 狀態判定成功之後(loadAbsorb),等核心真正換好(tick 倒退)的牆鐘上限(ms;審查後修正)。審查實測核心處理同 id 載入
 * 29–83 ms(E05 / E14 各 5 次,負載 3.4);審查以延後 1.5 s 送達模擬頁面或連線落後時,原本以 tick 計的窗口(送出時 tick + 50)已過、
 * 換好時的倒退被記成倒帶。取 3 s(該延後的兩倍)。到期仍沒有倒退,表示核心換好時新練習的 tick 沒有比頁面看過的小(原練習凍結或停在
 * 核心前一兩個廣播的 tick,例:簡化模式簡報階段、完整模式剛載入就凍結;實測凍結在 tick 2、新練習第一筆也是 tick 2),這時新練習從判定那一筆算起:
 * 清本地練習資料,再把等待期間收到的狀態與事件依到達順序放回(absorbWindow),與「判定時就清」的結果相同。
 * 到期之後才到的倒退照一般的倒帶 / 重設處理。
 */
const LOAD_ABSORB_MS = 3000;
/** 等待下一筆狀態期間記下的事件上限(重設型倒退時放回其中屬於新分支者) */
const EVENTS_SINCE_STATE_MAX = 500;
/** 同 id 重載等待期間記下的狀態與事件上限(LOAD_ABSORB_MS 內 25 Hz 約 75 筆狀態;超過的不放回) */
const ABSORB_WINDOW_MAX = 1000;

const STALE_MS = 2000;
const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connected: '已連線',
  connecting: '連線中',
  disconnected: '未連線',
  demo: '示範模式',
};
const MODE_TITLE: Record<PageMode, string> = { full: 'Simosa BRM 教官站', simple: 'Simosa BRM 簡化教官模式', replay: 'Simosa BRM 重播檢視' };

function readMode(v: string | null): PageMode {
  return v === 'simple' || v === 'replay' ? v : 'full';
}

@customElement('brm-instructor-app')
export class InstructorApp extends LitElement {
  static override styles = [
    tileStyles,
    instructorStyles,
    css`
      :host {
        display: grid;
        height: 100%;
        grid-template-rows: auto minmax(0, 1fr);
        gap: 6px;
        padding: 6px;
        background: var(--ob-bg-app);
        filter: brightness(var(--ob-dim));
      }
      header {
        /* 定位容器:<brm-release-status> 展開的降版說明浮貼在頁首下方(position: absolute;不佔版面高度) */
        position: relative;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 8px;
        background: var(--ob-bg-container);
        border: 1px solid var(--ob-border);
        border-radius: 6px;
        font-size: 12px;
        min-height: 34px;
        flex-wrap: wrap;
      }
      header .title {
        font-weight: 700;
        font-size: 13px;
      }
      header .ship {
        color: var(--ob-text-secondary);
      }
      header .spacer {
        flex: 1;
      }
      header .notice {
        color: var(--ob-text-muted);
        border: 1px solid var(--ob-border);
        border-radius: 4px;
        padding: 1px 6px;
      }
      /* 核心位址:寬度 ≤ 1500 px 時不另外顯示(位址仍在連線狀態徽章的 title),徽章多的時候 header 少折一行 */
      @media (max-width: 1500px) {
        header .ws-url {
          display: none;
        }
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border-radius: 12px;
        padding: 2px 10px;
        border: 1px solid var(--ob-border-strong);
        font-weight: 600;
      }
      .pill::before {
        content: '';
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--ob-text-muted);
      }
      .pill.connected::before,
      .pill.demo::before {
        background: var(--ob-ok);
      }
      .pill.connecting::before {
        background: var(--ob-caution-ink);
      }
      .pill.disconnected {
        background: var(--ob-alarm);
        color: var(--ob-alarm-text);
        border-color: var(--ob-alarm);
      }
      .pill.disconnected::before {
        background: var(--ob-alarm-text);
      }
      .pill.stale {
        background: var(--ob-warning);
        color: var(--ob-warning-text);
        border-color: var(--ob-warning);
      }
      /* 狀態徽章(故障、階段、休息時間未確認、警報未確認…)直接當 header 的排版項目(display: contents):一個一個接在同一行後面換行。
         原本整組是一個不可分的方塊,放不下時整組掉到下一行,1366 寬且徽章多時 header 折成三行、下面的欄少了約 40 px 高 */
      .alarms {
        display: contents;
      }
      .alarms .alarm {
        font-weight: 700;
      }
      .seg {
        display: inline-flex;
        border: 1px solid var(--ob-border-strong);
        border-radius: 4px;
        overflow: hidden;
      }
      .seg button {
        border: none;
        border-radius: 0;
        min-height: 24px;
        padding: 2px 8px;
      }
      .seg button + button {
        border-left: 1px solid var(--ob-border-strong);
      }
      select {
        min-height: 24px;
        padding: 1px 4px;
      }

      /* ---- 教官站完整版面 ---- */
      .full[hidden],
      brm-replay-view[hidden] {
        display: none;
      }
      .full {
        display: grid;
        grid-template-rows: minmax(150px, 18vh) minmax(0, 1fr);
        gap: 6px;
        min-height: 0;
      }
      .body {
        display: grid;
        grid-template-columns: 320px minmax(0, 1fr) 360px;
        gap: 6px;
        min-height: 0;
      }
      /* 三欄各自是直向的 flex 容器:欄內面板不互相擠壓(不會被擠到高度 0 或疊到鄰居上),放不下時由欄(或欄內的捲動區)自己捲動。
         判定由端對端測試把關(tests/e2e/support/layout.ts;docs/design/web-layout.md) */
      .col {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-height: 0;
        min-width: 0;
      }
      /* 左欄:執行控制在最上面、不隨下方捲動區捲走(凍結 / 恢復 / 重設 / 結束練習與時間倍率任何高度都看得到);
         其餘面板(情境、時間表、畫面錄影)在下方的捲動區。欄高不夠放完整的執行控制(約 265 px)加 520 px 的捲動區時,
         執行控制先縮(flex-shrink 8):最少留到時間倍率那一列(138 px,剛好切在該列與快照鈕之間;快照、快照清單與說明在面板內捲動),
         捲動區最少 220 px(情境面板的清單、幾行詳細區與「載入」鈕)。兩者都在最小值仍放不下(欄高 < 364 px)才整欄捲動 */
      .col.left {
        overflow-y: auto;
        scrollbar-width: thin;
      }
      .col.left > brm-run-control {
        flex: 0 8 auto;
        min-height: 138px;
      }
      /* 捲動區只直向捲動(面板內的長 id 與路徑換行,不撐出水平捲軸) */
      .left-scroll {
        flex: 1 1 520px;
        min-height: 220px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-width: thin;
      }
      .left-scroll > * {
        flex: 0 0 auto;
      }
      /* 情境面板:捲動區高度的 70%(300–440 px;捲動區不到 300 px 時與捲動區同高,但至少 260 px),不捲動時「載入」鈕就在捲動區的可見範圍內,
         選了情境時清單(至少 80 px)與詳細區(至少 120 px;面板矮於 300 px 時 64 / 96 px)都看得到;下面露出時間表面板的開頭;
         捲動區放得下全部面板時(高螢幕)情境面板吃掉剩餘高度。捲動區不到 260 px(1093×614 等)時面板仍是 260 px,「載入」鈕要捲動才看得到,
         但面板內容不溢出、不被時間表面板蓋住(情境面板是尺寸容器,高度不隨內容,下限由這裡保證) */
      .left-scroll > brm-scenario-panel {
        flex: 1 0 max(260px, min(100%, clamp(300px, 70%, 440px)));
      }
      /* 時間表面板取自然高度,項目清單超過 220 px 時在面板內捲動(確認快速鈕留在清單下方) */
      .left-scroll > brm-timeline-panel {
        --brm-timeline-list-max: 220px;
      }
      /* 中欄:航跡圖至少 180 px;下方面板區依內容高度,最多 36vh,放不下時自己捲動。
         中欄是尺寸容器:下方面板區的欄數依中欄寬度(@container center,見下方 .center .bottom) */
      .col.center {
        container: center / inline-size;
      }
      .col.center > .plot {
        flex: 1 1 0;
        min-height: 180px;
      }
      /* 右欄:事件串流至少 190 px(清單約 120 px:單行的事件 5 列,320 px 寬的欄內折成兩行的事件 3 列);BRM 標記與 VHF 取自然高度;
         學員操作與教官指令兩個紀錄各有基本高度;
         欄有餘裕時三個清單依 2:1:1 分掉剩餘高度,加起來超過欄高時整欄捲動。
         順序是「要操作的在前、只看的紀錄在後」:事件 → BRM 標記 → VHF → 學員操作 → 教官指令(Tab 順序相同) */
      .col.right {
        overflow-y: auto;
        scrollbar-width: thin;
      }
      .col.right > * {
        flex: 0 0 auto;
      }
      .col.right > brm-event-stream {
        flex: 2 0 190px;
      }
      .col.right > brm-operation-log {
        flex: 1 0 112px;
      }
      .col.right > brm-command-log {
        flex: 1 0 88px;
      }
      /* BRM 標記清單超過 110 px(約 5 筆)時在面板內捲動,匯出鈕留在清單下方 */
      .col.right > brm-marker-bar {
        --brm-marker-list-max: 110px;
      }
      header .warn-badge {
        color: var(--ob-warning-ink);
        border: 1px solid var(--ob-warning-ink);
        border-radius: 4px;
        padding: 1px 6px;
      }
      header .phase {
        font-weight: 600;
      }
      .voice-banner {
        grid-column: 1 / -1;
        font-size: 15px;
        padding: 4px 10px;
        border-radius: 6px;
        background: var(--ob-accent-soft);
        border: 1px solid var(--ob-accent);
      }
      .simple .brief-meta {
        font-size: 14px;
        color: var(--ob-text-secondary);
        /* 外層 .big 為了簡報文字用 pre-wrap;角色 / 附件兩行不需要(否則樣板的換行變成空白行) */
        white-space: normal;
        margin-top: 10px;
      }
      .center .bottom {
        flex: 0 1 auto;
        min-height: 0;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        /* 列高依面板內容(不平均分配),放不下時整列捲動,面板不會互相疊上 */
        grid-auto-rows: max-content;
        align-content: start;
        gap: 6px;
        max-height: 36vh;
        overflow: auto;
        scrollbar-width: thin;
      }
      /* 寬度 ≤ 1900 px:conning 條折成兩列(conning-bar.ts 同一門檻),需要較高的列;中欄下方的面板改兩欄
         (三欄時每個面板只有約 300 px,環境面板的浪列輸入框會被「套用 / 關閉」鈕蓋住) */
      @media (max-width: 1900px) {
        .full {
          grid-template-rows: minmax(220px, 30vh) minmax(0, 1fr);
        }
        .center .bottom {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 1500px) {
        .body {
          grid-template-columns: 280px minmax(0, 1fr) 320px;
        }
      }
      /* 1366×768 等寬度 ≤ 1440px 的筆電:中欄下方面板區可以高一點(航跡圖仍至少 180 px) */
      @media (max-width: 1440px) {
        .center .bottom {
          max-height: 42vh;
        }
      }
      /* 中欄窄於 720 px(1280、1093 寬的視窗):下方面板改一欄。兩欄時每格只有約 230–325 px,感測器真值 / 環境 / 本船面板的表格與輸入列
         (約 240–350 px)溢出面板、浪向輸入框被「套用」鈕蓋住(1366 寬時中欄約 740 px,兩欄各約 368 px 放得下) */
      @container center (max-width: 720px) {
        .center .bottom {
          grid-template-columns: minmax(0, 1fr);
        }
      }

      /* ---- 簡化教官模式 ---- */
      .simple {
        display: grid;
        grid-template-rows: minmax(0, 1fr);
        min-height: 0;
      }
      .simple .stage {
        display: grid;
        gap: 10px;
        min-height: 0;
        padding: 10px;
        background: var(--ob-bg-container);
        border: 1px solid var(--ob-border);
        border-radius: 8px;
      }
      .simple .stage.select {
        grid-template-columns: minmax(0, 1fr) minmax(280px, 420px);
      }
      .simple h2 {
        margin: 0;
        font-size: 22px;
        font-weight: 700;
      }
      .simple .big {
        font-size: 24px;
        line-height: 1.5;
        white-space: pre-wrap;
        overflow: auto;
        padding: 12px 16px;
        background: var(--ob-bg-surface);
        border: 1px solid var(--ob-border);
        border-radius: 8px;
        min-height: 0;
      }
      .simple .actions {
        display: flex;
        gap: 10px;
        flex-wrap: wrap;
      }
      .simple .actions button {
        font-size: 20px;
        font-weight: 600;
        min-height: 56px;
        padding: 8px 24px;
      }
      .simple .stage.briefing {
        grid-template-rows: auto minmax(0, 1fr) auto;
        /* 簡報文字左、參與者與休息時間確認右(規劃書第 5.5 節:練習啟動畫面要求確認) */
        grid-template-columns: minmax(0, 1fr) minmax(340px, 460px);
      }
      .simple .stage.briefing h2,
      .simple .stage.briefing .actions {
        grid-column: 1 / -1;
      }
      .simple .stage.briefing brm-session-info-panel {
        min-height: 0;
        overflow-y: auto;
      }
      .simple .rest-warning {
        color: var(--ob-warning-ink);
        font-weight: 600;
      }
      .simple .stage.running {
        grid-template-rows: auto minmax(0, 1fr) auto;
        grid-template-columns: minmax(0, 1fr) 380px;
      }
      /* 有語音 / 訊息橫幅時多一列(橫幅取自然高度;原本橫幅被排進 1fr 那一列、被壓到約 10 px,文字溢出到航跡圖上)。
         第三十九輪之二:橫幅只佔左欄(航跡圖那一欄)、在頂列下面,側欄由頂列下面跨橫幅與航跡圖兩列一直到下方一列上面 ——
         有沒有橫幅,側欄的外框都相同(原本橫幅那一列橫跨兩欄、把側欄也壓矮,1093×614 的 VHF PTT 不捲動時被蓋住);橫幅出現 / 消失只改變航跡圖的高度。
         橫幅在較窄的欄裡折成多行,文字完整顯示(不裁、不省略;最長的情境訊息在 1093×614 的高度與航跡圖剩下的高度見 docs/design/web-layout.md 第 2.3 節)。
         其他階段、完整教官站與重播檢視的 .voice-banner 不受影響(只限 .simple .stage.running.has-voice) */
      .simple .stage.running.has-voice {
        grid-template-rows: auto auto minmax(0, 1fr) auto;
      }
      .simple .stage.running.has-voice .voice-banner {
        grid-column: 1;
        grid-row: 2;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .simple .stage.running.has-voice brm-track-plot {
        grid-column: 1;
        grid-row: 3;
      }
      .simple .stage.running.has-voice .side {
        grid-column: 2;
        grid-row: 2 / 4;
      }
      .simple .stage.running.has-voice .actions {
        grid-row: 4;
      }
      /* 頂列(第三十九輪):固定一行、高度不隨狀態改變(docs/design/web-layout.md 第 2.3 節)。左邊數值區(模擬時間 … UKC)不換行、不被裁;
         右邊狀態徽章在同一行的高度內最多排兩小行,放不下的收成「+N」(lib/strip-badges.ts)。原本狀態項接在數值後面、flex-wrap 換行,
         1093×614 有任何狀態項(DejaVu Sans 連沒有狀態項時)就折成兩行 84 px、航跡圖矮 45 px、VHF PTT 要捲動。
         字級隨頂列寬度(容器查詢單位 cqi;頂列寬 = 視窗寬 − 34 px):頂列 ≥ 1332 px(視窗 1366 以上)數值 30 px、標籤 13 px、間距 22 px,與原本相同;
         頂列 1059 px(視窗 1093)數值 22 px、標籤 12 px、間距 12 px,中間線性。高度 = 數值字級 × 1.3(30 px 時 39 px,與原本一行相同),至少 34 px(徽章兩小行)。
         --strip-tight:數值區加上「永遠顯示」的徽章(擱淺、警報未確認)與「+N」仍放不下時(只在極端數值 + 較寬的字型)逐級收緊(instructor-app.ts measureStrip):
         第 1、2 級先把數值間距每級縮 5 px(最少 12 px);第 3 級起才把數值字級每級縮 2 px(最少 22 px),而且只在頂列 < 1332 px(視窗 1366 以下)——
         1366 寬以上的字級在任何狀態都與原本相同。1093 寬時字級與間距本來就在下限,收緊不再有作用(餘裕見 web-layout.md 第 2.3 節)。 */
      .simple .stage.running .strip {
        grid-column: 1 / -1;
        container: strip / inline-size;
        font-size: 16px;
      }
      .simple .strip .sline {
        display: flex;
        flex-wrap: nowrap;
        gap: 0;
        align-items: center;
        height: clamp(34px, calc((2.9304cqi - 9.03px) * 1.3), 39px);
      }
      .simple .strip .vals {
        flex: none;
        display: flex;
        flex-wrap: nowrap;
        white-space: nowrap;
        gap: 6px max(12px, calc(clamp(12px, 3.663cqi - 26.79px, 22px) - min(var(--strip-tight, 0), 2) * 5px));
        align-items: baseline;
      }
      .simple .strip .v {
        font-size: clamp(22px, 2.9304cqi - 9.03px, 30px);
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }
      @container strip (max-width: 1331.5px) {
        .simple .strip .v {
          font-size: max(22px, calc(clamp(22px, 2.9304cqi - 9.03px, 30px) - max(var(--strip-tight, 0) - 2, 0) * 2px));
        }
      }
      .simple .strip .l {
        color: var(--ob-text-secondary);
        font-size: clamp(12px, calc(0.3663cqi + 8.1209px), 13px);
        margin-right: 4px;
      }
      /* 徽章區:吃數值區右邊剩下的寬度;內容絕對定位,不影響頂列高度(類別名不用 .row / .list / .badges:共用樣式裡有同名的規則) */
      .simple .strip .sbadges {
        flex: 1 1 0;
        min-width: 0;
        align-self: stretch;
        position: relative;
        margin-left: 10px;
      }
      .simple .strip .sbadges .sblist {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: row;
        flex-wrap: wrap;
        justify-content: flex-end;
        align-content: center;
        gap: 2px 4px;
        overflow: hidden;
      }
      /* 連固定的徽章都放不下時各小行靠上排:前兩小行看得到,第三小行起在下面被裁(放什麼在前兩小行由 fitStripBadges 決定;審查 REV39-1) */
      .simple .strip .sbadges .sblist.overflow {
        align-content: flex-start;
      }
      .simple .strip .sbadge {
        font-size: 13px;
        font-weight: 700;
        line-height: 14px;
        padding: 0 5px;
        border: 1px solid currentColor;
        border-radius: 4px;
        white-space: nowrap;
        background: var(--ob-bg-surface);
      }
      .simple .strip .sbadge.alarm {
        background: var(--ob-alarm);
        color: var(--ob-alarm-text);
        border-color: var(--ob-alarm);
      }
      .simple .strip .sbadge.more {
        cursor: help;
      }
      /* 側欄是直向 flex:各面板取自然高度(不被擠壓;VHF 原本落在固定的格列裡被壓到約 88 px、頻道鈕與 PTT 被 overflow: hidden 裁掉),
         學員操作紀錄吃剩餘高度(至少 90 px);放不下時側欄整欄捲動。順序:BRM 標記 → VHF(PTT 不必捲動就點得到)→ 拖船 / 操舵 / 錄影
         → 警報監看 → 時間表 → 學員操作(第二十九輪 L3) */
      .simple .stage.running .side {
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-height: 0;
        overflow-y: auto;
      }
      .simple .stage.running .side > * {
        flex: 0 0 auto;
      }
      .simple .stage.running .side > brm-operation-log {
        flex: 1 0 90px;
      }
      .simple .stage.running .actions {
        grid-column: 1 / -1;
      }
      .simple .ctl-stack {
        display: grid;
        gap: 10px;
        grid-auto-rows: max-content;
      }
      .simple .stage.ended {
        grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr) auto;
      }
      .simple .stage.ended h2,
      .simple .stage.ended .actions {
        grid-column: 1 / -1;
      }
      .simple .stage.ended .panel {
        min-height: 0;
        overflow: auto;
      }
      /* 講評摘要、講評引導問題、同儕評估提示取自然高度、在正常文件流裡上下排,放不下時整個面板捲動(第四十三輪 D)。
         根因:共用的 tileStyles 給每個元件 :host { min-height: 0 },在這個直向 flex 面板裡元件可以被壓到比內容矮(flex-shrink 1),
         內容溢出外框、和下一段疊在一起(1280×720 時摘要元件只有 106 px 高、內容約 1,300 px)。
         不採「摘要區給上限高度 + 內部捲動」:兩層捲動在觸控螢幕上難用,摘要的各表也會被切成小窗 */
      .simple .stage.ended .panel > * {
        flex: 0 0 auto;
      }
      .simple .sum-note {
        font-size: 13px;
        color: var(--ob-text-secondary);
      }
      /* 主機起動空氣(第三十八輪):執行中下方說明的第二行(說明本來只有一行,按鈕 56 px 高,兩行放得下,說明的寬度與這一列的高度不變)。
         不放頂列:頂列在 1093×614 多折一行(39 → 84 px)、航跡圖矮 45 px、VHF PTT 要捲動才點得到;
         不放側欄:VHF 之下在 1280×720 已在側欄的可見範圍外 */
      .simple .actions .start-air {
        display: block;
        margin-top: 2px;
        font-size: 14px;
        color: var(--ob-text);
        font-variant-numeric: tabular-nums;
      }
      .simple .list .text {
        font-size: 15px;
      }
    `,
  ];

  @state() private pageMode: PageMode = 'full';
  /** 完整教官模式的檢視:即時版面、重播檢視、情境編輯(規劃書第 9.1 節「依範本組出新練習」;三者常駐,以 hidden 切換) */
  @state() private view: 'live' | 'replay' | 'editor' = 'live';
  @state() private sourceMode: SourceMode = 'live';
  @state() private status: ConnectionStatus = 'disconnected';
  @state() private statusDetail = '';
  @state() private shipState: OwnShipState = defaultState('FSB1');
  @state() private issues: string[] = [];
  @state() private theme: Theme = readTheme();
  @state() private stale = false;
  @state() private hasReceived = false;
  @state() private demoShip: ShipId = 'FSB1';
  /** 練習世代:重設、載入情境、覆寫、切換來源時遞增(拖船面板據此清除未回報的方向/出力草稿) */
  @state() private exerciseEpoch = 0;
  @state() private wsUrl = DEFAULT_WS_URL;
  @state() private scenarios: ScenarioSummary[] = [];
  @state() private activeScenario: ScenarioSummary | null = null;
  @state() private opEvents: readonly OperationEvent[] = [];
  @state() private commandLog: CommandLogEntry[] = [];
  @state() private markers: readonly BrmMarker[] = [];
  @state() private snapshots: SnapshotEntry[] = [];
  @state() private timeScale = 1;
  @state() private simplePhase: SimplePhase = 'select';
  /** 簡化教官模式選擇階段的分頁:情境清單或靠離泊預演組題(規劃書第 9.1 節) */
  @state() private simpleSelectTab: 'list' | 'rehearsal' = 'list';
  /** 目前載入的靠離泊預演組題結果(以 loadScenario args.scenario 送核心;簡報頁可下載 YAML);載入檔案情境時為 null */
  @state() private rehearsal: BerthingRehearsalResult | null = null;
  /** 最近一次情境載入被核心拒絕的原因(scenarioLoadRejected 事件或 Python ack ok=false;下一次載入嘗試時清除),情境面板/靠離泊預演面板顯示 */
  @state() private scenarioRejection: ScenarioLoadRejection | null = null;
  /** 已送 loadScenario、尚未收到核心結果(拒絕事件、ack、或帶新情境 id 的狀態幀):載入鈕顯示載入中 */
  @state() private loadPending = false;
  @state() private debriefSummary: DebriefSummary | null = null;
  @state() private confirmEnd = false;
  @state() private events: readonly SimEvent[] = [];
  /** 處於 CPA 警報中的目標(CpaAlarmTracker 的快照;不由可能被截斷的事件流重算) */
  @state() private alarmTargets: ReadonlySet<string> = new Set();
  @state() private coreSummary: AssessmentSummary | null = null;
  @state() private lastVoice: string = '';
  @state() private voicePlaying = false;
  /** 最近送出的參與者與休息時間確認(sessionInfo 指令 args;寫入教官站紀錄;規劃書第 5.5 節) */
  @state() private sessionInfo: SessionInfo | null = null;
  /** 畫面錄影(lib/screen-recording.ts;docs/design/screen-recording.md):狀態、本工作階段的錄影摘要(寫進教官站紀錄 recordings)、設定;
   *  上傳端網址由 ?media= 或狀態 WebSocket 主機推得(http://<主機>:8768) */
  @state() private recStatus: RecordingStatus = idleRecordingStatus();
  @state() private recSummaries: RecordingSummary[] = [];
  @state() private recSettings: RecordingSettings = defaultRecordingSettings();
  @state() private mediaUrl = mediaBaseUrl(DEFAULT_WS_URL);
  @state() private recSupported = false;
  /** 內建 VHF 角色扮演頻道(docs/design/vhf-roleplay.md):轉送網址(?vhf=;未給時同核心主機埠 8767;?vhf=0、重播檢視與示範模式不顯示)與站名(?station=,預設 instructor) */
  @state() private vhfUrl: string | null = null;
  @state() private vhfStation = 'instructor';
  /**
   * 船上筆電 simosa-web 的位址(頁首的 <brm-release-status> 由此跨來源取船上的發行版狀態;lib/release-status.ts 的 shipWebBaseUrl):
   * ?shipWeb= 明確指定,否則由 ?ws= 的主機推得 http://<主機>:8080;頁面與核心在同一台電腦(ws 的主機是本機迴路位址)、
   * 頁面不是本機迴路位址提供的、或重播檢視時 null(不取)
   */
  @state() private shipWebUrl: string | null = null;

  @query('brm-replay-view') private replayView?: ReplayView;

  private source: SimSource | null = null;
  private readonly eventStore = new EventStore(2000);
  private readonly alarms = new CpaAlarmTracker();
  /** 已送出 restore 指令、尚未收到倒帶後第一筆狀態時:要求回到的核心 tick(倒帶點;undefined 表示無待處理倒帶) */
  private pendingRewindTick: number | undefined;
  private readonly voice = new VoiceScriptPlayer();
  private assessmentTimer: ReturnType<typeof setTimeout> | null = null;
  private voiceUnsub: (() => void) | null = null;
  private unsubscribe: Array<() => void> = [];
  private readonly history = new TrackHistory(1, 7200);
  private readonly opLog = new OperationLogDeriver();
  /** 「規劃時間結束」紀錄(opLog planningTime,以 seq 為鍵)所屬的情境 id:新練習清操作紀錄時只保留本練習情境的這類紀錄 */
  private readonly planningScenario = new Map<number, string>();
  private readonly debrief = new DebriefAccumulator();
  private readonly markerStore = new BrmMarkerStore();
  private readonly sampler = new StateSampler(1);
  private recorder: ScreenRecordingController | null = null;
  private recorderUnsub: (() => void) | null = null;
  /** 練習開始時刻(本機時鐘 ISO;新練習後第一筆抽樣時記下):紀錄的 startedUtc,講評報告以它識別同一練習(不隨匯出時間改變) */
  private exerciseStartedUtc: string | null = null;
  private lastStateAt = 0;
  private staleTimer: ReturnType<typeof setInterval> | null = null;
  private commandSeq = 0;
  private confirmEndTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * 載入嘗試前的教官站狀態(被拒時還原:情境、組題結果、簡化模式階段)與目標情境 id(狀態幀帶到即視為成功)。
   * tickAtSend / early:送出載入指令時的核心 tick,以及等待期間收到的事件 — 核心同一個 tick 的事件框先於狀態幀送出,新情境第一個廣播 tick
   * 的事件(例:開始即繫妥的 E14,四個碰墊在 tick 2 的第一次接觸)會比「帶新情境 id 的第一筆狀態幀」早到;載入成功清空事件流後要放回去(finishLoad)。
   */
  private pendingLoad: { targetId: string; previous: ScenarioSummary | null; previousRehearsal: BerthingRehearsalResult | null; previousPhase: SimplePhase; tickAtSend: number; sameId: boolean; early: SimEvent[] } | null = null;
  /**
   * 同一個情境 id 重載、送出時的 tick 不超過 RESET_TICK_MAX 而以第一筆同 id 的狀態判定成功之後(那一筆多半還是原練習的,第三十六輪 R1-2):
   * 載入鈕恢復,但本地練習資料(航跡、事件流、操作紀錄、講評累計、抽樣、開始時刻)先不清、自動錄影先不開始 —— 等核心真正換好時的那一次倒退
   * (新的 tick 不超過門檻;absorbLoadSwitch)才清,並放回該狀態之前已到的新練習事件,不記成倒帶。核心在那之前拒絕(onScenarioLoadRejected)
   * 時原練習的資料原封不動,情境、組題結果與簡化模式階段照樣還原(審查後修正 R1-3-small-tick-reject:原本判定成功時就清,被拒後已無從還原)。
   * LOAD_ABSORB_MS 到期仍沒有倒退(timer;審查後修正 R1-absorb-window-lag:原本以 tick 計的窗口在頁面或連線落後時先過期),或等待期間按「開始練習」、
   * 本站重設、再送一次載入、出現門檻以外的倒退(別的站還原快照):新練習從判定那一筆算起 —— 清本地練習資料,再依到達順序放回等待期間收到的
   * 狀態與事件(window,上限 ABSORB_WINDOW_MAX 筆;startedUtc 為判定時刻,當練習開始時刻)。
   */
  private loadAbsorb: {
    targetId: string;
    previous: ScenarioSummary | null;
    previousRehearsal: BerthingRehearsalResult | null;
    previousPhase: SimplePhase;
    timer: ReturnType<typeof setTimeout>;
    startedUtc: string;
    window: ({ state: OwnShipState } | { event: SimEvent })[];
  } | null = null;
  /** 上一筆狀態之後到達的事件(依到達順序;每收到一筆狀態清空):重設型倒退時,其中 tick 不晚於倒退後第一筆狀態者屬於新分支 */
  private eventsSinceState: SimEvent[] = [];
  /**
   * 簡化模式「結束練習」之後,核心已經不是那一場(看到 tick 倒退,或收到 tick 比目前狀態小的事件:別的站重設、核心重啟、別的站載入情境):
   * 之後的事件、評估框不再加進已結束的那一場,直到教官開始下一場(第三十六輪 R2-3;比照抽樣的 WR1)
   */
  private endedBranchClosed = false;
  /**
   * 簡化模式「結束練習」之後,核心已處理結束指令(收到 exerciseEnded;Python 參考伺服器以 ack 回 endExercise;核心在按下之前已自行結束,
   * 例如 hardFail):之後到的事件一律不加進已結束的那一場 —— 結束前已發生、還在路上的事件照收,駕駛台在結束後的操作
   * (轉向模式、警報確認等)所引發的事件與由它推導的操作紀錄不收(審查後修正 R2-3-same-branch-events-after-end)。
   * 核心定稿的評估框仍收到 endedBranchClosed 為止(結束指令之後才送)。
   */
  private endedEventsClosed = false;
  /** 簡化模式結束頁的模擬時間(必要事件倒數用):結束後同一場的最後一筆狀態的 t;核心換了練習之後不再更新 */
  @state() private endedSimTime: number | null = null;
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * 簡化模式執行中頂列的狀態徽章(第三十九輪;lib/strip-badges.ts):徽章區可用的寬度(px;0 = 還沒量到,不收任何徽章)、
   * 數值區收緊的級數(0–6;只在數值區加上「永遠顯示」的徽章與「+N」放不下時):第 1–2 級各把數值項的間距縮 5 px(不小於 12 px),
   * 第 3 級起每級數值字級小 2 px(不小於 22 px;只在頂列寬 < 1332 px、即視窗寬 < 1366 px 時,1366 寬以上字級不變)。由 measureStrip 依 ResizeObserver 量到的寬度設定
   */
  @state() private stripAvail = 0;
  @state() private stripTight = 0;
  private stripObserver: ResizeObserver | null = null;
  private stripObserved: { strip: HTMLElement; vals: HTMLElement } | null = null;
  /** 這個頂列寬度下看過的數值區最大寬:徽章區只跟著數值變寬而變窄,數值變短時不馬上放寬(「+N」不隨舵角、ROT 的位數跳動) */
  private stripValsReserve = 0;
  private stripReserveKey = '';
  /** 本次渲染的徽章簽名與「永遠顯示的徽章 + +N」最小寬度(measureStrip 用;不是 @state) */
  private stripBadgeKey = '';
  private stripMeasuredKey = '';
  private stripNeed = 0;
  /** 連固定的徽章都放不下(收緊到底仍不夠;.sblist.overflow 各小行靠上排,第三小行起看不到 —— fitStripBadges 依 flex-wrap 的實際排法讓固定的徽章留在前兩小行,「+N」排不進時不畫、改列在 title) */
  private stripOverflow = false;
  private stripFont = '';
  private stripCanvas: OffscreenCanvasRenderingContext2D | null | undefined;
  private readonly stripWidthCache = new Map<string, number>();
  /** 故障 id → 中文名稱(src/Contracts/fault-catalogue.json;教官站的故障面板同一份) */
  private readonly faultLabels = new Map(faultCatalogue().faults.map((f) => [f.name, f.label] as const));

  override connectedCallback(): void {
    super.connectedCallback();
    const params = new URLSearchParams(location.search);
    this.pageMode = readMode(params.get('mode'));
    this.view = this.pageMode === 'replay' ? 'replay' : 'live';
    const ws = params.get('ws');
    if (ws) this.wsUrl = ws;
    this.mediaUrl = mediaBaseUrl(this.wsUrl, params.get('media'));
    this.recSettings = loadRecordingSettings();
    this.recSupported = recordingDepsProvider.create() !== null;
    const theme = params.get('theme');
    if (isTheme(theme)) this.theme = theme;
    const ship = params.get('ship');
    if (isShipId(ship)) this.demoShip = ship;
    this.sourceMode = params.get('demo') === '1' ? 'demo' : 'live';
    const vhf = params.get('vhf');
    this.vhfUrl = vhf === '0' || vhf === 'off' || this.pageMode === 'replay' ? null : vhf || defaultVhfUrl(this.wsUrl);
    this.vhfStation = params.get('station') || 'instructor';
    this.shipWebUrl = this.pageMode === 'replay' ? null : shipWebBaseUrl(location, this.wsUrl, params.get(SHIP_WEB_PARAM));
    applyTheme(this.theme, false);
    this.scenarios = loadScenarioList();
    const preselect = params.get('scenario');
    if (preselect) this.activeScenario = this.scenarios.find((s) => s.id === preselect) ?? null;
    if (this.pageMode !== 'replay') this.startSource();
    this.staleTimer = setInterval(() => {
      const isStale = this.status === 'connected' && this.hasReceived && performance.now() - this.lastStateAt > STALE_MS;
      if (isStale !== this.stale) this.stale = isStale;
    }, 500);
    this.addEventListener(COMMAND_EVENT, this.onCommand as EventListener);
    this.addEventListener('sim-reset', this.onReset);
    this.addEventListener('scenario-load', this.onScenarioLoad as EventListener);
    this.addEventListener('planning-time-ended', this.onPlanningTimeEnded as EventListener);
    this.addEventListener('rehearsal-compose', this.onRehearsalCompose as EventListener);
    this.addEventListener('scenario-editor-load', this.onScenarioEditorLoad as EventListener);
    this.addEventListener('snapshot-taken', this.onSnapshotTaken as EventListener);
    this.addEventListener('time-scale-changed', this.onTimeScale as EventListener);
    this.addEventListener('brm-mark', this.onBrmMark as EventListener);
    this.addEventListener('brm-mark-remove', this.onBrmRemove as EventListener);
    this.addEventListener('brm-export', this.onBrmExport as EventListener);
    this.addEventListener('event-seek', this.onEventSeek as EventListener);
    this.addEventListener('voice-play', this.onVoicePlay as EventListener);
    this.addEventListener('exercise-ended', this.onExerciseEnded);
    this.addEventListener('session-info-submitted', this.onSessionInfo as EventListener);
    this.addEventListener('session-info-cleared', this.onSessionInfoCleared);
    this.addEventListener('recording-start', this.onRecordingStart);
    this.addEventListener('recording-stop', this.onRecordingStop);
    this.addEventListener('recording-settings-changed', this.onRecordingSettings as EventListener);
    this.voiceUnsub = this.voice.onPlaying((p) => (this.voicePlaying = p));
    window.addEventListener('keydown', this.onKeyDown);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopSource();
    if (this.staleTimer) clearInterval(this.staleTimer);
    if (this.confirmEndTimer) clearTimeout(this.confirmEndTimer);
    if (this.loadTimer) clearTimeout(this.loadTimer);
    if (this.loadAbsorb) clearTimeout(this.loadAbsorb.timer);
    this.stripObserver?.disconnect();
    this.stripObserver = null;
    this.stripObserved = null;
    this.removeEventListener(COMMAND_EVENT, this.onCommand as EventListener);
    this.removeEventListener('sim-reset', this.onReset);
    this.removeEventListener('scenario-load', this.onScenarioLoad as EventListener);
    this.removeEventListener('planning-time-ended', this.onPlanningTimeEnded as EventListener);
    this.removeEventListener('rehearsal-compose', this.onRehearsalCompose as EventListener);
    this.removeEventListener('scenario-editor-load', this.onScenarioEditorLoad as EventListener);
    this.removeEventListener('snapshot-taken', this.onSnapshotTaken as EventListener);
    this.removeEventListener('time-scale-changed', this.onTimeScale as EventListener);
    this.removeEventListener('brm-mark', this.onBrmMark as EventListener);
    this.removeEventListener('brm-mark-remove', this.onBrmRemove as EventListener);
    this.removeEventListener('brm-export', this.onBrmExport as EventListener);
    this.removeEventListener('event-seek', this.onEventSeek as EventListener);
    this.removeEventListener('voice-play', this.onVoicePlay as EventListener);
    this.removeEventListener('exercise-ended', this.onExerciseEnded);
    this.removeEventListener('session-info-submitted', this.onSessionInfo as EventListener);
    this.removeEventListener('session-info-cleared', this.onSessionInfoCleared);
    this.removeEventListener('recording-start', this.onRecordingStart);
    this.removeEventListener('recording-stop', this.onRecordingStop);
    this.removeEventListener('recording-settings-changed', this.onRecordingSettings as EventListener);
    this.recorderUnsub?.();
    this.recorder?.dispose();
    if (this.assessmentTimer) clearTimeout(this.assessmentTimer);
    this.voiceUnsub?.();
    this.voice.stop();
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private get config(): ShipDisplayConfig {
    return getShipConfig(this.shipState.shipId);
  }

  // ------------------------------------------------------------ 資料來源
  /** 示範模式選項(demo/demo-scenario.ts:座標系與航跡圖疊圖相同、情境拖船/泊位/纜繩初始帶纜)。 */
  private demoOptionsFor(s: ScenarioSummary | null): DemoOptions {
    return demoOptionsFromScenario(s, this.demoShip);
  }

  private startSource(scenario: ScenarioSummary | null = null): void {
    this.stopSource();
    this.exerciseEpoch += 1;
    this.history.clear();
    this.hasReceived = false;
    const source: SimSource = this.sourceMode === 'demo' ? new DemoSource(this.demoOptionsFor(scenario)) : new WsClient({ url: this.wsUrl });
    this.source = source;
    this.unsubscribe.push(
      source.onState(({ state, issues }) => this.onState(state, issues)),
      source.onStatus((status, detail) => {
        this.status = status;
        this.statusDetail = detail ?? '';
      }),
    );
    if (source.onMessage) this.unsubscribe.push(source.onMessage((msg) => this.onMessage(msg)));
    source.start();
  }

  private stopSource(): void {
    for (const u of this.unsubscribe) u();
    this.unsubscribe = [];
    this.source?.stop();
    this.source = null;
  }

  private setSourceMode(mode: SourceMode): void {
    if (mode === this.sourceMode) return;
    this.sourceMode = mode;
    this.startSource(this.activeScenario);
  }

  private setDemoShip(ship: ShipId): void {
    this.demoShip = ship;
    if (this.sourceMode === 'demo') this.startSource(null);
  }

  private onState(state: OwnShipState, issues: string[]): void {
    this.lastStateAt = performance.now();
    const wentBack = this.hasReceived && state.tick < this.shipState.tick;
    if (wentBack) {
      // 同 id 重載以第一筆同 id 狀態判定成功之後,核心真正換好的那一次倒退併入載入(不記倒帶);其他的倒退照倒帶 / 重設處理
      if (this.loadAbsorb && state.tick <= RESET_TICK_MAX) this.absorbLoadSwitch(state);
      else {
        // 等待期間出現門檻以外的倒退(別的站還原快照等):這次載入先從判定那一筆算起生效,再照倒帶處理
        this.commitAbsorb();
        this.rewindEvents(state);
      }
    }
    this.hasReceived = true;
    this.shipState = state;
    this.issues = issues;
    this.eventsSinceState = [];
    const pending = this.pendingLoad;
    if (pending && this.loadSucceededBy(pending, state)) {
      // 核心已換成要求的情境:載入成功。同 id 而且不是以 tick 倒退判定的(送出時的 tick 很小),那一筆多半還是原練習的:
      // 載入鈕恢復,本地練習資料等核心真正換好再清(loadAbsorb)
      if (pending.sameId && state.tick >= pending.tickAtSend) this.beginAbsorb(pending);
      else this.finishLoad(true, state.tick);
    }
    if (this.endedFrozen && !this.endedBranchClosed) this.endedSimTime = state.t;
    this.bufferAbsorb({ state });
    this.logState(state);
  }

  /** 狀態進航跡;正在記錄練習時推導操作、講評累計與抽樣(onState 與同 id 重載等待期間的放回共用) */
  private logState(state: OwnShipState): void {
    this.history.push(state.pos.x, state.pos.y, state.t);
    if (this.isLoggingExercise()) {
      const added = this.opLog.push(state);
      if (added.length > 0) this.opEvents = [...this.opLog.all()];
      this.debrief.push(state);
      if (this.sampler.push(state) && this.exerciseStartedUtc === null) this.exerciseStartedUtc = new Date().toISOString();
    } else {
      this.opLog.restart();
    }
  }

  /**
   * 載入是否已生效(第三十六輪 R1):狀態帶目標情境 id。目標 id 與送出時核心的情境 id 不同時照舊,帶到即成功;相同時(重載同一個情境)
   * 核心換好之前送出的原練習狀態也帶這個 id,所以另外要 tick 比送出時小(核心 Initialize 令 tick 歸零)—— 送出時的 tick 不超過 RESET_TICK_MAX
   * 時新練習的 tick 不會比它小,原練習的開頭與新練習的開頭實質相同,照舊帶到即成功(之後的倒退由 loadAbsorb 併入)。
   */
  private loadSucceededBy(pending: NonNullable<InstructorApp['pendingLoad']>, state: OwnShipState): boolean {
    if (state.scenario?.id !== pending.targetId) return false;
    return !pending.sameId || state.tick < pending.tickAtSend || pending.tickAtSend <= RESET_TICK_MAX;
  }

  /**
   * 同 id 重載、送出時的 tick 不超過 RESET_TICK_MAX,第一筆同 id 的狀態(tick 不比送出時小)到了:結束載入中狀態(載入鈕恢復、逾時計時器解除),
   * 本地練習資料先不清(那一筆多半還是原練習的;核心還可能拒絕),等 absorbLoadSwitch / 到期 / 使用者操作時由 commitAbsorb 清。
   */
  private beginAbsorb(pending: NonNullable<InstructorApp['pendingLoad']>): void {
    this.endPending();
    const timer = setTimeout(() => this.commitAbsorb(), LOAD_ABSORB_MS);
    this.loadAbsorb = {
      targetId: pending.targetId,
      previous: pending.previous,
      previousRehearsal: pending.previousRehearsal,
      previousPhase: pending.previousPhase,
      timer,
      startedUtc: new Date().toISOString(),
      window: [],
    };
  }

  /** 同 id 重載的等待期間,依到達順序記下收到的狀態(含判定那一筆)與事件,供 commitAbsorb 放回 */
  private bufferAbsorb(item: { state: OwnShipState } | { event: SimEvent }): void {
    if (this.loadAbsorb && this.loadAbsorb.window.length < ABSORB_WINDOW_MAX) this.loadAbsorb.window.push(item);
  }

  /**
   * 同 id 重載的等待期間,核心真正換好情境(tick 倒退到 RESET_TICK_MAX 以內):這之前收到的是原練習的狀態,新練習從這一筆開始 ——
   * 這時才清本地練習資料(不記倒帶、操作紀錄不會有「時間倒退」),放回上一筆狀態之後才到、tick 不晚於這一筆的事件(新練習的)。
   */
  private absorbLoadSwitch(state: OwnShipState): void {
    this.commitAbsorb(this.eventsSinceState.filter((ev) => ev.tick <= state.tick));
  }

  /**
   * 同 id 重載的等待結束、當成已生效:開始新練習(清本地練習資料、依設定自動錄影);沒有在等待時不做事。
   * fresh:核心換好時的倒退(absorbLoadSwitch)—— 新練習從那一筆開始,放回 fresh(等待期間收到的是原練習的,丟掉)。
   * 不給:到期或使用者操作 —— 新練習從判定那一筆算起,依到達順序放回等待期間的狀態與事件(事件只進事件流與轉向模式操作,
   * 不重播語音、不再要求評估或停止錄影;那些在收到時已做過),練習開始時刻取判定時刻。
   */
  private commitAbsorb(fresh?: readonly SimEvent[]): void {
    const absorb = this.loadAbsorb;
    if (!absorb) return;
    clearTimeout(absorb.timer);
    this.loadAbsorb = null;
    this.startLoadedExercise(fresh ?? [], fresh ? undefined : absorb);
  }

  /** 簡化模式「結束練習」之後(事件流凍結在結束當下;直到開始下一場) */
  private get endedFrozen(): boolean {
    return this.pageMode === 'simple' && this.simplePhase === 'ended';
  }

  /** 是否正在記錄練習(推導操作、講評累計、狀態抽樣):完整模式一直記;簡化模式只在「開始練習」到「結束練習」之間。 */
  private isLoggingExercise(): boolean {
    return this.pageMode !== 'simple' || this.simplePhase === 'running';
  }

  private onMessage(msg: Record<string, unknown>): void {
    const ev = eventFromFrame(msg);
    if (ev) {
      this.onSimEvent(ev);
      return;
    }
    const summary = assessmentFromFrame(msg);
    if (summary) {
      // 簡化模式結束後核心已換成別的練習:新練習的評估不蓋掉已結束那一場的(結束頁與講評報告交接用)
      if (this.endedFrozen && this.endedBranchClosed) return;
      this.coreSummary = summary;
      if (this.assessmentTimer) {
        clearTimeout(this.assessmentTimer);
        this.assessmentTimer = null;
      }
      return;
    }
    if (msg['type'] !== 'ack') return;
    const cmdType = msg['command'];
    const entry = this.commandLog.find((e) => !e.ack && e.command.type === cmdType);
    if (!entry) return;
    const ack: NonNullable<CommandLogEntry['ack']> = { ok: msg['ok'] === true };
    if (typeof msg['detail'] === 'string' && msg['detail']) ack.detail = msg['detail'];
    if (typeof msg['tick'] === 'number') ack.tick = msg['tick'];
    entry.ack = ack;
    this.commandLog = [...this.commandLog];
    // Python 參考伺服器不認得 endExercise(ack ok=false;不發 exerciseEnded):已處理結束指令,之後的事件不收(R2-3)
    if (entry.command.type === 'endExercise' && this.endedFrozen) this.endedEventsClosed = true;
    // Python 參考伺服器:loadScenario 以 ack ok=false + detail 回報載入失敗(狀態不變);C# 核心改以 scenarioLoadRejected 事件
    if (entry.command.type === 'loadScenario') {
      if (ack.ok) this.finishLoad(true);
      else this.onScenarioLoadRejected({ scenarioId: this.pendingLoad?.targetId ?? '', origin: 'ack', message: ack.detail ?? '核心拒絕載入情境', issues: [], t: this.shipState.t });
    }
  }

  /**
   * 即時模式倒帶(restore;D31):狀態 tick 倒退時比照 record-replay.pushState 丟棄 t > 倒帶點的舊分支事件,
   * 倒帶點取 restore 指令要求的 tick(核心倒帶後第一筆廣播晚 BroadcastDivider 個 tick),無則取該狀態的 t;
   * 記錄中時狀態抽樣也截掉倒帶點之後的樣本(StateSampler.rewind);並重算 CPA 警報集合(C# Restore 由快照還原交通狀態、不重發 cpaAlarm/cpaClear)。
   * 重設型(第三十六輪 R2:不是本站還原快照、倒退後的 tick 不超過 RESET_TICK_MAX —— 別的站按重設、別的站載入情境、核心重啟後頁面在核心啟動
   * 1 s 內就重連;較晚才重連時第一筆的 tick 已超過門檻,走下面的一般倒帶,舊分支較早的事件留著):比照核心紀錄的重播
   * (record-replay.ts 的 JsonLinesReplayBuilder),舊分支的事件全部清掉、放回上一筆狀態之後才到而且 tick 不晚於這一筆的事件(新分支在這一筆
   * 之前送出的,例如開始即繫妥的 E14 在 tick 2 的碰墊接觸;核心同一個 tick 先送事件框再送狀態幀),抽樣照舊記一筆倒帶;核心 summary 屬於已經
   * 不存在的那一段練習,清掉(與本站自己重設相同)。操作紀錄、講評累計、開始時刻、錄影不清(別的站誤按重設不可以把本站還沒匯出的紀錄整份清掉;
   * 「別的站重設 = 一次倒帶」與核心紀錄的重播一致)。
   * 簡化模式「結束練習」之後不動事件流(R2-3)。
   */
  private rewindEvents(state: OwnShipState): void {
    const want = this.pendingRewindTick;
    this.pendingRewindTick = undefined;
    // 倒帶(含核心端重設造成的 tick 倒退):拖船面板草稿以還原後的 state 為準
    this.exerciseEpoch += 1;
    if (this.endedFrozen) {
      this.endedBranchClosed = true;
      return;
    }
    const dt = state.tick > 0 ? state.t / state.tick : 0.02;
    const rewindTick = want !== undefined && want <= state.tick ? want : undefined;
    const tMax = rewindTick !== undefined ? rewindTick * dt : state.t;
    let droppedEvents: number;
    if (want === undefined && state.tick <= RESET_TICK_MAX) {
      const fresh = this.eventsSinceState.filter((ev) => ev.tick <= state.tick);
      // fresh 在到達時已進過事件流,dropAfter 也數到了:扣掉才是舊分支的筆數
      droppedEvents = Math.max(0, restartBranchEvents(this.eventStore, fresh) - fresh.length);
      this.events = [...this.eventStore.all()];
      this.coreSummary = null;
    } else {
      droppedEvents = this.eventStore.dropAfter(tMax);
      if (droppedEvents > 0) this.events = [...this.eventStore.all()];
    }
    // 狀態抽樣同樣截掉倒帶點之後的舊分支(第三十輪 W1;倒帶點記入紀錄 rewinds)。只在記錄中截:簡化模式「結束練習」後
    // 核心重啟/他站重設造成的 tick 倒退不動已結束練習的抽樣(與修正前相同;審查 WR1)。簡化模式重新開始記錄一定經
    // 「開始練習」→ restartExercise → sampler.clear(),不會留下 t 不單調的抽樣。
    if (this.isLoggingExercise()) this.sampler.rewind(tMax, rewindTick ?? state.tick, droppedEvents);
    this.alarms.rebuild(this.eventStore.all());
    this.alarmTargets = this.alarms.snapshot();
  }

  /** 核心事件:存入事件流;語音事件在簡化教官模式自動播放;練習結束時請求 summary;
   *  steeringModeChanged 記入學員操作紀錄(與 state.steering 的推導去重);commandRejected 標記對應教官指令為核心拒絕。 */
  private onSimEvent(ev: SimEvent): void {
    if (ev.kind === 'scenarioLoadRejected') {
      // 帶外事件(seq −1、不在核心紀錄中):只處理拒絕、不進教官站事件流與紀錄
      this.onScenarioLoadRejected(scenarioLoadRejection(ev)!);
      return;
    }
    if (this.endedFrozen) {
      // 簡化模式結束後(R2-3):核心處理結束指令之前已發生、還在路上的事件與結束指令引發的 exerciseEnded 照收;之後的一律不收
      //(endedEventsClosed:駕駛台在結束後的操作)。tick 比目前狀態小的是新分支(別的站重設、核心重啟、別的站載入),也不收
      if (!this.endedBranchClosed && this.hasReceived && ev.tick < this.shipState.tick) this.endedBranchClosed = true;
      if (this.endedBranchClosed || this.endedEventsClosed) return;
      if (ev.kind === 'exerciseEnded') this.endedEventsClosed = true;
    }
    // 等待載入結果期間收到的事件先記下(上限 200 筆):屬於新情境者在載入成功、清空事件流後放回(finishLoad)
    if (this.pendingLoad && this.pendingLoad.early.length < 200) this.pendingLoad.early.push(ev);
    if (this.eventsSinceState.length < EVENTS_SINCE_STATE_MAX) this.eventsSinceState.push(ev);
    this.bufferAbsorb({ event: ev });
    this.pushEvent(ev);
    if (ev.kind === 'steeringModeChanged') this.recordSteeringEvent(ev);
    else if (ev.kind === 'commandRejected') this.markRejected(ev);
    const v = voiceScriptData(ev);
    if (v) {
      this.lastVoice = voiceLine(v);
      if (this.pageMode === 'simple') void this.playVoice(ev, true);
    } else if (ev.kind === 'message' && (ev.visible || this.pageMode === 'simple')) {
      this.lastVoice = eventLabel(ev);
    }
    if (ev.kind === 'exerciseEnded') {
      this.requestAssessment();
      if (this.recSettings.autoStart) void this.stopRecording('exerciseEnded');
    }
  }

  /** 事件進事件流(EventStore:同一個碰墊的反覆接觸合併成一列,lib/event-merge.ts)與 CPA 警報集合。 */
  private pushEvent(ev: SimEvent): void {
    this.eventStore.push(ev);
    this.events = [...this.eventStore.all()];
    if (this.alarms.apply(ev)) this.alarmTargets = this.alarms.snapshot();
  }

  private recordSteeringEvent(ev: SimEvent): void {
    const to = parseSteering({ steering: { mode: ev.data?.['to'], pump: ev.data?.['pump'] ?? this.shipState.steering?.pump ?? 'both' } });
    if (!to) return;
    const from = parseSteering({ steering: { mode: ev.data?.['from'], pump: this.shipState.steering?.pump ?? to.pump } });
    if (this.opLog.recordSteering(to, ev.t, from)) this.opEvents = [...this.opLog.all()];
  }

  /** commandRejected(D35):把最近一筆同類型且尚無回應的教官指令標為核心拒絕(C# 不回 ack 框,以事件代替)。 */
  private markRejected(ev: SimEvent): void {
    const cmdType = ev.data?.['command'];
    if (typeof cmdType !== 'string') return;
    const entry = [...this.commandLog].reverse().find((e) => !e.ack && e.command.type === cmdType);
    if (!entry) return;
    const reason = ev.data?.['reason'];
    entry.ack = { ok: false, detail: typeof reason === 'string' ? REJECT_REASON_LABEL[reason] ?? reason : eventLabel(ev), tick: ev.tick };
    this.commandLog = [...this.commandLog];
  }

  private async playVoice(ev: SimEvent, auto: boolean): Promise<void> {
    const rec = await this.voice.play(ev, this.activeScenario?.id ?? this.shipState.scenario?.id ?? '', auto);
    if (!rec) return;
    this.opLog.addExternal('voiceScript', voiceRecordLabel(rec), rec.t, rec.text || rec.file);
    this.opEvents = [...this.opLog.all()];
  }

  /** 送 getAssessment;核心在 exerciseEnded 時也會主動推送,這裡作為後備(1 s 後仍無回覆才送)。 */
  private requestAssessment(immediate = false): void {
    if (this.assessmentTimer) clearTimeout(this.assessmentTimer);
    const send = () => {
      this.assessmentTimer = null;
      this.send(getAssessmentCommand());
    };
    if (immediate) send();
    else this.assessmentTimer = setTimeout(send, 1000);
  }

  private onExerciseEnded = (): void => {
    this.requestAssessment();
  };

  /** 參與者與休息時間確認已送出(面板已送 sessionInfo 指令;指令本身經 onCommand 進教官指令紀錄):保存到教官站紀錄。 */
  private onSessionInfo = (ev: CustomEvent<SessionInfo>): void => {
    this.sessionInfo = ev.detail;
  };

  private onSessionInfoCleared = (): void => {
    this.sessionInfo = null;
  };

  private onVoicePlay = (ev: CustomEvent<SimEvent>): void => {
    void this.playVoice(ev.detail, false);
  };

  /** 事件流點擊:重播檢視已載有紀錄時跳至該時刻(即時模式下切到重播檢視);未載入紀錄時不切換(空白的重播頁沒有可跳的時刻)。 */
  private onEventSeek = (ev: CustomEvent<SimEvent>): void => {
    if (this.pageMode === 'simple') return;
    if (!this.replayView?.loaded) return;
    // 合併列跳到它時間欄寫的時刻(第一次接觸)
    void this.seekReplay(rowTime(ev.detail));
  };

  private async seekReplay(t: number): Promise<void> {
    if (this.view !== 'replay') {
      this.view = 'replay';
      await this.updateComplete;
    }
    this.replayView?.seekTo(t);
  }

  /** 核心是否支援情境引擎(C# 核心廣播 state.scenario;Python 參考伺服器不會)。 */
  private get engineUnsupported(): boolean {
    return this.sourceMode === 'live' && this.hasReceived && this.shipState.scenario === undefined && this.events.length === 0;
  }

  /** 核心是否不回報警報/BNWAS(C# 核心有 sensors/bnwas 欄位;Python 參考伺服器沒有;無警報時 alerts 省略) */
  private get alertsUnsupported(): boolean {
    const s = this.shipState;
    return this.sourceMode === 'live' && this.hasReceived && s.sensors === undefined && s.bnwas === undefined && (s.alerts?.length ?? 0) === 0;
  }

  /**
   * 參數集版次警示:情境檔引用參數但核心未回報版次、核心情境 id 與選擇不同、summary 與狀態版次不一致、
   * 網頁內建(建置時匯入)的參數集版次與核心回報的不同(第三十五輪:航跡圖與 ECDIS 的走廊半寬依網頁內建值;參數檔改了沒有重建網頁,
   * 或核心以 --parameters 指定了別的參數集時出現)。
   */
  private parameterSetWarning(): string {
    const sc = this.shipState.scenario;
    const active = this.activeScenario;
    if (!this.hasReceived || !active) return '';
    if (sc && sc.id && sc.id !== active.id) return `核心載入的情境為 ${sc.id},與所選 ${active.id} 不同`;
    if (active.stats.paramRefs > 0 && sc && !sc.parameterSetVersion) return `情境引用 ${active.stats.paramRefs} 個程序參數,但核心未回報參數集版次`;
    if (this.coreSummary?.parameterSet?.version && sc?.parameterSetVersion && this.coreSummary.parameterSet.version !== sc.parameterSetVersion) return `summary 的參數集版次 ${this.coreSummary.parameterSet.version} 與核心狀態 ${sc.parameterSetVersion} 不同`;
    const builtin = builtinParameterSet(active.assessment.parameterSet);
    if (builtin?.version && sc?.parameterSetVersion && builtin.version !== sc.parameterSetVersion) return `網頁內建的參數集版次 ${builtin.version} 與核心 ${sc.parameterSetVersion} 不同;航跡圖與 ECDIS 的走廊依網頁內建值`;
    return '';
  }

  private liveOverlay(): PlotOverlay | null {
    const base = { ...overlayFromScenario(this.activeScenario), events: eventMarks(this.events, this.sampler.all()) };
    // 示範模式且情境沒有泊位/拖船:用示範來源的示意泊位與內建拖船(連接點)
    if (this.sourceMode === 'demo' && this.source instanceof DemoSource) {
      const demo = this.source.simulator.demoBerth;
      if (!base.berth && demo) {
        const geo = berthGeometry(demo.definition, this.activeScenario?.origin ?? null);
        if (geo) base.berth = geo;
        base.mooringLines = demo.lines;
      }
      if (!base.tugDefs && (this.shipState.tugs?.length ?? 0) > 0) base.tugDefs = this.source.simulator.demoTugs.map((t): ScenarioTugDef => ({ id: t.id, attach: t.attach }));
    }
    return overlayHasContent(base) ? base : null;
  }

  /** 繫纜面板用的纜繩定義與泊位幾何(由疊圖取,與航跡圖一致)。 */
  private mooringContext(overlay: PlotOverlay | null): { lines: ScenarioMooringLineDef[]; geometry: PlotOverlay['berth'] } {
    return { lines: overlay?.mooringLines ?? this.activeScenario?.berth?.lines ?? [], geometry: overlay?.berth ?? null };
  }

  // ------------------------------------------------------------ 指令
  private send(cmd: SimCommand, ack?: CommandLogEntry['ack']): CommandLogEntry {
    const entry: CommandLogEntry = { seq: ++this.commandSeq, t: this.shipState.t, wall: new Date().toISOString(), command: cmd };
    if (ack) entry.ack = ack;
    // 先記入再送出:示範來源會同步推回事件(例如 commandRejected),需要找得到這筆指令
    this.commandLog = [...this.commandLog, entry];
    this.source?.send(cmd);
    return entry;
  }

  private onCommand = (ev: CommandEvent): void => {
    const cmd = ev.detail;
    this.send(cmd);
    if (cmd.type === 'reset') {
      this.commitAbsorb();
      this.restartExercise();
    }
    else if (cmd.type === 'restore') {
      const tick = cmd.args?.['tick'];
      this.pendingRewindTick = typeof tick === 'number' && Number.isFinite(tick) ? tick : undefined;
    }
  };

  private onReset = (): void => {
    this.commitAbsorb();
    this.restartExercise();
  };

  /**
   * 新練習(載入情境、重設、覆寫、簡化模式「開始練習」):清航跡、操作紀錄、講評累計與抽樣;標記保留(教官可匯出或刪除)。
   * 操作紀錄兩種模式都清(完整模式原本只 restart、整天跨練習累積並混進匯出紀錄;第三十輪 W3),只保留本練習情境的
   * 「規劃時間結束」(完整模式的簡報倒數可能在載入情境前跑完;簡化模式在「開始練習」前;講評報告據此判斷規劃時間已結束)。
   */
  private restartExercise(): void {
    this.exerciseEpoch += 1;
    this.history.clear();
    const sid = this.activeScenario?.id ?? '';
    this.opLog.clear((e) => e.kind === 'planningTime' && this.planningScenario.get(e.seq) === sid);
    for (const seq of [...this.planningScenario.keys()]) if (!this.opLog.all().some((e) => e.seq === seq)) this.planningScenario.delete(seq);
    this.opEvents = [...this.opLog.all()];
    this.debrief.reset();
    this.sampler.clear();
    this.exerciseStartedUtc = null;
    this.debriefSummary = null;
    this.eventStore.clear();
    this.events = [];
    this.alarms.clear();
    this.alarmTargets = new Set();
    this.pendingRewindTick = undefined;
    this.coreSummary = null;
    this.lastVoice = '';
    this.voice.stop();
    this.endedBranchClosed = false;
    this.endedEventsClosed = false;
    this.endedSimTime = null;
  }

  private onScenarioLoad = (ev: CustomEvent<ScenarioSummary>): void => {
    this.loadScenarioSummary(ev.detail, loadScenarioCommand(ev.detail.id, ev.detail.path), null);
  };

  /** 靠離泊預演組題(簡化教官模式):以 loadScenario args.scenario 送內嵌情境物件,其餘流程與載入檔案情境相同。 */
  private onRehearsalCompose = (ev: CustomEvent<BerthingRehearsalResult>): void => {
    const r = ev.detail;
    this.loadScenarioSummary(r.summary, loadScenarioInlineCommand(r.id, r.scenario), r);
  };

  /** 情境編輯器「載入核心」(完整教官模式):同靠離泊預演,以 loadScenario args.scenario 送內嵌情境物件;被拒時由 onScenarioLoadRejected 還原並在編輯器顯示原因。 */
  private onScenarioEditorLoad = (ev: CustomEvent<ScenarioEditorResult>): void => {
    const r = ev.detail;
    this.loadScenarioSummary(r.summary, loadScenarioInlineCommand(r.id, r.scenario), null);
  };

  private downloadRehearsalYaml(): void {
    const r = this.rehearsal;
    if (r) downloadText(`${r.id}.yaml`, r.yaml, 'application/yaml');
  }

  /**
   * 送 loadScenario 並樂觀地切到新情境;核心結果以三種方式回來:scenarioLoadRejected 事件 / Python ack(ok 或 ok=false)/ 狀態幀帶新情境 id。
   * 本地練習資料(航跡、事件流、操作紀錄、講評累計、開始時刻)要等核心確認成功才清(finishLoad(true)):
   * 被拒時核心仍在跑原練習,onScenarioLoadRejected 只還原情境、組題結果與簡化模式階段並顯示問題清單(不得停在「已載入」)。
   */
  private loadScenarioSummary(s: ScenarioSummary, cmd: SimCommand, rehearsal: BerthingRehearsalResult | null): void {
    // 送出前先看大小(第三十七輪 S1):超過核心單則訊息上限的指令核心會以 1009 關閉連線、不執行;修改前教官站照送,8 s 後逾時當成載入成功
    // (切到新情境、清掉原練習的資料,核心其實仍在原情境)。這裡在任何狀態變更(commitAbsorb、pendingLoad、凍結、簡報階段)之前擋下:不送、不進載入中,
    // 原練習的資料、情境與組題結果都不動,只顯示原因(origin 'station',與核心拒絕分開)
    const bytes = commandByteLength(cmd);
    if (bytes > CORE_MAX_MESSAGE_BYTES) {
      this.scenarioRejection = {
        scenarioId: s.id,
        origin: 'station',
        message: `情境太大:序列化後 ${formatBytes(bytes)}(${bytes} bytes),超過核心單則訊息上限 1 MiB(${CORE_MAX_MESSAGE_BYTES} bytes)。`,
        issues: [{ path: '', message: '減少情境內容後重新載入(例如流場網格 environment.current.field 的格點數、內嵌的長文字)', severity: 'error' }],
        t: this.shipState.t,
      };
      return;
    }
    // sameId:核心目前的情境就是這個 id(重載同一個情境;核心換好之前的狀態也帶這個 id,成功判定另看 tick,loadSucceededBy)
    const sameId = this.hasReceived && this.shipState.scenario?.id === s.id;
    // 上一次同 id 重載還在等核心換好(loadAbsorb)時又載入:上一次當成已生效(使用者已在載入鈕恢復後再操作)
    this.commitAbsorb();
    this.pendingLoad = { targetId: s.id, previous: this.activeScenario, previousRehearsal: this.rehearsal, previousPhase: this.simplePhase, tickAtSend: this.hasReceived ? this.shipState.tick : 0, sameId, early: [] };
    this.scenarioRejection = null;
    this.loadPending = true;
    if (this.loadTimer) clearTimeout(this.loadTimer);
    this.loadTimer = setTimeout(() => this.finishLoad(true), LOAD_PENDING_TIMEOUT_MS); // 核心無回應(例如舊版核心):維持樂觀切換,不讓載入鈕永遠停用
    this.rehearsal = rehearsal;
    this.activeScenario = s;
    if (this.sourceMode === 'demo') {
      this.finishLoad(true); // 示範模式沒有核心:立即視為成功(先清再啟動來源,避免第一幀被清掉)
      this.startSource(s);
      this.send(cmd, { ok: true, detail: '示範模式:以情境的船、初始狀態與環境重建示範運動學' });
    } else {
      this.send(cmd);
    }
    if (this.pageMode === 'simple') {
      // 簡報期間先凍結,按「開始練習」才恢復;reason scenarioLoad:講評的「凍結 N 次」不算這一次(第四十四輪;之前沒按過凍結也顯示「凍結 1 次」)
      this.send(freezeCommand(SCENARIO_LOAD_FREEZE_REASON));
      this.simplePhase = 'briefing';
    }
  };

  /**
   * 載入有結果:結束載入中狀態;succeeded(狀態幀帶新情境 id / ack ok / 示範模式 / 逾時視同成功)才重設本地練習資料與簡化模式的
   * 操作紀錄/標記;被拒(false)時全部保留,原練習的紀錄與講評不受影響。
   * newTick:觸發成功判定的狀態幀(帶新情境 id 的第一筆)的 tick。等待期間收到、tick ≤ newTick 的事件屬於新情境(核心先送該 tick 的事件框、
   * 再送狀態幀),清空事件流後放回;只在送出載入指令時原情境的 tick 已超過 newTick 時才放回(否則分不出是原情境還是新情境的事件,照舊全部清掉)。
   * 只放回事件流與 CPA 警報集合(語音自動播放等一次性的處理在收到當下已做過)。
   */
  private finishLoad(succeeded: boolean, newTick?: number): void {
    const pending = this.pendingLoad;
    this.endPending();
    if (!succeeded || !pending) return;
    this.startLoadedExercise(newTick !== undefined && pending.tickAtSend > newTick ? pending.early.filter((ev) => ev.tick <= newTick) : []);
  }

  /** 結束載入中狀態(載入鈕恢復、逾時計時器解除);不動本地練習資料 */
  private endPending(): void {
    this.pendingLoad = null;
    this.loadPending = false;
    if (this.loadTimer) {
      clearTimeout(this.loadTimer);
      this.loadTimer = null;
    }
  }

  /**
   * 載入生效、新練習開始:清本地練習資料(restartExercise;簡化模式另清操作紀錄與標記),放回 fresh(新情境在第一筆狀態幀之前送出的事件)
   * 與 replay(同 id 重載等待期間收到的狀態與事件;練習開始時刻取判定時刻),完整模式依設定自動開始錄影。finishLoad(true) 與同 id 重載的 commitAbsorb 共用。
   */
  private startLoadedExercise(fresh: readonly SimEvent[], replay?: { startedUtc: string; window: NonNullable<InstructorApp['loadAbsorb']>['window'] }): void {
    this.restartExercise();
    if (this.pageMode === 'simple') {
      this.opLog.clear();
      this.planningScenario.clear();
      this.opEvents = [];
      this.markerStore.clear();
      this.markers = [];
    }
    for (const ev of fresh) this.pushEvent(ev);
    if (replay) {
      // 同 id 重載到期 / 使用者操作時(commitAbsorb):新練習從判定那一筆算起,依到達順序放回等待期間的狀態與事件
      for (const item of replay.window) {
        if ('state' in item) this.logState(item.state);
        else {
          this.pushEvent(item.event);
          if (item.event.kind === 'steeringModeChanged') this.recordSteeringEvent(item.event);
        }
      }
      if (this.exerciseStartedUtc !== null) this.exerciseStartedUtc = replay.startedUtc;
    }
    // 完整教官站:載入情境成功即為新練習開始 → 依設定自動開始錄影(簡化模式在「開始練習」才開始)
    if (this.pageMode === 'full' && this.recSettings.autoStart) void this.startRecording();
  }

  /**
   * 核心拒絕載入情境(scenarioLoadRejected 事件;或 Python ack ok=false):核心狀態不變,教官站也還原到載入前
   * (情境、組題結果、簡化模式階段回「選擇練習」),把對應的 loadScenario 指令標為核心拒絕,並在面板顯示原因與問題清單。
   */
  private onScenarioLoadRejected(rej: ScenarioLoadRejection): void {
    const entry = [...this.commandLog].reverse().find((e) => e.command.type === 'loadScenario' && (!e.ack || e.ack.ok));
    if (entry && !entry.ack) {
      entry.ack = { ok: false, detail: rej.message, tick: this.shipState.tick };
      this.commandLog = [...this.commandLog];
    }
    // 同 id 重載已以第一筆同 id 狀態判定成功、核心還沒換好就拒絕(loadAbsorb):本地練習資料在等核心換好,還沒清(原練習的航跡、事件、
    // 抽樣、操作紀錄與開始時刻原封不動、自動錄影沒有開始),情境、組題結果與簡化模式階段照樣還原
    const absorb = this.loadAbsorb && (!rej.scenarioId || rej.scenarioId === this.loadAbsorb.targetId) ? this.loadAbsorb : null;
    if (absorb) {
      clearTimeout(absorb.timer);
      this.loadAbsorb = null;
    }
    const pending = this.pendingLoad ?? absorb;
    if (pending) {
      this.activeScenario = pending.previous;
      this.rehearsal = pending.previousRehearsal;
      if (this.pageMode === 'simple' && this.simplePhase === 'briefing') this.simplePhase = pending.previousPhase === 'briefing' ? 'select' : pending.previousPhase;
      if (!rej.scenarioId) rej = { ...rej, scenarioId: pending.targetId };
    }
    this.scenarioRejection = rej;
    this.finishLoad(false);
  }

  /**
   * 簡報的規劃時間倒數到時(<brm-briefing-block>;規劃書第 9.1 節 R7):在學員操作紀錄記一筆(本地,不送核心;
   * 模擬時間取目前狀態的 t,簡報期間核心凍結故為定值)。新練習清紀錄時(restartExercise;簡化模式「開始練習」、完整模式載入/重設)
   * 保留屬於本練習情境的這筆(情境 id 由簡報區塊的事件帶來,未帶時取目前情境)。
   */
  private onPlanningTimeEnded = (ev: PlanningTimeEndedEvent): void => {
    const rec = this.opLog.addExternal('planningTime', `規劃時間結束(${ev.detail.planningTimeMin} 分鐘)`, this.shipState.t, ev.detail.planningTimeMin);
    this.planningScenario.set(rec.seq, ev.detail.scenarioId ?? this.activeScenario?.id ?? '');
    this.opEvents = [...this.opLog.all()];
  };

  private onSnapshotTaken = (ev: CustomEvent<SnapshotEntry>): void => {
    this.snapshots = [...this.snapshots.slice(-19), ev.detail];
  };

  private onTimeScale = (ev: CustomEvent<number>): void => {
    this.timeScale = ev.detail;
  };

  // ------------------------------------------------------------ BRM 標記
  private addMarker(detail: BrmMarkDetail): void {
    const input: Parameters<BrmMarkerStore['add']>[0] = { category: detail.category, t: this.shipState.t, tick: this.shipState.tick, note: detail.note };
    if (detail.polarity) input.polarity = detail.polarity;
    if (this.activeScenario) input.scenarioId = this.activeScenario.id;
    this.markerStore.add(input);
    this.markers = [...this.markerStore.all()];
  }

  private onBrmMark = (ev: CustomEvent<BrmMarkDetail>): void => {
    this.addMarker(ev.detail);
  };

  private onBrmRemove = (ev: CustomEvent<number>): void => {
    this.markerStore.remove(ev.detail);
    this.markers = [...this.markerStore.all()];
  };

  private onBrmExport = (ev: CustomEvent<'json' | 'csv'>): void => {
    const stamp = fileStamp();
    const id = this.activeScenario?.id ?? this.shipState.shipId;
    if (ev.detail === 'json') {
      downloadText(`brm-markers-${stamp}-${id}.json`, this.markerStore.toJson({ scenarioId: this.activeScenario?.id ?? null, shipId: this.shipState.shipId, source: this.sourceLabel() }));
    } else {
      downloadText(`brm-markers-${stamp}-${id}.csv`, this.markerStore.toCsv(), 'text/csv');
    }
  };

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const target = ev.composedPath()[0] as HTMLElement | undefined;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.view !== 'live' || (this.pageMode === 'simple' && this.simplePhase !== 'running')) return;
    const cat = BRM_CATEGORIES.find((c) => c.key === ev.key);
    if (cat) {
      this.addMarker({ category: cat.id, note: '' });
      ev.preventDefault();
    }
  };

  // ------------------------------------------------------------ 紀錄下載
  private sourceLabel(): string {
    return this.sourceMode === 'demo' ? `demo:${this.demoShip}` : this.wsUrl;
  }

  /** 下載紀錄 JSON:以 Blob 逐筆組成(sessionRecordBlob),不先把整份紀錄組成單一字串(第三十輪 W2)。 */
  private downloadRecord(): void {
    downloadBlob(`brm-record-${fileStamp()}-${this.activeScenario?.id ?? this.shipState.shipId}.json`, sessionRecordBlob(this.sessionRecord()));
  }

  /** 講評報告頁(report.html):把目前的練習紀錄(Blob)經 IndexedDB 交給新頁(重播檢視頁面沒有即時紀錄,只開新頁)。 */
  private async openReport(): Promise<void> {
    if (this.pageMode !== 'replay') await saveHandoff(sessionRecordBlob(this.sessionRecord()));
    window.open(this.pageMode === 'replay' ? './report.html' : './report.html?from=instructor', '_blank');
  }

  /** 目前練習的紀錄物件(下載與講評報告交接都由 sessionRecordBlob 序列化)。 */
  private sessionRecord(): SessionRecord {
    // 尚未收到狀態就匯出時也定下開始時刻,之後同一練習的匯出沿用
    this.exerciseStartedUtc ??= new Date().toISOString();
    return buildSessionRecord({
      mode: this.pageMode === 'simple' ? 'simple' : 'full',
      source: this.sourceLabel(),
      scenario: this.activeScenario,
      shipId: this.shipState.shipId,
      sampleInterval_s: this.sampler.currentInterval_s,
      states: this.sampler.all(),
      rewinds: this.sampler.rewinds(),
      operations: this.opLog.all(),
      markers: this.markerStore.all(),
      commands: this.commandLog,
      summary: this.debrief.summary(),
      events: this.eventStore.all(),
      coreSummary: this.coreSummary,
      startedUtc: this.exerciseStartedUtc,
      sessionInfo: this.sessionInfo,
      recordings: this.recSummaries,
    });
  }

  // ------------------------------------------------------------ 畫面錄影(docs/design/screen-recording.md 第 5 節)
  /** 控制器延後建立(第一次開始錄影時);瀏覽器不支援 getDisplayMedia / MediaRecorder 時回 null 並讓面板顯示提示。 */
  private ensureRecorder(): ScreenRecordingController | null {
    if (this.recorder) return this.recorder;
    const deps = recordingDepsProvider.create();
    if (!deps) {
      this.recSupported = false;
      return null;
    }
    const rec = new ScreenRecordingController(this.mediaUrl, deps);
    this.recorderUnsub = rec.onStatus((st) => {
      this.recStatus = st;
      this.recSummaries = [...rec.summaries];
    });
    this.recorder = rec;
    return rec;
  }

  /** 開始錄影(面板按鈕或自動開始):練習識別 = 情境 id@練習開始時刻;站別依頁面模式;核心自行關聯正在寫的紀錄。 */
  private async startRecording(): Promise<void> {
    const rec = this.ensureRecorder();
    if (!rec || rec.active) return;
    this.exerciseStartedUtc ??= new Date().toISOString();
    const scenarioId = this.activeScenario?.id ?? this.shipState.scenario?.id ?? this.shipState.shipId;
    await rec.start({ exerciseId: `${scenarioId}@${this.exerciseStartedUtc}`, station: this.pageMode === 'simple' ? 'instructor-simple' : 'instructor', withAudio: this.recSettings.withAudio });
    this.recSummaries = [...rec.summaries];
  }

  private async stopRecording(reason = 'client'): Promise<void> {
    if (!this.recorder) return;
    await this.recorder.stop(reason);
    this.recSummaries = [...this.recorder.summaries];
  }

  private onRecordingStart = (): void => {
    void this.startRecording();
  };

  private onRecordingStop = (): void => {
    void this.stopRecording();
  };

  private onRecordingSettings = (ev: CustomEvent<RecordingSettings>): void => {
    this.recSettings = ev.detail;
    saveRecordingSettings(ev.detail);
  };

  // ------------------------------------------------------------ 簡化教官模式流程
  /** 頂列徽章與徽章區的寬度間距(px;CSS .strip .sbadges margin-left 與 .sblist 的 gap) */
  private static readonly STRIP_BADGE_MARGIN = 10;
  private static readonly STRIP_BADGE_GAP = 4;
  /** 數值區收緊的級數:前 STRIP_GAP_LEVELS 級縮間距(每級 5 px,6 個間距),之後縮字級(每級 2 px,只在頂列 < 1332 px;CSS .strip .vals / .v) */
  private static readonly STRIP_GAP_LEVELS = 2;
  private static readonly STRIP_GAP_STEP = 5;
  private static readonly STRIP_TIGHT_MAX = 6;
  /** 頂列寬 ≥ 這個值(視窗 1366 以上)時數值字級固定 30 px(CSS @container strip (max-width: 1331.5px) 之外) */
  private static readonly STRIP_FULL_FONT_WIDTH = 1332;

  override updated(): void {
    if (this.pageMode === 'simple' && this.simplePhase === 'running') this.observeStrip();
    else if (this.stripObserved) {
      this.stripObserver?.disconnect();
      this.stripObserved = null;
    }
  }

  /** 執行中頂列出現(或重建)時開始觀察數值區與頂列的寬度;徽章換了(狀態改變、寬度沒變)時也重量一次 */
  private observeStrip(): void {
    const strip = this.renderRoot.querySelector<HTMLElement>('.stage.running .strip');
    const vals = strip?.querySelector<HTMLElement>('.vals');
    if (!strip || !vals) return;
    if (this.stripObserved?.strip !== strip || this.stripObserved.vals !== vals) {
      this.stripObserved = { strip, vals };
      this.stripFont = '';
      if (typeof ResizeObserver === 'function') {
        this.stripObserver ??= new ResizeObserver(() => this.measureStrip());
        this.stripObserver.disconnect();
        this.stripObserver.observe(strip);
        this.stripObserver.observe(vals);
      }
      return; // ResizeObserver 開始觀察時會先通知一次
    }
    if (this.stripBadgeKey !== this.stripMeasuredKey) this.measureStrip();
    // 畫出來的徽章以實際寬度更正 canvas 的估計(canvas 與排版的字寬差 1–3 px);有更正時重排一次
    let learned = false;
    for (const el of Array.from(strip.querySelectorAll<HTMLElement>('.sbadge'))) {
      const text = el.textContent ?? '';
      const w = Math.ceil(el.getBoundingClientRect().width) + 1;
      if (w > 1 && this.stripWidthCache.get(text) !== w && this.stripFont) {
        this.stripWidthCache.set(text, w);
        learned = true;
      }
    }
    if (learned) this.requestUpdate();
  }

  /**
   * 量頂列:徽章區可用寬 = 頂列寬 − 數值區寬(這個寬度下看過的最大值)− 間距;數值區加上「永遠顯示」的徽章(擱淺、警報未確認)與「+N」
   * 放不下時收緊一級(--strip-tight:先縮數值間距、再縮字級,見 CSS 註解),有足夠餘裕(放回一級的增加量)時放回。只在寬度或徽章改變時執行,值沒變不觸發重繪
   */
  private measureStrip(): void {
    const o = this.stripObserved;
    if (!o || !o.strip.isConnected) return;
    this.stripMeasuredKey = this.stripBadgeKey;
    const stripW = o.strip.clientWidth;
    const valsW = o.vals.getBoundingClientRect().width;
    if (!(stripW > 0)) return;
    const key = `${stripW}|${this.stripTight}|${this.activeScenario?.id ?? ''}`;
    if (key !== this.stripReserveKey) {
      this.stripReserveKey = key;
      this.stripValsReserve = 0;
    }
    this.stripValsReserve = Math.max(this.stripValsReserve, valsW);
    const avail = Math.max(1, Math.floor(stripW - this.stripValsReserve - InstructorApp.STRIP_BADGE_MARGIN));
    if (avail !== this.stripAvail) this.stripAvail = avail;
    const room = stripW - valsW - InstructorApp.STRIP_BADGE_MARGIN;
    const before = this.stripTight;
    // 頂列 ≥ 1332 px 時字級級沒有作用(CSS 容器查詢),只用間距級
    const max = stripW >= InstructorApp.STRIP_FULL_FONT_WIDTH ? InstructorApp.STRIP_GAP_LEVELS : InstructorApp.STRIP_TIGHT_MAX;
    if (this.stripTight > max) this.stripTight = max;
    else if (room < this.stripNeed && this.stripTight < max) this.stripTight++;
    else if (this.stripTight > 0) {
      // 放回一級後數值區最多變寬多少:間距級 —— 6 個間距各 5 px;字級級 —— 放大 2 px 時 valsW × 2 / 目前字級(標籤與間距不變,實際更少)。
      // 放回後仍放得下才放回,免得來回切換
      let grow = 6 * InstructorApp.STRIP_GAP_STEP;
      if (this.stripTight > InstructorApp.STRIP_GAP_LEVELS) {
        const v = o.vals.querySelector('.v');
        const f = v ? parseFloat(getComputedStyle(v).fontSize) || 22 : 22;
        grow = (valsW * 2) / f;
      }
      if (room - grow >= this.stripNeed + 2) this.stripTight--;
    }
    // 改了一級之後再量一次(數值區的寬度不一定變,不一定會再觸發 ResizeObserver),直到不再改變
    if (this.stripTight !== before) void this.updateComplete.then(() => this.measureStrip());
  }

  /** 頂列徽章的外框寬(px):文字寬(粗體 13 px,與 .sbadge 同字型)+ 左右內距 5 px + 邊框 1 px + 3 px 餘裕(canvas 與排版的字寬差);畫出來之後改用實際寬度(observeStrip) */
  private stripBadgeWidth = (text: string): number => {
    const cached = this.stripWidthCache.get(text);
    if (cached !== undefined) return cached;
    if (!this.stripFont && this.stripObserved) {
      this.stripFont = `700 13px ${getComputedStyle(this.stripObserved.strip).fontFamily}`;
      this.stripWidthCache.clear();
    }
    if (this.stripCanvas === undefined) this.stripCanvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1).getContext('2d') : null;
    let textW: number;
    if (this.stripCanvas && this.stripFont) {
      this.stripCanvas.font = this.stripFont;
      textW = this.stripCanvas.measureText(text).width;
    } else {
      // 沒有 canvas(單元測試的 DOM)或還沒取得字型:粗估(中日韓字 13 px、其他 8 px)
      textW = [...text].reduce((w, c) => w + (/[\u2E80-\uFFFF]/.test(c) ? 13 : 8), 0);
    }
    const w = Math.ceil(textW) + 2 * 5 + 2 * 1 + 3;
    if (this.stripFont || !this.stripCanvas) this.stripWidthCache.set(text, w);
    return w;
  };

  /** 頂列右側這次要畫的徽章與「+N」(依重要性;放不下的收進「+N」) */
  private stripBadgeLayout(s: OwnShipState): StripBadgeItem[] {
    // 未確認筆數與最高的未確認等級取自同一次 alertCounts(「警報未確認 N」的顏色跟最高等級;第三十九輪之三)
    const alerts = alertCounts(s.alerts);
    const badges = stripBadges(
      {
        aground: s.flags?.aground ?? false,
        unacknowledged: alerts.unacknowledged,
        unacknowledgedHighest: alerts.highestUnacknowledged,
        bnwasStage: s.bnwas?.stage ?? 0,
        frozen: s.flags?.frozen ?? false,
        autoFreezeCause: s.flags?.autoFreezeCause ?? null,
        phase: s.scenario?.phase,
        faults: s.faults ?? [],
      },
      (id) => this.faultLabels.get(id) ?? id,
    );
    const opts = { rows: 2, gap: InstructorApp.STRIP_BADGE_GAP };
    this.stripBadgeKey = badges.map((b) => b.text).join('|');
    this.stripNeed = stripBadgesMinWidth(badges, this.stripBadgeWidth, opts);
    // 還沒量到寬度時不收(第一幀;ResizeObserver 下一幀就給寬度)
    const fit = fitStripBadges(badges, this.stripBadgeWidth, this.stripAvail > 0 ? this.stripAvail : Number.POSITIVE_INFINITY, opts);
    this.stripOverflow = fit.overflow;
    return stripBadgeItems(fit);
  }

  private simpleStart(): void {
    this.commitAbsorb();
    this.restartExercise(); // 清掉簡報階段的推導事件;簡報階段的規劃時間結束紀錄屬於本練習,保留
    this.simplePhase = 'running';
    this.send(simpleCommand('resume'));
    if (this.recSettings.autoStart) void this.startRecording();
  }

  private simpleToggleFreeze(): void {
    this.send(simpleCommand(this.shipState.flags?.frozen ? 'resume' : 'freeze'));
  }

  private simpleEnd(): void {
    if (!this.confirmEnd) {
      this.confirmEnd = true;
      this.confirmEndTimer = setTimeout(() => (this.confirmEnd = false), 4000);
      return;
    }
    if (this.confirmEndTimer) clearTimeout(this.confirmEndTimer);
    this.confirmEnd = false;
    // endExercise 定稿核心 summary(C# 核心會推送 assessment 框);Python 參考伺服器不認得時仍以 freeze 停下
    this.send(endExerciseCommand('帶領者結束練習'));
    this.send(simpleCommand('freeze'));
    this.requestAssessment();
    this.debriefSummary = this.debrief.summary();
    this.endedBranchClosed = false;
    // 核心在按下之前已自行結束(例如 hardFail 已發 exerciseEnded):不會再發 exerciseEnded,事件從現在起不收
    this.endedEventsClosed = this.eventStore.last('exerciseEnded') !== undefined;
    this.endedSimTime = this.shipState.t;
    this.simplePhase = 'ended';
    if (this.recSettings.autoStart) void this.stopRecording('exerciseEnded');
  }

  private simpleNew(): void {
    this.simplePhase = 'select';
    this.debriefSummary = null;
  }

  // ------------------------------------------------------------ 主題與全螢幕
  private setTheme(theme: Theme): void {
    this.theme = theme;
    applyTheme(theme);
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  }

  // ------------------------------------------------------------ 畫面
  override render() {
    // 重播檢視常駐(以 hidden 切換,不換模板):載入的紀錄與時間軸位置不因切回「即時」而遺失
    return html`
      ${this.renderHeader()}
      ${this.pageMode === 'simple'
        ? this.renderSimple()
        : html`${this.renderFull()}<brm-replay-view ?hidden=${this.view !== 'replay'}></brm-replay-view>${this.pageMode === 'full'
              ? html`<brm-scenario-editor ?hidden=${this.view !== 'editor'} .scenarios=${this.scenarios} .rejection=${this.scenarioRejection} .busy=${this.loadPending}></brm-scenario-editor>`
              : nothing}`}
    `;
  }

  /**
   * <brm-release-status> 展開的說明底邊不可超過的位置:完整教官站執行控制第一個鈕的上緣(說明浮貼在頁首下方,太高時會蓋住
   * 「凍結 / 恢復 / 重設 / 結束練習」而點不到 —— 1093×614 的頁首下方到這一列只有 264 px)。簡化模式沒有 <brm-run-control>:null(不限制)。
   */
  private releaseDetailLimit = (): number | null => {
    const first = this.renderRoot.querySelector('brm-run-control')?.shadowRoot?.querySelector('button');
    if (!first) return null;
    const r = first.getBoundingClientRect();
    return r.height > 0 ? r.top : null;
  };

  // 頁首右側的 <brm-release-status>(完整與簡化模式):「發行版 <版本>」(套用過軟體更新包時「軟體更新 <版次>」)與降版提醒;沒有發行版狀態(開發模式)時不顯示。
  // 同源取到的是提供本頁面的電腦(本機)的發行版(lib/release-status.ts);頁面與核心不在同一台電腦(shipWebUrl 有值:教官筆電以
  // start-instructor-laptop 開的教官站)時,連上核心後另外向船上筆電取,頁首改寫「船上 <版本>」,船上降版 / 本機降版 / 兩台版本不同時是警示徽章。
  // 駕駛台頁(app.ts)不放。
  private renderHeader() {
    const s = this.shipState;
    const cfg = this.config;
    const flags = s.flags ?? {};
    const faults = s.faults ?? [];
    const pillClass = this.stale ? 'stale' : this.status;
    const pillText = this.stale ? '資料逾時' : STATUS_LABEL[this.status];
    const live = this.pageMode !== 'replay';
    const alerts = alertCounts(s.alerts);
    // 簡化模式執行中(第三十九輪之二):頂列右側的徽章已經顯示(含 title)的六種狀態 —— 已凍結、擱淺、故障、階段、警報未確認、BNWAS —— 頁首不再重複。
    // 原本頁首(flex-wrap)把這幾項再列一次,狀態多時頁首折行、整個執行畫面往下推、航跡圖與側欄變矮(DejaVu Sans 1280×720 警報 + 已凍結:頁首 36 → 65.6 px)。
    // 頂列沒有的項目(錄影中、碰撞、硬性失敗、練習已結束、參數集不一致、資料可疑)照舊在頁首;簡化模式的其他階段(沒有頂列)、完整教官站、重播檢視不變。
    const inStrip = this.pageMode === 'simple' && this.simplePhase === 'running';
    return html`
      <header>
        <span class="title">${MODE_TITLE[this.pageMode]}</span>
        ${live ? html`<span class="ship">${cfg.name}(${cfg.id})${this.activeScenario ? ` · ${this.activeScenario.id}` : ''}${s.scenario?.parameterSetVersion ? html` · <span class="param-version" title="公司程序參數集版次(state.scenario.parameterSetVersion)">參數集 ${s.scenario.parameterSetVersion}</span>` : ''}</span>` : nothing}
        ${live ? html`<span class="pill ${pillClass}" title=${this.sourceMode === 'live' ? `核心 ${this.wsUrl}${this.statusDetail ? `(${this.statusDetail})` : ''}` : this.statusDetail}>${pillText}</span>` : nothing}
        ${live && this.sourceMode === 'live' ? html`<span class="muted ws-url">${this.wsUrl}</span>` : nothing}
        ${live
          ? html`<div class="alarms">
              ${flags.frozen && !inStrip
                ? flags.autoFreezeCause
                  ? html`<span class="caution" data-auto-freeze=${flags.autoFreezeCause} title=${`${autoFreezeText(flags.autoFreezeCause)}:按【恢復】繼續`}>已凍結:${autoFreezeCauseLabel(flags.autoFreezeCause)}</span>`
                  : html`<span class="caution">已凍結</span>`
                : nothing}
              ${this.recStatus.state === 'recording' ? html`<span class="alarm rec-badge" title="畫面錄影中(上傳到核心 ${this.mediaUrl})">● 錄影中</span>` : nothing}
              ${flags.aground && !inStrip ? html`<span class="alarm">擱淺</span>` : nothing}
              ${flags.collision ? html`<span class="alarm">碰撞</span>` : nothing}
              ${inStrip ? nothing : faults.map((f) => html`<span class="alarm">故障:${f}</span>`)}
              ${s.scenario?.phase && s.scenario.phase !== 'normal' && !inStrip ? html`<span class="phase ${s.scenario.phase === 'emergency' ? 'alarm' : 'warning'}">階段 ${s.scenario.phase}</span>` : nothing}
              ${s.scenario?.hardFailed ? html`<span class="alarm">硬性失敗</span>` : nothing}
              ${s.scenario?.ended ? html`<span class="caution">練習已結束</span>` : nothing}
              ${this.parameterSetWarning() ? html`<span class="warn-badge param-warning" title=${this.parameterSetWarning()}>參數集不一致</span>` : nothing}
              ${this.pageMode === 'full' && !this.sessionInfo?.restHoursConfirmation ? html`<span class="warn-badge rest-warning" title="規劃書第 5.5 節:練習前應確認已對照船上工時/休息時間紀錄核對(不阻擋;訓練負責人決策)">休息時間未確認</span>` : nothing}
              ${this.issues.length > 0 ? html`<span class="warning" title=${this.issues.join(', ')}>資料可疑 ${this.issues.length}</span>` : nothing}
              ${alerts.unacknowledged > 0 && !inStrip ? html`<span class="${alerts.highestUnacknowledged === 'warning' || alerts.highestUnacknowledged === 'caution' ? 'warn-badge' : 'alarm'} alert-badge" title="駕駛台警報需確認">警報未確認 ${alerts.unacknowledged}</span>` : nothing}
              ${s.bnwas && s.bnwas.stage >= 1 && !inStrip ? html`<span class="${s.bnwas.stage >= 2 ? 'alarm' : 'caution'} bnwas-badge">BNWAS 第 ${s.bnwas.stage} 階段</span>` : nothing}
            </div>`
          : nothing}
        <span class="spacer"></span>
        ${this.pageMode === 'full'
          ? html`<span class="seg" role="group" aria-label="檢視">
              <button class=${this.view === 'live' ? 'active' : ''} @click=${() => (this.view = 'live')}>即時</button>
              <button class="view-replay ${this.view === 'replay' ? 'active' : ''}" @click=${() => (this.view = 'replay')}>重播檢視</button>
              <button class="view-editor ${this.view === 'editor' ? 'active' : ''}" title="依範本組出新練習:環境、目標船、故障、評估規則;下載 YAML 或內嵌載入核心" @click=${() => (this.view = 'editor')}>情境編輯</button>
            </span>`
          : nothing}
        ${live && this.sourceMode === 'demo'
          ? html`<label class="label">船 <select .value=${this.demoShip} @change=${(e: Event) => this.setDemoShip((e.target as HTMLSelectElement).value as ShipId)}>
                <option value="FSB1">FSB1 中塑油品壹號</option>
                <option value="FSB2">FSB2 中塑油品貳號</option>
              </select></label>`
          : nothing}
        ${live
          ? html`<span class="seg" role="group" aria-label="資料來源">
              <button class=${this.sourceMode === 'live' ? 'active' : ''} @click=${() => this.setSourceMode('live')}>即時連線</button>
              <button class=${this.sourceMode === 'demo' ? 'active' : ''} @click=${() => this.setSourceMode('demo')}>示範模式</button>
            </span>`
          : nothing}
        ${this.pageMode === 'full' ? html`<button class="download-record" title="下載本站紀錄(狀態抽樣、操作、標記、指令、摘要)" @click=${this.downloadRecord}>下載紀錄 JSON</button>` : nothing}
        ${this.pageMode !== 'simple' ? html`<button class="open-report" title="講評報告、行為標記評估表、個人訓練紀錄(新分頁;可列印 / 另存 PDF)" @click=${this.openReport}>講評報告</button>` : nothing}
        <span class="seg" role="group" aria-label="主題">
          ${THEMES.map((t) => html`<button class=${this.theme === t.id ? 'active' : ''} @click=${() => this.setTheme(t.id)}>${t.label}</button>`)}
        </span>
        <button title="全螢幕" @click=${this.toggleFullscreen}>全螢幕</button>
        ${live
          ? html`<brm-release-status .shipWebUrl=${this.shipWebUrl} .shipLinked=${this.sourceMode === 'live' && this.status === 'connected'} .detailLimit=${this.releaseDetailLimit}></brm-release-status>`
          : nothing}
        <span class="notice">訓練模擬器,非航行設備</span>
      </header>
    `;
  }

  private renderFull() {
    const s = this.shipState;
    const cfg = this.config;
    const overlay = this.liveOverlay();
    const moor = this.mooringContext(overlay);
    // 核心有錨資料時一律輸出 anchors:錨使用中、情境初始已錨泊或情境有泊位/拖船時錨面板排前面,否則放在最後(不擠下警報監看)
    const anchorsFirst = (s.anchors ?? []).some((a) => a.status !== 'stowed') || this.activeScenario?.anchorsInitial === true || s.berth !== undefined || (s.tugs?.length ?? 0) > 0;
    // 版面與 DOM(= Tab)順序(第二十九輪 L2):左欄 執行控制(不在捲動區內,任何視窗高度都看得到)→ 捲動區(情境 → 時間表 → 畫面錄影);
    // 中欄 航跡圖 → 下方面板區;右欄 事件 → BRM 標記 → VHF → 學員操作 → 教官指令(要操作的在前、只看的紀錄在後)。
    return html`
      <div class="full" ?hidden=${this.view !== 'live'}>
        <brm-conning-bar .state=${s} .config=${cfg} .issues=${this.issues} .noData=${!this.hasReceived}></brm-conning-bar>
        <div class="body">
          <div class="col left">
            <brm-run-control .frozen=${s.flags?.frozen ?? false} .ended=${s.scenario?.ended ?? false} .tick=${s.tick} .simTime=${s.t} .snapshots=${this.snapshots} .timeScale=${this.timeScale} .restHoursConfirmed=${!!this.sessionInfo?.restHoursConfirmation}></brm-run-control>
            <div class="left-scroll">
              <brm-scenario-panel .scenarios=${this.scenarios} .activeId=${this.activeScenario?.id ?? ''} .rejection=${this.scenarioRejection} .busy=${this.loadPending}></brm-scenario-panel>
              <brm-timeline-panel
                .timeline=${this.activeScenario?.timeline ?? []}
                .events=${this.events}
                .scenarioStatus=${s.scenario ?? null}
                .assessment=${this.activeScenario?.assessment ?? null}
                .simTime=${s.t}
                .unsupported=${this.engineUnsupported}
              ></brm-timeline-panel>
              <brm-recording-panel .status=${this.recStatus} .summaries=${this.recSummaries} .settings=${this.recSettings} .supported=${this.recSupported} .baseUrl=${this.mediaUrl}></brm-recording-panel>
            </div>
          </div>
          <div class="col center">
            <brm-track-plot class="plot" .state=${s} .config=${cfg} .history=${this.history} .noData=${!this.hasReceived} .overlay=${overlay} .targets=${s.targets} .alarmTargets=${this.alarmTargets} target-table></brm-track-plot>
            <div class="bottom">
              <brm-session-info-panel .simUtc=${s.utc ?? ''} .submitted=${this.sessionInfo}></brm-session-info-panel>
              ${s.tugs ? html`<brm-tug-panel .tugs=${s.tugs} .defs=${overlay?.tugDefs ?? this.activeScenario?.tugs ?? []} .epoch=${this.exerciseEpoch}></brm-tug-panel>` : nothing}
              ${s.anchors && anchorsFirst ? html`<brm-anchor-panel .anchors=${s.anchors}></brm-anchor-panel>` : nothing}
              ${s.berth ? html`<brm-mooring-panel .berth=${s.berth} .geometry=${moor.geometry ?? null} .lineDefs=${moor.lines}></brm-mooring-panel>` : nothing}
              <brm-alert-monitor .alerts=${s.alerts ?? []} .bnwas=${s.bnwas} .events=${this.events} .simTime=${s.t} .unsupported=${this.alertsUnsupported}></brm-alert-monitor>
              <brm-sensor-truth .state=${this.hasReceived ? s : null}></brm-sensor-truth>
              <brm-environment-panel .state=${this.hasReceived ? s : null}></brm-environment-panel>
              <brm-fault-panel .active=${s.faults ?? []}></brm-fault-panel>
              <brm-ownship-panel .state=${this.hasReceived ? s : null}></brm-ownship-panel>
              <brm-steering-panel .state=${this.hasReceived ? s : null}></brm-steering-panel>
              ${s.anchors && !anchorsFirst ? html`<brm-anchor-panel .anchors=${s.anchors}></brm-anchor-panel>` : nothing}
            </div>
          </div>
          <div class="col right">
            <brm-event-stream .events=${this.events} voiceButtons .unsupported=${this.engineUnsupported}></brm-event-stream>
            <brm-marker-bar .markers=${this.markers}></brm-marker-bar>
            ${this.vhfUrl && this.sourceMode === 'live' ? html`<brm-vhf dualWatch .url=${this.vhfUrl} .station=${this.vhfStation}></brm-vhf>` : nothing}
            <brm-operation-log .events=${this.opEvents}></brm-operation-log>
            <brm-command-log .entries=${this.commandLog}></brm-command-log>
          </div>
        </div>
      </div>
    `;
  }

  private renderSimple() {
    const s = this.shipState;
    const cfg = this.config;
    const sc = this.activeScenario;
    const frozen = s.flags?.frozen ?? false;
    switch (this.simplePhase) {
      case 'select':
        return html`<div class="simple">
          <div class="stage select">
            <div class="panel">
              <h2>選擇練習</h2>
              <div class="sum-note">${this.simpleSelectTab === 'list' ? '選擇情境後按「載入」進入簡報' : '輸入當次航次的泊位、潮汐、預報風與拖船數,按「組題並載入」進入簡報'};練習中以 BRM 標記鈕記錄觀察,結束後顯示自動講評摘要並可下載紀錄。</div>
              <div class="sum-note">${this.hasReceived ? `核心:${cfg.name},模擬時間 ${formatSimTime(s.t)}` : '等待核心資料(未連線時可切換示範模式)'}</div>
              <div class="seg select-tab" role="tablist" aria-label="練習來源">
                <button role="tab" class=${this.simpleSelectTab === 'list' ? 'active' : ''} aria-selected=${this.simpleSelectTab === 'list'} @click=${() => (this.simpleSelectTab = 'list')}>情境清單</button>
                <button role="tab" class=${this.simpleSelectTab === 'rehearsal' ? 'active' : ''} aria-selected=${this.simpleSelectTab === 'rehearsal'} @click=${() => (this.simpleSelectTab = 'rehearsal')}>靠離泊預演</button>
              </div>
            </div>
            ${this.simpleSelectTab === 'list'
              ? html`<brm-scenario-panel simple .scenarios=${this.scenarios} .activeId=${sc?.id ?? ''} .rejection=${this.scenarioRejection} .busy=${this.loadPending}></brm-scenario-panel>`
              : html`<brm-berthing-rehearsal-panel .rejection=${this.scenarioRejection} .busy=${this.loadPending}></brm-berthing-rehearsal-panel>`}
          </div>
        </div>`;
      case 'briefing':
        return html`<div class="simple">
          <div class="stage briefing">
            <h2>${sc?.id} ${sc?.name} <span class="sum-note">${sc ? `${sc.shipId} · ${loadingLabel(sc.loading)}` : ''}${s.scenario?.parameterSetVersion ? ` · 參數集 ${s.scenario.parameterSetVersion}` : ''}</span></h2>
            <div class="big briefing-text">${sc ? briefingText(sc) : ''}${sc && (sc.briefingDoc.roles.length > 0 || sc.briefingDoc.attachments.length > 0)
                ? html`<div class="brief-meta">
                    ${sc.briefingDoc.roles.length > 0 ? html`<div>角色:${sc.briefingDoc.roles.map((r) => `${ROLE_LABEL[r.role] ?? r.role}(${PLAYED_BY_LABEL[r.playedBy] ?? r.playedBy}${r.required ? ',必要' : ''})`).join('、')}${sc.briefingDoc.minParticipants !== undefined ? ` · 最少 ${sc.briefingDoc.minParticipants} 人` : ''}</div>` : nothing}
                    ${sc.briefingDoc.attachments.length > 0 ? html`<div>附件:${sc.briefingDoc.attachments.map((a) => a.title).join('、')}</div>` : nothing}
                  </div>`
                : nothing}${sc ? keyed(sc.id, html`<brm-briefing-block large .briefing=${sc.briefingDoc} .scenarioId=${sc.id}></brm-briefing-block>`) : nothing}</div>
            <brm-session-info-panel compact .simUtc=${s.utc ?? ''} .submitted=${this.sessionInfo}></brm-session-info-panel>
            <brm-recording-panel .status=${this.recStatus} .summaries=${this.recSummaries} .settings=${this.recSettings} .supported=${this.recSupported} .baseUrl=${this.mediaUrl}></brm-recording-panel>
            <div class="actions">
              <button class="primary start" @click=${this.simpleStart}>開始練習</button>
              ${this.sessionInfo?.restHoursConfirmation
                ? html`<span class="sum-note rest-ok">休息時間已由 ${this.sessionInfo.restHoursConfirmation.confirmedBy} 確認(${this.sessionInfo.restHoursConfirmation.compliant ? '符合' : '不符合'})</span>`
                : html`<span class="sum-note rest-warning" title="規劃書第 5.5 節:不阻擋,是否照常開始由訓練負責人決策">尚未送出休息時間確認(STCW A-VIII/1);可照常開始,由訓練負責人決策</span>`}
              <button @click=${this.simpleNew}>返回</button>
              ${this.rehearsal ? html`<button class="download-yaml" @click=${this.downloadRehearsalYaml}>下載情境 YAML</button>` : nothing}
              <span class="sum-note">${this.rehearsal ? '靠離泊預演組題已以內嵌情境送核心並凍結' : '核心已載入情境並凍結'};按「開始練習」恢復執行</span>
            </div>
          </div>
        </div>`;
      case 'running': {
        const simpleOverlay = this.liveOverlay();
        // 纜繩與錨的精簡面板(第四十三輪 B、C;出現規則見 lib/simple-controls.ts):帶領者扮演船艏 / 船艉 / 錨作業人員,照學員的口令按
        const simpleMoor = this.mooringContext(simpleOverlay);
        // 主機起動空氣(第三十八輪;state.engine.startsRemaining,舊紀錄沒有時不顯示):下方說明的第二行,與完整教官站的真值面板同一句
        const simpleAir = this.hasReceived ? startAirReadout(s, { reference: !s.truth }) : null;
        // 頂列右側的狀態徽章(第三十九輪):擱淺 → 警報未確認 → BNWAS → 已凍結 → 階段 → 故障,放不下的收成「+N」
        const stripItems = this.stripBadgeLayout(s);
        return html`<div class="simple">
          <div class="stage running ${this.lastVoice ? 'has-voice' : ''}">
            <div class="strip" style="--strip-tight: ${this.stripTight}" data-strip-tight=${this.stripTight}>
              <div class="sline">
                <div class="vals">
                  <span><span class="l">模擬時間</span><span class="v ${frozen ? 'caution' : ''}">${formatSimTime(s.t)}</span></span>
                  <span><span class="l">HDG</span><span class="v">${formatHeading(s.heading)}</span></span>
                  <span><span class="l">ROT</span><span class="v">${formatRot(s.rot)}</span></span>
                  <span><span class="l">STW / SOG</span><span class="v">${formatKnots(s.stw)} / ${formatKnots(s.sog)}</span></span>
                  <span><span class="l">舵</span><span class="v">${formatRudder(s.rudder)}</span></span>
                  <span><span class="l">車鐘</span><span class="v">${s.telegraph}</span></span>
                  <span><span class="l">UKC</span><span class="v ${s.depthBelowKeel <= 1 ? 'alarm' : ''}">${formatMeters(s.depthBelowKeel)} m</span></span>
                </div>
                <div class="sbadges" data-strip-badges>
                  <div class="sblist ${this.stripOverflow ? 'overflow' : ''}">
                    ${stripItems.map((it) =>
                      it.more
                        ? html`<span class="sbadge more ${it.more.tone}" data-strip-badge="more" title=${it.title}>${it.text}</span>`
                        : html`<span class="sbadge ${it.badge.tone}" data-strip-badge=${it.badge.key} title=${it.title}>${it.text}</span>`,
                    )}
                  </div>
                </div>
              </div>
            </div>
            ${this.lastVoice ? html`<div class="voice-banner">${this.voicePlaying ? '▶ ' : ''}${this.lastVoice}</div>` : nothing}
            <brm-track-plot .state=${s} .config=${cfg} .history=${this.history} .noData=${!this.hasReceived} .overlay=${simpleOverlay} .targets=${s.targets} .alarmTargets=${this.alarmTargets}></brm-track-plot>
            <div class="side">
              <brm-marker-bar large .markers=${this.markers}></brm-marker-bar>
              ${this.vhfUrl && this.sourceMode === 'live' ? html`<brm-vhf compact dualWatch .url=${this.vhfUrl} .station=${this.vhfStation}></brm-vhf>` : nothing}
              <div class="ctl-stack">
                ${s.tugs && s.tugs.length > 0 ? html`<brm-tug-panel compact .tugs=${s.tugs} .defs=${simpleOverlay?.tugDefs ?? sc?.tugs ?? []} .epoch=${this.exerciseEpoch}></brm-tug-panel>` : nothing}
                ${simpleMooringPanelVisible(s.berth) ? html`<brm-mooring-panel compact .berth=${s.berth ?? null} .geometry=${simpleMoor.geometry ?? null} .lineDefs=${simpleMoor.lines} .events=${this.events} .simTime=${s.t}></brm-mooring-panel>` : nothing}
                ${simpleAnchorPanelVisible(sc, s.anchors) ? html`<brm-anchor-panel compact .anchors=${s.anchors ?? []}></brm-anchor-panel>` : nothing}
                <brm-steering-panel compact .state=${this.hasReceived ? s : null}></brm-steering-panel>
                <brm-recording-panel compact .status=${this.recStatus} .summaries=${this.recSummaries} .settings=${this.recSettings} .supported=${this.recSupported} .baseUrl=${this.mediaUrl}></brm-recording-panel>
              </div>
              <brm-alert-monitor compact .alerts=${s.alerts ?? []} .bnwas=${s.bnwas} .events=${this.events} .simTime=${s.t} .unsupported=${this.alertsUnsupported}></brm-alert-monitor>
              <brm-timeline-panel compact .timeline=${sc?.timeline ?? []} .events=${this.events} .scenarioStatus=${s.scenario ?? null} .assessment=${sc?.assessment ?? null} .simTime=${s.t} .unsupported=${this.engineUnsupported}></brm-timeline-panel>
              <brm-operation-log .events=${this.opEvents} .max=${50}></brm-operation-log>
            </div>
            <div class="actions">
              <button class="freeze ${frozen ? 'frozen' : ''}" @click=${this.simpleToggleFreeze}>${frozen ? '恢復' : '凍結'}</button>
              <button class="end ${this.confirmEnd ? 'danger' : ''}" @click=${this.simpleEnd}>${this.confirmEnd ? '再按一次確認結束' : '結束練習'}</button>
              <span class="sum-note"
                >${sc?.id} ${sc?.name} · 標記 ${this.markers.length} 筆 · 快速鍵 1–5${simpleAir
                  ? html`<span class="start-air" data-start-air title=${simpleAir.title}><span class=${simpleAir.low ? 'alarm' : ''}>${simpleAir.text}</span></span>`
                  : nothing}</span
              >
            </div>
          </div>
        </div>`;
      }
      case 'ended':
        return html`<div class="simple">
          <div class="stage ended">
            <h2>練習結束 — ${sc?.id} ${sc?.name}</h2>
            <div class="panel">
              <div class="panel-title"><span>自動講評摘要 DEBRIEF</span><span class="zh">${this.coreSummary ? `核心評分${this.coreSummary.final ? '(定稿)' : ''}${this.coreSummary.parameterSet?.version ? ` · 參數集 ${this.coreSummary.parameterSet.version}` : ''}` : '本地推導(核心未回覆 summary)'}</span></div>
              <brm-debrief-summary large .summary=${this.debriefSummary} .coreSummary=${this.coreSummary} .countdowns=${sc?.assessment ? requiredCountdowns(sc.assessment, this.events, this.endedSimTime ?? s.t) : []}></brm-debrief-summary>
              ${sc ? html`<brm-briefing-block large mode="debrief" .briefing=${sc.briefingDoc}></brm-briefing-block>` : nothing}
            </div>
            <brm-marker-bar .markers=${this.markers}></brm-marker-bar>
            <div class="actions">
              <button class="primary download" @click=${this.downloadRecord}>下載紀錄 JSON</button>
              <button class="open-report" @click=${this.openReport}>講評報告</button>
              <button @click=${this.simpleNew}>新練習</button>
              <span class="sum-note">紀錄含狀態抽樣(每 ${this.sampler.currentInterval_s} s)、學員操作、BRM 標記、指令與摘要;可在教官站的重播檢視開啟</span>
            </div>
          </div>
        </div>`;
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'brm-instructor-app': InstructorApp;
  }
}
