// 完整教官模式「情境編輯」分頁(規劃書第 9.1 節「教官依範本組出新練習(環境、目標船、2 個故障、評估規則)≤30 分鐘」;R4;第 14 章教官第 2 列):
// 選範本(任一既有情境的 YAML 原文或空白範本)→ 編輯基本資料、船與裝載、初始狀態、環境、簡報角色/附件、感測器/警報/BNWAS、
// 目標船、時間表(新增故障/一般項目、逐項編輯)、航線、區域、評估規則(硬性失敗/容許帶/必要事件/設定)、拖船/錨/泊位/岸壁 →
// 即時以 parseScenario 與編輯器檢查顯示問題清單 → 「下載 YAML」或「載入核心」(scenario-editor-load 事件;教官站以 loadScenario args.scenario
// 內嵌送核心,沿用 loadScenarioSummary 的樂觀切換與 scenarioLoadRejected 還原)。草稿每次修改存 localStorage(船上離線;重新整理後還原)。
// 草稿模型與輸出見 lib/scenario-editor.ts;擴充區段的表單在 scenario-editor-sections.ts;未被表單涵蓋的欄位原樣保留。
// 第二十一輪:「海圖點選編輯」面板(scenario-editor-plot.ts;第二組面板最上方,由航線/區域/船與初始/目標船的「在圖上編輯」鈕開啟):
// 內嵌 <brm-track-plot editable> 以示意幾何為底圖點選新增/拖曳/右鍵刪除/方向鍵微調航點、頂點、自船與目標船初始位置,與表格雙向同步。
// 第二十九輪:版面依寬度調整(1366 / 1536 寬的教官筆電上固定三欄會擠壓標籤與輸入框):欄數看編輯器寬度(三欄 / 兩欄 / 一欄),
// 面板內的欄位格線看面板寬度(一列一至三組「標籤 + 輸入」);規則寫在樣式開頭的註解與 docs/design/scenario-engine.md 第 6.1 節「版面」。

import { LitElement, html, css, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { tileStyles } from '../shared.js';
import { instructorStyles } from './instructor-shared.js';
import { renderRejection } from './scenario-panel.js';
import { downloadText } from '../../lib/download.js';
import { faultKindNote } from '../../lib/instructor-command.js';
import { loadScenarioSources, loadingLabel, type ScenarioSummary } from '../../lib/scenario.js';
import { HARD_FAIL_RULE_LABEL } from '../../lib/assessment.js';
import type { ScenarioLoadRejection } from '../../lib/sim-event.js';
import { SHIP_IDS, TELEGRAPH_POSITIONS, type LoadingCondition, type ShipId, type TelegraphPosition } from '../../types/state.js';
import {
  ASSESSMENT_SETTING_KEYS,
  BAND_METRICS,
  HARD_FAIL_RULES,
  PHASES,
  SIMPLE_HARD_FAILS,
  TARGET_MODES,
  TARGET_MODE_LABEL,
  TARGET_SHIP_TYPES,
  addBand,
  addFaultItem,
  addHardFail,
  addTarget,
  addTimelineItem,
  blankDraft,
  clearDraft,
  dayNightLabel,
  describeTimeline,
  faultOptions,
  fromYaml,
  hardFailText,
  hasHardFail,
  intFromText,
  loadDraft,
  numberOrRefFromText,
  numberOrRefText,
  parseObjectText,
  patchBand,
  patchTarget,
  removeBand,
  removeHardFail,
  removeTarget,
  removeTimelineItem,
  saveDraft,
  setHardFail,
  validateDraft,
  type DraftEnvironment,
  type DraftGeneral,
  type DraftInitial,
  type DraftShip,
  type DraftStorage,
  type DraftTarget,
  type DraftValidation,
  type FaultItemSpec,
  type NumberOrRef,
  type Patch,
  type ScenarioDraft,
  stripUndefined,
} from '../../lib/scenario-editor.js';
import {
  checked,
  renderAssessmentExtras,
  renderBriefingSection,
  renderEnvironmentExtras,
  renderExternalSection,
  renderPosition,
  renderRouteSection,
  renderSensorsSection,
  renderTimelineItemEditor,
  renderZonesSection,
  textOf,
  plotEditButton,
  type EditorHost,
} from './scenario-editor-sections.js';
import { renderPlotEditor } from './scenario-editor-plot.js';
import type { PlotEditTarget } from '../../lib/scenario-editor-plot.js';

/** 「載入核心」事件內容(與靠離泊預演結果相同的用法:summary 供樂觀切換,scenario 為 loadScenario args.scenario)。 */
export interface ScenarioEditorResult {
  id: string;
  scenario: Record<string, unknown>;
  yaml: string;
  summary: ScenarioSummary;
}

export type ScenarioEditorLoadEvent = CustomEvent<ScenarioEditorResult>;

const LOADINGS: readonly LoadingCondition[] = ['full', 'ballast', 'intermediate'];

interface FaultForm {
  id: string;
  name: string;
  fault: string;
  trigger: 'time' | 'manual' | 'condition';
  atLeast: string;
  condition: string;
  args: string;
  recordOnly: boolean;
  phase: string;
  message: string;
}

interface HardFailForm {
  rule: string;
  value: string;
}

@customElement('brm-scenario-editor')
export class ScenarioEditor extends LitElement {
  static override styles = [
    tileStyles,
    instructorStyles,
    css`
      /* ---------------------------------------------------------------- 版面(第二十九輪 L1;docs/design/scenario-engine.md 第 6.1 節「版面」)
         教官筆電常見的有效寬度是 1366(1366×768)與 1536(1920×1080 在 Windows 125 % 縮放)。固定三欄時每欄只有 447–504 px,
         標籤被擠成逐字換行、輸入框只剩約 30 px、面板內容超出面板。現在分兩層依「容器寬度」調整(container query,不看視窗寬度):
         1. 欄數看編輯器本身的寬度(brm-editor):≥ 1800 px 三欄、1150–1800 px 兩欄、更窄一欄;每欄至少約 570 px。
            三組面板(DOM 順序即閱讀順序):甲 = 範本 → 基本資料 → 船與初始狀態 → 環境 → 環境進階 → 簡報 → 感測器;
            乙 = (海圖點選編輯)→ 目標船 → 時間表 → 航線 → 區域;丙 = 評估規則 → 拖船/錨/泊位/岸壁 → 驗證與輸出。
            三欄:甲 | 乙 | 丙 各自捲動;兩欄:左 = 甲,右 = 乙接丙(.col-rest 合成同一個捲動欄);一欄:甲、乙、丙依序往下,整個編輯器一起捲動。
         2. 面板內的欄位格線看面板本身的寬度(brm-panel):≥ 520 px 一列兩組「標籤 + 輸入」,更窄一列一組;
            目標船 / 容許帶列在 ≥ 780 px 時一列三組(2560 寬三欄時與原本相同)。
         標籤一律不換行(欄寬取該格線最長的標籤),輸入欄平分剩餘寬度;一列塞多個小輸入的 .pair 有最小寬度、放不下就換列。
         端對端案例(tests/e2e/specs/08-scenario-editor.spec.ts「情境編輯器版面」)在 1366 / 1536 / 1920 寬量測不溢出、不逐字換行、輸入框不被擠壓或裁切。 */
      :host {
        display: block;
        min-height: 0;
        height: 100%;
        overflow: hidden;
        container: brm-editor / inline-size;
      }
      :host([hidden]) {
        display: none !important;
      }
      .editor {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        /* 一欄時甲、乙丙兩組是兩個隱含列:列高取內容高度、整個編輯器一起捲動。沒有這行時兩列被壓成容器高度的一半
           (.col / .col-rest 的 min-height: 0),乙丙組畫在甲組上面、甲組的控制項點不到(第二十九輪審查;1366×768 在 125 % 縮放 = 1093 px 寬就會進入一欄) */
        grid-auto-rows: max-content;
        align-content: start;
        gap: 6px;
        height: 100%;
        min-height: 0;
        overflow-y: auto;
      }
      .col,
      .col-rest {
        display: flex;
        flex-direction: column;
        gap: 6px;
        min-width: 0;
        min-height: 0;
      }
      .col-rest > .col {
        flex: 0 0 auto;
      }
      @container brm-editor (min-width: 1150px) {
        .editor {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          grid-template-rows: minmax(0, 1fr);
          overflow: visible;
        }
        .editor > .col,
        .col-rest {
          overflow-y: auto;
        }
      }
      @container brm-editor (min-width: 1800px) {
        .editor {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
        .col-rest {
          display: contents;
          overflow: visible;
        }
        .col-rest > .col {
          overflow-y: auto;
        }
      }
      .panel {
        flex: 0 0 auto;
        min-width: 0;
        container: brm-panel / inline-size;
      }

      /* ---------------------------------------------------------------- 欄位格線:.form、fieldset、.row(子項依序為 標籤、輸入、標籤、輸入 …) */
      .form,
      fieldset,
      .row {
        grid-template-columns: auto minmax(0, 1fr);
      }
      @container brm-panel (min-width: 520px) {
        .form,
        fieldset,
        .row.g4,
        .row.target,
        .row.band {
          grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr);
        }
        /* 兩組一列時,目標船的船型選單佔滿第二列(其後「位置」整列),航點的名稱佔滿第一列:每一列都排滿,不留孤立的半列 */
        .row.target .t-type {
          grid-column: 2 / -1;
        }
      }
      @container brm-panel (min-width: 780px) {
        .row.target,
        .row.band {
          grid-template-columns: auto minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr);
        }
        .row.target .t-type {
          grid-column: auto;
        }
        /* 三組一列:位置佔前兩組的寬度,同列最後一組放「長/寬」 */
        .row.target .full-span {
          grid-column: 2 / 5;
        }
      }
      .form .full,
      fieldset .full,
      .row .full {
        grid-column: 1 / -1;
      }
      /* 標籤之後佔滿該列其餘欄位(初始位置、風/流、目標船與航點的位置、故障選單、必要事件的 項目/目標/航點 …);標籤固定在第一欄,
         否則自動排位可能把標籤留在上一列的後半、輸入掉到下一列 */
      .full-span {
        grid-column: 2 / -1;
      }
      label:has(+ .full-span) {
        grid-column-start: 1;
      }
      /* 佔兩欄(一組「標籤 + 輸入」的寬度):觸發條件的值、只記錄勾選、無潮汐/常數流的說明 */
      .span2 {
        grid-column: span 2;
      }
      /* 同一列後半沒有其他欄位的輸入(其後是整列的說明、文字區塊或佔整列的欄位):佔滿該列,placeholder 與參數引用看得完整 */
      .form .mmsi,
      .form .start-utc,
      .form .b-planning,
      fieldset.settings .as-minCpa,
      .row.wp .wp-name {
        grid-column: 2 / -1;
      }
      fieldset {
        border: 1px solid var(--ob-border);
        border-radius: 4px;
        padding: 4px 8px;
        margin: 0;
        min-width: 0;
        display: grid;
        gap: 4px 8px;
        font-size: 12px;
        align-items: center;
      }
      /* 升沉/縱搖(ship.seakeeping):標籤較長(k_yy/L、GM_L),一列一個欄位,placeholder(預設值/估計值)才看得完整 */
      fieldset.seakeeping {
        grid-template-columns: auto minmax(0, 1fr);
      }
      legend {
        color: var(--ob-text-muted);
        font-size: 11px;
        padding: 0 4px;
      }
      fieldset.settings {
        margin-top: 4px;
      }
      .row {
        display: grid;
        gap: 4px 6px;
        align-items: center;
        font-size: 12px;
        border: 1px solid var(--ob-border);
        border-radius: 4px;
        padding: 4px 6px;
      }
      .form label,
      fieldset label,
      .row label {
        color: var(--ob-text-secondary);
        white-space: nowrap;
      }
      /* 整列的標籤(文字區塊的標題、勾選列)可以換行 */
      .form label.full,
      fieldset label.full,
      .row label.full,
      label.pair {
        white-space: normal;
      }
      input:not([type='checkbox']),
      select,
      textarea {
        width: 100%;
        min-width: 0;
      }
      /* 文字區塊只能上下拉(左右拉會超出面板);流場網格的 u_kn / v_kn 維持等寬字,方便對齊每列數值 */
      textarea {
        resize: vertical;
      }
      .form textarea {
        min-height: 48px;
        font: inherit;
        font-size: 12px;
      }

      /* ---------------------------------------------------------------- .pair:一格內並排的小輸入、單位、按鈕;各有最小寬度,放不下就換列 */
      .pair {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
        min-width: 0;
      }
      .pair > input:not([type='checkbox']),
      .pair > select {
        flex: 1 1 72px;
        width: auto;
        min-width: 72px;
      }
      /* 數值輸入(type=number 含上下鈕,或 inputmode=decimal 可填參數引用):56 px 可完整顯示 3–5 位數 */
      .pair > input[type='number'],
      .pair > input[inputmode='decimal'] {
        flex-basis: 56px;
        min-width: 56px;
      }
      .pair > button,
      .pair > span.pair {
        flex: 0 0 auto;
        white-space: nowrap;
      }
      /* 勾選列(橫搖 / 升沉縱搖 / 船間交互作用 / 浪的「啟用」)沿用 .pair 時勾選框不可被拉成整列寬 */
      .pair input[type='checkbox'] {
        width: auto;
        flex: 0 0 auto;
      }
      .pair span {
        color: var(--ob-text-muted);
        white-space: nowrap;
        font-size: 11px;
      }
      /* 勾選框 + 說明文字:不換列;最後一段文字在剩餘寬度內換行(前面的短標題如「檢查點」不被擠壓) */
      label.pair {
        flex-wrap: nowrap;
      }
      label.pair > span {
        flex: 0 0 auto;
      }
      label.pair > span:last-child {
        flex: 0 1 auto;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      /* 位置(自船、目標船、航點、區域頂點):座標系選單取內容寬;兩個座標一組,經緯度到小數 5 位(約 9 個字)要 96 px 才看得完整;
         放不下時座標一組整個換到下一列 */
      .pair > select.pos-mode {
        flex: 0 0 auto;
        min-width: 0;
      }
      .pair > .pos-xy {
        flex: 1 1 236px;
      }
      .pair.pos-xy > input:not([type='checkbox']) {
        flex-basis: 96px;
        min-width: 96px;
      }
      /* 範本列與「新增硬性失敗」列:標籤、選單(與輸入)、按鈕並排,窄時按鈕換到下一列 */
      .panel.template .form,
      .form.hf-form {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
      }
      .panel.template .form > select,
      .form.hf-form > select,
      .form.hf-form > input {
        flex: 1 1 140px;
        width: auto;
        min-width: 120px;
      }
      .panel.template .form > button,
      .form.hf-form > button {
        flex: 0 0 auto;
        white-space: nowrap;
      }
      .row .vertices,
      .row .actions,
      .tl-editor .actions {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .tl-editor {
        margin-top: 4px;
      }
      .tl-editor .row.action .pair > input {
        flex: 1 1 120px;
      }
      .list .item .edit-body {
        flex-basis: 100%;
        min-width: 0;
        max-width: 100%;
      }
      .list .item {
        flex-wrap: wrap;
      }
      .list .item .text {
        overflow-wrap: anywhere;
      }
      /* 列尾(說明在左、按鈕在右):說明可換行(含沒有空白的長字串),按鈕不被擠壓 */
      .row .tail {
        grid-column: 1 / -1;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 6px;
      }
      .row .tail > :first-child {
        flex: 1 1 auto;
        min-width: 0;
      }
      .row .tail > :last-child {
        flex: 0 0 auto;
      }
      .hint {
        overflow-wrap: anywhere;
      }
      .item .text .sub {
        color: var(--ob-text-muted);
        font-size: 11px;
      }
      .item .text .bad {
        font-size: 11px;
      }
      button.small {
        min-height: 22px;
        padding: 1px 6px;
        font-size: 11px;
      }
      .issues {
        font-size: 12px;
        display: flex;
        flex-direction: column;
        gap: 2px;
        overflow-wrap: anywhere;
      }
      .issues .issue {
        color: var(--ob-alarm-ink);
      }
      .issues .warning {
        color: var(--ob-warning-ink);
      }
      .issues .ok {
        color: var(--ob-ok-ink);
      }
      .error {
        color: var(--ob-warning-ink);
        font-size: 12px;
        overflow-wrap: anywhere;
      }
      .rejected {
        font-size: 11px;
        color: var(--ob-alarm-ink);
        border: 1px solid var(--ob-alarm-ink);
        border-radius: 3px;
        padding: 4px 6px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .rejected .title {
        font-weight: 600;
      }
      .rejected ul {
        margin: 0;
        padding-left: 16px;
      }
      .rejected .muted {
        color: var(--ob-text-muted);
      }
      pre.yaml {
        margin: 0;
        max-height: 320px;
        overflow: auto;
        font-size: 11px;
        background: var(--ob-bg-surface-raised);
        border: 1px solid var(--ob-border);
        border-radius: 3px;
        padding: 4px 6px;
        white-space: pre;
      }
      .checks {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 12px;
        font-size: 12px;
      }
      .checks label {
        display: inline-flex;
        gap: 4px;
        align-items: center;
      }
      .plot-editor .plot {
        display: block;
        height: 340px;
        min-height: 240px;
        resize: vertical;
        overflow: hidden;
      }
      .plot-editor .panel-title select {
        max-width: 220px;
      }
      .field-gen {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .field-gen .pair > input:not([type='checkbox']) {
        width: 64px;
        min-width: 64px;
        flex: 0 0 auto;
      }
      .field-gen .pair span {
        white-space: nowrap;
      }
    `,
  ];

  /** 教官站已載入的情境清單(範本選單) */
  @property({ attribute: false }) scenarios: ScenarioSummary[] = [];
  /** 範本 YAML 原文(鍵 = ScenarioSummary.path);null = 建置時匯入的 data/scenarios */
  @property({ attribute: false }) sources: Record<string, string> | null = null;
  /** 核心拒絕上一次「載入核心」的原因;null = 無 */
  @property({ attribute: false }) rejection: ScenarioLoadRejection | null = null;
  /** 已送 loadScenario、等待核心結果 */
  @property({ type: Boolean }) busy = false;
  /** 草稿儲存(測試注入;undefined = 瀏覽器 localStorage) */
  @property({ attribute: false }) storage: DraftStorage | null | undefined = undefined;

  @state() private draft: ScenarioDraft = blankDraft();
  @state() private validation: DraftValidation = validateDraft(this.draft);
  @state() private templateChoice = '';
  @state() private restored = false;
  @state() private saved = true;
  @state() private error = '';
  @state() private showYaml = false;
  @state() private fault: FaultForm = { id: '', name: '', fault: 'steeringGear', trigger: 'time', atLeast: '300', condition: '', args: '', recordOnly: false, phase: 'degraded', message: '' };
  @state() private hardFailForm: HardFailForm = { rule: 'cpa', value: '0.3' };
  /** 展開中的子編輯器(時間表項目 item:<index>、區域頂點 zone:<index>) */
  @state() private open: ReadonlySet<string> = new Set();
  /** 海圖點選編輯的對象(null = 面板關閉) */
  @state() private plotTarget: PlotEditTarget | null = null;
  /** 圖上選取中的把手鍵 */
  @state() private plotSelected: string | null = null;

  private readonly faults = faultOptions();

  /** 擴充區段(scenario-editor-sections.ts)讀寫草稿的介面;每次呼叫都讀最新的 this.draft。 */
  private readonly host: EditorHost = this.makeHost();

  private makeHost(): EditorHost {
    const el = this;
    return {
      get draft() {
        return el.draft;
      },
      setDraft: (d) => el.setDraft(d),
      fail: (message) => (el.error = message),
      isOpen: (key) => el.open.has(key),
      toggle: (key) => el.toggleOpen(key),
      get plotTarget() {
        return el.plotTarget;
      },
      setPlotTarget: (t) => {
        el.plotTarget = t;
        el.plotSelected = null;
      },
      get plotSelected() {
        return el.plotSelected;
      },
      setPlotSelected: (key) => (el.plotSelected = key),
    };
  }

  /** 海圖點選編輯的對象(測試用) */
  get plotEditTarget(): PlotEditTarget | null {
    return this.plotTarget;
  }

  private toggleOpen(key: string): void {
    const next = new Set(this.open);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.open = next;
  }

  /** 目前草稿(測試用) */
  get value(): ScenarioDraft {
    return this.draft;
  }

  /** 目前驗證結果(測試用) */
  get lastValidation(): DraftValidation {
    return this.validation;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const stored = loadDraft(this.storageArg());
    if (stored) {
      this.draft = stored;
      this.validation = validateDraft(stored);
      this.templateChoice = stored.template;
      this.restored = true;
    }
    this.fault = { ...this.fault, id: this.nextFaultId() };
  }

  private storageArg(): DraftStorage | null | undefined {
    return this.storage;
  }

  /** 選單的值以 data-value 給:Lit 依文件順序提交,.value 會在動態 <option> 渲染前提交而失效,故每次渲染後再同步。 */
  override updated(): void {
    for (const sel of this.renderRoot.querySelectorAll<HTMLSelectElement>('select[data-value]')) {
      const want = sel.dataset['value'] ?? '';
      if (sel.value !== want) sel.value = want;
    }
  }

  private patchFault(p: Partial<FaultForm>): void {
    this.fault = { ...this.fault, ...p };
  }

  private setDraft(d: ScenarioDraft): void {
    this.draft = d;
    this.validation = validateDraft(d);
    this.restored = false;
    this.error = '';
    this.saved = this.storage === undefined ? saveDraft(d) : saveDraft(d, this.storage);
  }

  private nextFaultId(): string {
    const ids = new Set(this.draft.timeline.map((t) => String(t['id'] ?? '')));
    for (let i = 1; ; i++) if (!ids.has(`fault${i}`)) return `fault${i}`;
  }

  // ------------------------------------------------------------ 範本
  private applyTemplate(): void {
    try {
      if (this.templateChoice === '') {
        this.setDraft(blankDraft());
      } else {
        const s = this.scenarios.find((x) => x.id === this.templateChoice);
        if (!s) throw new Error(`找不到情境 ${this.templateChoice}`);
        const text = (this.sources ?? loadScenarioSources())[s.path];
        if (text === undefined) throw new Error(`找不到 ${s.path} 的 YAML 原文`);
        const d = fromYaml(text, s.id);
        // 新練習預設以範本 id 加後綴,避免紀錄檔名與範本相同
        this.setDraft({ ...d, general: { ...d.general, id: `${d.general.id}_edit` } });
      }
      this.fault = { ...this.fault, id: this.nextFaultId() };
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  private resetDraft(): void {
    if (this.storage === undefined) clearDraft();
    else clearDraft(this.storage);
    this.templateChoice = '';
    this.setDraft(blankDraft());
    this.fault = { ...this.fault, id: this.nextFaultId() };
  }

  // ------------------------------------------------------------ 欄位
  private patchGeneral(p: Patch<DraftGeneral>): void {
    this.setDraft({ ...this.draft, general: stripUndefined({ ...this.draft.general, ...p }) as DraftGeneral });
  }

  private patchInitial(p: Patch<DraftInitial>): void {
    this.setDraft({ ...this.draft, initial: stripUndefined({ ...this.draft.initial, ...p }) as DraftInitial });
  }

  private patchEnv(p: Patch<DraftEnvironment>): void {
    this.setDraft({ ...this.draft, environment: stripUndefined({ ...this.draft.environment, ...p }) as DraftEnvironment });
  }

  private num(ev: Event): NumberOrRef | undefined {
    return numberOrRefFromText(textOf(ev));
  }

  // ------------------------------------------------------------ 故障
  private addFault(): void {
    const f = this.fault;
    try {
      const id = f.id.trim();
      if (!id) throw new Error('故障項目需有 id');
      if (this.draft.timeline.some((t) => t['id'] === id)) throw new Error(`時間表 id 重複:${id}`);
      let trigger: FaultItemSpec['trigger'];
      if (f.trigger === 'manual') trigger = { kind: 'manual' };
      else if (f.trigger === 'time') {
        const t = Number(f.atLeast);
        if (!Number.isFinite(t) || t < 0) throw new Error('觸發時間需為 ≥ 0 的秒數');
        trigger = { kind: 'time', atLeast: t };
      } else {
        const when = parseObjectText(f.condition, '觸發條件');
        if (!when) throw new Error('請輸入觸發條件(YAML/JSON 物件,例如 { type: ownSpeed, lessThan: 5 })');
        trigger = { kind: 'condition', when };
      }
      const spec: FaultItemSpec = { id, fault: f.fault, trigger, recordOnly: f.recordOnly };
      if (f.name.trim()) spec.name = f.name;
      if (f.phase) spec.phase = f.phase;
      if (f.message.trim()) spec.message = f.message;
      const args = parseObjectText(f.args, '故障參數');
      if (args) spec.args = args;
      this.setDraft(addFaultItem(this.draft, spec));
      this.fault = { ...f, id: this.nextFaultId(), name: '', condition: '', args: '', message: '' };
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  /** 新增一般時間表項目(模擬時間 60 s、一則教官訊息)並展開編輯。 */
  private addGenericItem(): void {
    const index = this.draft.timeline.length;
    this.setDraft(addTimelineItem(this.draft));
    if (!this.open.has(`item:${index}`)) this.toggleOpen(`item:${index}`);
  }

  // ------------------------------------------------------------ 評估
  private addHardFailRule(): void {
    const f = this.hardFailForm;
    const rule: Record<string, unknown> = { id: '', rule: f.rule };
    const v = f.value.trim();
    try {
      switch (f.rule) {
        case 'cpa':
          if (numberOrRefFromText(v) === undefined) throw new Error('CPA 門檻需為 nm 數值或參數引用');
          rule['id'] = 'cpaHard';
          rule['lessThan'] = numberOrRefFromText(v);
          break;
        case 'ukc':
          if (numberOrRefFromText(v) === undefined) throw new Error('UKC 門檻需為 m 數值或參數引用');
          rule['id'] = 'ukcHard';
          rule['lessThan'] = { metres: numberOrRefFromText(v) };
          break;
        case 'zoneEntered':
          if (!v) throw new Error('請輸入區域 id');
          rule['id'] = `noGo_${v}`;
          rule['zoneId'] = v;
          break;
        case 'event':
          if (!v) throw new Error('請輸入事件 kind(例如 quayContact、mooringLineParted)');
          rule['id'] = v;
          rule['kind'] = v;
          break;
        default:
          rule['id'] = f.rule;
      }
      let id = String(rule['id']);
      for (let i = 2; this.draft.assessment.hardFail.some((h) => h['id'] === id); i++) id = `${rule['id']}${i}`;
      rule['id'] = id;
      this.setDraft(addHardFail(this.draft, rule));
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    }
  }

  // ------------------------------------------------------------ 輸出
  private download(): void {
    const v = this.validation;
    downloadText(`${this.draft.general.id.trim() || 'scenario'}.yaml`, v.yaml, 'application/yaml');
  }

  private load(): void {
    const v = this.validation;
    if (v.issues.length > 0) {
      this.error = `尚有問題,無法載入:${v.issues.join('; ')}`;
      return;
    }
    this.error = '';
    const detail: ScenarioEditorResult = { id: v.summary.id, scenario: v.scenario, yaml: v.yaml, summary: v.summary };
    this.dispatchEvent(new CustomEvent<ScenarioEditorResult>('scenario-editor-load', { detail, bubbles: true, composed: true }));
  }

  // ------------------------------------------------------------ 畫面
  override render() {
    const d = this.draft;
    const v = this.validation;
    return html`
      <div class="editor">
        <div class="col">
          ${this.renderTemplate()}
          ${this.renderGeneral()}
          ${this.renderShip()}
          ${this.renderEnvironment()}
          ${renderEnvironmentExtras(this.host)}
          ${renderBriefingSection(this.host)}
          ${renderSensorsSection(this.host)}
        </div>
        <!-- 第二、三組面板:兩欄時合成同一個捲動欄(右欄),三欄時 .col-rest 為 display: contents、兩組各自成欄(樣式開頭的註解) -->
        <div class="col-rest">
          <div class="col">
            ${renderPlotEditor(this.host)}
            ${this.renderTargets()}
            ${this.renderTimeline()}
            ${renderRouteSection(this.host)}
            ${renderZonesSection(this.host)}
          </div>
          <div class="col">
            ${this.renderAssessment()}
            ${renderExternalSection(this.host)}
            <div class="panel output">
              <div class="panel-title"><span>驗證與輸出 VALIDATE</span><span class="zh">parseScenario + 編輯器檢查</span></div>
              <div class="issues">
                ${v.issues.length === 0
                  ? html`<div class="ok">結構檢查通過 · ${d.ship.id} ${loadingLabel(d.ship.loading ?? 'ballast')} · 目標船 ${v.summary.stats.targets} · 時間表 ${v.summary.stats.timelineItems} 項 · 航點 ${v.summary.stats.routeWaypoints} · 區域 ${v.summary.stats.zones} · 評估規則 ${v.summary.stats.assessmentRules} 條 · 參數引用 ${v.summary.stats.paramRefs} 個</div>`
                  : v.issues.map((i) => html`<div class="issue">✖ ${i}</div>`)}
                ${v.warnings.map((w) => html`<div class="warning">⚠ ${w}</div>`)}
              </div>
              ${this.error ? html`<div class="error">${this.error}</div>` : nothing}
              ${this.rejection ? renderRejection(this.rejection) : nothing}
              <div class="btn-row">
                <button class="toggle-yaml" @click=${() => (this.showYaml = !this.showYaml)}>${this.showYaml ? '隱藏 YAML' : '預覽 YAML'}</button>
                <button class="download" @click=${this.download}>下載 YAML</button>
                <button class="primary load" ?disabled=${this.busy || v.issues.length > 0} @click=${this.load}>${this.busy ? '載入中…' : '載入核心'}</button>
              </div>
              ${this.showYaml ? html`<pre class="yaml">${v.yaml}</pre>` : nothing}
              <div class="hint">載入核心以 loadScenario args.scenario 內嵌送出(不寫檔);要加入情境清單請下載 YAML 放到 data/scenarios/ 並重新建置。</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderTemplate() {
    const d = this.draft;
    return html`<div class="panel template">
      <div class="panel-title"><span>情境編輯 SCENARIO EDITOR</span><span class="zh">依範本組出新練習(規劃書第 9.1 節)</span></div>
      <div class="form">
        <label>範本</label>
        <select class="template full-span" data-value=${this.templateChoice} @change=${(e: Event) => (this.templateChoice = textOf(e))}>
          <option value="">空白範本</option>
          ${this.scenarios.map((s) => html`<option value=${s.id}>${s.id} ${s.name}</option>`)}
        </select>
        <button class="apply-template" @click=${this.applyTemplate}>套用範本</button>
        <button class="reset-draft" @click=${this.resetDraft}>清除草稿</button>
      </div>
      <div class="hint">
        目前草稿:${d.template ? `範本 ${d.template}` : '空白範本'}${this.restored ? ' · 已自本機草稿還原' : this.saved ? ' · 已自動儲存於本機' : ' · 本機儲存不可用(草稿不會保留)'}
      </div>
    </div>`;
  }

  private renderGeneral() {
    const g = this.draft.general;
    return html`<div class="panel general">
      <div class="panel-title"><span>基本資料</span><span class="zh">id 作紀錄檔名</span></div>
      <div class="form">
        <label>id</label>
        <input class="id" type="text" .value=${g.id} @change=${(e: Event) => this.patchGeneral({ id: textOf(e) })} />
        <label>名稱</label>
        <input class="name" type="text" .value=${g.name} @change=${(e: Event) => this.patchGeneral({ name: textOf(e) })} />
        <label class="full">說明</label>
        <textarea class="description full" .value=${g.description} @change=${(e: Event) => this.patchGeneral({ description: textOf(e) })}></textarea>
        <label class="full">簡報文字(角色與附件在「簡報角色與附件」面板)</label>
        <textarea class="briefing full" .value=${g.briefing} @change=${(e: Event) => this.patchGeneral({ briefing: textOf(e) })}></textarea>
        <label>種子</label>
        <input class="seed" type="number" step="1" .value=${g.seed === undefined ? '' : String(g.seed)} @change=${(e: Event) => { const n = Number(textOf(e)); this.patchGeneral({ seed: textOf(e).trim() === '' || !Number.isFinite(n) ? undefined : Math.trunc(n) }); }} />
        <label>時間倍率</label>
        <input class="timescale" type="number" step="0.5" min="0.1" .value=${g.timeScale === undefined ? '' : String(g.timeScale)} @change=${(e: Event) => { const n = Number(textOf(e)); this.patchGeneral({ timeScale: textOf(e).trim() === '' || !Number.isFinite(n) ? undefined : n }); }} />
        <label>開始時刻 UTC(日/夜)</label>
        <input class="start-utc" type="text" placeholder="2026-11-13T01:00:00Z" .value=${g.startTimeUtc ?? ''} @change=${(e: Event) => this.patchGeneral({ startTimeUtc: textOf(e).trim() || undefined })} />
        <div class="full hint">${dayNightLabel(g.startTimeUtc, this.draft.initial.position.lon)}</div>
      </div>
    </div>`;
  }

  private renderShip() {
    const d = this.draft;
    const i = d.initial;
    return html`<div class="panel ship">
      <div class="panel-title"><span>船與初始狀態</span><span class="zh">航向 0–360、速度 kn、舵角右正</span></div>
      <div class="form">
        <label>船</label>
        <select class="ship" data-value=${d.ship.id} @change=${(e: Event) => this.setDraft({ ...this.draft, ship: { ...this.draft.ship, id: textOf(e) as ShipId } })}>
          ${SHIP_IDS.map((s) => html`<option value=${s}>${s}</option>`)}
        </select>
        <label>裝載</label>
        <select class="loading" data-value=${d.ship.loading ?? 'ballast'} @change=${(e: Event) => this.setDraft({ ...this.draft, ship: { ...this.draft.ship, loading: textOf(e) as LoadingCondition } })}>
          ${LOADINGS.map((l) => html`<option value=${l}>${loadingLabel(l)}</option>`)}
        </select>
        <label>MMSI(自船 AIS)</label>
        <input class="mmsi" type="number" step="1" min="0" max="999999999" placeholder="(未填:不送 !AIVDO)" .value=${d.ship.mmsi === undefined ? '' : String(d.ship.mmsi)} @change=${(e: Event) => this.setDraft({ ...this.draft, ship: stripUndefined({ ...this.draft.ship, mmsi: intFromText(textOf(e)) }) as DraftShip })} />
        <div class="full hint">自船 AIS !AIVDO(NMEA 閘道,類型 1/5)需要 9 位 MMSI;未填時閘道改用交船文件 particulars 的 mmsi,皆無則不送 VDO。不影響物理與雜湊</div>
        <label>初始位置</label>
        <div class="full-span pair">${renderPosition(() => this.draft.initial.position, 'own', (p) => this.patchInitial({ position: p }))}${plotEditButton(this.host, 'own-plot', { kind: 'own' }, '圖上')}</div>
        <label>航向 (°)</label>
        <input class="heading" type="number" step="1" min="0" max="360" .value=${numberOrRefText(i.heading)} @change=${(e: Event) => this.patchInitial({ heading: this.num(e) })} />
        <label>速度 (kn)</label>
        <input class="speed" type="number" step="0.1" min="0" .value=${numberOrRefText(i.speed)} @change=${(e: Event) => this.patchInitial({ speed: this.num(e) })} />
        <label>車鐘</label>
        <select class="telegraph" data-value=${i.telegraph ?? ''} @change=${(e: Event) => this.patchInitial({ telegraph: (textOf(e) || undefined) as TelegraphPosition | undefined })}>
          <option value="">(依航速)</option>
          ${TELEGRAPH_POSITIONS.map((t) => html`<option value=${t}>${t}</option>`)}
        </select>
        <label>舵角 (°)</label>
        <input class="rudder" type="number" step="1" .value=${numberOrRefText(i.rudder)} @change=${(e: Event) => this.patchInitial({ rudder: this.num(e) })} />
      </div>
    </div>`;
  }

  private renderEnvironment() {
    const e = this.draft.environment;
    const raw = (this.draft.raw['environment'] ?? {}) as Record<string, unknown>;
    // tide / waves / shipInteraction 與 current 的 table / tidal / field 在「環境進階」面板編輯
    const kept = Object.keys(raw).filter((k) => !['wind', 'current', 'waterDepth', 'visibility_nm', 'visibility', 'tide', 'waves', 'shipInteraction'].includes(k));
    return html`<div class="panel environment">
      <div class="panel-title"><span>環境</span><span class="zh">風向為來向、流向為去向;數值可用參數引用</span></div>
      <div class="form">
        <label>風 速/向/陣風</label>
        <div class="full-span pair">
          <input class="wind-speed" type="text" inputmode="decimal" .value=${numberOrRefText(e.windSpeed)} @change=${(ev: Event) => this.patchEnv({ windSpeed: this.num(ev) })} /><span>kn</span>
          <input class="wind-dir" type="text" inputmode="decimal" .value=${numberOrRefText(e.windDir)} @change=${(ev: Event) => this.patchEnv({ windDir: this.num(ev) })} /><span>°</span>
          <input class="wind-gust" type="text" inputmode="decimal" .value=${numberOrRefText(e.gustiness)} @change=${(ev: Event) => this.patchEnv({ gustiness: this.num(ev) })} /><span>陣風 0–1</span>
        </div>
        <label>流 向/速</label>
        <div class="full-span pair">
          <input class="cur-set" type="text" inputmode="decimal" .value=${numberOrRefText(e.currentSet)} @change=${(ev: Event) => this.patchEnv({ currentSet: this.num(ev) })} /><span>°</span>
          <input class="cur-drift" type="text" inputmode="decimal" .value=${numberOrRefText(e.currentDrift)} @change=${(ev: Event) => this.patchEnv({ currentDrift: this.num(ev) })} /><span>kn</span>
        </div>
        <label>水深 (m)</label>
        <input class="depth" type="text" inputmode="decimal" .value=${numberOrRefText(e.waterDepth)} @change=${(ev: Event) => this.patchEnv({ waterDepth: this.num(ev) })} />
        <label>能見度 (nm)</label>
        <input class="vis" type="text" inputmode="decimal" .value=${numberOrRefText(e.visibility_nm)} @change=${(ev: Event) => this.patchEnv({ visibility_nm: this.num(ev) })} />
        ${kept.length > 0 ? html`<div class="full hint">範本的 ${kept.join('、')} 原樣保留(不在此編輯)</div>` : nothing}
      </div>
    </div>`;
  }

  private renderTargets() {
    const d = this.draft;
    return html`<div class="panel targets">
      <div class="panel-title"><span>目標船 TARGETS</span><span class="zh">${d.targets.length} 艘;AIS/航點/腳本等細節保留範本設定</span></div>
      ${d.targets.map((t, i) => this.renderTarget(t, i))}
      <div class="btn-row"><button class="add-target" @click=${() => this.setDraft(addTarget(this.draft))}>新增目標船</button></div>
    </div>`;
  }

  private renderTarget(t: DraftTarget, i: number) {
    const patch = (p: Patch<Omit<DraftTarget, 'raw'>>) => this.setDraft(patchTarget(this.draft, i, p));
    const beh = t.raw['behaviour'];
    const extra = [
      ...Object.keys(t.raw).filter((k) => !['id', 'name', 'shipType', 'loa', 'beam', 'initial', 'behaviour'].includes(k)),
      ...(typeof beh === 'object' && beh !== null ? Object.keys(beh).filter((k) => k !== 'mode').map((k) => `behaviour.${k}`) : []),
    ];
    return html`<div class="row target" data-index=${i}>
      <label>id</label>
      <input class="t-id" type="text" .value=${t.id} @change=${(e: Event) => patch({ id: textOf(e) })} />
      <label>船名</label>
      <input class="t-name" type="text" .value=${t.name} @change=${(e: Event) => patch({ name: textOf(e) })} />
      <label>船型</label>
      <select class="t-type" data-value=${t.shipType || 'cargo'} @change=${(e: Event) => patch({ shipType: textOf(e) })}>
        ${TARGET_SHIP_TYPES.map((s) => html`<option value=${s}>${s}</option>`)}
      </select>
      <label>位置</label>
      <div class="full-span pair">${renderPosition(() => this.draft.targets[i]?.position ?? {}, 't-pos', (p) => patch({ position: p }))}${plotEditButton(this.host, 't-plot', { kind: 'target', index: i }, '圖上')}</div>
      <label>長/寬 (m)</label>
      <div class="pair">
        <input class="t-loa" type="number" step="1" .value=${numberOrRefText(t.loa)} @change=${(e: Event) => patch({ loa: this.num(e) })} />
        <input class="t-beam" type="number" step="1" .value=${numberOrRefText(t.beam)} @change=${(e: Event) => patch({ beam: this.num(e) })} />
      </div>
      <label>航向 (°)</label>
      <input class="t-heading" type="number" step="1" min="0" max="360" .value=${numberOrRefText(t.heading)} @change=${(e: Event) => patch({ heading: this.num(e) })} />
      <label>速度 (kn)</label>
      <input class="t-speed" type="number" step="0.1" min="0" .value=${numberOrRefText(t.speed)} @change=${(e: Event) => patch({ speed: this.num(e) })} />
      <label>行為</label>
      <select class="t-mode" data-value=${t.mode ?? 'hold'} @change=${(e: Event) => patch({ mode: textOf(e) })}>
        ${TARGET_MODES.map((m) => html`<option value=${m}>${m} ${TARGET_MODE_LABEL[m]}</option>`)}
        ${t.mode && !(TARGET_MODES as readonly string[]).includes(t.mode) ? html`<option value=${t.mode}>${t.mode}(未知)</option>` : nothing}
      </select>
      <div class="tail">
        <span class="hint">${extra.length > 0 ? `保留:${extra.join('、')}` : Object.keys(t.raw).length === 0 ? '新增的目標船' : '範本目標船'}</span>
        <button class="small danger t-remove" @click=${() => this.setDraft(removeTarget(this.draft, i))}>刪除</button>
      </div>
    </div>`;
  }

  private renderTimeline() {
    const rows = describeTimeline(this.draft.timeline);
    const f = this.fault;
    const def = this.faults.find((x) => x.name === f.fault);
    return html`<div class="panel timeline">
      <div class="panel-title"><span>時間表與故障 TIMELINE</span><span class="zh">${rows.length} 項(故障 ${rows.filter((r) => r.fault).length});每項可展開編輯</span></div>
      <div class="list" role="list">
        ${rows.length === 0 ? html`<div class="hint">尚無時間表項目</div>` : nothing}
        ${rows.map(
          (r) => html`<div class="item" role="listitem" data-index=${r.index}>
            <div class="text">
              <div><b>${r.id}</b>${r.name && r.name !== r.id ? ` ${r.name}` : ''}${r.fault ? html` <span class="tag unsupported">故障 ${r.faultNames.join('、')}</span>` : nothing}</div>
              <div class="sub">${r.condition} → ${r.actions}</div>
              ${r.issues.length > 0 ? html`<div class="bad">${r.issues.join('; ')}</div>` : nothing}
            </div>
            <span class="pair">
              <button class="small tl-edit" @click=${() => this.toggleOpen(`item:${r.index}`)}>${this.open.has(`item:${r.index}`) ? '收合' : '編輯'}</button>
              <button class="small danger tl-remove" @click=${() => this.setDraft(removeTimelineItem(this.draft, r.index))}>刪除</button>
            </span>
            ${this.open.has(`item:${r.index}`) ? html`<div class="edit-body">${renderTimelineItemEditor(this.host, r.index)}</div>` : nothing}
          </div>`,
        )}
      </div>
      <div class="btn-row"><button class="add-item" @click=${() => this.addGenericItem()}>新增一般項目(訊息/語音/環境…)</button></div>
      <fieldset class="fault-form">
        <legend>新增故障(src/Contracts/fault-catalogue.json)</legend>
        <label>項目 id</label>
        <input class="f-id" type="text" .value=${f.id} @change=${(e: Event) => this.patchFault({ id: textOf(e) })} />
        <label>名稱</label>
        <input class="f-name" type="text" .value=${f.name} @change=${(e: Event) => this.patchFault({ name: textOf(e) })} />
        <label>故障</label>
        <select class="f-fault full-span" data-value=${f.fault} @change=${(e: Event) => this.patchFault({ fault: textOf(e) })}>
          ${this.faults.map((x) => html`<option value=${x.name}>${x.name} ${x.label}${faultKindNote(x)}</option>`)}
        </select>
        ${def?.effect ? html`<div class="full hint">${def.effect}</div>` : nothing}
        <label>觸發</label>
        <select class="f-trigger" data-value=${f.trigger} @change=${(e: Event) => this.patchFault({ trigger: textOf(e) as FaultForm['trigger'] })}>
          <option value="time">模擬時間 t ≥</option>
          <option value="manual">教官手動觸發</option>
          <option value="condition">自訂條件</option>
        </select>
        ${f.trigger === 'time'
          ? html`<div class="span2 pair"><input class="f-time" type="number" step="30" min="0" .value=${f.atLeast} @change=${(e: Event) => this.patchFault({ atLeast: textOf(e) })} /><span>s</span></div>`
          : f.trigger === 'condition'
            ? html`<input class="f-condition span2" type="text" placeholder="{ type: ownSpeed, lessThan: 5 }" .value=${f.condition} @change=${(e: Event) => this.patchFault({ condition: textOf(e) })} />`
            : html`<span class="span2 hint">時間表面板「觸發」鈕</span>`}
        <label>階段</label>
        <select class="f-phase" data-value=${f.phase} @change=${(e: Event) => this.patchFault({ phase: textOf(e) })}>
          <option value="">(不變)</option>
          ${PHASES.map((p) => html`<option value=${p}>${p}</option>`)}
        </select>
        <label>參數</label>
        <input class="f-args" type="text" placeholder=${def?.args ? JSON.stringify(def.args) : '(無)'} .value=${f.args} @change=${(e: Event) => this.patchFault({ args: textOf(e) })} />
        <label>教官訊息</label>
        <input class="f-message" type="text" .value=${f.message} @change=${(e: Event) => this.patchFault({ message: textOf(e) })} />
        <label class="span2 pair"><input class="f-record-only" type="checkbox" .checked=${f.recordOnly} @change=${(e: Event) => this.patchFault({ recordOnly: checked(e) })} /><span>只記錄(recordOnly)</span></label>
        <div class="full btn-row"><button class="add-fault" @click=${this.addFault}>加入故障項目</button></div>
      </fieldset>
    </div>`;
  }

  private renderAssessment() {
    const d = this.draft;
    const a = d.assessment;
    const hf = this.hardFailForm;
    const raw = (d.raw['assessment'] ?? {}) as Record<string, unknown>;
    const kept = Object.keys(raw).filter((k) => !['hardFail', 'bands', 'scoring', 'required', ...ASSESSMENT_SETTING_KEYS].includes(k));
    const needsValue = hf.rule === 'cpa' || hf.rule === 'ukc' || hf.rule === 'zoneEntered' || hf.rule === 'event';
    return html`<div class="panel assessment">
      <div class="panel-title"><span>評估規則 ASSESSMENT</span><span class="zh">硬性失敗、容許帶、通過分數</span></div>
      <div class="checks">
        ${SIMPLE_HARD_FAILS.map(
          (rule) => html`<label><input class="hf-${rule}" type="checkbox" .checked=${hasHardFail(d, rule)} @change=${(e: Event) => this.setDraft(setHardFail(this.draft, rule, checked(e)))} />${HARD_FAIL_RULE_LABEL[rule] ?? rule} 硬性失敗</label>`,
        )}
      </div>
      <div class="list" role="list">
        ${a.hardFail.map((h, i) =>
          SIMPLE_HARD_FAILS.includes(String(h['rule']))
            ? nothing
            : html`<div class="item" role="listitem"><span class="text">${String(h['id'])} · ${hardFailText(h)}</span><button class="small danger hf-remove" @click=${() => this.setDraft(removeHardFail(this.draft, i))}>刪除</button></div>`,
        )}
      </div>
      <div class="form hf-form">
        <label>新增硬性失敗</label>
        <select class="hf-rule" data-value=${hf.rule} @change=${(e: Event) => (this.hardFailForm = { ...this.hardFailForm, rule: textOf(e) })}>
          ${HARD_FAIL_RULES.filter((r) => !SIMPLE_HARD_FAILS.includes(r)).map((r) => html`<option value=${r}>${HARD_FAIL_RULE_LABEL[r] ?? r}</option>`)}
        </select>
        <input class="hf-value" type="text" ?disabled=${!needsValue} placeholder=${hf.rule === 'cpa' ? 'nm' : hf.rule === 'ukc' ? 'm' : hf.rule === 'zoneEntered' ? '區域 id' : '事件 kind'} .value=${hf.value} @change=${(e: Event) => (this.hardFailForm = { ...this.hardFailForm, value: textOf(e) })} />
        <button class="hf-add" @click=${this.addHardFailRule}>加入</button>
      </div>
      <div class="panel-title"><span>容許帶</span><span class="zh">${a.bands.length} 條;fail 可寫 2x</span></div>
      ${a.bands.map((b, i) => this.renderBand(b, i))}
      <div class="btn-row"><button class="add-band" @click=${() => this.setDraft(addBand(this.draft))}>新增容許帶</button></div>
      <datalist id="band-metrics">${BAND_METRICS.map((m) => html`<option value=${m}></option>`)}</datalist>
      <div class="form">
        <label>起始分</label>
        <input class="score-start" type="text" inputmode="decimal" .value=${numberOrRefText(a.start)} @change=${(e: Event) => this.setDraft({ ...this.draft, assessment: this.withScore(this.draft.assessment, 'start', this.num(e)) })} />
        <label>通過分數</label>
        <input class="pass-mark" type="text" inputmode="decimal" .value=${numberOrRefText(a.passMark)} @change=${(e: Event) => this.setDraft({ ...this.draft, assessment: this.withScore(this.draft.assessment, 'passMark', this.num(e)) })} />
        ${kept.length > 0 ? html`<div class="full hint">範本的 ${kept.join('、')} 原樣保留</div>` : nothing}
      </div>
      ${renderAssessmentExtras(this.host)}
    </div>`;
  }

  private withScore(a: ScenarioDraft['assessment'], key: 'start' | 'passMark', v: NumberOrRef | undefined): ScenarioDraft['assessment'] {
    const out = { ...a };
    if (v === undefined) delete out[key];
    else out[key] = v;
    return out;
  }

  private renderBand(b: Record<string, unknown>, i: number) {
    const set = (key: string, ev: Event) => this.setDraft(patchBand(this.draft, i, key, key === 'id' || key === 'metric' || key === 'direction' ? textOf(ev) : numberOrRefFromText(textOf(ev))));
    const txt = (v: unknown) => (v === undefined || v === null ? '' : String(v));
    return html`<div class="row band" data-index=${i}>
      <label>id</label>
      <input class="b-id" type="text" .value=${txt(b['id'])} @change=${(e: Event) => set('id', e)} />
      <label>指標</label>
      <input class="b-metric" type="text" list="band-metrics" .value=${txt(b['metric'])} @change=${(e: Event) => set('metric', e)} />
      <label>方向</label>
      <select class="b-direction" data-value=${b['direction'] === 'below' ? 'below' : 'above'} @change=${(e: Event) => set('direction', e)}>
        <option value="above">above(越大越差)</option>
        <option value="below">below(越小越差)</option>
      </select>
      <label>警告</label>
      <input class="b-warn" type="text" inputmode="decimal" .value=${txt(b['warn'])} @change=${(e: Event) => set('warn', e)} />
      <label>失敗</label>
      <input class="b-fail" type="text" .value=${txt(b['fail'])} @change=${(e: Event) => set('fail', e)} />
      <label>扣分/失敗扣分</label>
      <div class="pair">
        <input class="b-penalty" type="text" inputmode="decimal" .value=${txt(b['penalty'])} @change=${(e: Event) => set('penalty', e)} />
        <input class="b-fail-penalty" type="text" inputmode="decimal" .value=${txt(b['failPenalty'])} @change=${(e: Event) => set('failPenalty', e)} />
      </div>
      <div class="tail"><span></span><button class="small danger b-remove" @click=${() => this.setDraft(removeBand(this.draft, i))}>刪除</button></div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'brm-scenario-editor': ScenarioEditor;
  }
  interface HTMLElementEventMap {
    'scenario-editor-load': ScenarioEditorLoadEvent;
  }
}
