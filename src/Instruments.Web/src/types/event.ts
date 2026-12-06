// 核心事件型別,對應設計文件 docs/design/scenario-engine.md 第 3.2 節的 SimEvent(紀錄 event 行與 WebSocket
// {"type":"event","event":{…}} 推送框)。舊的 TrafficEvent 欄位(kind/tick/t/targetId/message/range_nm/cpa_nm/tcpa_min)
// 不變,新欄位(source/itemId/phase/visible/seq/data)皆選填。

/** 事件來源:traffic(目標船)| timeline(時間表)| assessment(評估)| instructor(教官指令)| engine(引擎)| vhf(內建 VHF 角色扮演頻道;紀錄 vhf 行、帶外)。 */
export type SimEventSource = 'traffic' | 'timeline' | 'assessment' | 'instructor' | 'engine' | 'vhf';

export const SIM_EVENT_SOURCES: readonly SimEventSource[] = ['traffic', 'timeline', 'assessment', 'instructor', 'engine', 'vhf'] as const;

/** 既有交通事件 kind(src/SimCore/Traffic/TrafficEvent.cs)。 */
export type TrafficEventKind = 'collision' | 'cpaAlarm' | 'cpaClear' | 'targetActivated' | 'waypointReached' | 'scriptStep' | 'colreg' | 'soundSignal' | 'targetControl';

/** 時間表/教官/引擎事件 kind(設計文件第 3.2 節)。 */
export type TimelineEventKind =
  | 'timelineTriggered'
  | 'timelineArmed'
  | 'timelineDisarmed'
  | 'faultInjected'
  | 'faultCleared'
  | 'environmentChange'
  | 'environmentRampDone'
  | 'voiceScript'
  | 'message'
  | 'phaseChanged'
  | 'frozen'
  | 'resumed'
  | 'autopilotOverride'
  | 'ownShipOverride'
  | 'timeScaleChanged'
  | 'exerciseEnded'
  | 'grounding';

/** 評估事件 kind。 */
export type AssessmentEventKind =
  | 'routeLegChanged'
  | 'routeCompleted'
  | 'checkpointPassed'
  | 'reportPointPassed'
  | 'xtdExceeded'
  | 'xtdRestored'
  | 'zoneEntered'
  | 'zoneExited'
  | 'ukcAlarm'
  | 'ukcClear'
  | 'speedLimitExceeded'
  | 'speedLimitRestored'
  | 'encounterStarted'
  | 'encounterFirstAction'
  | 'encounterClosed'
  | 'requiredEventMet'
  | 'requiredEventMissed'
  | 'hardFail'
  | 'bandWarn'
  | 'bandFail';

/** 教官指令產生的事件 kind;steeringModeChanged / commandRejected 來源依指令來源(instructor 或 timeline,D32/D35)。
 *  scenarioLoadRejected:loadScenario(檔案或 args.scenario 內嵌)載入/驗證失敗、核心狀態不變;data {scenarioId, origin, path?, issueCount, issues[]{path, message, severity}};
 *  帶外事件(seq -1、不進紀錄與雜湊),只由 WebSocket 事件框送教官站。 */
export type InstructorEventKind = 'acknowledge' | 'timelineManual' | 'steeringModeChanged' | 'commandRejected' | 'scenarioLoadRejected' | 'radarControl';

/** 警報管理/BNWAS/自動舵脫開事件 kind(docs/design/sensors-alerts.md 第 3.4、4 節;bnwasReset 的來源依指令來源,其餘 engine)。 */
export type AlertEventKind =
  | 'alertRaised'
  | 'alertSilenced'
  | 'alertReannunciated'
  | 'alertAcknowledged'
  | 'alertRectified'
  | 'alertEscalated'
  | 'alertTransferred'
  | 'bnwasStage'
  | 'bnwasReset'
  | 'bnwasModeChanged'
  | 'autopilotTripped';

/** 拖船、錨、泊位事件 kind(docs/design/physics-tugs-anchors-mooring.md 第 6.2 節):tugCommand / anchorLetGo / anchorCommand /
 *  mooringCommand 的來源依指令來源,其餘 engine。 */
export type ExternalForceEventKind =
  | 'tugCommand'
  | 'tugLineParted'
  | 'shipInteraction'
  | 'anchorLetGo'
  | 'anchorCommand'
  | 'anchorBroughtUp'
  | 'anchorDragging'
  | 'anchorHolding'
  | 'anchorAweigh'
  | 'anchorHoused'
  | 'anchorChainFullyOut'
  | 'anchorBrakeSlipping'
  | 'anchorWindlassStalled'
  | 'fenderContact'
  | 'quayContact'
  | 'mooringCommand'
  | 'mooringLineParted';

/** 內建 VHF 角色扮演頻道(docs/design/vhf-roleplay.md 第 4 節;紀錄 vhf 行 + WebSocket 事件框,source "vhf"、seq −1、不進雜湊):
 *  vhfCall(通話結束;data {id, station, channel, duration_s, endReason: pttEnd|disconnected|timeout|channelChanged})、vhfText(文字;data {station, channel, text})、vhfDsc(DSC 簡化;data {station, category, text?})。 */
export type VhfEventKind = 'vhfCall' | 'vhfText' | 'vhfDsc';

/**
 * 主機起動事件 kind(source engine;核心 SimEventKinds):engineStartFailure 故障的 engineStartFailed / engineStartBlocked / engineStarted,
 * 與起動空氣用完的 engineStartNoAir(第三十八輪;data {startsRemaining: 0, capacity, rpmOrder, telegraph};startsRemaining 是下令(或自動再試)時的
 * 剩餘次數,一律 0:下令到點火閘之間空壓機可能已補回,目前的剩餘看 state.engine.startsRemaining)。
 */
export type EngineEventKind = 'engineStartFailed' | 'engineStartBlocked' | 'engineStarted' | 'engineStartNoAir';

export type SimEventKind = TrafficEventKind | TimelineEventKind | AssessmentEventKind | InstructorEventKind | AlertEventKind | ExternalForceEventKind | VhfEventKind | EngineEventKind;

export const SIM_EVENT_KINDS: readonly SimEventKind[] = [
  'collision',
  'cpaAlarm',
  'cpaClear',
  'targetActivated',
  'waypointReached',
  'scriptStep',
  'colreg',
  'soundSignal',
  'targetControl',
  'timelineTriggered',
  'timelineArmed',
  'timelineDisarmed',
  'faultInjected',
  'faultCleared',
  'environmentChange',
  'environmentRampDone',
  'voiceScript',
  'message',
  'phaseChanged',
  'frozen',
  'resumed',
  'autopilotOverride',
  'ownShipOverride',
  'timeScaleChanged',
  'exerciseEnded',
  'grounding',
  'routeLegChanged',
  'routeCompleted',
  'checkpointPassed',
  'reportPointPassed',
  'xtdExceeded',
  'xtdRestored',
  'zoneEntered',
  'zoneExited',
  'ukcAlarm',
  'ukcClear',
  'speedLimitExceeded',
  'speedLimitRestored',
  'encounterStarted',
  'encounterFirstAction',
  'encounterClosed',
  'requiredEventMet',
  'requiredEventMissed',
  'hardFail',
  'bandWarn',
  'bandFail',
  'acknowledge',
  'timelineManual',
  'steeringModeChanged',
  'commandRejected',
  'scenarioLoadRejected',
  'alertRaised',
  'alertSilenced',
  'alertReannunciated',
  'alertAcknowledged',
  'alertRectified',
  'alertEscalated',
  'alertTransferred',
  'bnwasStage',
  'bnwasReset',
  'bnwasModeChanged',
  'autopilotTripped',
  'radarControl',
  'tugCommand',
  'tugLineParted',
  'shipInteraction',
  'anchorLetGo',
  'anchorCommand',
  'anchorBroughtUp',
  'anchorDragging',
  'anchorHolding',
  'anchorAweigh',
  'anchorHoused',
  'anchorChainFullyOut',
  'anchorBrakeSlipping',
  'anchorWindlassStalled',
  'fenderContact',
  'quayContact',
  'mooringCommand',
  'mooringLineParted',
  'vhfCall',
  'vhfText',
  'vhfDsc',
  'engineStartFailed',
  'engineStartBlocked',
  'engineStarted',
  'engineStartNoAir',
] as const;

export interface SimEvent {
  /** 事件種類;未列在 SimEventKind 的字串也保留(核心日後新增的 kind 不致讓教官站失效) */
  kind: SimEventKind | (string & {});
  tick: number;
  /** 模擬時間(秒) */
  t: number;
  source: SimEventSource;
  /** 時間表項目 / 評估規則 id */
  itemId?: string;
  targetId?: string;
  message?: string;
  range_nm?: number;
  cpa_nm?: number;
  tcpa_min?: number;
  /** 事件發生時的情境階段 */
  phase?: string;
  /** 學員站可顯示 */
  visible: boolean;
  /** 自情境開始的事件序號(重播比對用);紀錄或框未給時為 -1 */
  seq: number;
  /** 動作/規則的附加資料(voiceScript 欄位、漸變參數、指標值…) */
  data?: Record<string, unknown>;
  /**
   * 教官站合併列(lib/event-merge.ts;docs/design/scenario-engine.md 第 6.2 節):同一個碰墊連續的低速接觸(fenderContact)合併成一列時才有。
   * 核心的事件框與 JSON Lines 紀錄沒有此欄(核心仍逐筆發);只出現在教官站事件流、教官站紀錄(版本 6 起的 events)與由它們建出的重播 / 報告。
   * 有此欄時列本身的 tick / t / seq / phase / data 是最近一次接觸的。
   */
  merged?: FenderContactMerge;
}

/** 合併列的彙總(SimEvent.merged):次數、第一次與最近一次的時刻、各次接觸中的最大值。 */
export interface FenderContactMerge {
  /** 合併的接觸次數(≥ 2;只有一次時不帶 merged) */
  count: number;
  /** 第一次接觸的模擬時間(秒)與 tick */
  firstT: number;
  firstTick: number;
  /** 最近一次接觸的模擬時間(秒);與列本身的 t 相同(寫出來讓紀錄自己說得清楚) */
  lastT: number;
  /** 接觸點法向接近速度的最大值(m/s;事件 data.normalSpeed_mps) */
  maxNormalSpeed_mps: number;
  /** 接觸能量的最大值(kN·m;事件 data.energy_kNm) */
  maxEnergy_kNm: number;
  /** 壓縮量的最大值(% 碰墊高度;事件 data.deflection_pct;事件沒有此欄時省略) */
  maxDeflection_pct?: number;
  /** 反力的最大值(kN;事件 data.maxReaction_kN;事件沒有此欄時省略) */
  maxReaction_kN?: number;
}

/** 語音腳本事件的 data(設計文件第 1.1.2 節 voiceScript)。 */
export interface VoiceScriptData {
  role: string;
  channel: string;
  text?: string;
  file?: string;
  lang?: string;
  durationEstimate_s?: number;
}

/** 教官確認種類(command.schema.json acknowledge.args.kind)。 */
export type AcknowledgeKind =
  | 'verbal'
  | 'notifyEcr'
  | 'callMaster'
  | 'report'
  | 'checklist'
  | 'steeringMode'
  | 'anchorReady'
  | 'gyroCheck'
  | 'prediction'
  | 'driftCalculation'
  | 'anchorDecision'
  | 'notifyCompany'
  | 'notifySar'
  | 'lookoutReport'
  | 'other';

/** gyroCheck:羅經交叉核對發現異常(E08;sensors-alerts.md 第 8 節)。 */
/** 與 scenario.schema.json expectSpec.acknowledge.kind 列舉一致;不在清單內的種類送出時會被改成 other,情境的必要事件就無法達成。 */
export const ACKNOWLEDGE_KINDS: readonly AcknowledgeKind[] = [
  'verbal',
  'notifyEcr',
  'callMaster',
  'report',
  'checklist',
  'steeringMode',
  'anchorReady',
  'gyroCheck',
  'prediction',
  'driftCalculation',
  'anchorDecision',
  'notifyCompany',
  'notifySar',
  'lookoutReport',
  'other',
] as const;
