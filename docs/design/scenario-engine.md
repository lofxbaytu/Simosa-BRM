# 情境引擎設計(Scenario Engine)— 時間表、公司程序參數集、自動量測與評分

> 狀態:v0.2(2026-10-17)— C# 核心已依本文件實作(`src/SimCore`、`src/SimCore.Host`、契約、`data/parameters`、E01/E07、`tests/SimCore.Tests`);實作時的偏離與補充見**第 11 節**,以第 11 節為準。網頁端(第 6 節)與 Python(第 2.3 節替換)待實作。對應規劃書第 5.3 節(紀錄)、第 7.2 節(故障目錄)、第 8.1 節(練習目錄與三步升級)、第 8.3 節(自動量測指標與評分)、第 8.4 節(講評)、第 9.1 節(教官站、簡化教官模式、程序參數管理)。需求 R13(簡化教官模式)、R14(程序參數管理)。
> 現況交接:`docs/dev-log/2026-10-08-工作階段交接.md` 第 2 節第 1 項。本文件只寫設計,不含程式變更;實作時以本文件的欄位名稱、檔案清單與測試計畫為準,偏離處回寫本文件。

## 0. 目標、範圍與既有機制的重用

### 0.1 目標

1. 情境 YAML 能描述「什麼時候、什麼條件下發生什麼事」(時間表,timeline),由核心(SimCore)確定性地執行,事件進紀錄檔、重播得到相同事件序列與雜湊。
2. 評估規則不寫死數值,而引用版本化的「公司程序參數集」(parameter set),載入時解析;講評報告標註參數集版次與來源程序文件編號。
3. 核心依狀態與事件自動計算第 8.3 節第 1 至 5 類中可自動量測的指標,輸出 `summary` 紀錄行與 WebSocket 查詢,供教官站/講評站使用;教官站現有的本地推導(`debrief.ts`)保留為離線/Python 後備。
4. 不破壞現有契約與測試:`tests/SimCore.Tests`(161 項)、`src/Instruments.Web`(122 項)、`record-replay.ts` 的紀錄解析。

### 0.2 不在第一版範圍

- 語音辨識、口頭複誦偵測(第 8.3 節第 6 類只做「經介面可偵測」者)。
- 水深網格(UKC 仍用常數水深或 `zones` 的 `ukcPolicy` 區域水深覆寫,再加潮高(第 1.5.1 節 `environment.tide`,2026-10-29 新增);`IDepthProvider` 已可接 callback 但無法進快照,見 `src/SimCore/README.md` 第 7 節)。
- 能見度對雷達/視景的物理效果(只保存、漸變、廣播、記錄 `visibility_nm`;儀器端自行反應)。
- 行為標記(第 8.2 節)仍由教官手動標記(`brm-markers.ts`),不由核心產生。
- 參數集的簽章更新包派送(第 5.5 節)與「參數集修改後列出受影響情境」的教官筆電工具(第 9.1 節)列為後續工作,本文件只定義資料格式與載入時的檢查。

### 0.3 既有機制盤點(重用而非重做)

| 既有機制 | 位置 | 在本設計中的角色 |
|---|---|---|
| 目標船觸發 `trigger: {type: time\|ownDistance\|ownHeading}` | `Scenario/ScenarioTarget.cs` `TargetTrigger`、`Traffic/TrafficManager.TriggerSatisfied` | 時間表觸發條件的子集;`TriggerCondition` 的 leaf 型別與其語意相同(`time`、`ownDistance`、`ownHeading`),並共用「每秒評估一次」(`_evalDivider`)的節奏。目標船自己的 `trigger` 保留不改 |
| `TrafficEvent` 與紀錄 `event` 行 | `Traffic/TrafficEvent.cs`、`Recording/RecordLines.cs` `RecordEvent` | 泛化為 `SimEvent`(第 3.2 節);既有 `kind` 字串(`collision`、`cpaAlarm`、`cpaClear`、`targetActivated`、`waypointReached`、`scriptStep`、`colreg`、`soundSignal`、`targetControl`)與 JSON 欄位名不變 |
| `assessment.minCpa_nm` | `ScenarioAssessment`、`TrafficManager.MinCpaThresholdNm` | 保留;可改為參數鍵引用(`${params:...}`),解析後仍是數值 |
| `EngineSnapshot`(含 `Traffic`) | `Engine/EngineSnapshot.cs` | 新增 `Timeline`、`Assessment`、`ParameterSet` 欄位(null 相容) |
| 狀態雜湊鏈 `UpdateHash` | `Engine/SimulationEngine.cs` | 在目標船位元組之後追加時間表狀態與事件計數(無時間表的情境雜湊不變) |
| 故障 `injectFault`/`clearFault` 與 `FaultNames` | `Engine/FaultNames.cs`、`SimulationEngine.Apply` | 時間表動作直接呼叫同一套邏輯;只記錄的故障名稱(教官站 `DEFAULT_FAULTS`)照樣進 `faults[]` |
| `setEnvironment` | `SimulationEngine.ApplyEnvironment` | 時間表動作加 `ramp_s` 漸變;指令本身也加 `ramp_s` |
| `targetControl` | `TrafficManager.ApplyControl` | 時間表動作 `targetControl` 直接轉成同一指令的 `args` |
| 自動舵 `Autopilot` | `Engine/Autopilot.cs` | 時間表動作 `autopilot` |
| 紀錄 `input` 行 + `Replayer` | `Recording/` | 教官手動觸發(`triggerTimeline`)、確認(`acknowledge`)為一般指令 → 進 `input` 行 → 重播還原;時間表自動動作**不**進 `input` 行(由時間表在重播中重新產生) |
| 教官站 `scenario.ts` 已讀 `briefing`、`environment.visibility_nm` | `src/Instruments.Web/src/lib/scenario.ts` | schema 正式加入這兩個欄位 |
| 教官站故障目錄(建置時讀 `FaultNames.cs`) | `lib/instructor-command.ts` | 時間表 `injectFault` 的名稱以同一目錄為準(第 1.1.4 節) |
| `debrief.ts` 本地推導 | `src/Instruments.Web/src/lib/debrief.ts` | 保留為後備;核心 `summary` 可用時優先顯示(第 6 節) |

## 1. 情境 YAML 擴充(`src/Contracts/scenario.schema.json`)

新增四個頂層選填欄位:`timeline`、`route`、`zones`、`briefing`;擴充 `assessment`;`environment` 新增 `visibility_nm`。全部為選填,既有情境檔不變仍有效。Python 參考實作忽略 `timeline`/`route`/`zones`/`assessment`(與 `targets` 相同),但必須接受 `${params:...}` 字串(解析器在載入層,Python 側同樣要先解析再用,第 2.4 節)。

### 1.1 `timeline`:事件時間表

```yaml
timeline:
  - id: steeringFail                 # 情境內唯一;事件、手動觸發、評估規則以此引用
    name: 舵機故障(卡舵)
    description: 進入航道第 2 段後 90 秒,舵卡在當時舵角
    phase: degraded                  # 選填:觸發時把情境階段設為此值(normal → degraded → emergency,第 8.1 節三步升級)
    visibility: instructor           # instructor(預設)| all:all 時事件以 visible=true 廣播,學員站可顯示
    repeat: once                     # once(預設)| always | { every_s: 120, max: 5 }
    cooldown_s: 0                    # repeat 非 once 時,兩次觸發的最短間隔(秒)
    holdFor_s: 0                     # 條件需連續成立多少秒才觸發(0 = 立即)
    delay_s: 0                       # 觸發後延遲多少秒執行動作(動作排入待執行表,進快照)
    manual: false                    # true:只能由教官 triggerTimeline 觸發(when 可省略);false 時教官仍可用 force 強制觸發
    when:                            # 觸發條件(第 1.1.1 節);manual: true 時可省略
      all:
        - { type: routeLeg, atLeast: 1 }
        - { type: time, atLeast: 90, since: { event: routeLegChanged, legIndex: 1 } }
    actions:                         # 依序執行(第 1.1.2 節)
      - injectFault: steeringGear
      - voiceScript: { role: helmsman, channel: bridge, text: "舵不聽使喚!舵角指示停在 12 度", file: audio/E07/helm_no_response.ogg }
      - message: { to: instructor, text: "已注入舵機故障;期望 60 秒內車令/側推或切換 NFU,120 秒內通知機控室" }
```

#### 1.1.1 觸發條件 `when`(`$defs.triggerCondition`)

條件是遞迴結構:leaf(`type` 必填)或組合(`all` / `any` / `not`)。所有 leaf 在**評估時刻**(每秒一次,第 3.3 節)以當時狀態判定為真/假;`holdFor_s` 與「曾經發生」的語意由項目層級的狀態機處理。

| `type` | 欄位 | 語意(與目標船 trigger 相同者標 ★) |
|---|---|---|
| `time` ★ | `atLeast`(秒)、`since`(選填,`{event: kind, itemId?, targetId?, legIndex?}`:自該事件最後一次發生起算;未給時自情境開始起算) | 模擬時間 ≥ atLeast |
| `ownDistance` ★ | `point {lat,lon \| x,y}` 或 `waypoint: <route 航點 name>` 或 `target: <id>`;`lessThan` / `greaterThan`(nm) | 自船與該點/目標的距離比較;兩者皆給為區間 |
| `ownHeading` ★ | `greaterThan`、`lessThan`(度) | 順時針扇區 greaterThan → lessThan;只給一個時為單邊 |
| `ownSpeed` | `metric: sog \| stw`(預設 sog)、`lessThan` / `greaterThan`(kn) | |
| `ukc` | `lessThan` / `greaterThan`(m)或 `lessThanFractionOfDraft` | 以引擎 `UnderKeelClearance()`(含 squat) |
| `xtd` | `greaterThan`(m,絕對值)、`side: port \| starboard \| any` | 需 `route` |
| `routeLeg` | `atLeast` / `equals`(航段索引,0 起)、或 `passedWaypoint: <name>` | 需 `route`;航段切換規則見第 4.2 節 |
| `zone` | `id`、`inside: true \| false` | 自船船舯在多邊形內 |
| `phase` | `equals: normal \| degraded \| emergency \| <自訂>` | 情境階段(第 1.1.3 節) |
| `event` | `kind`、`itemId?`、`targetId?`、`count?: {atLeast}` | 該事件曾發生(次數 ≥ atLeast,預設 1);涵蓋目標船事件(`cpaAlarm`、`targetActivated`、`colreg`…)、時間表事件(`timelineTriggered` + itemId)、引擎事件(`grounding`、`collision`、`faultInjected`) |
| `fault` | `name`、`active: true \| false` | 故障目前是否在 `faults[]` |
| `telegraph` | `in: [STOP, DSAS, …]` 或 `notIn` | 目前車鐘 |
| `autopilot` | `enabled: true \| false` | |
| `manual` | — | 永遠為假;只能由 `triggerTimeline` 觸發(等同項目 `manual: true`) |

組合:`{ all: [c1, c2] }`、`{ any: [...] }`、`{ not: c }`;可巢狀。

#### 1.1.2 動作 `actions`(`$defs.timelineAction`)

每個動作是只有一個鍵的物件(鍵即動作名),依序同步執行;每個動作產生一個事件(第 3.2 節)。動作直接呼叫引擎既有的 `Apply` 邏輯(`ApplyInternal`,第 3.4 節),**不**經指令佇列、**不**寫 `input` 行。

| 動作 | 欄位 | 對應既有機制 / 產生事件 |
|---|---|---|
| `injectFault: <name>` | 名稱依第 7.2 節故障目錄(第 1.1.4 節);可帶物件 `{name, args}` 保留日後參數化(例如 `{name: steeringGear, args: {jamAt_deg: 15}}`;第一版引擎忽略 args 只記錄) | `SimCommandType.InjectFault` → 事件 `faultInjected` |
| `clearFault: <name> \| all` | | `ClearFault` → `faultCleared` |
| `setEnvironment: {wind{trueSpeed,trueDir,gustiness}, current{set,drift}, waterDepth, visibility_nm, waves{…} \| null, ramp_s}` | `ramp_s`(預設 0):自目前值線性漸變到目標值(第 3.5 節);`waves` 建立/更新/關閉浪,`ramp_s` 只對 Hs 漸變(`physics-waves.md` 第 6.1 節) | `ApplyEnvironment` + `EnvironmentRamp` → `environmentChange`(含 `ramp_s`)、漸變完成時 `environmentRampDone` |
| `targetControl: {…}` | 同 `command.schema.json` `targetControl.args` | `TrafficManager.ApplyControl` → 既有 `targetControl` 事件 |
| `voiceScript: {role, channel, text?, file?, lang?, durationEstimate_s?}` | `role`: vts \| pilot \| ecr \| tug \| otherShip \| master \| agent \| helmsman \| lookout \| narrator;`channel`: vhf16 \| vhf13 \| vhfPort \| intercom \| phone \| pa \| bridge;`file` 相對於情境包目錄 `data/scenarios/<id>/`;核心**只記錄事件**,由教官站/簡化教官模式播放(第 9.1 節) | 事件 `voiceScript`(`data` 含全部欄位) |
| `message: {to: instructor \| all, text, severity: info \| warning \| alarm}` | 文字訊息(教官站事件流;`to: all` 時學員站可顯示) | `message` |
| `phase: <name>` | 設定情境階段 | `phaseChanged`(`data.from`, `data.to`) |
| `freeze: {reason?}` | 凍結(需教官 `resume`) | `Freeze` → `frozen` |
| `autopilot: {enabled, heading?, rotLimit?}` | 自動舵覆寫(E08「自動舵跟隨錯誤航向」) | `Autopilot` → `autopilotOverride` |
| `ownShip: {rudder?, telegraph?, rpm?, thruster?}` | 自船操控覆寫(例如 E09 失電時車鐘歸 STOP) | 對應指令 → `ownShipOverride` |
| `timeScale: <n>` | | `TimeScale` → `timeScaleChanged` |
| `arm: <itemId>` / `disarm: <itemId>` | 啟用/停用另一個時間表項目(預設全部 armed;`armed: false` 的項目需被 arm) | `timelineArmed` / `timelineDisarmed` |
| `endExercise: {reason?}` | 凍結 + 產生最終 summary(第 4.6 節) | `exerciseEnded` |

不允許的動作:`loadScenario`、`reset`、`restore`、`snapshot`(載入時驗證錯誤)。

**時間表沒有 `steeringMode` 動作(第三十七輪決定不做,只補文件)。** 理由:情境庫沒有一個情境需要由時間表切到 NFU 或應急操舵;
自動舵與隨動之間的切換已由 `autopilot` 動作涵蓋(`autopilot {enabled: true}` 接上自動舵 → 操舵模式 autopilot;`{enabled: false}` 解除 → 回到 fu;
兩者都發 `autopilotOverride` 與 `steeringModeChanged`,`source: timeline`)。現有的替代作法:要由時間表製造「操舵系統異常、學員需切換操舵模式」的情況,
以 `injectFault: steeringGear`(舵機卡住)或 `autopilotFailure`(自動舵脫開且不可啟用)加 `message` 提示,由學員或教官站的操舵面板(`steeringMode` 指令)切換;
要由教官切 NFU / 應急,用教官站的操舵面板。注意:**由時間表切換(包括 `autopilot` 動作)不會滿足學員的必要事件** —— 核心只把學員站與教官站送的指令當成
學員行動餵給評估(`SimulationEngine` 的 `fromInstructor`,第 1.3 節 `expect` 表),時間表執行的動作只發 `autopilotOverride` 等事件;日後若真要加 `steeringMode` 動作,
也必須維持這一點(否則情境自己就能滿足 `steeringModeChange` 之類的必要事件)。

#### 1.1.3 階段 `phase`

情境階段為字串,預設 `normal`;建議值 `normal`、`degraded`、`emergency`(第 8.1 節三步升級),允許自訂。階段只影響:狀態廣播 `scenario.phase`、`phase` 觸發條件、講評時間軸分段、評估規則可依階段啟用(`appliesTo.phase`)。

#### 1.1.4 故障名稱目錄

`injectFault` 名稱以下表為準(與 `src/Instruments.Web/src/lib/instructor-command.ts` `DEFAULT_FAULTS` 合併;`modelled` 者引擎會改變行為,其餘只進 `faults[]`、廣播與記錄,由儀器端自行反應)。建議把此表搬到 `src/Contracts/fault-catalogue.json`,供 schema `enum` 參照、教官站與 Python 共讀;`FaultNames.cs` 保留三個常數。

| 名稱 | 第 7.2 節儀器/故障 | 引擎行為 | 練習 |
|---|---|---|---|
| `steeringGear` | 舵卡在固定角 | modelled(舵角停在目前值) | E07 |
| `steeringFuOnly` | FU 失效只剩 NFU | modelled(fu 與自動舵模式下舵停在原處) | E07 |
| `steeringPumpFailure` | 舵機泵失效(舵速減半) | modelled(舵機速率減半) | E07 |
| `mainEngine` | 主機停車 | modelled | E09/E10 |
| `engineStartFailure` | 起動失敗 / 延遲 | modelled | E14 |
| `bowThruster` | 側推失效 | modelled | F02 |
| `gyroDrift`、`gyroFreeze`、`gyroFailure` | 電羅經漂移/凍結/失效 | modelled(感測器層;`sensors-alerts.md`) | E08 |
| `autopilotFailure` | 自動舵失效 | modelled(自動舵脫開且不可啟用) | E08 |
| `gpsJump`、`gpsOffset`、`gpsFailure` | GNSS | modelled(感測器層) | E08 |
| `radarFailure`、`radarDegraded`(及 `…S` 版本) | 雷達 | 只記錄;雷達服務依 `state.faults` 反應(`RadarConfig.FailureFaults` / `DegradedFaults`) | E03 |
| `aisFailure` | 自船 AIS | 只記錄;第三十四輪起 ECDIS 頁、雷達服務、NMEA 閘道依 `state.faults` 反應(下方「只記錄的故障」) | |
| `ecdisFreeze`、`ecdisAlarmFlood` | ECDIS | 只記錄;第三十四輪起 ECDIS 頁依 `state.faults` 反應(`ecdis-lite.md` 第 6.1 節);E15 使用 `ecdisAlarmFlood`(T+8、T+20) | E15 |
| `echoSounderFailure`、`logFailure` | 測深儀/計程儀 | modelled(感測器層) | E08 |
| `vhfFailure`、`ecrPhoneFailure` | 通訊 | 只記錄 | E07/E09 |
| `blackout` | 全船失電 | 只記錄(第一版;後續 = mainEngine + steeringGear + 儀器失效的組合) | E09 |
| `fireAlarmEngineRoom` | 機艙火警 | 只記錄;第三十三輪起成立 BAM alarm(015,來源 fire;`sensors-alerts.md` 第 3.1 節) | E19 |
| `cargoHeatingFailure` | 貨物加熱系統故障 | 只記錄;第三十三輪起成立 BAM warning(016,來源 cargo) | E21 |

### 1.2 `route` 與 `zones`

```yaml
route:
  name: 麥寮進港航道
  xtdLimit_m: ${params:navigation.xtd.channel_m}   # 預設走廊半寬(可被航點覆寫)
  startLeg: 0                                       # 初始航段(預設 0)
  waypoints:
    - { name: WP1, lat: 23.7900, lon: 120.1200 }                        # 第一點只定義起點
    - { name: WP2, lat: 23.7950, lon: 120.1500, xtdLimit_m: 60, speedLimit_kn: ${params:port.mailiao.speedLimit_kn}, checkpoint: true }
    - { name: WP3, lat: 23.8000, lon: 120.1750, speedLimit_kn: 6, report: "麥寮港 VTS 報告點" }
    - { name: BERTH, x: 11000, y: 1800, arrivalRadius_m: 100 }
zones:
  - id: shoal_N
    name: 北側淺灘禁區
    type: noGo                   # noGo | speedLimit | ukcPolicy | reporting
    polygon: [ {lat: …, lon: …}, {x: …, y: …}, … ]   # ≥ 3 點,經緯度或 ENU 混用
  - id: channel
    type: ukcPolicy
    polygon: [ … ]
    waterDepth_m: 12.0                               # 選填:區域內水深覆寫(ConstantDepth 之外的第一步;進快照)
    ukcMin: { fractionOfDraft: ${params:navigation.ukc.channel_fraction} }   # 或 { metres: 1.0 }
  - id: inner_harbour
    type: speedLimit
    polygon: [ … ]
    speedLimit_kn: ${params:port.mailiao.innerSpeedLimit_kn}
```

語意:
- 航點 `xtdLimit_m`、`speedLimit_kn` 作用於「**到達該航點的那一段**」(航段 i 由 waypoints[i] 到 waypoints[i+1],取 waypoints[i+1] 的限制;未給時取 `route.xtdLimit_m`/無速限)。
- `checkpoint: true` 的航點通過時產生 `checkpointPassed` 事件;`report` 為應報告的說明(事件 `reportPointPassed`,供講評核對是否有 `acknowledge {kind: report}`)。
- `zones[].type` 決定事件與指標:`noGo` 進入 → `zoneEntered`(硬性失敗候選);`speedLimit` 區內超速時間;`ukcPolicy` 區內 UKC 門檻(優先於 `assessment.ukc` 全域門檻)與可選水深覆寫;`reporting` 進入時 `reportPointPassed`。
- 多邊形點數上限 64,自船以船舯點判定內外(ray casting,第 4.3 節)。

### 1.3 `assessment`:評估規則

```yaml
assessment:
  parameterSet: data/parameters/company-procedures.yaml  # 選填;預設此路徑(主控程序 --parameters 可覆寫)
  minCpa_nm: ${params:navigation.cpa.coastal_nm}         # 既有欄位,cpaAlarm 事件門檻
  encounter:
    detectionRange_nm: ${params:navigation.encounter.detectionRange_nm}   # 「首次偵測」= 目標進入此距離且 TCPA > 0
    substantialCourseChange_deg: ${params:navigation.encounter.substantialAlteration_deg}
    substantialSpeedChange_kn: 2
  ukc:
    min: { fractionOfDraft: ${params:navigation.ukc.openSea_fraction} }   # 全域門檻;zones ukcPolicy 覆寫
  manoeuvring:
    rotLimit_degPerMin: ${params:manoeuvring.rotLimit_degPerMin}
    hardOver_deg: 35                                     # 未給時取船舶 rudder.maxAngle_deg(FSB1 70、FSB2 35)
  hardFail:                                              # 任一成立 → passed = false
    - { id: grounding, rule: grounding }
    - { id: collision, rule: collision }
    - { id: cpaHard, rule: cpa, lessThan: ${params:navigation.cpa.hardFail_nm}, excludeEscorts: true }
    - { id: ukcHard, rule: ukc, lessThan: { fractionOfDraft: ${params:navigation.ukc.hardFail_fraction} } }
    - { id: noGo, rule: zoneEntered, zoneId: shoal_N }
  bands:                                                 # 容許帶與扣分(metric 名稱見第 4.5 節)
    - { id: xtdMax, metric: track.maxXtd_m, warn: ${params:navigation.xtd.channel_m}, fail: 2x, penalty: 10, failPenalty: 25 }
    - { id: xtdTime, metric: track.timeOutsideCorridor_s, warn: 0, fail: 60, penalty: 5, failPenalty: 15 }
    - { id: minCpa, metric: collisionAvoidance.minCpa_nm, direction: below, warn: ${params:navigation.cpa.coastal_nm}, fail: ${params:navigation.cpa.hardFail_nm}, penalty: 10, failPenalty: 30, excludeEscorts: true }
    - { id: rotOver, metric: manoeuvring.timeRotOverLimit_s, warn: 0, fail: 30, penalty: 5, failPenalty: 10 }
    - { id: speed, metric: manoeuvring.timeOverSpeedLimit_s, warn: 0, fail: 120, penalty: 5, failPenalty: 15 }
    - { id: ukcTime, metric: ukc.timeBelowLimit_s, warn: 0, fail: 30, penalty: 10, failPenalty: 25 }
  required:                                              # 必要事件(第一版只用可自動偵測者)
    - id: steeringResponse
      after: { event: faultInjected, itemId: steeringFail }           # 計時起點
      expect: { any: [ telegraphChange, thrusterOrder, steeringModeChange, acknowledge ] }   # 任一即算「首個相關動作」
      within_s: ${params:emergency.steeringFailure.firstAction_s}
      penalty: 20                                        # 逾時或未發生
      latePenaltyPer_s: 0.5                              # 選填:逾時每秒再扣(上限 penalty)
    - id: notifyEcr
      after: { event: faultInjected, itemId: steeringFail }
      expect: { acknowledge: { kind: notifyEcr } }       # 教官按「已通知機控室」
      within_s: ${params:emergency.steeringFailure.notifyEcr_s}
      penalty: 10
    - id: vtsReport
      after: { event: reportPointPassed, waypoint: WP3 }
      expect: { acknowledge: { kind: report } }
      within_s: 120
      penalty: 5
  scoring:
    start: 100
    passMark: ${params:assessment.passMark}
    appliesTo: { phase: any }                            # 保留:依階段加權(第一版不實作)
```

`expect` 的可偵測事件(第 8.3 節第 5 類「第一版只能用可自動偵測的」):

| `expect` 項 | 偵測來源 |
|---|---|
| `rudderOrder` | `input` 指令 `rudder`(舵令變化 ≥ 1°;自動舵產生的舵令不算) |
| `telegraphChange` / `rpmOrder` | 指令 `telegraph` / `rpm` |
| `thrusterOrder` | 指令 `thruster`(\|Δ\| ≥ 0.05) |
| `steeringModeChange` | 指令 `steeringMode`(fu/nfu/autopilot/emergency 模式變更;D32)、自動舵解除(指令 `autopilot {enabled: false}` 或手動舵令),或備援的 `acknowledge {kind: steeringMode}` |
| `autopilotOn` / `autopilotOff` | 指令 `autopilot` |
| `autopilotHeading` *(第三十七輪)* | 指令 `autopilot {heading}` 或 `steeringMode autopilot {heading}`:指令處理後自動舵為啟用,且設定航向比指令前的設定值改變 ≥ 1°(以同一指令接上自動舵並給新航向也算;自動舵未啟用時改設定航向不算)。與 `rudderOrder` 同樣寬鬆:任何方向、任何幅度(≥ 1°)都算,方向與幅度是否恰當仍由教官判斷(幅度與方向條件另案)。時間表的 `autopilot` 動作不算(只發 `autopilotOverride`)。會遇首次行動另以 ≥ 5° 判定(第 4.4 節),與此無關。改變量以 `Units.HeadingChangeDeg`(較短方向的絕對值,四捨五入到 1e-6 度)算:設定航向以度輸入、以弧度保存,來回換算的誤差不可以讓整數度的改變判成不到(第三十七輪審查:修改前 720 組整數 ±1° 有 386 組算成 0.99999…°,例如 020→019、010→011、000→359;±5° 有 492 組 < 5,會遇首次行動也受影響;舊紀錄裡有「會遇中剛好 5°、當時算成不到 5°」的自動舵改航向時,用新版重播事件序列不一致(剛好 1° 的改航向一般不會),見第 11 節「舊紀錄重播(第三十七輪,已知、預期)」) |
| `acknowledge: {kind}` | 教官/帶領者指令 `acknowledge`(第 5.2 節);`kind`: verbal \| notifyEcr \| callMaster \| report \| checklist \| steeringMode \| anchorReady \| other |
| `event: {kind, …}` | 任一核心事件(例如 `faultCleared`、`cpaClear`) |

上表的動作名稱(字串形式)只有一份清單:`src/Contracts/scenario.schema.json` `$defs.expectSpec` 的字串 enum。C# `ExpectSpec.SimpleNames`、Python `scenario.py` 的 `EXPECT_NAMES`、
網頁情境編輯器的 `EXPECT_ACTIONS` 與教官站時間表面板的中文標籤 `EXPECT_LABEL` 都必須與它相同 —— 三種語言各有一項測試對契約比對(`ExpectNamesContractTests`、
`test_expect_names_match_contract_enum`、`tests/expect-names.test.ts`;第三十七輪),新增名稱時漏改任何一處都會失敗。

**`requiredEventMet` 的 `by` 歸屬**:同一個指令同時符合幾項 expect 時,`by` 記最先被判定的那一項。`AssessmentEngine.OnAction` 先交給會遇追蹤
(第 4.4 節),≥ 5° 的改向在每個尚未行動的會遇各發一則 `encounterFirstAction` 事件,這些事件先進必要事件迴圈;所以規則同時寫了
`event: encounterFirstAction` 與 `autopilotHeading` 時(E02 `standOnAction`),該會遇第一次 ≥ 5° 的自動舵改航向記成
`by: event:encounterFirstAction`,之後的改航向(或 < 5° 的改航向)才記 `autopilotHeading`。兩者都算達成,分數相同;只有講評顯示的
達成方式不同(端對端 02 的 E02 案例因此先改一次航向,把會遇首次行動用掉,再驗 `autopilotHeading`)。

### 1.4 `briefing`

```yaml
briefing:
  text: |
    麥寮進港,引水人在船。預計 WP2 後舵機可能異常……(大字顯示於簡化教官模式)
  attachments:
    - { title: 航程計畫, file: docs/passage-plan.pdf }
    - { title: 引水卡, file: docs/pilot-card.pdf }
    - { title: 1.39 單元:自動化與監控, file: docs/hf-automation.pdf }
  roles:                                   # 第 9.1 節「需人員扮演的角色與最少人數」
    - { role: pilot, playedBy: leader, required: true }
    - { role: ecr, playedBy: voiceScript }
  minParticipants: 3
  planningTimeMin: 15                      # 第二十六輪 R7:簡報後給團隊的規劃時間(分鐘);教官站本地倒數,省略/0 = 不顯示
  peerAssessmentPrompts:                   # 同儕評估提示(第 9.1 節):簡報與講評時列出
    - 觀察每個舵令/車令是否閉環複誦
  debriefQuestions:                        # 講評引導問題(第 8.4 節;練習後使用):簡報區可摺疊清單、講評報告列於講評紀錄旁
    - 第一次故障注入時誰先察覺?首個動作花了多久?
```

相容:`scenario.ts` 目前讀 `briefing` 為字串;schema 定義為 `string | object`,字串等同 `{text}`。

**簡報結構(第二十六輪,R7)**:`planningTimeMin`(number ≥ 0)、`peerAssessmentPrompts`(string[])、`debriefQuestions`(string[])三個選填欄位。核心
`ScenarioBriefing.cs` 只讀入並原樣寫進紀錄標頭 `header.scenario.briefing`(不做數值檢查、不進快照與狀態雜湊;只有文字時仍序列化為純字串);
Python `scenario.py` 只檢查型別(數值 / 字串陣列,與 C# `ScenarioBriefingConverter` 的嚴格檢查一致:字串數字、布林、含非字串或 null 項目的陣列兩邊都拒絕;負的規劃時間兩邊都接受,schema 的 `minimum: 0` 與上限 120 由情境編輯器把關)並原樣保留。教官站 `<brm-briefing-block>`
(`components/instructor/briefing-block.ts`;情境面板詳細區與簡化教官模式簡報頁共用):規劃時間倒數計時器(`lib/planning-timer.ts`;
開始/暫停/繼續/重設、剩 60 s 變色、到時顯示「規劃時間結束」並發 `planning-time-ended`,教官站記入學員操作紀錄 `kind: planningTime`;
簡化模式按「開始練習」清紀錄時保留此筆)、同儕評估提示(展開)、講評引導問題(摺疊);純本地、不送核心指令。練習結束頁與講評報告
(`report/debrief-report.ts` `briefingGuide`,來源為紀錄標頭)把引導問題與提示列在講評摘要/講評紀錄旁。

### 1.5 `environment.visibility_nm`

新增選填 `visibility_nm`(number,> 0;未給 = 無限制)。核心保存、漸變、廣播(`state.visibility_nm`)、`setEnvironment` 指令與時間表動作可改;無物理效果。

### 1.5.1 `environment.tide`:潮汐模型(2026-10-29)

選填。潮高(m,相對海圖基準面)為練習時間 `t`(秒,自練習開始)的純函數;**有效水深 = 基底水深 + 潮高(t)**,其中基底水深 = `environment.waterDepth`(語意改為**海圖水深**)、`zones[].waterDepth_m` 覆寫(取最淺)與 `setEnvironment waterDepth`(指令/時間表,含 `ramp_s` 漸變)仍只改基底。兩種形式擇一:

```yaml
environment:
  waterDepth: 7.0                      # 海圖/維護水深 CD
  tide:
    table:                             # 潮高表:線性內插,範圍外取端點;≥ 2 點、t 嚴格遞增
      - { t: 0, height_m: 1.9 }        # t:秒(相對練習開始)
      - { utc: "2026-11-04T05:15:00Z", height_m: 1.6 }   # 或 utc:換算為相對 startTimeUtc 的秒數(此時 startTimeUtc 必填)
      - { t: 3300, height_m: 1.2 }
  # 或
  tide:
    harmonic:                          # 高度 = meanLevel_m + Σ amplitude_m·cos(2π·t/period_s + phase_deg)
      meanLevel_m: 0.8
      constituents:
        - { name: M2, amplitude_m: 0.9, period_s: 44714.16, phase_deg: 30 }
        - { name: K1, amplitude_m: 0.2, period_s: 86164.1, phase_deg: 120 }
```

- 核心:`Environment/TideModel.cs`(`TideTable`、`HarmonicTide`),`EnvironmentConditions.Tide` / `TideHeightM` / `DepthAt(x, y) = Depth.DepthAt + TideHeightM`;引擎於 `Initialize`、每步 `Tick++` 之後與快照還原後以 `RefreshTide(Time = Tick·Dt)` 更新潮高,動力學取樣(`SampleAt`)、squat/UKC、擱淺、岸壁效應、警報 DBK 與 `summary.ukc.*` 皆用有效水深;初始直航平衡轉速以「基底 + 潮高(0)」求解(Python `apply_scenario` 相同)。
- 確定性:潮高只由 `Tick` 決定,不進 `EngineSnapshot` 與雜湊(還原後重算);紀錄/重播一致(`TideTests.E18b_NoOperatorTideTableDrivesUkc` 以 `Replayer` 驗證)。
- 契約:`state.tideHeight_m`(與 `waterDepth` 並列;**只在情境有 `tide` 時輸出**),`state.waterDepth` 為有效水深。無 `tide` 的情境:潮高恆為 `0.0`,所有數值、雜湊與既有夾具/黃金測試位元不變。
- 結構檢查(`Scenario.StructuralIssues` 與 Python `structural_issues`,路徑 `environment.tide…`,訊息相同):`table`/`harmonic` 擇一;表 ≥ 2 點、每點 `t`/`utc` 擇一、`utc` 需情境 `startTimeUtc` 可解析、`t` 嚴格遞增、`height_m` 有限;`harmonic` ≥ 1 個分潮、`period_s > 0`、`amplitude_m ≥ 0`。`ScenarioValidator` 的初始 UKC 檢查亦以「基底 + 潮高(0)」計算。
- Python 參考實作:`simosa_brm/tide.py` 同公式(運算順序相同),`scenario.validate_scenario` 正規化為 `{"table": [{t, height_m}]}`(utc 已換算)或 `{"harmonic": {...}}`,`MMGShip.tide` / `tide_height()` / `_effective_depth()`:淺水修正、squat、UKC、外力水深與 `state_json` 的 `waterDepth`/`tideHeight_m` 皆用有效水深(有潮汐時淺水係數每步重算)。跨語言夾具 `tests/SimCore.Tests/Golden/tide_table.{yaml,csv}`、`tide_harmonic.{yaml,csv}`(`export_tide_reference.py` 產生;C# `TideTests.GoldenTideMatchesPythonReference` 與 Python `test_tide.py` 比對到 1e-9)。
- 情境:`E18b_tide_table.yaml` 為 E18 的潮高表版(基底 = 海圖水深 CD 7.0 m,實際潮位表「比預報低且提早退潮」,時間表無 `setEnvironment`);E18 本身與既有夾具不變。靠離泊預演範本仍以「基底 = 泊位水深 + 潮高」常數表示,日後可改為 `tide.table`。
- 潮高變化率:`TideModel.RateAt(t)`(dH/dt,m/s;表為分段常數、範圍外 0;調和潮為解析導數)、`MaxRate`(表取各段斜率絕對值最大;調和潮 Σ A·2π/T)、`ReferencePeriodS`(調和潮取最大振幅分潮週期;表取 M2 44714.16 s),供第 1.5.2 節潮流模型使用(2026-10-29 第十八輪)。

### 1.5.2 `environment.current.table` | `tidal` | `field`:時變與空間變化流場(2026-10-29)

> 注意:`tide.table` 的變化率 dH/dt 為分段常數(`TideTable.RateAt`),`current.tidal` 的流速/流向因此在每個表點**瞬間**切換(無漸變;相當於 `ramp_s: 0`)。要平滑變化請用 `tide.harmonic`(導數連續)或在表中多放中間點縮小每段的跳變;E06b 以此示意,跳變量見 scenario-library.md 第 3 節。

選填(需求 R3「隨時間變化的流場」)。均勻流的流向(去向)與流速為練習時間 `t` 的純函數;兩種形式擇一,皆未給 = 常數流(行為與數值與舊版相同):

```yaml
environment:
  current:
    set: 85                      # 常數流/載入瞬間的值(有 table/tidal 時 t = 0 即被模型覆寫;保留供摘要與編輯器顯示)
    drift: 2.5
    table:                       # 流場表:[{t | utc, speed_kn, direction_deg}],≥ 2 點、t 嚴格遞增、utc 換算同潮高表
      - { t: 0, speed_kn: 1.5, direction_deg: 85 }
      - { utc: "2026-12-08T02:10:00Z", speed_kn: 2.5, direction_deg: 85 }
      - { t: 1800, speed_kn: 0.3, direction_deg: 85 }
  # 或
  current:
    set: 85
    drift: 2.5
    tidal:                       # 潮流:需 environment.tide
      flood: { speed_kn: 2.5, direction_deg: 85 }
      ebb: { speed_kn: 3.0, direction_deg: 265 }
      slackWindow_min: 20        # 平潮窗口(分;預設 20)
```

- **流場表**:以東/北分量**向量**線性內插(方向跨 360° 不繞遠路、流速在兩點間不會憑空歸零),範圍外取端點;輸出 set = atan2(E, N)、drift = √(E²+N²)。
- **潮流**:`rate = dH/dt`(第 1.5.1 節 `TideModel.RateAt`)≥ 0 → 漲潮向/速,否則退潮向/速;流速 = 該相速度 × scale,`ratio = |rate| / MaxRate`,
  平潮門檻 `s = sin(π·slackWindow/T_ref)`(半日潮近似:轉流前後各半個窗口內 |dH/dt| 小於此比例;`T_ref` = 潮高模型參考週期),
  `scale = ratio ≤ s ? 0 : (ratio − s)/(1 − s)`(連續線性映射;平潮流速 0,方向為當時相位的方向)。潮高表要表現平潮需在高/低潮附近放平段
  (斜率小於門檻比例),否則漲退在節點處瞬間切換。
- 核心:`Environment/CurrentModel.cs`(`CurrentTable`、`TidalCurrent`、`FromScenario`),`EnvironmentConditions.CurrentModel / CurrentOverridden / CurrentModelActive / CurrentSource / RefreshCurrent(t)`:
  引擎於 `Initialize`、每步 `Tick++` 之後(與 `RefreshTide` 並列)與快照還原後以 `RefreshCurrent(Time)` 寫入既有 `CurrentSetRad/CurrentDriftMps`,動力學取樣、對地速度、目標船、外力與 `state.current` 仍走既有欄位。
- **覆寫語意**:`setEnvironment current`(指令或時間表動作,含 `ramp_s` 漸變)把流改為常數後**時變停止**(`CurrentOverridden = true`;漸變自當時模型值起算;事件 `environmentChange.data.currentModelStopped = true`),直到再載入情境(`loadScenario`/`reset`);只改風/水深/能見度不影響。覆寫旗標進 `EngineSnapshot.Environment.CurrentOverridden`(只在情境有時變流場時寫出,常數流情境的快照位元不變),倒帶到覆寫前即恢復時變。
- 確定性:流向/流速只由 `Tick` 與覆寫旗標決定,不進雜湊;紀錄/重播一致(`TidalStreamTests.OverrideAndRewindAreRecordReplayConsistent`、`E06b_NoOperatorTidalStreamTurnsFromFloodToEbb` 以 `Replayer` 驗證)。
- 契約:`state.currentSource`(`"table" | "tidal"`;**只在時變流場且未被覆寫時輸出**,常數流省略),`state.current` 數值隨時間變化;`scenario.schema.json` `environment.current.table/tidal`、`$defs.tidalCurrentPhase`。
- 結構檢查(`Scenario.StructuralIssues` 與 Python `current_issues`,路徑 `environment.current…`,訊息相同):table/tidal 擇一;表 ≥ 2 點、每點 `t`/`utc` 擇一、`utc` 需 `startTimeUtc`、`t` 嚴格遞增、`speed_kn ≥ 0`、`direction_deg` 有限;tidal 需 `environment.tide`、`flood`/`ebb` 皆要有且數值合法、`slackWindow_min ≥ 0`。
- Python 參考實作:`simosa_brm/current.py` 同公式(運算順序相同),`tide.py` 的 `rate_at/max_rate/reference_period_s`,`scenario.validate_scenario` 正規化為 `current: {set, drift, table | None, tidal | None}`,`MMGShip.current_model / current_overridden / set_current_model / _refresh_current`(步末與 reset/apply_scenario),`set_environment` 給 current 即覆寫,`state_json` 的 `currentSource`。跨語言夾具 `tests/SimCore.Tests/Golden/current_table.{yaml,csv}`、`current_tidal.{yaml,csv}`(`export_current_reference.py` 產生;C# `TidalStreamTests.GoldenCurrentMatchesPythonReference` 與 Python `test_current.py` 比對到 1e-9)。
- 情境:`E06b_tidal_stream.yaml` 為 E06 的潮流版(示意潮高表 + `current.tidal`:漲 085° 2.5 kn → T+11–13 平潮 → 退 265° 3.0 kn,時間表無 `setEnvironment`);E06 兩檔與既有夾具不變。
- 儀表:操船台深度方塊在 `state.tideHeight_m` 存在時顯示「潮高 +x.x m」、流方塊標示來源;教官站環境面板標題顯示目前流向/流速與來源並提示「套用流會改為常數並停止時變」;情境摘要帶「(流場表)/(潮流)」。

#### 1.5.2.1 `environment.current.field`:空間變化流場(2026-10-29 第十九輪)

選填,可與 `table`/`tidal` 並存(需求追溯表 R3 原「流場仍為空間均勻」的補強)。規則網格上的東/北分量以**雙線性**內插,流由**位置與 t** 共同決定;
無 `field` 時行為與數值與舊版完全相同(既有情境、夾具、黃金測試不變)。

```yaml
environment:
  current:
    set: 85                      # 載入瞬間的常數值(t = 0 即被場在自船位置的值覆寫)
    drift: 2.5
    tidal:                       # 有 field 時 table/tidal 只作為 timeScale 的流速比例來源(方向不使用;timeScale none 時不使用)
      flood: { speed_kn: 2.5, direction_deg: 85 }
      ebb: { speed_kn: 3.0, direction_deg: 265 }
    field:
      grid: { x0: -200, y0: -100, dx: 100, dy: 100, nx: 5, ny: 4 }   # 本地 ENU 公尺(原點與情境座標語意相同);dx/dy > 0、nx/ny ≥ 2
      u_kn:                      # 東向分量 (kn):ny 列 × nx 行,u_kn[j][i] 對應節點 (x0 + i·dx, y0 + j·dy)
        - [ 0.0, 0.5, 1.0, 1.5, 2.0 ]   # j = 0:y = y0 = −100
        - [ 0.2, 0.7, 1.2, 1.7, 2.2 ]   # j = 1:y = 0
        - [ 0.4, 0.9, 1.4, 1.9, 2.4 ]   # j = 2:y = 100
        - [ 0.6, 1.1, 1.6, 2.1, 2.6 ]   # j = 3:y = 200
      v_kn: [...]                # 北向分量 (kn):排列同 u_kn
      outside: edge              # 格外:edge(預設)取最近邊緣值(座標夾到網格範圍)| zero 取 0
      timeScale: tidal           # none(預設)| tidal(需 current.tidal 與 environment.tide)| table(需 current.table)
```

陣列排列(列為 y 索引 j、行為 x 索引 i;YAML 由上而下 = y 由小到大):

```
            i = 0        i = 1        i = 2   …   i = nx−1
 j = ny−1   (x0, y0+(ny−1)dy) … … … … … … … (x0+(nx−1)dx, y0+(ny−1)dy)
   …
 j = 1      (x0, y0+dy)   (x0+dx, y0+dy)   …
 j = 0      (x0, y0)      (x0+dx, y0)      (x0+2dx, y0)   …          ← u_kn[0] / v_kn[0]
```

- **雙線性內插**(C# `CurrentField.Interpolate`、Python `CurrentField.interpolate`,運算順序相同):`fx = (x − x0)/dx`、`fy = (y − y0)/dy`;
  `outside: zero` 且任一超出 [0, n−1] → (0, 0);否則夾到範圍後 `i = min(⌊fx⌋, nx−2)`、`j = min(⌊fy⌋, ny−2)`、`tx = fx − i`、`ty = fy − j`,
  `a = u[j][i] + (u[j][i+1] − u[j][i])·tx`、`b = u[j+1][i] + (u[j+1][i+1] − u[j+1][i])·tx`、`u = a + (b − a)·ty`(v 同);
  輸出 set = atan2(E, N)、drift = √(E²+N²)(與 table 相同)。
- **timeScale 語意**:`none` 不縮放;`tidal`/`table` 時整個場逐步乘以該均勻時變模型的**流速比例** `k(t) = 該模型當下流速 / 其最大流速`
  (`table` 取各表點流速的最大值,向量內插不會超過;`tidal` 取 max(flood, ebb);最大流速為 0 時 k = 0;k 夾到 [0, 1]),
  **方向永遠取場的向量**:潮流退潮相位只提供比例,場不會反向(平潮時 k = 0、整個場為零向量);要表現漲退反向的場需以場本身的方向表達。
  `state.currentSource` 為 `"field"` | `"field+tidal"` | `"field+table"`。
- **取樣**:引擎每步 `Tick++` 後以 `RefreshCurrent(Time, Motion.X, Motion.Y)` 把**自船位置**的值寫入 `CurrentSetRad/CurrentDriftMps`
  (`state.current` 為自船位置的值、`setEnvironment` 漸變自此值起算、快照存此值);`EnvironmentConditions.SampleAt(x, y)` 在場啟用時以
  `CurrentVectorAt(CurrentTimeS, x, y)` 依位置取樣(自船位置與既有欄位一致);**目標船**每艘以自身位置、步首時刻取流
  (`TrafficManager.Step(..., currentAt)`;Python 船間交互作用的 `KinematicTarget` 經 `advance_targets(..., current_at)`),拖船/錨/繫纜等外力
  仍用自船位置的步首取樣(拖船附著於自船)。均勻流時這些路徑不經過場,位元與舊版相同。
- **覆寫語意**與 1.5.2 相同:`setEnvironment current` 後 `CurrentOverridden = true`,場停用、各位置皆為常數,直到再載入情境或倒帶到覆寫前。
- **確定性**:場由情境重建、不進快照與雜湊;還原後以 Tick 與位置重算(`CurrentFieldTests.SnapshotRestoreRecomputesFieldFromTickAndPosition`、
  `OverrideAndRewindAreRecordReplayConsistent`)。
- **結構檢查**(`Scenario.StructuralIssues` 與 Python `current_field_issues`,路徑 `environment.current.field…`,訊息相同):`grid` 必填、`x0/y0` 有限、
  `dx/dy > 0`、`nx/ny` 為 ≥ 2 的整數;`u_kn/v_kn` 必填、`ny` 列、每列 `nx` 個有限數值;`outside ∈ edge|zero`;`timeScale ∈ none|tidal|table` 且
  `tidal` 需 `current.tidal`、`table` 需 `current.table`(table 與 tidal 仍擇一)。
- 核心:`Environment/CurrentModel.cs`(`CurrentField`、`CurrentModel.At(t, x, y)`、`SpatiallyVarying`、`CurrentTable.MaxSpeedMps`),
  `EnvironmentConditions.CurrentFieldActive / CurrentTimeS / RefreshCurrent(t, x, y) / CurrentVectorAt(t, x, y)`,`Scenario.ScenarioCurrentField/Grid`;
  Python `current.CurrentField`、`scenario.normalise_current` 的 `field`、`MMGShip.current_field_active / current_en_at`。
  測試 `CurrentFieldTests`(內插角點/中點/格內/格外、timeScale、無 field 不變、目標船取流、快照/重播、覆寫、結構檢查、跨語言夾具)、
  Python `test_current.py` 的 field 段;跨語言夾具 `Golden/current_field.{yaml,csv}`(`export_current_reference.py`;`point` 列直接取樣比對 1e-9,
  `run` 列以 Python 記錄的位置取樣比對 1e-9、自船位置 1 mm 內)。
- 契約:`scenario.schema.json` `environment.current.field`;`state.schema.json` `currentSource` 增 `field | field+tidal | field+table`,`state.current` 為自船位置的值;
  儀表 `CURRENT_SOURCE_LABELS` 增「流場網格」等標籤、情境摘要「(流場網格)」,情境編輯器原樣保留 `field`(未知鍵不丟棄)。
- 限制:網格由情境手寫;ENC/實測流場資料的匯入與港區流場建置需實機資料;場在練習中固定(只隨 timeScale 縮放)。

### 1.5.3 `environment.waves`:浪與平均波浪漂移力(2026-10-29)

選填(設計文件 `docs/design/physics-waves.md`)。有此區段時核心以短波漸近水線反射積分計算**平均二階波浪漂移力**(surge/sway/yaw;強度 ∝ ρ g Hs²,每個浪譜成分乘 Ursell/Fujii–Takahashi 吃水反射係數、λ/L 截止與遭遇頻率修正 (1 + U_w/c)²)並加入運動方程式;3 自由度只有平均力,無一階振盪;橫搖由 `ship.roll` 的解耦 1 自由度模型另算(第 1.5.5 節,以本區段的 Hs/Tp/來向/浪譜為激勵)。

```yaml
environment:
  waves:
    significantHeight_m: 2.0      # Hs ≥ 0
    peakPeriod_s: 7.0             # Tp > 0
    direction_deg: 45             # 來向 0–360(氣象慣例,與風相同)
    spectrum: jonswap             # 選填 pm(預設)| jonswap(只影響頻率成分加權)
    gamma: 3.3                    # 選填 ≥ 1
```

- 核心:`Physics/External/WaveDrift.cs`(`WaveDriftModel : IExternalForceField`),引擎於 `Initialize`/`Restore` 依情境重建,每步末 `UpdateLast`(步末狀態與有效水深);與拖船/錨/泊位、岸壁外力相加(無浪時路徑與舊版相同)。淺水:自船有效水深 < 深水波長/2 時波長以有限水深色散關係求得(固定 12 次 Newton 迭代)。
- 確定性:純函數(無相位、無亂數、無跨步狀態),不進 `EngineSnapshot`;啟用時雜湊追加 8 個 int64(標記 `WAVEDRFT`、Hs、Tp、來向、峰值波長、步末 X/Y/N)。紀錄/重播一致(`WaveDriftTests.RecordReplayReproducesHashWithWaves`)。
- 契約:`state.waves {significantHeight_m, peakPeriod_s, direction_deg, wavelength_m, spectrum, X_kN, Y_kN, N_kNm}`(**只在情境有 `waves` 時輸出**);視景以 `significantHeight_m`/`direction_deg` 畫海面(`Visual.Shared` `EnvironmentMapper`,取代由風速推得的波高)。無 `waves` 的情境:零力,所有數值、雜湊與既有夾具/黃金測試位元不變。
- 結構檢查(`Scenario.StructuralIssues` 與 Python `waves_issues`,路徑 `environment.waves.*`、訊息相同):Hs ≥ 0 有限、Tp > 0、來向 0–360、`spectrum` pm|jonswap、`gamma ≥ 1`。
- Python 參考實作:`external.py WaveDriftModel` 同公式同運算順序,`scenario.validate_scenario` 正規化 `environment.waves` 並經 `normalise_sections` 交給 `MMGShip.configure_external`;跨語言夾具 `tests/SimCore.Tests/Golden/waves_force_table.csv`(純函數 120 列,相對 ≤ 1e-12,實測逐位元相同)與 `waves_drift_run.{yaml,csv}`(300 s 積分,< 1%,實測 ~1e-16),`export_waves_reference.py` 產生。
- 限制:練習中變更見 physics-waves.md 6.1(`setEnvironment`/時間表 `waves`;只有 Hs 漸變、其餘階躍;Python 無漸變);橫搖不回饋 3-DOF(第 1.5.5 節)、升沉/縱搖為只輸出模型(第 1.5.6 節);係數為文獻量級估計(physics-waves.md 第 4、7、9 節)。

### 1.5.4 `environment.shipInteraction`:船間交互作用(2026-10-29)

選填、預設關閉(設計文件 `docs/design/physics-ship-interaction.md`)。`enabled: true` 時核心對每艘在自船 3 倍船長內、橫向間距 < 2(B_o + B_t) 的目標船(`targets[]`,已出現且非跟隨自船的護航目標)以 **Tuck–Newman 型細長體線源模型**計算自船受到的交互作用力(surge/sway/yaw):Lagally 源項(∝ U_o·U_t)+ 壓力梯度/附加質量項(∝ U_t²),有限水深以海底鏡像級數;單向(目標船為運動學目標不受自船影響)。

```yaml
environment:
  shipInteraction:
    enabled: true           # 預設 false(未啟用與無區段相同)
    coefficientScale: 1.0   # 選填 ≥ 0(0 = 只顯示不施力)
    eventThreshold_t: 3.0   # 選填 ≥ 0:等效側向力 max(|Y|, 4|N|/L) 的事件門檻(t);0 = 不發事件
targets:
  - id: OVT
    loa: 130
    beam: 22
    draft: 7.5
    displacement_t: 16490   # 選填(新增 targets[].displacement_t):Cb = Δ/(ρ·loa·beam·draft) 夾 0.35–0.95;未給依 shipType 預設
    initial: { position: { x: -50, y: -200 }, heading: 0, speed: 12 }
```

- 核心:`Physics/External/ShipInteraction.cs`(`ShipInteractionModel : IExternalForceField`),引擎於 `Initialize`/`Restore` 依情境重建;每步 `PreStep` 取步首的目標船狀態(四階段共用),目標船推進後 `UpdateLast`(步末幾何)並檢查門檻;與拖船/錨/泊位、岸壁、浪外力最後相加(未啟用時路徑與舊版相同)。
- 事件 `shipInteraction`(source engine、targetId、學員站可見;data `{phase: enter|exit, targetId, forceSurge_t, forceSway_t, momentYaw_tm, xi, eta, threshold_t}`):等效側向力 ≥ 門檻發進入事件,降到 0.5 倍門檻以下發離開事件(各一次;供講評)。
- 確定性:力為純函數、無亂數;事件旗標進 `EngineSnapshot.ShipInteraction {EventActive, EventTargetId}`(只在啟用時寫入);啟用時雜湊追加 7 個 int64(標記 `SHIPINTR`、事件旗標、步末 X/Y/N/ξ/η)。快照還原、紀錄/重播一致(`ShipInteractionTests`)。
- 契約:`state.shipInteraction {active, targetId?, forceSurge_t, forceSway_t, momentYaw_tm, xi?, eta?, targets, event}`(**只在啟用時輸出**;t、t·m)。未啟用的情境:零力,所有數值、雜湊與既有夾具/黃金測試位元不變。
- 結構檢查(`Scenario.StructuralIssues` 與 Python `ship_interaction_issues`,路徑 `environment.shipInteraction.*`、訊息相同):`coefficientScale ≥ 0`、`eventThreshold_t ≥ 0`(有限)。
- Python 參考實作:`external.py ShipInteractionModel` 同公式同運算順序,目標船為直線等速 `KinematicTarget`(hold、無觸發;其他行為模式不在參考實作內);`scenario.validate_scenario` 正規化 `environment.shipInteraction`(含目標清單)並經 `normalise_sections` 交給 `MMGShip.configure_external`;跨語言夾具 `tests/SimCore.Tests/Golden/interaction_force_table.csv`(純函數 432 列,相對 ≤ 1e-12,實測逐位元相同)與 `interaction_overtaking_run.{yaml,csv}`(210 s 追越積分,< 1%,實測 ~1e-15;事件 tick 相同),`export_interaction_reference.py` 產生。
- 量級(physics-ship-interaction.md 第 4.2 節):FSB1 8 kn 被 2.1 倍排水量船以 12 kn 自 50 m 外追越,深水並行吸力 13.6 t(約 2 倍 10° 舵力)、艏搖 ±1.15 MN·m;12 m 水深 51 t。
- 限制:單向;靜止目標對航行中自船零力;係數為文獻量級估計;教官站/儀表尚未顯示。

### 1.5.5 `ship.roll`:解耦 1 自由度橫搖(2026-10-29)

選填、預設關閉(設計文件 `docs/design/physics-roll.md`)。`enabled: true` 時核心以**解耦的 1 自由度線性橫搖**方程式 φ'' + 2ζω φ' + ω² φ = ω²(φ_turn + φ_wind) + ω²·φ_wave(t) 另行積分橫搖角(右傾正),輸入為 3-DOF 狀態、風與浪,**不回饋**到 3 自由度運動(啟用後 u/v/r/x/y/ψ、陣風亂數序列與未啟用時逐位元相同)。

```yaml
ship:
  id: FSB1
  loading: full
  roll:
    enabled: true           # 預設 false
    naturalPeriod_s: 10.3   # 選填 > 0;未給時 T = 2·0.4·B/√GM(GM 取 particulars gm_m,無則 1.2 m ASSUMED)
    dampingRatio: 0.08      # 選填 0–1(不含);預設 0.08
    windHeelGain: 1.0       # 選填 ≥ 0;預設 1
    turnHeelGain: 1.0       # 選填 ≥ 0;預設 1(物理上約 (KG − T/2)/GM,FSB1 滿載 1.4)
    waveGain: 1.0           # 選填 ≥ 0;預設 1
```

- 靜傾:φ_turn = −atan(v_c·r/g)·turnHeelGain(右轉向外 = 左傾);φ_wind = atan(F_y·z_w/(Δ g GM))·windHeelGain(視風橫向力 × 力臂,風自右舷來 = 左傾;側面積與 Python `windage_areas` 同一估計)。
- 浪激勵:`environment.waves` 的 Hs/Tp/來向/浪譜 → 5 個浪譜成分的有效波斜率正弦和(地固波場,遭遇頻率由船的移動自然產生);**相位由情境種子的獨立 `DeterministicRandom` 抽取一次**(進快照),C# 與 Python(`roll.DotNetRandom` 為 .NET `Random` 的逐位元移植)相同。`setEnvironment waves` 變更/關閉時跟著變(Hs 漸變中為插值)。
- 核心:`Physics/RollModel.cs`(純函數步進 `Integrate` / `ComputeTurnHeel` / `ComputeWindHeel` / `ComputeWaveSlope`,固定步長 RK4,與主迴圈同步、以步首狀態與環境取樣推進);引擎於 `Initialize`/`Restore` 重建、每步在 3-DOF RK4 之前推進。
- 確定性:啟用時雜湊追加 5 個 int64(標記 `ROLLDOF1`、φ、φ'、靜傾、步首波斜率);`EngineSnapshot.Roll {angle, rate, phases[5], staticHeel, waveSlope}` 只在啟用時寫出,缺此欄位的舊快照還原為初始;紀錄/重播一致(`RollModelTests.RecordReplayReproducesHashWithRoll`)。
- 契約:`state.roll {angle_deg, rate_degps, naturalPeriod_s, staticHeel_deg}`(**只在啟用時輸出**;傾斜儀、視景相機據此);無 `ship.roll` 的情境所有數值、雜湊與既有夾具/黃金測試位元不變。
- 結構檢查(`Scenario.StructuralIssues` 與 Python `roll_issues`,路徑 `ship.roll.*`、訊息相同):`naturalPeriod_s > 0`、`0 < dampingRatio < 1`、各 gain ≥ 0(enabled 與否都檢查)。
- Python 參考實作:`roll.py RollModel` 同公式同運算順序,`scenario.validate_scenario` 把 `ship.roll` 正規化到 `sc["ship"]["roll"]`、`apply_scenario` 交給 `MMGShip.configure_roll`;跨語言夾具 `tests/SimCore.Tests/Golden/roll_run.{yaml,csv}`(300 s、φ 與 φ' 每秒 1e-9,實測 ~1e-14;`export_roll_reference.py` 產生)。
- 量級(physics-roll.md 第 4.2 節):FSB1 滿載 15 kn 35° 舵迴轉外傾約 0.3°(力臂比 1.4 時 0.4°)、35 kn 正橫風靜傾約 0.2°、Hs 2 m 正橫浪共振(Tp ≈ 10.3 s)振幅約 10°(壓載 T 7.1 s 約 22°)。
- 限制:線性小角度、不回饋 3-DOF、深水波數、無短波折減與方向擴散;係數 ASSUMED(FSB2 GM、ζ、C_Dt、增益)。

### 1.5.6 `ship.seakeeping`:浪一階運動(升沉/縱搖)(2026-11-11)

選填、預設關閉(設計文件 `docs/design/physics-waves.md` 第 11 節)。`enabled: true` 且有浪(`environment.waves` 或 `setEnvironment waves`,Hs > 0)時核心輸出**升沉與縱搖**(`state.waveMotion`):線性、只輸出、**不回饋** 3 自由度運動(啟用後 u/v/r/x/y/ψ、陣風亂數序列與未啟用時逐位元相同;與 `ship.roll` 同原則,兩者可同時啟用)。

```yaml
ship:
  id: FSB2
  loading: full
  seakeeping:
    enabled: true              # 預設 false
    heaveDampingRatio: 0.35    # 選填 0–1(不含);預設 0.35(ASSUMED)
    pitchDampingRatio: 0.35    # 選填 0–1(不含);預設 0.35(ASSUMED)
    pitchGyradiusRatio: 0.25   # 選填 k_yy/L,> 0 且 ≤ 0.5;預設 0.25(ASSUMED)
    gmL_m: 104.7               # 選填 > 0;未給時由 particulars 估 3·C_wp²·L²/(40·C_b·T)(滿載約 1.0–1.2 L)
```

- 模型:沿用橫搖浪激勵的同一個地固波場(5 個浪譜成分、相位由情境種子的同一序列,不另造亂數);每個成分以遭遇頻率 ω_e = ω + k·(對地速度朝浪源的分量)的線性單自由度穩態響應閉式合成(不積分、無跨步狀態)。升沉 ω_n² = g·A_wp/(∇ + A_33)(A_33 = ∇、C_wp = (1 + 2C_b)/3),激勵 = 波幅 × sinc(k·L·cos χ/2) × Smith 修正;縱搖 ω_n² = g·∇·GM_L/I_55(I_55 = ρ∇(k_yy·L)²·1.2),激勵 = 波幅·k·cos χ·3(sin x − x cos x)/x³ × Smith 修正(橫浪為零)。
- 核心:`Physics/SeakeepingModel.cs`(純函數 `Compute` / `Response` / `Sinc` / `PitchFilter`);引擎於 `Initialize`/`Restore` 重建,每步步末(浪 UpdateLast 之後)以步末狀態、時刻與目前 Hs 重算。
- 確定性:有輸出時雜湊追加 5 個 int64(標記 `SEAKEEP1`、升沉、縱搖、兩個速率);純函數,**快照不需新欄位**(還原後重算);紀錄/重播一致(`SeakeepingModelTests.RecordReplayReproducesHashWithSeakeeping`)。
- 契約:`state.waveMotion {heave_m(向上為正), pitch_deg(艏仰為正), heaveRate_mps, pitchRate_dps}`(**只在啟用且 Hs > 0 時輸出**);未啟用、無浪或 Hs = 0 的情境所有數值、雜湊與既有夾具/黃金測試位元不變。
- 結構檢查(`Scenario.StructuralIssues` 與 Python `seakeeping_issues`,路徑 `ship.seakeeping.*`、訊息相同):兩個阻尼比在 0–1 之間(不含)、`pitchGyradiusRatio` 大於 0 且不超過 0.5、`gmL_m` 為正(enabled 與否都檢查)。
- Python 參考實作:`seakeeping.py SeakeepingModel` 同公式同運算順序,`scenario.validate_scenario` 正規化到 `sc["ship"]["seakeeping"]`、`apply_scenario` 交給 `MMGShip.configure_seakeeping`;跨語言夾具 `tests/SimCore.Tests/Golden/seakeeping_table.csv`(純函數 420 列,1e-12,實測逐位元相同)與 `seakeeping_run.{yaml,csv}`(120 s,每秒 1e-9;`export_seakeeping_reference.py` 產生)。
- 量級(physics-waves.md 第 11.4 節):FSB2 滿載 12 kn、Hs 2.5 m / Tp 8 s 自 045°:升沉約 0.4 m、縱搖約 1.5°;T_h 7.3 s、T_p 5.6 s。內建情境 `E17b_typhoon_seakeeping` 啟用。
- 情境編輯器(第二十九輪;第 6.1 節「環境進階」列):教官站「情境編輯」分頁的環境進階面板有「升沉/縱搖 ship.seakeeping」區段(啟用勾選、四個選填參數、自然週期估計、啟用但沒有浪的提醒),驗證規則與上列結構檢查相同。
- 限制:線性、無升沉–縱搖與橫搖耦合、無縱盪/橫盪/艏搖一階運動、深水波數、不模擬暫態、不影響 UKC;係數皆 ASSUMED(A_33、C_wp、k_yy、GM_L 估計式、ζ)。

### 1.6 schema 變更清單

- `scenario.schema.json`:`properties` 新增 `timeline`(array of `$defs.timelineItem`)、`route`(`$defs.route`)、`zones`(array of `$defs.zone`)、`briefing`(`oneOf [string, $defs.briefing]`);`environment.visibility_nm`;`environment.tide`(第 1.5.1 節;`oneOf` table | harmonic);`environment.current.table` / `tidal` 與 `$defs.tidalCurrentPhase`(第 1.5.2 節);`environment.current.field`(grid / u_kn / v_kn / outside / timeScale;第 1.5.2.1 節);`environment.waves`(第 1.5.3 節);`environment.shipInteraction` 與 `$defs.target.displacement_t`(第 1.5.4 節);`ship.roll`(enabled / naturalPeriod_s / dampingRatio / windHeelGain / turnHeelGain / waveGain;第 1.5.5 節);`assessment` 擴充(第 1.3 節);`$defs` 新增 `triggerCondition`、`timelineAction`、`timelineItem`、`route`、`routeWaypoint`、`zone`、`paramRef`(`{"type":"string","pattern":"^\\$\\{params:[A-Za-z0-9_.\\-]+\\}$"}`)與 `numberOrParam`(`oneOf [number, paramRef]`)。凡可引用參數的數值欄位型別改為 `numberOrParam`(`minCpa_nm`、門檻、速限、`xtdLimit_m` 等)。
- schema `examples[0]` 增補一段 `timeline`、`route`、`assessment.hardFail`,供 `ScenarioTests` 的 schema 範例測試(現有測試只檢查 title 與 example 可解析,新範例必須能被 C# 載入)。

## 2. 公司程序參數集

### 2.1 檔案 `data/parameters/company-procedures.yaml`

```yaml
# 公司程序參數集(規劃書第 8.3、9.1 節 R14);schema:src/Contracts/parameter-set.schema.json
# 由訓練負責人(訪船船長)依核准的 SMS 文件編輯;修改後需 bump version 並重新驗證引用情境(第 9.1 節)。
id: simosa-company-procedures
version: "2026.10.1"                 # 版次字串(年.月.序);紀錄標頭與講評報告顯示
effectiveFrom: 2026-10-01
approvedBy: 訪船船長 ○○○
approvedOn: 2026-09-28
notes: 首版;數值為規劃階段假設值,待公司 SMS 文件核對(附錄 A)
sources:                              # 程序文件索引;parameters[].source 引用此處的鍵
  DWO-007: { title: 船長常規命令(Master's Standing Orders), revision: "3", approvedBy: 船長, date: 2026-06-01 }
  SMS-NAV-012: { title: 航行程序 — UKC 政策, revision: "2", date: 2025-11-15 }
  SMS-EMG-004: { title: 緊急程序 — 舵機故障, revision: "1", date: 2024-03-01 }
  SMS-EMG-005: { title: 緊急程序 — 全船失電, revision: "1", date: 2024-03-01 }
  PORT-MLW: { title: 麥寮港港口規定(港方), revision: "2025", date: 2025-01-01, external: true }
  PORT-KHH: { title: 高雄港港口規定(港方), revision: "2025", date: 2025-01-01, external: true }
  BRM-TRN-001: { title: BRM 訓練程序(評估準則), revision: "draft", date: 2026-10-01 }
parameters:                           # 每個 source 都必須列於 sources(ParameterSet.Validate 否則拒絕載入);以 data/parameters/company-procedures.yaml 為準
  navigation.cpa.openSea_nm:      { value: 1.0,  unit: nm,  source: DWO-007, clause: "4.2", description: 開闊海最小 CPA }
  navigation.cpa.coastal_nm:      { value: 0.5,  unit: nm,  source: DWO-007, clause: "4.2" }
  navigation.cpa.hardFail_nm:     { value: 0.2,  unit: nm,  source: BRM-TRN-001, clause: "5.1", description: 評估硬性失敗門檻 }
  navigation.cpa.channel_nm:      { value: 0.05, unit: nm,  source: DWO-007, clause: "4.2", description: 狹窄航道內最小通過距離(船中心線) }
  navigation.cpa.channelHardFail_nm: { value: 0.025, unit: nm, source: BRM-TRN-001, clause: "5.1" }
  navigation.bcr.min_nm:          { value: 1.0,  unit: nm,  source: DWO-007, clause: "4.3" }
  navigation.callMaster.cpa_nm:   { value: 1.0,  unit: nm,  source: DWO-007, clause: "6.1", description: CPA 低於此值須呼叫船長 }
  navigation.encounter.detectionRange_nm:        { value: 6.0, unit: nm, source: BRM-TRN-001, clause: "5.2" }
  navigation.encounter.substantialAlteration_deg: { value: 30,  unit: deg, source: BRM-TRN-001, clause: "5.2" }
  navigation.ukc.openSea_fraction: { value: 0.20, unit: fractionOfDraft, source: SMS-NAV-012, clause: "3.1" }
  navigation.ukc.channel_fraction: { value: 0.10, unit: fractionOfDraft, source: SMS-NAV-012, clause: "3.2" }
  navigation.ukc.hardFail_fraction:{ value: 0.05, unit: fractionOfDraft, source: BRM-TRN-001, clause: "5.1" }
  navigation.ukc.minimum_m:       { value: 1.0,  unit: m,   source: SMS-NAV-012, clause: "3.3" }
  navigation.xtd.channel_m:       { value: 50,   unit: m,   source: SMS-NAV-012, clause: "4.1", description: 航道走廊半寬 }
  navigation.xtd.coastal_m:       { value: 300,  unit: m,   source: SMS-NAV-012, clause: "4.1" }
  manoeuvring.rotLimit_degPerMin: { value: 30,   unit: degPerMin, source: DWO-007, clause: "5.4" }
  manoeuvring.berthingApproach_mps: { value: 0.15, unit: mps, source: SMS-NAV-012, clause: "6.2", description: 碰墊設計值 0.10–0.20 m/s }
  port.mailiao.speedLimit_kn:     { value: 8,    unit: kn,  source: PORT-MLW, clause: "第 12 條" }
  port.mailiao.innerSpeedLimit_kn:{ value: 5,    unit: kn,  source: PORT-MLW, clause: "第 12 條" }
  port.kaohsiung.speedLimit_kn:   { value: 8,    unit: kn,  source: PORT-KHH, clause: "" }
  emergency.steeringFailure.firstAction_s: { value: 60,  unit: s, source: SMS-EMG-004, clause: "2.1", description: 故障注入到首個相關動作 }
  emergency.steeringFailure.notifyEcr_s:   { value: 120, unit: s, source: SMS-EMG-004, clause: "2.3" }
  emergency.steeringFailure.emergencySteering_s: { value: 300, unit: s, source: SMS-EMG-004, clause: "3.1" }
  emergency.blackout.anchorReady_s: { value: 180, unit: s, source: SMS-EMG-005, clause: "" }
  assessment.passMark:            { value: 70,   unit: score, source: BRM-TRN-001, clause: "6" }
```

規則:
- 鍵名 `段.群.名_單位後綴`,小寫 camelCase,以 `.` 分層;**單位後綴**(`_nm`、`_m`、`_s`、`_kn`、`_deg`、`_degPerMin`、`_mps`、`_fraction`)必須與 `unit` 一致(載入時檢查)。
- 每個參數必填 `value`(number \| boolean \| string)、`unit`、`source`(需存在於 `sources`);選填 `clause`、`description`、`min`/`max`(合理範圍,載入時檢查)。
- 參數集為單一檔案;日後各船差異以 `overrides: { FSB2: { key: {...} } }` 表示(schema 預留,第一版不解析)。

### 2.2 `src/Contracts/parameter-set.schema.json`(摘要)

```json
{
  "$id": "https://simosa-brm/contracts/parameter-set.schema.json",
  "title": "ParameterSet",
  "type": "object",
  "required": ["id", "version", "sources", "parameters"],
  "properties": {
    "id": { "type": "string" },
    "version": { "type": "string", "pattern": "^\\d{4}\\.\\d{1,2}\\.\\d+$" },
    "effectiveFrom": { "type": "string", "format": "date" },
    "approvedBy": { "type": "string" },
    "approvedOn": { "type": "string", "format": "date" },
    "notes": { "type": "string" },
    "sources": { "type": "object", "additionalProperties": { "$ref": "#/$defs/source" } },
    "parameters": { "type": "object", "propertyNames": { "pattern": "^[a-z][A-Za-z0-9]*(\\.[a-z][A-Za-z0-9]*)+(_[A-Za-z]+)?$" }, "additionalProperties": { "$ref": "#/$defs/parameter" } },
    "overrides": { "type": "object", "description": "保留:依船舶 ID 覆寫(第一版不解析)" }
  },
  "$defs": {
    "source": { "type": "object", "required": ["title", "revision"], "properties": { "title": {"type":"string"}, "revision": {"type":"string"}, "approvedBy": {"type":"string"}, "date": {"type":"string","format":"date"}, "external": {"type":"boolean"} } },
    "parameter": { "type": "object", "required": ["value", "unit", "source"], "properties": {
      "value": { "type": ["number", "boolean", "string"] },
      "unit": { "type": "string", "enum": ["nm", "m", "s", "min", "kn", "mps", "deg", "degPerMin", "fractionOfDraft", "score", "count", "bool", "text"] },
      "source": { "type": "string" }, "clause": { "type": "string" }, "description": { "type": "string" },
      "min": { "type": "number" }, "max": { "type": "number" } } }
  }
}
```

### 2.3 引用語法與解析

- 情境中任何數值欄位可寫整個字串 `${params:<key>}`(不支援字串內嵌、不支援運算;`bands[].fail: 2x` 這類「warn 的倍數」是評估規則自己的語法,不是參數引用)。
- 解析時機:**載入情境時**(`ScenarioLoader.Load(path, parameterSet)`),在 YAML 反序列化之前以通用節點樹替換:YamlDotNet → `object` 圖 → 走訪所有字串,符合 `^\$\{params:([A-Za-z0-9_.\-]+)\}$` 者以參數 `value` 取代(記錄 `(欄位路徑, 鍵, 值, unit, source, revision)` 到 `ResolvedParameters` 清單)→ 轉 JSON → `ContractJson.Deserialize<Scenario>`。
- 錯誤(載入失敗、`InvalidDataException`):鍵不存在;參數 `unit` 與欄位後綴不符(例如 `minCpa_nm` 引用 `unit: m`);引用出現在不允許的位置(`id`、`ship.id`);參數集檔案不存在或 schema 不符;`sources` 缺引用的文件。
- 未使用參數集也能載入**沒有** `${params:…}` 的情境(與現況相同);有引用但未提供參數集 → 錯誤並提示 `--parameters`。
- 解析後的情境(數值已代入)存入紀錄 `header.scenario`,`header.parameterSet` 記錄 `{id, version, path, sha256, resolved: [{path, key, value, unit, source, revision}]}`,重播不需要參數集檔案。
- Python 參考實作:`simosa_brm/scenario.py` 加同樣的替換(字典走訪),未解析鍵同樣丟 `ValueError`;其餘評估欄位忽略。
- 網頁端(第三十五輪):只解析**航線走廊半寬**(`route.xtdLimit_m`、`route.waypoints[].xtdLimit_m`)——`src/Instruments.Web/src/lib/parameter-set.ts` 在建置時以 `import.meta.glob` 匯入 `data/parameters/*.yaml`,依情境 `assessment.parameterSet`(沒寫用 `data/parameters/company-procedures.yaml`;先找專案根目錄、再找 `data/scenarios/`,與 `ScenarioLoader` 相同)取數值參數;查不到時當作未給、不丟錯。重播紀錄時先用 `header.parameterSet.resolved[]`(同一欄位路徑)、再用 `header.scenario` 本身的數值,都沒有才用建置時匯入的。其餘引用(門檻、速限、UKC、CPA、`within_s`…)網頁仍只顯示「參數 key」。參數檔改了要重建網頁;核心以 `--parameters` 指定別的檔時網頁看不到(版次不同時教官站「參數集不一致」徽章提示,第 2.5 節)。細節見 `docs/design/ecdis-lite.md` 第 4、9 節。

### 2.4 載入時的靜態檢查(第 9.1 節「自動檢查」)

`ScenarioValidator.Check(scenario, ship)` 回傳 `IReadOnlyList<ScenarioIssue>`(`Severity: error | warning`、`Path`、`Message`),主控程序啟動與 `loadScenario` 時印出,`--validate` 旗標只檢查不執行:
- error:時間表 `id` 重複;`when` 引用不存在的 `itemId`/`zone`/`waypoint`/`target`;動作名稱不在允許清單;`route` 航點 < 2 或相鄰航點重合;`zones` 多邊形 < 3 點或自交;`bands[].metric` 不存在;`required[].after` 引用不存在的事件來源。
- error:硬性失敗門檻在**初始狀態**已成立(例如初始 UKC 已低於 `ukc` 硬性門檻、初始位置在 `noGo` 內)。
- warning:時間表項目在初始狀態(t = 0)條件已成立(非 `time` 型);`time` 觸發晚於情境預估長度(`briefing.duration_s` 或 2 小時);`repeat: always` 且無 `cooldown_s`;`voiceScript.file` 不存在於情境包;只記錄的故障名稱(提示儀器端需自行反應)。

### 2.5 版次顯示

- 狀態廣播 `scenario.parameterSetVersion`(第 5.1 節);教官站標題列與簡化教官模式簡報畫面顯示;講評 `summary.parameterSet`。
- 教官站頁首「參數集不一致」徽章(滑鼠移上去看原因):核心載入的情境與所選的不同、情境引用參數但核心沒有回報參數集版次、summary 與狀態的版次不同,或(第三十五輪)**網頁建置時匯入的參數集版次與核心不同**(「網頁內建的參數集版次 X 與核心 Y 不同;航跡圖與 ECDIS 的走廊依網頁內建值」)。
- 主控程序啟動列印 `參數集 simosa-company-procedures 2026.10.1(sha256 …)`。

## 3. 核心執行(SimCore)

### 3.1 新增/修改檔案清單

| 檔案 | 內容 |
|---|---|
| `src/SimCore/Scenario/ScenarioTimeline.cs` *(新)* | `TimelineItem`、`TriggerCondition`(遞迴 record:`Type`、`All`、`Any`、`Not`、各 leaf 欄位)、`TimelineAction`(以 `Kind` + 各動作的 payload 類別:`InjectFaultAction`、`SetEnvironmentAction`、`VoiceScriptAction`…)、`RepeatSpec`、enum `TimelineVisibility` |
| `src/SimCore/Scenario/ScenarioRoute.cs` *(新)* | `ScenarioRoute`、`RouteWaypoint`、`ScenarioZone`、enum `ZoneType`、`UkcLimit`(`Metres` / `FractionOfDraft`) |
| `src/SimCore/Scenario/ScenarioAssessment.cs` *(自 ScenarioTarget.cs 搬出並擴充)* | `ScenarioAssessment`(保留 `MinCpaNm`)、`EncounterSpec`、`UkcSpec`、`ManoeuvringSpec`、`HardFailRule`、`BandRule`、`RequiredEvent`、`ExpectSpec`、`ScoringSpec` |
| `src/SimCore/Scenario/ScenarioBriefing.cs` *(新)* | `ScenarioBriefing`、`BriefingAttachment`、`BriefingRole`;YAML 字串/物件二擇一的轉換器 |
| `src/SimCore/Scenario/Scenario.cs` | 新增屬性 `Timeline`、`Route`、`Zones`、`Briefing`;`Environment.VisibilityNm`;`Validate()` 呼叫 `ValidateTimeline/Route/Zones/Assessment` |
| `src/SimCore/Scenario/ScenarioLoader.cs` | `Load(path, ParameterSet? parameters)`、`FromYaml(yaml, parameters)`:節點樹替換(第 2.3 節);`LastResolvedParameters` |
| `src/SimCore/Scenario/ScenarioValidator.cs` *(新)* | 第 2.4 節靜態檢查 |
| `src/SimCore/Parameters/ParameterSet.cs` *(新)* | `ParameterSet`、`ParameterSource`、`ParameterEntry`、`ParameterSetLoader.Load(path)`(YamlDotNet + 單位/範圍/來源檢查 + 檔案 sha256)、`ParameterRef` record |
| `src/SimCore/Parameters/ParameterResolver.cs` *(新)* | `Resolve(object yamlGraph, ParameterSet, out List<ParameterRef>)`、`UnitSuffixMatches(fieldName, unit)` |
| `src/SimCore/Engine/SimEvent.cs` *(新)* | `SimEvent` record + `SimEventKinds` 常數(第 3.2 節) |
| `src/SimCore/Traffic/TrafficEvent.cs` | `TrafficEvent : SimEvent`(改為衍生;`TrafficEventKinds` 不變) |
| `src/SimCore/Scenario/TimelineEngine.cs` *(新)* | 執行期:`TimelineEngine(Scenario, ITimelineHost)`;`Evaluate(tick)`;`TriggerManual(id, force, tick)`;`CreateSnapshot()/Restore()`;`WriteHash(Span<byte>)`;`ItemStates` |
| `src/SimCore/Scenario/EnvironmentRamp.cs` *(新)* | `EnvironmentRamp` record(`Channel`、`StartTick`、`EndTick`、`From`、`To`)與 `RampSet.Apply(tick, EnvironmentConditions)` |
| `src/SimCore/Scenario/TimelineSnapshot.cs` *(新)* | `TimelineSnapshot`、`TimelineItemState`、`PendingAction` |
| `src/SimCore/Assessment/RouteTracker.cs` *(新)* | 航段選擇、XTD/沿航跡距離、航點通過、速限(第 4.2 節) |
| `src/SimCore/Assessment/ZoneTracker.cs` *(新)* | 多邊形內外、進出事件、區域速限/UKC 門檻/水深覆寫 |
| `src/SimCore/Assessment/MetricsCollector.cs` *(新)* | 第 4.5 節各類累計器(每秒) |
| `src/SimCore/Assessment/EncounterTracker.cs` *(新)* | 每目標會遇紀錄(首次偵測、首次行動、航向/速度改變、min CPA/TCPA/BCR) |
| `src/SimCore/Assessment/FaultResponseTracker.cs` *(新)* | 故障注入 → 首個相關動作/確認/通知時間戳 |
| `src/SimCore/Assessment/AssessmentEngine.cs` *(新)* | 硬性失敗、容許帶、必要事件、評分;`BuildSummary()`;`CreateSnapshot()/Restore()` |
| `src/SimCore/Assessment/AssessmentSummary.cs` *(新)* | 不可變 record(第 4.6 節 JSON) |
| `src/SimCore/Engine/SimulationEngine.cs` | 新事件 `EventRaised(SimEvent)`;屬性 `Timeline`、`Assessment`、`ParameterSet`、`Phase`、`VisibilityNm`、`LatestSummary`;`Apply` 新指令;`ApplyInternal`;`Advance` 加評估步;`UpdateHash` 追加;快照/還原;`BuildState` 加 `scenario`/`route`/`visibility_nm` |
| `src/SimCore/Engine/EngineSnapshot.cs` | `Version = 2`;新增 `Timeline`、`Assessment`、`ParameterSetVersion`、`VisibilityNm`、`Phase`(皆可 null) |
| `src/SimCore/Contracts/SimCommand.cs` | `SimCommandType` 新增 `TriggerTimeline`、`Acknowledge`、`GetAssessment`、`EndExercise`;便利建構 |
| `src/SimCore/Contracts/OwnShipState.cs` | `Scenario`(`ScenarioStatus`)、`Route`(`RouteStatus`)、`VisibilityNm` |
| `src/SimCore/Environment/EnvironmentConditions.cs` | `VisibilityNm`(double?,無物理效果) |
| `src/SimCore/Recording/RecordLines.cs` | `RecordEvent.Event` 型別改 `SimEvent`;新增 `RecordSummary`(`kind: summary`);`RecordHeader.ParameterSet`、`Version = 2` |
| `src/SimCore/Recording/RecordWriter.cs` | 訂閱 `EventRaised` 取代 `TrafficEventRaised`;`Close()` 前寫 `summary` 行;`WriteSummaryNow()`(endExercise 時) |
| `src/SimCore/Recording/RecordReader.cs` | `RecordFile.Summary`;`Events` 型別 `SimEvent` |
| `src/SimCore/Recording/Replayer.cs` | `ReplayResult.EventsRecorded/EventsReplayed`、`EventSequenceMatches`(kind+tick+itemId+targetId 序列比對)、`SummaryMatches` |
| `src/SimCore.Host/HostOptions.cs`、`Program.cs` | `--parameters <path>`、`--validate`;事件/摘要 WebSocket 框;console 事件列印改用 `EventRaised` |
| `src/SimCore.Host/WebSocketStateServer.cs` | `PublishTo(clientId, frame)`;`getAssessment` 查詢回覆(第 5.2 節) |
| `src/Contracts/scenario.schema.json`、`parameter-set.schema.json` *(新)*、`state.schema.json`、`command.schema.json`、`README.md` | 第 1、2、5 節 |
| `src/SimCore/README.md` | 第 4 節紀錄行加 `summary`;新第 8 節「情境引擎」 |

### 3.2 事件泛化:`SimEvent`

```csharp
/// <summary>核心事件(紀錄 event 行、WebSocket event 框;規劃書第 5.3 節衍生事件)。JSON 欄位名與舊 TrafficEvent 相同,新欄位選填。</summary>
public record SimEvent
{
    [JsonPropertyName("kind")]     public required string Kind { get; init; }
    [JsonPropertyName("tick")]     public required long Tick { get; init; }
    [JsonPropertyName("t")]        public required double T { get; init; }
    [JsonPropertyName("source")]   public string Source { get; init; } = "engine";   // traffic | timeline | assessment | instructor | engine
    [JsonPropertyName("itemId")]   public string? ItemId { get; init; }               // 時間表項目 / 規則 id
    [JsonPropertyName("targetId")] public string? TargetId { get; init; }
    [JsonPropertyName("message")]  public string? Message { get; init; }
    [JsonPropertyName("range_nm")] public double? RangeNm { get; init; }
    [JsonPropertyName("cpa_nm")]   public double? CpaNm { get; init; }
    [JsonPropertyName("tcpa_min")] public double? TcpaMin { get; init; }
    [JsonPropertyName("phase")]    public string? Phase { get; init; }                // 事件發生時的情境階段
    [JsonPropertyName("visible")]  public bool Visible { get; init; }                 // 學員站可顯示
    [JsonPropertyName("seq")]      public long Seq { get; init; }                     // 自情境開始的事件序號(重播比對用)
    [JsonPropertyName("data")]     public JsonElement? Data { get; init; }            // 動作/規則的附加資料(voiceScript 欄位、漸變參數、指標值…)
}
public sealed record TrafficEvent : SimEvent { }   // Source 固定 "traffic";TrafficEventKinds 不變
```

- `RecordEvent.Event` 改為 `SimEvent`;讀回時一律反序列化為 `SimEvent`(無型別鑑別子;`TrafficEvent` 只是建構時的語意標記)。既有測試用 `rec.Events[i].Event.Kind/TargetId` 不受影響;`TrafficEventRaised` 事件保留且仍只發交通事件,新增 `EventRaised` 發所有事件(`RecordWriter` 改訂閱 `EventRaised`,避免交通事件寫兩次)。
- `seq` 自 0 起於 `Initialize()` 歸零;快照保存;重播與原紀錄逐一比對 `(seq, kind, tick, itemId, targetId)`。

新 `kind`(`SimEventKinds`):

| source | kind | 時機 / `data` |
|---|---|---|
| timeline | `timelineTriggered` | 項目觸發(`itemId`;`data: {fireCount, manual, forced}`) |
| timeline | `timelineArmed` / `timelineDisarmed` | |
| timeline | `faultInjected` / `faultCleared` | `data: {fault, args}`;**教官手動 `injectFault` 指令也發**(source = instructor),故評估的 `after: {event: faultInjected}` 對兩者皆有效 |
| timeline / instructor | `environmentChange` | `data: {wind, current, waterDepth, visibility_nm, ramp_s, from, to}`;`environmentRampDone` 於漸變結束 |
| timeline | `voiceScript` | `data: {role, channel, text, file, lang, durationEstimate_s}` |
| timeline | `message` | `data: {to, text, severity}` |
| timeline / instructor | `phaseChanged` | `data: {from, to}` |
| timeline / instructor | `frozen` / `resumed` | 既有 freeze/resume 指令也發(source = instructor) |
| timeline | `autopilotOverride`、`ownShipOverride`、`timeScaleChanged` | |
| timeline / instructor | `exerciseEnded` | `data: {reason}`;之後 summary 固定 |
| engine | `grounding` | 既有 `Grounded` 事件同時發此事件 |
| engine | `shipInteraction` | `targetId`;`data: {phase: enter\|exit, targetId, forceSurge_t, forceSway_t, momentYaw_tm, xi, eta, threshold_t}`(船間交互作用力跨過門檻;第 1.5.4 節) |
| engine | `engineStartNoAir` *(第三十八輪,D41)* | 起動空氣用完:需要起動的車令(由停俥起動或換向,或 `engineStartFailure` 的自動再試)下達時剩 0 次,到了點火閘主機不點火、`engine.state = failed`;MMG 在起動時間後(換向則在軸停住、換向延遲之後,約 110 s)、暫代模型在軸靜止後的下一步發出(事件時刻 = 該步開始);`itemId` null;`data: {startsRemaining: 0, capacity, rpmOrder, telegraph}`,`startsRemaining` 是**下令時**的剩餘次數、一律 0(下令到點火閘之間空壓機可能已補回 1 次,這次車令仍被擋,目前的剩餘看 `state.engine.startsRemaining`;教官站事件串流寫「下令時剩 0 / 上限 次」);不扣次數;車令回 STOP、補回後再下令才解除 |
| assessment | `routeLegChanged` | `data: {legIndex, from, to, waypoint}` |
| assessment | `checkpointPassed`、`reportPointPassed` | `data: {waypoint}` |
| assessment | `xtdExceeded` / `xtdRestored` | `data: {xtd_m, limit_m, legIndex}` |
| assessment | `zoneEntered` / `zoneExited` | `data: {zoneId, type}` |
| assessment | `ukcAlarm` / `ukcClear` | `data: {ukc_m, limit_m, zoneId?}` |
| assessment | `speedLimitExceeded` / `speedLimitRestored` | `data: {sog_kn, limit_kn, source: leg\|zone, id}` |
| assessment | `encounterStarted` / `encounterFirstAction` / `encounterClosed` | `targetId`;`data: {range_nm, cpa_nm, tcpa_min, action, headingChange_deg, speedChange_kn}` |
| assessment | `requiredEventPending` | `after` 事件發生、必要事件開始計時(D33);`itemId` = 規則 id;`data: {after: kind, afterItemId, afterSeq, start_t, within_s(已解析的參數值), deadline_t = start_t + within_s, penalty}`,教官站據此倒數 |
| assessment | `requiredEventMet` / `requiredEventMissed` | `itemId` = 規則 id;`data: {dt_s, within_s, by: kind, late, penalty, prior_t?}`(`prior_t` 只在 `includePrior` 以開始計時前的首次行動達成時出現,此時 `dt_s = 0`);逾時以 `dt_s > within_s` 判定(與 `faultResponses.withinFirstAction = dt ≤ within_s` 一致),動作落在期限與下一整秒評估之間時同一 tick 先補發 `requiredEventMissed` 再發 `requiredEventMet {late: true}`(D35) |
| assessment | `hardFail` | `itemId` = 規則 id;`data: {rule, value, limit, paramKey}` |
| assessment | `bandWarn` / `bandFail` | 指標首次進入 warn/fail 帶 |
| instructor | `acknowledge` | `data: {kind, role, note, itemId}` |
| instructor | `timelineManual` | `triggerTimeline` 指令收到(成功與否皆記,`data.ok`) |
| instructor / timeline | `steeringModeChanged` | 操舵模式或泵變更(指令 `steeringMode`、`autopilot` 啟用/解除、`rudder` 把 autopilot/nfu 切回 fu;D32);`data: {from, to, pump}` |
| instructor / timeline | `commandRejected` *(D35)* | 指令被拒絕、狀態不變;`data: {command, reason, args}`;目前只有 `reason: emergencySteering`(emergency 模式下 `autopilot {enabled: true}` / `steeringMode autopilot`,需先 `steeringMode fu`);時間表 `autopilot` 動作被拒時不發 `autopilotOverride` |
| instructor | `scenarioLoadRejected` | `loadScenario`(檔案或 `args.scenario` 內嵌)載入/驗證失敗、引擎狀態不變(不重設、不切換情境、紀錄不切換):主控程序以 `ScenarioLoader.TryLoad` / `TryFromJsonElement` 收集全部問題(讀檔/YAML/參數集/泊位參照例外成單一項,`Scenario.LoadIssues` 列出全部結構 error)再 `SimulationEngine.TryApplyScenarioLoad`;`itemId` = 情境 id;`message` 為前 3 條問題;`data: {scenarioId, origin: file|inline|command, path?, issueCount, issues[]{path, message, severity}}`。**帶外事件**:由 `SimulationEngine.ScenarioLoadRejected` 發出而非 `EventRaised`,`seq` = −1、不進雜湊、紀錄器不寫(紀錄器本就不寫 `loadScenario` input 行,重播無法重現檔案載入失敗),只以 WebSocket `{"type":"event"}` 框送教官站(教官站把 `loadScenario` 指令標為核心拒絕、還原載入前的情境並列出問題);無載入處理者或處理者未回報時引擎也自行發出。Python 參考伺服器同義:ack `ok=false`、狀態不變 |

### 3.3 執行時序(每步)

`Advance()` 修改後的順序(粗體為新增):

1. 陣風亂數(每秒)— 不變
2. **環境漸變 `Ramps.Apply(Tick)`**(每步線性插值,第 3.5 節;在陣風之後、致動器之前)
3. 自動舵 → 致動器 → RK4 → `Tick++` → 擱淺檢查 — 不變(擱淺時**同時**發 `grounding` SimEvent)
4. 目標船 `_traffic.Step(...)` — 不變(交通事件經 `EventRaised` 轉發)
5. **評估步(`evalTick = Tick % stepsPerSecond == 0`)**:
   1. `RouteTracker.Update` / `ZoneTracker.Update`(航段、XTD、區域進出;產生事件)
   2. `MetricsCollector.Sample(1 s)`(第 4.5 節累計)
   3. `EncounterTracker.Update`、`FaultResponseTracker.Update`
   4. `TimelineEngine.Evaluate(Tick)`:依 YAML 順序評估每個 armed 項目的條件 → 觸發者立刻執行動作(或排入 `delay_s`)→ 執行到期的 `PendingActions`
   5. `AssessmentEngine.Evaluate(Tick)`:硬性失敗、容許帶、必要事件逾時 → 事件;更新 `LatestSummary`(不可變 record,供主控程序回覆查詢)
6. `UpdateHash()`(**追加時間表與事件計數**)→ `Stepped` → 廣播 → 自動快照 — 不變

為什麼每秒而非每步:與目標船觸發(`_evalDivider`)一致,成本低;時間觸發的精度為 1 s(文件化);事件 `tick` 永遠是 50 的倍數(`delay_s` 以秒為單位,四捨五入到秒)。指令觸發的事件(`acknowledge`、`triggerTimeline`、`injectFault`)在 `ProcessPendingCommands` 當下的 tick 發出,可為任意 tick。

評估步的順序固定,且項目依 YAML 順序評估,一個項目的動作所產生的事件在**同一評估步**內可被後面的項目看見(`event` 條件),但不會被前面的項目看見(下一秒才會)— 文件化,避免循環觸發歧義。單一評估步內的觸發鏈上限 16(超過則記 `message` 警告並停止,防止 `always` 互相觸發的無限迴圈)。

### 3.4 動作執行與指令的關係

- `ApplyInternal(SimCommand cmd, string source, string? itemId)`:與 `Apply` 共用 switch,但 (a) 不呼叫 `CommandApplied`(不寫 `input` 行),(b) 事件 `source = "timeline"`。
- 教官指令(`injectFault`、`setEnvironment`、`freeze`…)照舊走 `Apply`,寫 `input` 行,並**也**產生對應 SimEvent(`source = "instructor"`),讓評估規則與教官站事件流對手動與自動注入一視同仁。
- 重播:`input` 行只含教官/學員指令;時間表動作由重播引擎的 `TimelineEngine` 在相同 tick 重新產生 → 事件序列與雜湊一致(測試 7.1 節)。

### 3.5 環境漸變演算法

`EnvironmentRamp { Channel, StartTick, EndTick, From, To }`,`Channel ∈ {windSpeed, windDir, gustiness, currentSet, currentDrift, waterDepth, visibility}`,每個 channel 最多一個進行中的漸變(新的覆蓋舊的,以**當時插值**為新的 From)。

每步(`Tick` 為推進前的 tick):
```
f = clamp((Tick − StartTick) / (EndTick − StartTick), 0, 1)
標量:value = From + (To − From) · f
角度(windDir、currentSet):d = wrap(To − From) 到 (−π, π];value = normalize(From + d · f)   // 最短弧
Tick ≥ EndTick:value = To,移除漸變,發 environmentRampDone
```
- `ramp_s = 0` → 立即(與現行 `setEnvironment` 相同,不建立 ramp)。
- 漸變只用整數 tick 與 double 運算,無亂數;進快照(`TimelineSnapshot.Ramps`);還原後接續。
- 風速漸變與陣風係數相乘(`WindEffectiveSpeedMps` 既有邏輯);水深漸變改**基底**(海圖)水深,潮高另由 `environment.tide` 疊加(第 1.5.1 節;E18 仍以水深漸變近似潮比預報低,E18b 改用潮高表)。流通道的漸變或立即設定會停止時變流場(第 1.5.2 節覆寫語意;E06b 的時間表因此不含 `setEnvironment`)。
- `setEnvironment` **指令**也接受 `ramp_s`(教官站環境面板加欄位),經 `Apply` 走同一路徑。

### 3.6 確定性、快照與雜湊

- `TimelineSnapshot { Phase, Seq(事件序號), Items: [{Id, Armed, FireCount, LastFiredTick, SatisfiedSinceTick(holdFor 用,−1 = 未成立)}], PendingActions: [{ItemId, ActionIndex, ExecuteTick}], Ramps: [...] , EventCounts: {kind → count}(供 event 條件與 since 用), LastEventTick: {kind[:itemId|targetId] → tick} }`。
- `AssessmentSnapshot`:`MetricsCollector`、`RouteTracker`(`LegIndex`、`PassedWaypoints`、`XtdExceeded`)、`ZoneTracker`(`Inside` 集合)、`EncounterTracker`(每目標紀錄)、`FaultResponseTracker`(每故障紀錄)、`AssessmentEngine`(`HardFails`、`BandStates`、`RequiredStates`、`Ended`)。所有數值為 double/long,JSON 往返位元一致(與 `EngineSnapshot` 相同原則)。
- `EngineSnapshot.Version = 2`;舊快照(Version 1)還原時 `Timeline`/`Assessment` 為 null → 沿用引擎目前狀態(與 `Traffic` 相同)。
- `UpdateHash()` 在目標船位元組之後追加(**只在 `Scenario.Timeline.Count > 0 || Route != null || Zones.Count > 0 || Assessment 有規則` 時**,確保 E05 等無時間表情境的雜湊與既有黃金值一致):
  ```
  int64 Seq
  int64 phaseIndex(階段字串在情境出現順序的索引;normal = 0)
  每個時間表項目:int64 FireCount, int64 LastFiredTick, int64 SatisfiedSinceTick
  每個進行中漸變:int64 Channel, int64 EndTick, double To
  int64 RouteTracker.LegIndex
  ```
  評估累計值(XTD 平均等)**不**進雜湊(衍生量;以 summary 比對測試驗證),避免浮點累加順序差異放大。
- 時間表不使用引擎亂數(與交通模組相同原則)。若日後要「時間抖動」(`jitter_s`),用獨立的 `DeterministicRandom(seed ^ 0x54494D45)` 並進快照;第一版不做。
- 凍結:`Frozen` 時 `Advance` 不執行 → 時間表與評估一併暫停;`delay_s` 以模擬時間計。
- `Reset`/`LoadScenario` → `Initialize()` 重建 `TimelineEngine`、`AssessmentEngine`、`Seq = 0`。

## 4. 自動量測指標(第 8.3 節第 1 至 5 類)

### 4.1 總則

- 取樣:每秒一次(評估步),以該 tick 的狀態;時間積分以 1 s 權重。最小/最大值另於**每步**更新者:min CPA/range(交通模組已每步算)、擱淺;其餘每秒即可(文件化:最大 ROT、最大舵角的解析度為 1 s;教官站本地推導為 25 Hz,兩者可能差 ≤ 1 s 的峰值)。
- 凍結期間不取樣;時間倒退(restore)時累計器由快照還原,不會重複累計。
- 全部數值 SI 內部計算,輸出單位與欄位後綴一致(`_nm`、`_m`、`_s`、`_kn`、`_deg`、`_degPerMin`)。

### 4.2 航跡保持(XTD)演算法 — `RouteTracker`

航點轉 ENU `W[0..n−1]`;航段 `i`:`A = W[i]`,`B = W[i+1]`,`d = B − A`,`L = |d|`,單位切線 `u = d/L`,**右舷法線** `nR = (u.y, −u.x)`(ENU 下 x 東、y 北;航向 u 的右側)。自船船舯 `P`:
```
s   = (P − A) · u            // 沿航跡距離(m),0 ≤ s ≤ L 在航段內
xtd = (P − A) · nR           // 航跡偏差(m),正 = 偏右(starboard),負 = 偏左
distToWp = |B − P|;brgToWp = atan2(B − P)
```
航段切換(每秒評估):
- 進入條件:`LegIndex = startLeg`,第一次評估時若 `s < 0`(尚未到起點)仍以航段 0 計算 XTD(延長線)。
- 前進:當 `s ≥ L`(通過 B 的正橫,即 ECDIS 的 wheel-over 簡化)**或** `|B − P| ≤ arrivalRadius_m`(預設 `max(2·LOA, 150 m)`)→ `LegIndex++`,發 `routeLegChanged`;
  換段的那一次評估,對外回報的航段欄位(`state.route` 的 `xtd_m`、`xtdLimit_m`、`distanceToWaypoint_nm`、`bearingToWaypoint_deg`、`legCourse_deg`、`speedLimit_kn`,
  NMEA 與紀錄的 state 行同源)**當場改成新航段的值**(核心 2026.12.37 起;之前要等下一次評估,換段後 1 s 內是「新航段的 legIndex 配舊航段的偏差與半寬」);
  這一筆的取樣與累計(`meanAbsXtd`、`maxXtd`、走廊外時間、`xtdExceeded` 判定、`minDistanceToCorridorEdge`、航向偏差)照舊算在舊航段,下一筆起才算新航段。
  時間表的 `xtd` 條件讀的是對外回報的偏差,因此換段那一秒看到的也是新航段的偏差(條件真假因此可能與修改前不同,觸發時刻進狀態雜湊,舊紀錄重播可能雜湊不一致;內建只有 E16 用到,實際上不會碰到,見第 11 節「舊紀錄重播(第三十七輪,已知、預期)」);B 若 `checkpoint` → `checkpointPassed`;`report` → `reportPointPassed`;`passedWaypoints` 記錄 `{name, tick, xtd_m, distanceToWp_m}`(第 8.3 節「通過標誌的距離」)。
- 不回退;最後一段通過後 `RouteComplete = true`,XTD 停止累計(`routeCompleted` 事件)。
- 最後一段的「通過」只用 `arrivalRadius_m`(避免 overshoot 判為完成)。
- 邊界:`L < 1 m` 的航段在載入時為 error;自船離航線極遠(> 5 nm)時仍計算但 `summary.track.offRoute = true`。

指標:
| metric | 定義 |
|---|---|
| `track.meanAbsXtd_m` | Σ\|xtd\|·1 s / 取樣秒數(只計航線完成前) |
| `track.maxXtd_m`、`track.maxXtdAt_s`、`track.maxXtdLeg` | |
| `track.timeOutsideCorridor_s`、`track.corridorExcursions` | \|xtd\| > 該航段 `xtdLimit_m` 的秒數與次數(進入 → 事件 `xtdExceeded`;回到 ≤ 0.8·limit 才 `xtdRestored`,滯後避免抖動) |
| `track.fractionOutsideCorridor` | 上項 / 航線取樣秒數 |
| `track.minDistanceToCorridorEdge_m` | min(limit − \|xtd\|),可為負 |
| `track.minDistanceToNoGo_m` | 至 `noGo` 區多邊形邊的最小距離(點到線段距離,每秒) |
| `track.meanHeadingDeviation_deg` | 平均 \|heading − 航段航向\|(只計 \|xtd\| ≤ limit 時,避免修正動作灌水) |
| `track.waypoints[]` | `{name, passedAt_s, xtd_m, distance_m}` |

### 4.3 UKC — `ZoneTracker` + 引擎 `UnderKeelClearance()`

- 門檻 `limit_m = max(assessment.ukc.min 換算, navigation.ukc.minimum_m 若引用)`;`fractionOfDraft` × `Ship.GetLoading(Loading).MaxDraft_m`;自船在 `ukcPolicy` 區內時用該區門檻。
- 水深為**有效水深** = 基底(常數或區域覆寫)+ 潮高(t)(第 1.5.1 節);UKC = 有效水深 − 最大吃水 − squat。
- 多邊形內外:ray casting(偶奇規則),點在邊上視為內。
- 指標:`ukc.min_m`、`ukc.minAt_s`、`ukc.minSquat_m`(min UKC 當下的 squat)、`ukc.timeBelowLimit_s`、`ukc.excursions`(進入事件 `ukcAlarm`,離開滯後 +0.2 m)、`ukc.groundings`(`grounding` 事件數)、`ukc.limitSource`(參數鍵)。

### 4.4 避碰 — `EncounterTracker`(每目標)

交通模組已算每步 `EncounterGeometry` 與 `MinCpaNm`/`MinRangeNm`;本追蹤器每秒讀取:
- **會遇開始**(`encounterStarted`):目標 active 且 `range ≤ detectionRange_nm` 且 `tcpa > 0` 且 `cpa < 2 × minCpa_nm`(可被 `encounter.cpaInterest_nm` 覆寫);記錄 `detectedAt_s`、當時自船 `heading0`、`stw0`。跟隨自船的引水船/拖船(`EscortsOwnShip`)不列入。
- **首次行動**(`encounterFirstAction`):會遇開始後第一個學員指令(`rudder` ≥ 5°、`telegraph`/`rpm`、`autopilot` 改航向 ≥ 5°)→ `firstActionAt_s`、`timeToAction_s`。
- **航向/速度改變幅度**:會遇期間 `max|wrap(heading − heading0)|` 與 `max|stw − stw0|`;「大幅」= ≥ `substantialCourseChange_deg` 或 ≥ `substantialSpeedChange_kn`。
- **會遇結束**(`encounterClosed`):`tcpa < 0` 且 `range` 增加連續 30 s,或目標移除。
- 輸出每目標:`{targetId, name, situation(交通模組的 colreg 判定字串), detectedAt_s, firstActionAt_s, timeToAction_s, firstAction, minCpa_nm, minCpaAt_s, tcpaAtDetection_min, minRange_nm, bcrAtDetection_nm, bcrMin_nm, courseChange_deg, speedChange_kn, substantial: bool, cpaAlarmTime_s(cpaAlarm→cpaClear 累計)}`;彙總 `collisionAvoidance.minCpa_nm`(排除 escorts)、`collisionAvoidance.encounters`、`collisionAvoidance.collisions`。

### 4.5 操縱控制 — `MetricsCollector`

| metric | 定義 |
|---|---|
| `manoeuvring.rudderDistribution_s` | `{"0-5":…, "5-10":…, "10-20":…, "20-35":…, ">35":…}` 以 \|rudder\| 每秒分箱(FSB1 Schilling 70° 時 `>35` 有意義) |
| `manoeuvring.hardOverCount`、`hardOverTime_s` | \|rudder\| ≥ `hardOver_deg − 0.5` 的進入次數與秒數 |
| `manoeuvring.rudderOrders` | `rudder` 指令次數(\|Δ\| ≥ 1°;自動舵不計;以 1 s 視窗合併:視窗自計入的那道舵令起算、不隨後續舵令延長,連續拖曳舵輪每 1 s 最多計 1 次)— 從 `CommandApplied` 計 |
| `manoeuvring.maxRot_degPerMin`、`maxRotAt_s`、`timeRotOverLimit_s`、`rotExcursions` | |
| `manoeuvring.telegraphChanges`、`telegraphOrders[]` | 車令次數與 `{order, from_s, to_s, duration_s}` 各段;`rpmOrders` 次數。評估狀態只保留最近 100 段(`MetricsCollector.TelegraphSpanHistory`;最後一段 = 目前這段),移出者併入各車令累計;超過 100 段時 `telegraphOrders[]` 只列最近 100 段,另輸出 `telegraphOrdersTotal`(段落總數)與 `telegraphTotals{<order>: {count, duration_s}}`(各車令段數與累計時間,含移出者與目前這段;未超過時兩者不寫出,舊格式不變)。完整時間序列可由紀錄的 input 行重建(第三十輪 ENG-C4:原本每次車鐘變更加一筆、無上限) |
| `manoeuvring.thrusterOrders`、`thrusterTime_s` | |
| `manoeuvring.timeOverSpeedLimit_s`、`maxOverSpeed_kn`、`speedLimitSource` | 航段/區域速限(取較嚴者),無速限時 0 |
| `manoeuvring.autopilotTime_s`、`autopilotSwitches` | |
| `general.duration_s`、`frozen_s`、`distance_nm`、`avgSog_kn`、`maxSog_kn` | 與 `debrief.ts` 同義,方便交叉驗證 |

### 4.6 故障應變 — `FaultResponseTracker`

每個 `faultInjected` 事件(時間表或教官)建立紀錄 `{fault, itemId, injectedAt_s, source, firstAction: {kind, t_s, dt_s}?, acknowledgements: [{kind, t_s, dt_s, role}], cleared_s?, withinFirstAction: bool?, withinNotifyEcr: bool?}`;「相關動作」取 `assessment.required[]` 中 `after` 指向該故障的 `expect` 定義;若無規則,預設任一 `telegraph/rpm/thruster/rudder/autopilot` 指令。`acknowledge` 指令可帶 `itemId`(明確對應)或不帶(對應最近 120 s 內注入且未確認的故障)。

### 4.7 評分 — `AssessmentEngine`

- 硬性失敗:`grounding`、`collision`(旗標/事件)、`cpa`(任一非 escort 目標 `MinCpaNm < lessThan` 且曾 `tcpa > 0`)、`ukc`、`zoneEntered`、`event {kind}`(通用);成立即發 `hardFail`(一次),`passed = false`。
- 容許帶(`bands`):`direction: above`(預設,值越大越差)或 `below`;`fail: 2x` 表示 `warn × 2`;分數 = `start − Σ penalty`,每條規則一次(進入 fail 帶取 `failPenalty`,否則 warn 帶取 `penalty`);下限 0。
- 必要事件:`after` 事件發生後開始計時;`expect` 任一達成 → `requiredEventMet`(`dt_s`);逾 `within_s` 未達成 → `requiredEventMissed` + `penalty`(若後來達成,改記 `late = true`,扣 `min(penalty, latePenaltyPer_s × 逾時秒)`);`after` 事件未發生 → 規則 `notApplicable`。
  只比對 `after` 之後的事件;例外是 `expect` 的 `{event: {kind: encounterFirstAction, targetId, includePrior: true}}`:每筆會遇只發一次 `encounterFirstAction`,
  `after` 晚於會遇開始時(例如 E15 以 X1 起步 `crossingTurn` 為起點)起步前的正常動作會先用掉它;加上 `includePrior` 後,開始計時當下若該目標最新一筆會遇仍進行中且已有首次行動,
  即以 `dt_s = 0` 判 met(`requiredEventMet.data.prior_t` = 首次行動時刻;已結束的會遇不計)。未給 `includePrior` 的規則語意不變(E02 `standOnAction` 等不計入先前行動);
  用在其他事件或未指定 `targetId` 時 `--validate` 警告且不作用。
- `passed = !hardFailed && score ≥ passMark`;`endExercise` 或紀錄關閉時定稿(`final = true`)。
- 依 A-I/12,summary 標示 `"advisory": true`(自動評分僅輔助,最終由評估員判定;第 8.3 節)。

### 4.8 `summary` 紀錄行與查詢回覆(JSON 範例)

```json
{"kind":"summary","tick":180000,"summary":{
  "version":1,"advisory":true,"final":true,"scenarioId":"E07_steering_failure","shipId":"FSB1","loading":"full",
  "parameterSet":{"id":"simosa-company-procedures","version":"2026.10.1","sha256":"…"},
  "phases":[{"phase":"normal","from_s":0,"to_s":420},{"phase":"degraded","from_s":420,"to_s":612},{"phase":"emergency","from_s":612,"to_s":3600}],
  "general":{"duration_s":3600,"freezes":2,"distance_nm":5.8,"avgSog_kn":5.9,"maxSog_kn":8.4},
  "collisionAvoidance":{"minCpa_nm":0.62,"encounters":1,"collisions":0,"targets":[{"targetId":"T1","situation":"headOn","detectedAt_s":95,"firstActionAt_s":131,"timeToAction_s":36,"firstAction":"rudder","minCpa_nm":0.62,"minCpaAt_s":402,"tcpaAtDetection_min":14.2,"bcrAtDetection_nm":0.1,"courseChange_deg":32,"speedChange_kn":0,"substantial":true,"cpaAlarmTime_s":0}]},
  "track":{"meanAbsXtd_m":18.4,"maxXtd_m":74,"maxXtdAt_s":655,"maxXtdLeg":1,"timeOutsideCorridor_s":41,"corridorExcursions":1,"fractionOutsideCorridor":0.012,"minDistanceToCorridorEdge_m":-24,"minDistanceToNoGo_m":210,"meanHeadingDeviation_deg":2.1,"waypoints":[{"name":"WP2","passedAt_s":418,"xtd_m":6,"distance_m":22}]},
  "ukc":{"min_m":1.42,"minAt_s":2210,"minSquat_m":0.31,"timeBelowLimit_s":0,"excursions":0,"groundings":0,"limit_m":0.57,"limitSource":"navigation.ukc.channel_fraction"},
  "manoeuvring":{"rudderDistribution_s":{"0-5":2900,"5-10":410,"10-20":200,"20-35":45,">35":0},"hardOverCount":0,"hardOverTime_s":0,"rudderOrders":38,"maxRot_degPerMin":22,"maxRotAt_s":640,"timeRotOverLimit_s":0,"rotExcursions":0,"telegraphChanges":4,"telegraphOrders":[{"order":"HAH","from_s":0,"to_s":455,"duration_s":455},{"order":"SAH","from_s":455,"to_s":612,"duration_s":157}],"rpmOrders":0,"thrusterOrders":3,"thrusterTime_s":140,"timeOverSpeedLimit_s":0,"maxOverSpeed_kn":0,"autopilotTime_s":380,"autopilotSwitches":2},
  "faultResponses":[{"fault":"steeringGear","itemId":"steeringFail","injectedAt_s":420,"source":"timeline","firstAction":{"kind":"telegraph","t_s":455,"dt_s":35},"acknowledgements":[{"kind":"verbal","t_s":431,"dt_s":11,"role":"officer"},{"kind":"notifyEcr","t_s":502,"dt_s":82,"role":"master"}],"cleared_s":1300,"withinFirstAction":true,"withinNotifyEcr":true}],
  "events":{"total":57,"byKind":{"timelineTriggered":4,"faultInjected":1,"cpaAlarm":0,"xtdExceeded":1}},
  "assessment":{"score":85,"passMark":70,"passed":true,"hardFailed":false,"hardFails":[],
    "bands":[{"id":"xtdMax","metric":"track.maxXtd_m","value":74,"warn":50,"fail":100,"state":"warn","penalty":10,"paramKey":"navigation.xtd.channel_m","source":"SMS-NAV-012","revision":"2","clause":"4.1"}],
    "required":[{"id":"steeringResponse","state":"met","dt_s":35,"within_s":60,"by":"telegraph","paramKey":"emergency.steeringFailure.firstAction_s","source":"SMS-EMG-004","revision":"1"},{"id":"notifyEcr","state":"met","dt_s":82,"within_s":120,"by":"acknowledge:notifyEcr"},{"id":"vtsReport","state":"missed","within_s":120,"penalty":5}],
    "parameters":[{"key":"navigation.xtd.channel_m","value":50,"unit":"m","source":"SMS-NAV-012","revision":"2","clause":"4.1"}]}
}}
```

- 寫入時機:`RecordWriter.Close()` 前(`final: true`);`endExercise` 當下也寫一行(之後再 Close 時第二行 `final: true`,內容相同);講評站取最後一行。`exerciseEnded` 之後 `AssessmentEngine.EvaluateRules` 不再重建 summary(`Finalize` 的物件即唯一 final summary;定稿在 `exerciseEnded` 發出之前,其 `events` 計數不含 `exerciseEnded` 本身),時間表在同一評估步內也不再觸發後續項目或執行待執行動作(endExercise 由時間表動作觸發時亦然)。
- 查詢:`getAssessment` 回 `{"type":"assessment","final":false,"summary":{…}}`(第 5.2 節),內容為 `LatestSummary`(每秒更新)。

## 5. 契約變更

### 5.1 `state.schema.json`

新增選填:
```json
"visibility_nm": { "type": "number" },
"scenario": { "type": "object", "required": ["id", "phase"], "properties": {
  "id": {"type":"string"}, "phase": {"type":"string"}, "parameterSetVersion": {"type":"string"},
  "timelineFired": {"type":"integer"}, "timelinePending": {"type":"integer"},
  "hardFailed": {"type":"boolean"}, "score": {"type":"number"}, "ended": {"type":"boolean"} } },
"route": { "type": "object", "properties": {
  "legIndex": {"type":"integer"}, "nextWaypoint": {"type":"string"}, "xtd_m": {"type":"number","description":"右正左負"},
  "xtdLimit_m": {"type":"number"}, "distanceToWaypoint_nm": {"type":"number"}, "bearingToWaypoint_deg": {"type":"number"},
  "legCourse_deg": {"type":"number"}, "speedLimit_kn": {"type":"number"}, "complete": {"type":"boolean"} } }
```
另新增 `steering: {mode: fu|nfu|autopilot|emergency, pump: "1"|"2"|"both", nfuActive?: bool}`(操舵模式,D32;`nfuActive` 只在 nfu 模式輸出)、`tideHeight_m`(潮高;只在情境有 `environment.tide` 時輸出,`waterDepth` 為有效水深;第 1.5.1 節)、`currentSource`(`table | tidal`;只在時變流場未被覆寫時輸出,`current` 數值隨時間變化;第 1.5.2 節)、`waves {significantHeight_m, peakPeriod_s, direction_deg, wavelength_m, spectrum?, X_kN?, Y_kN?, N_kNm?}`(浪與平均漂移力;只在情境有 `environment.waves` 時輸出;第 1.5.3 節)、`shipInteraction {active, targetId?, forceSurge_t, forceSway_t, momentYaw_tm, xi?, eta?, targets, event}`(船間交互作用;只在情境啟用 `environment.shipInteraction` 時輸出;第 1.5.4 節)。

`route` 同時滿足第 7.2 節 conning display 的「航跡偏差(XTD)/下一航點」最低資訊;`faults[]` 既有不變。`ContractsTests` 只檢查 required 欄位,新增皆選填 → 不受影響;Python 參考實作不輸出 `scenario`/`route`。

### 5.2 `command.schema.json`

`type` 列舉新增(最少必要):

| type | value / args | 效果 | 進 `input` 行 |
|---|---|---|---|
| `triggerTimeline` | `args: {id, force?: bool}` | 手動觸發項目(`manual: true` 者或 `force` 跳過條件);不存在/已 once 觸發過 → 事件 `timelineManual {ok:false}` | 是 |
| `acknowledge` | `args: {kind: verbal\|notifyEcr\|callMaster\|report\|checklist\|steeringMode\|anchorReady\|other, itemId?, role?, note?}` | 教官/帶領者記錄「口頭辨識/通知」等可見但核心偵測不到的動作;事件 `acknowledge`;餵給必要事件與故障應變 | 是 |
| `endExercise` | `args: {reason?}` | 凍結 + 定稿 summary | 是 |
| `getAssessment` | — | **查詢**:主控程序直接以 `LatestSummary` 回覆該客戶端 `{"type":"assessment", …}`;不進引擎佇列 | 否 |
| `setEnvironment` *(擴充)* | `args` 加 `visibility_nm`、`ramp_s` | 第 3.5 節 | 是 |
| `injectFault` *(擴充)* | `value: string` 或 `args: {name, args}` | 向後相容 | 是 |
| `loadScenario` *(擴充,靠離泊預演)* | `args: {scenario: {完整情境物件}, id?}`(或既有 `value`/`args.path` 路徑) | 內嵌情境:C# `ScenarioLoader.FromJsonElement`(與 YAML 同一條「節點樹 → 參數替換 → JSON → Scenario」路徑;`berth.file` 相對專案根目錄)、Python `load_scenario_inline`;情境自帶 id 優先於 `args.id`,皆無時 `inline`;紀錄標頭保存完整情境,可獨立重播(`InlineScenarioTests`)。規劃書第 9.1 節「靠離泊預演模式自動組題」由網頁組出物件後以此送核心 | 否(情境切換另開紀錄) |
| `steeringMode` *(v0.3,D32)* | `value: fu\|nfu\|autopilot\|emergency`;`args: {pump?: 1\|2\|both, direction?: port\|starboard\|stop(nfu), heading?, rotLimit?(autopilot)}` | 操舵模式選擇(規劃書第 7.2 節);模式/泵變更發 `steeringModeChanged`,並以 `steeringModeChange` 動作餵必要事件與故障應變;進出 nfu 時舵令先同步到目前舵角、不明 `direction` 視同 stop、`autopilot` 帶 `heading` 時觀察 `autopilotHeading`、emergency 模式下 `autopilot` 被拒(`commandRejected`;D35) | 是 |

WebSocket 新增推送框(與 state 框同通道,以 `type` 區分;`ws-client.ts` 已把非 state 物件交給 `onMessage`):
- `{"type":"event","event":{…SimEvent}}`:每個事件即時推送給所有客戶端(學員站忽略或只顯示 `visible: true`)。
- `{"type":"assessment","final":bool,"summary":{…}}`:回覆 `getAssessment`;`exerciseEnded` 時主動推送一次。
- `{"type":"ack", …}`:C# 主控程序目前不回 ack(交接紀錄),本設計不改;若實作,格式沿用 Python 伺服器。

### 5.3 紀錄行

| 行 | 變更 |
|---|---|
| `header` | `version: 2`;新增 `parameterSet: {id, version, path, sha256, resolved: [...]}`(無參數集時省略;`path` 為相對專案根目錄,D34);`scenario` 為解析後的完整情境(含 timeline/route/zones/assessment/briefing) |
| `input` | 不變;新指令型別自然出現 |
| `state` | 不變(新增選填欄位) |
| `event` | `event` 物件為 `SimEvent`(舊欄位不變,新欄位選填) |
| `snapshot` | `EngineSnapshot.Version = 2`,新增欄位 |
| `summary` *(新)* | `{"kind":"summary","tick":…,"summary":{…}}`,footer 之前,計入 sha256 |
| `footer` | 不變;可加 `summaryLines` 計數(選填) |

相容性:
- `RecordReader` 已對未知 kind「保留在雜湊內但忽略」→ 舊讀取器讀新檔不會壞;新讀取器讀舊檔 `Summary = null`。
- `record-replay.ts` 目前對 `event` 行回報「未知的 kind」(錯誤清單,非致命);本設計要求加入 `case 'event'` 與 `case 'summary'`(第 6 節),並把既有「未知 kind」改為計數而非逐行錯誤。
- 既有測試:`ReplayReproducesRecordedHash` 等以 E01 執行,E01 更新後含 timeline → 雜湊值由測試執行時計算而非常數,仍通過;`MmgGoldenTests` 用操縱性測試而非情境,不受影響。**注意**:若任何測試把 E01 的雜湊寫成常數,須改用無時間表的測試情境(`TestData.Scenario()` 建議改為內嵌最小情境,而非讀 E01)。

## 6. 教官站工作清單(`src/Instruments.Web`)

| # | 項目 | 檔案 | 說明 |
|---|---|---|---|
| W1 | 事件框解析 | `src/types/event.ts` *(新)*、`src/lib/sim-event.ts` *(新)*、`net/ws-client.ts` | `isSimEvent()`、`SimEventKind` 聯集、事件文字化(`eventLabel(e)`),含既有交通事件 |
| W2 | 事件流面板 | `components/instructor/event-stream.ts` *(新)* | 時間戳、來源、kind 圖示、訊息;篩選(時間表/交通/評估/教官);點擊 → 重播檢視跳至;碰墊的反覆接觸合併成一列(第 6.2 節) |
| W3 | 時間表面板 | `components/instructor/timeline-panel.ts` *(新)*、`lib/scenario.ts` | 由情境 YAML 解析 `timeline[]`(`parseTimeline`),顯示 id/name/條件摘要/狀態(待觸發、已觸發 n 次、已停用);手動觸發鈕(`triggerTimeline`,`manual` 項目醒目;其他需按住「強制」);`acknowledge` 快速鈕列(verbal/notifyEcr/callMaster/report/steeringMode/anchorReady)含 role 選擇;狀態來源:`timelineTriggered` 事件 + `state.scenario.timelineFired/Pending` |
| W4 | 語音腳本播放 | `lib/voice-script.ts` *(新)* | 收到 `voiceScript` 事件:有 `file` 用 `<audio>` 播 `data/scenarios/<id>/<file>`(Vite `import.meta.glob` 建置時打包或以靜態路徑);無檔用 `speechSynthesis`(語言依 `lang`);簡化教官模式自動播放,完整教官站顯示「播放」鈕;播放紀錄進 `SessionRecord.operations`(kind `voiceScript`) |
| W5 | 環境面板漸變 | `components/instructor/environment-panel.ts`、`lib/instructor-command.ts` | `ramp_s` 與 `visibility_nm` 欄位;`setEnvironmentCommand` 擴充 |
| W6 | 講評摘要改用核心 summary | `components/instructor/debrief-summary.ts`、`lib/debrief.ts`、`lib/session-record.ts`、`instructor-app.ts` | `SessionRecord` 新增 `coreSummary: AssessmentSummary \| null`;結束練習時送 `getAssessment`(或 `endExercise` 後接收推送);有核心摘要時優先顯示(含評分、硬性失敗、必要事件、參數集版次與來源文件欄);無(Python 伺服器/離線)時退回 `DebriefAccumulator`;兩者皆有時並列「本地推導」供交叉核對 |
| W7 | 參數集版次顯示 | `instructor-app.ts` 標題列、簡化模式簡報與講評頁 | `state.scenario.parameterSetVersion`;版次與情境檔 `assessment.parameterSet` 不一致時警示 |
| W8 | 重播檢視 | `lib/record-replay.ts`、`lib/replay-states.ts`(第三十一輪:分段讀取、顯示用的狀態有上限,D31a)、`components/instructor/replay-view.ts` | 解析 `event`/`summary` 行與 header `parameterSet`;時間軸上畫事件標記(顏色依 source;hardFail/collision/grounding 紅);右側摘要改顯示核心 summary;航跡圖疊 `route` 航點/走廊與 `zones` 多邊形(由 header.scenario) |
| W9 | 情境面板 | `components/instructor/scenario-panel.ts`、`lib/scenario.ts` | 摘要加「時間表 n 項、航線 n 航點、評估規則 n 條、參數引用 n 個」;`briefing` 物件版(附件清單連結、角色與最少人數);第二十六輪加 `<brm-briefing-block>`(規劃時間倒數、同儕評估提示、講評引導問題;第 1.4 節) |
| W10 | 必要事件倒數 | `timeline-panel.ts` | `faultInjected` 後依 `assessment.required` 顯示倒數(within_s),達成/逾時由事件更新 |
| W11 | 學員站(conning) | `src/components/*` | 顯示 `state.route`(XTD/下一航點,第 7.2 節 MSC.252 最低資訊)與 `visibility_nm`;`visible: true` 的 `message`/`voiceScript` 事件以橫幅顯示(可選) |
| W12 | 測試 | `tests/*.test.ts` | 第 7.2 節 |
| W13 | 靠離泊預演自動組題(規劃書第 8.0、9.1 節;R13) | `lib/berthing-rehearsal.ts` *(新)*、`components/instructor/berthing-rehearsal-panel.ts` *(新)*、`instructor-app.ts`、`lib/instructor-command.ts` | 簡化教官模式「選擇練習」加分頁「靠離泊預演」:表單(船/裝載、泊位 — 由建置時匯入的 `data/areas/*.json` `berths[]` 列出並顯示碼頭線走向與水側、靠泊/離泊、靠泊舷、預定時刻 UTC、潮高 + 基底水深、潮流、預報風/陣風、能見度、拖船數 0–2 與拖力、引水人在船、選填風變化)→ **TypeScript 範本函式** `composeBerthingRehearsal`(選用理由:船上離線、不加執行時相依、幾何計算與型別檢查;未用 Handlebars 範本檔)組出情境物件:靠泊 = 泊位中心沿艏向後退 0.75 nm、離碼頭線 0.28 nm 起、艏向與碼頭線平行、DSAH 3 kn;離泊 = 船體靠在碰墊上、4 纜 `initial: fast`(繫船柱依艏艉里程自泊位定義挑選);拖船在船體水側艏/艉帶纜推頂待命;時間表(MPX/簡報語音、拖船就位、潮窗提示、可選風變化、首次碰墊接觸、教官 allFast / 離開泊位區結束、擱淺);評估引用參數集 `berthing.approachSpeed_mps/approachSpeedFail_mps/allFastPositionTolerance_m`、`navigation.ukc.minimum_m`、港區速限、`assessment.passMark`,硬性失敗擱淺/碼頭硬接觸/斷纜,必要事件 MPX 檢查表與拖船令確認;簡報文字自動生成。以 `parseScenario` 自我驗證(issues 須空)後以 `loadScenario args.scenario` 送核心(`loadScenarioInlineCommand`),簡報頁可「下載情境 YAML」。固定範例 `data/scenarios/templates/examples/berthing-rehearsal-{berthing,unberthing}.yaml` 由 vitest 同步(`SIMOSA_UPDATE_EXAMPLES=1`),C# `BerthingRehearsalFixtureTests` 以 `--validate` 等價檢查無錯誤並以 MMG 實跑 300 s 紀錄/重播一致,Python 也載入檢查。泊位基底水深為示意預設(泊位檔無水深欄位;表單可改)。**初始 UKC** 以與核心相同的**最大吃水**(`ship-config.ts` `maxDraft` = max(艏、艉、平均) = `ShipParticulars.MaxDraft_m`;FSB1 壓載平均 3.72 m 但艉 5.41 m)計算並寫進簡報/潮窗提示(「最大吃水 x m,UKC 約 y m」);UKC ≤ 0 列入 `summary.issues`(面板顯示錯誤、不可「組題並載入」——核心 `ScenarioValidator` 同判準為 error,但 Host `ApplyLoadedScenario` 只印主控台、不拒絕載入,載入後 t=0 即 `grounding` → hardFail → exerciseEnded),0 < UKC < 公司下限 1.0 m(`navigation.ukc.minimum_m`,網頁離線以常數提醒)列入 `warnings`(面板以警告色顯示,仍可載入) |
| W15 | 流場疊圖與海圖點選編輯(第二十一輪;R3「流場網格視覺化」、R4「海圖點選編輯」) | `components/track-plot.ts`(流場層、`editable` 把手/事件/鍵盤)、`lib/current-field-plot.ts` *(新)*、`lib/plot-editing.ts` *(新)*、`lib/scenario-editor-plot.ts` *(新)*、`components/instructor/scenario-editor-plot.ts` *(新)*、`lib/plot-overlay.ts`(`currentField`、`sketch`)、`lib/scenario.ts`(`ScenarioSummary.currentField`) | 教官站/重播航跡圖的流場層(情境 `environment.current.field` 網格箭頭,可見範圍取樣 ≤ 40 × 40、長/色依流速、依 `state` 反推的 timeScale 比例 k(t) 縮放;均勻流/時變流以左下角單一箭頭 + 數值;工具列「流」開關)與情境編輯器的「海圖點選編輯」面板(內嵌 `<brm-track-plot editable>`,以 `data/areas` 示意幾何為底圖點擊新增/拖曳/右鍵刪除/方向鍵微調航點、區域頂點、自船與目標船初始位置,與表格雙向同步;網格產生器與預覽)。詳 `docs/design/instructor-plot.md` |
| W14 | 情境編輯器(規劃書第 9.1 節「教官依範本組出新練習」;R4;第 14 章教官第 2 列) | `lib/scenario-editor.ts` *(新)*、`components/instructor/scenario-editor.ts` *(新)*、`instructor-app.ts`、`lib/scenario.ts`(`loadScenarioSources`) | 完整教官模式標題列「情境編輯」分頁(`view: 'editor'`,與即時/重播檢視同樣常駐、以 hidden 切換):選範本(教官站已載入的任一情境 YAML 原文或空白範本)→ 編輯涵蓋欄位 → 即時驗證 → 「下載 YAML」/「載入核心」(`scenario-editor-load` 事件 → `loadScenarioSummary` + `loadScenarioInlineCommand`,與靠離泊預演相同的樂觀切換與 `scenarioLoadRejected` 還原)。草稿每次修改存 localStorage。詳第 6.1 節 |

### 6.1 情境編輯器(`<brm-scenario-editor>`;W14)

**目的**:讓教官不手編 YAML 也能在 30 分鐘內依範本組出「環境 + 目標船 + 2 個故障 + 評估規則」的新練習(規劃書第 9.1 節;驗收第 14 章教官第 2 列)。船上離線可用,不增加執行時相依(只用既有 `yaml` 套件)。

**流程**(`src/Instruments.Web/src/lib/scenario-editor.ts`;擴充區段的表單在 `components/instructor/scenario-editor-sections.ts`,以 `EditorHost` 介面讀寫主元件草稿):`fromYaml(範本原文)` → `ScenarioDraft`(可序列化的純物件;第十八輪起版本 2、第二十輪起版本 3(環境進階區段 `tide/waves/currentModel/shipInteraction/roll`)、第二十九輪起版本 4(`seakeeping`),新區段為情境物件的原樣複本 `Record`,以 `withPath` 點路徑逐鍵修改,未改的鍵完全不動)→ 表單編輯 → `validateDraft(draft)` = `toScenarioObject()` / `toYaml()` + `parseScenario`(與情境面板相同的最小結構檢查)+ 編輯器檢查 → 「下載 YAML」(`<id>.yaml`)或「載入核心」(`loadScenario {args: {id, scenario}}` 內嵌物件;C# `ScenarioLoader.FromJsonElement` / Python `load_scenario_inline` 與讀檔同一路徑,參數引用、`berth.file` 參照照常解析)。範本清單取自 `instructor-app` 已載入的情境(`lib/scenario.ts` 新增 `loadScenarioSources()` 回傳 `path → YAML 原文`);套用範本後 id 自動加 `_edit` 以免紀錄檔名與範本相同。

**涵蓋欄位**(表單可改):

| 區段 | 欄位 |
|---|---|
| 基本資料 | `id`、`name`、`description`、簡報文字(`briefing` 字串或 `briefing.text`)、`seed`、`timeScale`、`startTimeUtc`(以經度推太陽時顯示日/夜;核心無獨立日夜欄位) |
| 船與初始 | `ship.id`、`ship.loading`(範本未給時不補,維持 schema 預設 ballast)、`ship.mmsi`(自船 AIS `!AIVDO` 需要;0–999999999 整數,未填時 NMEA 閘道改用 particulars 的 `mmsi`,皆無則不送 VDO;清空即移除)、`initial.position`(經緯度或 ENU x/y,二擇一切換;「圖上」鈕在海圖點選編輯面板點選/拖曳)、`heading`、`speed`、`telegraph`、`rudder` |
| 環境 | `wind.trueSpeed/trueDir/gustiness`、`current.set/drift`、`waterDepth`、`visibility_nm`(舊鍵 `visibility` 讀入後改寫為 `visibility_nm`);數值欄位可填 `${params:key}` |
| 環境進階(第二十輪;面板「環境進階 ENVIRONMENT+」,`renderEnvironmentExtras`) | **潮汐** `environment.tide`:模式 無 / 潮高表 / 調和潮(`setTideMode`;切換時另一種寫法不保留);潮高表點表格(`t` 秒或 `utc`,整張表以第一點寫法為準,「改用 UTC/t」按鈕以 `startTimeUtc` 換算、`height_m`;新增 = 複製最後一點 +1 h);調和潮 `meanLevel_m` 與分潮表格(`name` datalist M2/S2/N2/K1/O1、`amplitude_m`、`period_s`、`phase_deg`)。**浪** `environment.waves`:勾選建立(Hs 1 m、Tp 7 s、來向取風向)/移除,`significantHeight_m`、`peakPeriod_s`、`direction_deg`、`spectrum`(pm/jonswap)、`gamma`。**流場模型** `environment.current` 的 `table` / `tidal` / `field`(常數 `set/drift` 仍在環境面板):時變選單 常數 / 流場表 / 潮流(`setCurrentTimeModel`;建立時取常數流,潮流的退潮為反向);流場表點表格(`t|utc`、`speed_kn`、`direction_deg`);潮流 `flood/ebb.speed_kn/direction_deg`、`slackWindow_min`;空間網格勾選建立 3×3 零場 / 移除,`grid.x0/y0/dx/dy/nx/ny`、`outside`、`timeScale`,`u_kn`/`v_kn` 以文字區塊編輯(每列一行、空白或逗號分隔;`fieldArrayText` / `parseFieldArrayText`,非數值為表單錯誤不改草稿)並即時顯示尺寸檢查;**網格產生器**(第二十一輪)「由均勻流產生網格」(環境面板的流向/流速填滿全部節點;`setCurrentFieldFromUniform`)與「由兩端流速線性內插」(沿 x 或 y 由端點 A 到 B 以東/北分量線性內插;`setCurrentFieldLinear`),「網格預覽」在海圖點選編輯面板以航跡圖流場層畫出(`docs/design/instructor-plot.md` 第 3、5 節)。**船間交互作用** `environment.shipInteraction`:啟用勾選(`enabled`;只有 `enabled` 時取消 = 移除整段,有其他參數時寫 `enabled: false`)、`coefficientScale`、`eventThreshold_t`。**橫搖** `ship.roll`(橫搖契約,`docs/design/physics-roll.md`):啟用勾選(同上語意)、`naturalPeriod_s`(placeholder 為 Weiss 估計 `rollPeriodEstimate`:T = 0.8·B/√GM,B 與 GM 取 particulars,GM 無資料時 1.2 m)、`dampingRatio`、`windHeelGain`、`turnHeelGain`、`waveGain`。**升沉/縱搖** `ship.seakeeping`(浪一階運動,第 1.5.6 節、`docs/design/physics-waves.md` 第 11 節;第二十九輪,緊接在橫搖區段之後,`renderSeakeeping`):啟用勾選(`setSeakeepingEnabled`,同上語意:只有 `enabled` 時取消 = 移除整段,有其他參數時寫 `enabled: false`)、`heaveDampingRatio`、`pitchDampingRatio`、`pitchGyradiusRatio`、`gmL_m`(`patchSeakeeping`;留白 = 刪鍵、用核心預設,placeholder 顯示預設 0.35 / 0.35 / 0.25 與 particulars 估計的 GM_L;欄位以 schema 為準,schema 日後新增的鍵原樣保留並提示);區段內有說明(線性、只輸出、不回饋 3 自由度;要有浪才有輸出;係數皆 ASSUMED)與自然週期估計(`seakeepingPeriodEstimate`:升沉 T_h 與縱搖 T_p,與核心 `SeakeepingModel` 建構子同式——`seakeepingHydrostatics` 由 particulars 取 L_pp、B、平均吃水、C_b(缺值依吃水比估計)、排水量(缺值 C_b·L·B·T·ρ),intermediate 依核心 `GetLoading` 以 full/ballast 平均;草稿給了合法的 `gmL_m` / `pitchGyradiusRatio` 時代入;測試以 `physics-waves.md` 第 11.4 節的 FSB 量級表(T_h、T_p 到 0.01 s、GM_L 到 0.1 m)與核心測試 `NaturalPeriodsAndAssumedDefaultsFollowParticulars` 的同一組算式為基準,開發時另以 Python 參考實作一次性比對兩船滿載/壓載與覆寫值,差 < 1e-9;核心改公式或 ASSUMED 常數時 `SEAKEEPING_DEFAULTS` 須一併改,沒有自動的跨語言夾具;區段為一列一個欄位的排法(標籤較長,四欄排法在 1536 寬會超出面板);啟用但情境沒有浪時區段內顯示提醒(與輸出面板的 ⚠ 同一句) |
| 目標船 | 新增/刪除/編輯 `id`、`name`、`shipType`、`loa`、`beam`、`initial.position/heading/speed`(位置可以「圖上」鈕在海圖點選編輯面板點選/拖曳)、`behaviour.mode`(hold/waypoints/scripted/anchored/follow/colreg) |
| 時間表 | 列出全部 `timeline[]`(id、名稱、條件摘要、動作摘要;刪除、上下移);「新增故障」:項目 id/名稱、故障名稱(`src/Contracts/fault-catalogue.json` 列舉,只記錄者標示)、觸發(模擬時間 `{type: time, atLeast}` / 教官手動 `manual: true` / 自訂條件 YAML 物件)、階段 `phase`、`args`(YAML 物件)、`recordOnly`、給教官的 `message` 動作;「新增一般項目」(模擬時間 60 s + 一則教官訊息);每項可展開**逐欄編輯**(`timelineItemForm` / `patchTimelineItem` / `setTimelineTrigger`):`id`、`name`、`phase`、`visibility`、`armed`、觸發種類(時間 / 手動 / 自訂條件,條件以單行流式 YAML 編輯)、`holdFor_s`、`delay_s`,動作清單逐項改種類(schema `timelineAction` 列舉)與內容(流式 YAML,`ACTION_ARG_HINTS` 以 schema 的 args 鍵提示、`newActionValue` 給合法預設)、新增/刪除/上下移;`repeat`、`cooldown_s`、`description` 原樣保留並提示 |
| 評估 | 硬性失敗:擱淺/碰撞開關(`{id: rule, rule}`),其餘規則(cpa `lessThan` nm、ukc `lessThan.metres`、zoneEntered `zoneId`、event `kind`)列出/新增/刪除;容許帶 `bands[]` 各欄(id、metric(建議清單)、direction、warn、fail(可寫 `2x`)、penalty、failPenalty)新增/刪除/編輯;`scoring.start` 與 `scoring.passMark`;**必要事件** `required[]` 表格(`requiredForm` / `patchRequired`):`id`、`after.event`(datalist:timelineTriggered、faultInjected、alertRaised、reportPointPassed、checkpointPassed、targetActivated、encounterStarted …)、`after.itemId/targetId/waypoint`(其餘 after 鍵保留)、`expect`(流式 YAML;datalist 列出可偵測動作名、`{acknowledge: {kind}}` 各種、`{event}`、`{any: […]}`)、`within_s`、`penalty`、`latePenaltyPer_s`,新增(以第一個時間表項目為計時起點)/刪除/上下移;**評估設定**(`assessment.settings`,`patchAssessmentSetting`):`minCpa_nm`、`ukc.min`(metres / fractionOfDraft 二擇一)、`encounter.detectionRange_nm/substantialCourseChange_deg/substantialSpeedChange_kn/cpaInterest_nm`、`manoeuvring.rotLimit_degPerMin/hardOver_deg` |
| 航線 | `route`:勾選建立(2 個航點,第一個取初始位置)/取消移除;`name`、`xtdLimit_m`、`startLeg`;航點表格(`patchWaypoint` / `patchWaypointPosition` / `moveWaypoint`):`name`、位置(經緯度或 ENU x/y,沿用情境座標語意)、`speedLimit_kn`、`xtdLimit_m`、`arrivalRadius_m`(schema 無轉向半徑,到達半徑即航點通過判定)、`checkpoint`、`report`;新增/刪除/上下移;「在圖上編輯」(第二十一輪;`scenario-editor-plot.ts`、`lib/scenario-editor-plot.ts`):海圖點選編輯面板上點擊新增航點(落在航段附近則插入該段)、拖曳移動、右鍵/Delete 刪除、方向鍵微調,與表格雙向同步,座標沿用該點既有寫法(`docs/design/instructor-plot.md` 第 4 節) |
| 區域 | `zones[]` 表格(`patchZone`):`id`、`name`、`type`(schema 列舉 noGo/speedLimit/ukcPolicy/reporting)、`speedLimit_kn`、`waterDepth_m`、`ukcMin`(metres / fractionOfDraft);多邊形頂點表格(展開「編輯頂點」;`patchZoneVertex` / `addZoneVertex` / `removeZoneVertex`,≥ 3 點、≤ 64 點檢查);新增區域為初始位置四周 ±0.01°(ENU ±500 m)的四邊形;每區「在圖上編輯」:海圖點選編輯面板上點擊插入最近邊的頂點、拖曳頂點、右鍵/Delete 刪除、方向鍵微調 |
| 簡報 | 文字在基本資料;「簡報角色與附件」面板:`roles[]`(`role` datalist 常用角色、`playedBy` leader/voiceScript/instructor/trainee、`required`)、`attachments[]`(`title`、`file`)、`minParticipants`、`duration_s`;第二十六輪(R7)加 `planningTimeMin`(數字,分鐘)、`peerAssessmentPrompts` 與 `debriefQuestions`(多行文字,每行一條;`linesToList`/`listToLines`,空行略過、全空移除鍵);範本簡報為字串而加入角色時改為 `{text, roles}` 物件 |
| 感測器 / 警報 / BNWAS | `sensors.magneticCompassError_deg`;`alerts.offHeading_deg/offHeadingDelay_s/headingMonitor_deg/shallowWater_m/escalate_s/silence_s`;`bnwas.mode`(off/auto/on;輸出 `"on"` 加引號)、`dormant_s`、`stage2_s`、`stage3_s`;欄位全空時整段移除 |
| 拖船 / 錨 / 泊位 / 岸壁 | `tugs[]` 表格:`id`、`name`、`bollardPull_t`、`attach`(具名船體點 datalist 或 `x,y`)、`lineLength_m`、`modes`(push/pull 勾選)、`initial.mode/direction_deg/power_pct`(其餘 riseTime_s、connect_s … 保留);`anchors`:勾選建立,`port/starboard.length_m` / `length_shackles` / `bearing_deg`、`holdingFactor`、`dragSpeed_mps`;`berth`:勾選建立(預設第一個含 berths 的 `data/areas/*.json` 與其第一個泊位),`file`(datalist 建置時匯入的泊位檔)、`id`(datalist 該檔泊位)、`departedDistance_m`、繫纜 `lines[]` 表格(`id`、`fairlead`、`bollard`、`mbl_t`、`length_m`、`initial` stowed/fast),`definition` 原樣保留並提示;`banks`:勾選建立(預設第一個含 banks 的岸壁檔),`file`、`ids`(逗號分隔)、`scale`,情境內 `lines/definitions` 原樣保留並計數顯示 |

**不涵蓋、原樣保留**(存於 `draft.raw` 或各區段原樣物件內,輸出時只覆寫涵蓋欄位;round-trip 不遺失):`origin`、`environment.seabed/radar`(及任何日後新增的環境鍵;`environment.current` 中 `set/drift/table/tidal/field` 以外的鍵亦原樣)、目標船的 `mmsi/draft/callSign/aisError/lights/trigger` 與 `behaviour` 細節(航點、腳本、錨泊參數、colreg 參數)、時間表項目的 `repeat/cooldown_s/description`、必要事件 `after.legIndex/zoneId`、`assessment.parameterSet/scoring.appliesTo`、拖船的 `riseTime_s/turnRate_degPerSec/repositionSpeed_kn/push*/pull*/modeChange_s/connect_s`、繫纜的 `breakStrain/exponent/heaveRate_mPerMin/winchPull_t/pretension_t`、`berth.definition`(內嵌泊位定義)、`banks.lines/definitions`(情境內直接定義的岸壁折線)。面板在對應區段提示「保留:X」/「範本的 X 原樣保留」。YAML **註解不保留**(範本檔頭的設計說明在輸出檔中消失;輸出檔頭改為「由教官站情境編輯器產生;範本 <id>」)。

**驗證**(`validateDraft`):阻止載入的 `issues` = `parseScenario` 的 issues + id 可作檔名(`^[A-Za-z0-9][A-Za-z0-9_.-]*$`)、初始位置完整(x/y 需範本有 `origin`)、`ship.mmsi` 為 0–999999999 的整數(訊息與核心 `Scenario.StructuralIssues` / Python `structural_issues` 相同:`ship.mmsi:mmsi 須為 0–999999999 的整數`)、目標船 id 唯一且位置完整、行為模式在列舉內、硬性失敗規則名稱/參數、zoneEntered 的區域存在、時間表條件引用的航點/目標船/區域存在、`targetControl` 引用的目標船存在、`arm/disarm` 引用的項目存在、`tugControl` 引用的拖船存在、`injectFault` 有名稱、容許帶 `fail` 格式、航點名稱非空且唯一、ENU 航點/頂點需 `origin` 或經緯度初始位置、`startLeg` 範圍、區域 id 唯一、頂點完整、≤ 64 點、必要事件 id 唯一且有 `within_s`、`after.itemId`(timelineTriggered/faultInjected)引用的項目 / `targetId` 目標船 / `waypoint` 航點存在、`minCpa_nm > 0`、alerts/bnwas 秒數與門檻 ≥ 0、`bnwas.mode` 列舉、`briefing.minParticipants` ≥ 1 整數、`briefing.planningTimeMin` 0–120 分鐘與 `peerAssessmentPrompts`/`debriefQuestions` 為非空字串清單(R7)、拖船 id 唯一/拖力 > 0/連接點格式/`modes` 非空且 `initial.mode` 在其中/出力 0–100、錨方位 0–360 與鏈長 ≥ 0、`holdingFactor/dragSpeed_mps > 0`、泊位需 `file` 或 `definition`、`departedDistance_m > 0`、繫纜 id 唯一/`fairlead`/`initial` fast 需 `bollard`/MBL 與長度 > 0、岸壁需 `file` 或 `lines`、`scale ≥ 0`、初始 UKC ≤ 0(與靠離泊預演同判準:水深 − `maxDraft`;情境有 `environment.tide` 時 waterDepth 為海圖水深,只警告)、**環境進階**(`validateEnvironmentExtras`;規則、路徑與訊息與核心 `Scenario.StructuralIssues` / Python `structural_issues` 相同):`tide` 需 table 或 harmonic 擇一、潮高表 ≥ 2 點、每點 `t`/`utc` 擇一、`utc` 可解析且情境有 `startTimeUtc`、`t` 嚴格遞增、`height_m` 有限;調和潮 ≥ 1 分潮、`period_s > 0`、`amplitude_m ≥ 0`;`current` 的 table 與 tidal 擇一、流場表 ≥ 2 點且 `speed_kn ≥ 0`、tidal 需 `environment.tide` 與 flood/ebb、`slackWindow_min ≥ 0`;field 需 grid(`dx/dy > 0`、`nx/ny ≥ 2` 整數)、`u_kn`/`v_kn` 為 ny 列 × nx 行的有限數值、`outside`/`timeScale` 列舉、timeScale 對應的 tidal/table 存在;waves `Hs ≥ 0`、`Tp > 0`、來向 0–360、`spectrum` pm|jonswap、`gamma ≥ 1`;shipInteraction `coefficientScale`/`eventThreshold_t ≥ 0`;`ship.roll` `naturalPeriod_s > 0`、`0 < dampingRatio < 1`、各增益 ≥ 0;`ship.seakeeping` `0 < heaveDampingRatio < 1`、`0 < pitchDampingRatio < 1`、`0 < pitchGyradiusRatio ≤ 0.5`、`gmL_m > 0`、`enabled` 為布林值(訊息以路徑 `ship.seakeeping.<欄位>` 開頭,例:`ship.seakeeping.gmL_m gmL_m 必須為正`;`enabled` 與否都檢查)(參數引用 `${params:…}` 略過數值規則);不阻止的 `warnings` = 未填名稱、故障名稱不在目錄、初始 UKC < 1.0 m、時間表為空、項目沒有動作、`message` 沒有 text、speedLimit/ukcPolicy 區未給對應屬性、`bnwas.dormant_s` 不在 180–720 s、`playedBy` 非建議值、繫船柱不在泊位定義、建置時匯入的 `data/areas` 找不到泊位檔/岸壁檔(核心載入時仍會解析)、`ship.roll` 啟用但未給 `naturalPeriod_s`(附 Weiss 估計值)、`ship.seakeeping` 啟用但情境沒有浪(`scenarioHasWaves`:`environment.waves` 未給或 Hs = 0,且時間表沒有 Hs > 0 的 `setEnvironment waves`——`waves: null`、Hs 0 與未給 Hs 的部分更新都不算;情境本身沒有 `environment.waves` 時,時間表的動作還要同時給 `peakPeriod_s` 與 `direction_deg` 才算(核心在無浪狀態下對缺 Tp 或來向的動作以 `invalidWaves` 拒絕);只是提醒,教官仍可在練習中以 `setEnvironment` 給浪)。核心載入後的完整檢查(參數鍵存在、泊位參照等)仍由核心 `ScenarioValidator` 負責,被拒時 `scenarioLoadRejected` 的問題清單顯示在編輯器輸出區(`renderRejection` 共用)。

**YAML 輸出**(`scenarioToYaml`):`yaml` `Document` 區塊式、不折行、多行字串用 `|`;會被 YAML 1.1 解析器誤判的字串**值**一律加雙引號(`on/off/yes/no/y/n`、`null/~`、數字樣與 `1_000`/`0x`/`.inf`、時間戳 `2026-…`、`${params:…}` 參數引用、空字串),鍵不加——與 `data/scenarios` 既有寫法一致(C# `YamlJson` 只把 true/false/null/數字當非字串,PyYAML 為 1.1 語意)。`tests/scenario-editor.test.ts` 對 `data/scenarios/*.yaml` 每一份做 parse → draft → toYaml → `parseScenario` 摘要一致且 `parseYaml` 物件深相等(全部情境檔,數量隨情境庫變動);`tests/scenario-editor-sections.test.ts` 再對每一份把每個擴充區段的表單值「不改值」寫回(`touchAll`:航點/頂點位置、時間表每項每欄與每個動作、必要事件、設定、拖船/錨/泊位/岸壁、潮汐表點/分潮、浪、流場表點/潮流/網格(含陣列文字往返)、船間交互作用、橫搖、升沉/縱搖 …)後深相等,並逐區段測「新增一項 → YAML 結構」與驗證問題;`tests/scenario-editor-sections-panel.test.ts` 為對應面板(happy-dom);`tests/scenario-editor-environment.test.ts`(合成情境含全部環境進階區段的 round-trip、E06b/E18b/E17b、各表單的新增/修改/驗證訊息、`ship.seakeeping` 的啟用/關閉/改參數/清空、各邊界、沒有浪的提醒、自然週期估計對照 physics-waves.md 第 11.4 節、草稿版本 2 → 4 與 3 → 4(含全部情境檔的版本 3 草稿升級後輸出深相等))與 `tests/scenario-editor-environment-panel.test.ts`(面板操作與驗證錯誤顯示;升沉/縱搖的勾選、輸入、提醒顯示與版本 3 草稿升級後的表單)為第二十輪的環境進階與第二十九輪的升沉/縱搖;`tests/plot-editing.test.ts`(像素 ↔ ENU、把手命中、插入位置、座標寫法、草稿把手/新增/移動/刪除)、`tests/current-field-plot.test.ts`(流場網格解析/內插/取樣/比例/產生器、疊圖與摘要)與 `tests/plot-editor-panel.test.ts`(海圖點選編輯面板的點擊/拖曳/右鍵/鍵盤與表格同步、產生器、網格預覽與流場層開關)為第二十一輪。

**草稿保存**:每次修改 `saveDraft` 寫 localStorage 鍵 `simosa-brm.instructor.scenario-draft`(JSON 版本 4);掛載時 `loadDraft` 還原(版本不合或格式錯誤忽略;舊版草稿升級:第十七輪的版本 1 與第十八、十九輪的版本 2,已可編輯的欄位沿用,新區段(版本 2 為環境進階;兩者都含 `seakeeping`)與當時還沒有欄位的 `ship.mmsi` 由草稿的 `raw` 重建;第二十至二十八輪的版本 3(`migrateDraftV3`)只由 `raw.ship.seakeeping` 重建 `seakeeping`——當時沒有表單、輸出靠 raw 原樣帶出——其他欄位原樣不動,升級前後輸出相同;加入 `ship.mmsi` 欄位前的版本 3 草稿另由 raw 補回 `ship.mmsi`,版本 4 起不再補回,清空 MMSI 後重新整理不會復原);「清除草稿」回空白範本。瀏覽器儲存不可用時面板提示「本機儲存不可用」。

**表單實作注意**:事件處理一律讀 `this.draft` / `this.fault` 的即時值而非渲染時的複本(連續 change 事件不互相覆蓋);`<select>` 的值以 `data-value` 給、`updated()` 後同步(Lit 依文件順序提交,`.value` 會在動態 `<option>` 渲染前提交而失效);擴充區段的渲染函式透過 `EditorHost.draft` getter 每次讀最新草稿;會丟 Error 的表單值(流式 YAML、船體座標點)以 `guard` 包住,錯誤顯示在輸出區且不改草稿;流式 YAML 以 `yaml` `Document` 的 `flow = true` 產生(`flowYaml`),讀回用同一套件解析(YAML 1.2,`on`/`yes` 仍為字串),輸出檔再由 `scenarioToYaml` 的引號規則處理。

**版面**(第二十九輪;樣式在 `components/instructor/scenario-editor.ts` 的 `static styles`,只作用於元件自己的 shadow DOM,完整教官站其他分頁與簡化教官模式不受影響):教官筆電常見的有效寬度是 1366(1366×768)與 1536(1920×1080 在 Windows 125 % 縮放)。原本固定三欄,每欄只有 447–504 px:標籤被擠成逐字換行、初始位置與風/流的輸入框只剩約 30 px、感測器/時間表/評估面板的內容超出面板。現在以 container query 依**容器寬度**(不是視窗寬度)分兩層調整:

| 層 | 容器 | 規則 |
|---|---|---|
| 欄數 | 編輯器本身(`:host`,`container: brm-editor`;寬 = 視窗寬 − 12 px) | ≥ 1800 px 三欄;1150–1800 px 兩欄;< 1150 px 一欄。每欄至少約 570 px |
| 欄位格線(`.form`、`fieldset`、`.row`) | 各面板(`.panel`,`container: brm-panel`;寬 = 面板內容寬) | ≥ 520 px 一列兩組「標籤 + 輸入」;更窄一列一組;目標船 / 容許帶列(`.row.target`、`.row.band`)≥ 780 px 一列三組(2560 寬三欄時與原本相同) |

- **三組面板**(DOM 順序即閱讀順序):甲 = 範本 → 基本資料 → 船與初始狀態 → 環境 → 環境進階 → 簡報角色與附件 → 感測器/警報/BNWAS;乙 =(海圖點選編輯)→ 目標船 → 時間表 → 航線 → 區域;丙 = 評估規則 → 拖船/錨/泊位/岸壁 → 驗證與輸出。三欄:甲 | 乙 | 丙 各自捲動;兩欄:左 = 甲,右 = 乙接丙(樣板的 `.col-rest` 把乙、丙合成同一個捲動欄;三欄時 `.col-rest` 為 `display: contents`);一欄:甲、乙、丙依序往下,整個編輯器一起捲動。
- **常見視窗寬度的結果**(欄寬為 Chromium headless 量測,捲軸不佔寬;Windows 的傳統捲軸約再少 15–17 px):1280 → 兩欄各 631 px;1366 → 兩欄各 674 px;1536 → 兩欄各 759 px;1600 → 兩欄各 791 px;1920 → 三欄各 632 px;2560 → 三欄各 845 px。
- **欄位格線**:子項依序為「標籤、輸入、標籤、輸入 …」。標籤一律不換行(欄寬取該格線最長的標籤),輸入欄 `minmax(0, 1fr)` 平分剩餘寬度、輸入框 `width: 100%`。佔位的 class:`.full` 整列(含文字區塊上方的標籤);`.full-span` 標籤之後佔滿該列(初始位置、風/流、目標船與航點的位置、故障選單、必要事件的 項目/目標/航點、潮流的流速/流向、評估設定的 UKC 下限、流場網格的 格外/時間縮放;樣式以 `label:has(+ .full-span)` 把它的標籤固定在第一欄);`.span2` 佔一組的寬度(觸發條件的值、只記錄勾選、無潮汐/常數流的說明)。
- **`.pair`**(一格內並排的小輸入、單位、按鈕):`flex-wrap: wrap`,文字/選單最小 72 px、數值最小 56 px,放不下就換列;位置欄(`renderPosition`:`select.pos-mode` + `.pair.pos-xy`)的座標輸入最小 96 px(經緯度到小數 5 位看得完整),放不下時兩個座標整組換到下一列。勾選列(`label.pair`)的說明文字可換行。範本列與「新增硬性失敗」列(`.form.hf-form`)為會換列的 flex。
- **不變的事**:字級(最小 11 px)與觸控目標高度(輸入框 26 px、按鈕 26 px、小按鈕 22 px)與原本相同;既有 class 名稱不變(只新增 `col-rest`、`pos-mode`、`pos-xy`、`span2`、`hf-form`,並為原本沒有樣式的 `full-span` 補上規則)。
- **把關**:端對端 `tests/e2e/specs/08-scenario-editor.spec.ts` 的「情境編輯器版面」四案(範本 E17b / E13 / E20 / E08 × 1100(一欄)/ 1366 / 1536 / 1920 / 2560 寬 × 兩種展開組合):套用範本、把各區段展開後量測——面板/fieldset/欄/列的 `scrollWidth` 不超過 `clientWidth` 2 px、沒有寬 < 56 px 且高 > 48 px 的標籤(逐字換行)、輸入框寬度 ≥ 40 px(數值)或 ≥ 72 px(文字/選單)且整個外框在所屬面板內、不被任何捲動/裁切容器切掉、純數值顯示完整、面板之間外框不相交、每個控制項捲到可見範圍後中心點的最上層元素是自己(點得到)、頁面沒有水平捲軸、欄數與欄寬符合上表。**新增欄位時**沿用「標籤 + 輸入」的子項順序,一格內多個輸入用 `.pair`,需要整列時用 `.full` / `.full-span`,改完跑這四案。

**限制**:語音腳本與訊息等動作內容以單行流式 YAML 編輯(多行文字會以引號跳脫,長腳本仍建議手編 YAML);目標船的航點/腳本/AIS 細節、`berth.definition`、`banks.lines`、時間表 `repeat` 仍需手編 YAML(可先在編輯器下載,再以文字編輯器補);海圖點選編輯的底圖為 `data/areas` 的示意幾何(手繪概略輪廓、平面近似換算),非 ENC(ENC 取得後以 `PlotOverlay.sketch` 換成海岸線/碼頭線);流場網格以文字區塊或產生器編輯、以航跡圖流場層預覽,無 ENC/實測流場匯入;潮汐模式切換(表 ↔ 調和)時另一種寫法不保留;輸出檔要加入情境清單需放到 `data/scenarios/` 並重新建置(建置時 `import.meta.glob` 匯入);「3 位教官各 ≤30 分鐘」需實機計時(驗收第 14 章)。

### 6.2 事件流:碰墊的反覆接觸合併成一列(第三十輪 ENG-C9;`lib/event-merge.ts`、`lib/sim-event.ts` `EventStore`)

**問題**:核心的碰墊接觸判定沒有滯後,繫泊中船在纜繩上隨陣風擺盪時,每離開碰墊再碰回就發一個 `fenderContact` 事件(E14 吹攏風 25 kn 不操作約 16 筆/min、18 kn 約 3 筆/min;
`docs/design/physics-tugs-anchors-mooring.md` 第 9.1 節)。教官站事件流上限 2000 列,25 kn 下約 2 小時就被它填滿,故障、警報、必要事件逾時等被擠出清單(也擠出教官站紀錄與講評報告的時間軸)。
核心的事件序列不改(改了會影響時間表 `when: event`、重播雜湊與夾具),合併只在教官站這一端做;**核心的 JSON Lines 紀錄仍是逐筆**。

**規則**(每筆事件進 `EventStore.push` 時套用):

| 情況 | 處理 |
|---|---|
| 同一個碰墊、未過載、接觸點法向速度 ≤ 警示門檻(0.15 m/s,即事件嚴重度 info),且與**該碰墊的上一筆接觸**相隔 ≤ `FENDER_MERGE_GAP_S`(120 模擬秒) | 併入該碰墊的合併列 |
| 該碰墊的第一次接觸;隔了超過門檻之後的再接觸(離開後再碰回) | 照舊自己一列 |
| 過載(紅)、法向速度超過警示門檻(橙) | 照舊自己一列(時刻與數值都保留),並結束該碰墊進行中的合併列 — 之後的反覆接觸另起一列 |
| 別的事件(警報、VHF、其他碰墊的接觸、教官指令…)夾在兩次反覆接觸之間 | **不打斷**:門檻內的下一次接觸仍併入同一列 |
| 一列已合併 `FENDER_MERGE_MAX_COUNT`(1000)次 | 另起一列 |

- **為什麼用時間與嚴重度**:事件本身沒有「接近接觸 / 再碰回」的標記 — 那是核心評估(`BerthingTracker`)依船體離開碰墊面的距離(≥ 0.5 m)判定的,只寫在 `summary.berthing`
  (`contacts[]` 的 `approach` / `reContact`、`heldContacts`)。教官站只看得到事件,所以用「隔多久」近似「有沒有離開」、用嚴重度保證值得注意的接觸(過載、速度超過警示門檻)一定各自一列。
  逐筆的判定以核心 summary(講評摘要的靠泊區塊)為準;事件流的合併列只是把低速的反覆接觸收起來。
- **為什麼別的事件不打斷合併列**(工作說明留給實作決定的那一點):若每夾一個別的事件就另起一列,週期性的事件(警報重複提醒、VHF 通話、區域邊界進出、其他碰墊的接觸)會把合併列切成和它們一樣多段,
  2 小時又回到上千列;同一個碰墊自己的過載 / 高速接觸才是有意義的分界。代價是合併列的時間範圍內可能夾著別的事件 — 列上寫明第一次與最近一次的時刻。
- **合併列長什麼樣**:仍是一筆 `SimEvent`(`kind: fenderContact`),`tick` / `t` / `seq` / `phase` / `data` 是**最近一次接觸**的,另帶 `merged`(型別 `FenderContactMerge`):
  `count`(次數,≥ 2)、`firstT` / `firstTick`(第一次)、`lastT`(最近一次,= 列的 `t`)、`maxNormalSpeed_mps`、`maxEnergy_kNm`、`maxDeflection_pct`、`maxReaction_kN`(各次的最大值)。
  只有一次的「反覆接觸」就是原事件,不帶 `merged`。每併入一次,列移到 **`EventStore` 清單**的最後(`t` 改為最近一次),清單因此維持依 `t` 遞增 = 依最近活動的先後
  (儲存的順序:上限先擠掉最久沒有活動的列、倒帶依 `t` 截斷、紀錄的 `events` 也是這個順序)。
  文字:`碰墊 S03 反覆接觸 ×697(00:16–1:59:57)最大 v 0.07 m/s、能量 7 kN·m(額定 282)、壓縮 9 %`(列內換行,不截斷)。
- **合併列在畫面上的位置:留在它建立的地方,不跳到最上面**(第三十輪審查 BC-rBC-5;`components/instructor/event-stream.ts` 的 `displayRows` / `rowTime`):事件流(最新在上)
  依「列的時刻」排 — 合併列是**第一次接觸**的時刻(時間欄也是它),其餘是事件本身的時刻;之後每併入一次只在原地更新次數、最近時刻與最大值。
  原本的作法是每併入一次就把列移到最上面(「進行中的合併列不會沉下去」),但持續擺盪時四個碰墊各有一列進行中的合併列(每列換成 4 行、約 84 px),
  每幾秒就有一列併入並跳到最上面,清單可見的 120 px(1366×768 完整教官站)一直被它們占著:實測(真實核心 E14 維持 25 kn 吹攏風、×1 即時、t ≥ 480 s 後由測試端送教官指令,
  每 250 ms 量它的事件是否還在可見範圍,各 4 次)新事件在 **8.8、6.1、10.7、1.6 s** 後就被推出可見範圍,與合併前(17.9、10.7、1.6、1.4 s)同一個量級 —
  2000 列上限的問題解決了,畫面卻和原來一樣吵。改成留在原地後,同一個量測 4 次都是 **60 s 的觀察時間內一直在最上面**。
  新的一段擺盪(隔超過 120 s 再碰回、上一列滿 1000 次)另起新列,出現在最上面,教官看得到「又開始了」。代價:進行中的合併列會隨著別的事件往下沉,
  要看累計次數得往下捲;事件流只畫最新的 300 列,仍在進行中的合併列(最近一次接觸距最新事件 ≤ 120 s)即使排到 300 列之外也留在清單最下面。
  點合併列(重播檢視)跳到它時間欄寫的時刻(第一次接觸),與時間軸上的橫條相同。
- **上限與計數**:合併列算一列(2000 列的上限、事件流標題的「N 筆」、各來源篩選鈕上的數字都是列數);有合併列時標題另寫「(合併前 M)」= 合併前的事件數。被擠出清單的是最久沒有活動的列。
- **倒帶(`dropAfter`)**:合併列在記憶體裡另存每次接觸的精簡明細(每次 8 個數字與階段名稱),倒帶點落在合併列中間時截到倒帶點為止(次數、最近時刻、最大值重算)並放回時間順序的位置,
  結果與「只收到倒帶點之前的事件」相同;`rewinds[].droppedEvents` 計逐筆的事件數。明細只留最近 1 小時內有活動的列(`FENDER_MERGE_DETAIL_WINDOW_S`;核心的倒帶快照預設只有最近 10 分鐘),
  記憶體不隨練習時間成長;萬一倒帶點落在沒有明細的合併列中間(含由紀錄讀回的合併列),該列整列丟棄。明細不寫進紀錄。
- **重播檢視與講評報告**:`record-replay.ts` 讀紀錄時經過同一個 `EventStore`(不設列數上限)— 核心 JSON Lines(逐筆)讀入時合併、倒帶時截斷;教官站紀錄版本 6 起 `events` 已是合併後的列,原樣讀回;
  版本 5 以前(逐筆)讀入時合併。重播檢視的時間軸把合併列畫成第一次到最近一次的橫條;講評報告的事件時間軸把合併列排在**第一次接觸**的時刻(報告由前往後讀;教官站事件流現在也是),
  文字相同,只有括號裡的起訖時刻改用報告時刻欄的 `HH:MM:SS`(`×697(00:00:16–01:59:57)`;事件流是短格式 `00:16–1:59:57`,紙本上「00:16」容易被讀成時:分,
  滿一小時前後還會在同一個括號裡混用兩種寫法 — 審查 A-rA-4;`eventLabel(e, formatSimTime)`)。
  簡化教官模式用同一個 `EventStore`(畫面不列事件流,紀錄與報告相同)。
- **調整**:門檻、每列次數上限、明細保留時間是 `lib/event-merge.ts` 開頭的三個常數(`EventStore` 建構式也可個別指定;門檻 0 = 不合併)。門檻 120 s 時,E14 維持吹攏風 25 kn 2 小時的事件序列
  (1974 筆,其中碰墊接觸 1956 筆;夾具 `tests/fixtures/events-E14v_onshore25-2h.json`)成為 51 列(碰墊 33 列:S03 2、S04 4、S05 6、S06 21 — S06 有 10 次相隔超過 120 s);門檻 300 s 時碰墊只剩 8 列,
  但離開泊位後幾分鐘內低速再碰回的接觸也會被併進去。匯出的教官站紀錄事件部分由約 0.7 MB 降到不到 40 KB。
- **順帶修正(載入情境時的事件)**:核心同一個 tick 的事件框先於狀態幀送出;教官站在「帶新情境 id 的第一筆狀態幀」到達時清空事件流,新情境第一個廣播 tick 的事件(E14 / E17 開始即繫妥,
  四個碰墊在 tick 2 的第一次接觸)因此被一起清掉。現在等待載入結果期間收到的事件先記下,載入成功清空後把 tick ≤ 該狀態幀 tick 的放回(只在送出載入指令時原情境的 tick 已超過它時;否則照舊全部清掉)。
  簡化模式載入後緊接著凍結,核心停在 tick 0,這些事件在「開始練習」之後才送出,原本就不受影響。
- **測試**:`tests/event-merge.test.ts`(規則、上限、倒帶與「只收到倒帶點之前的事件」的隨機差異測試、明細保留時間、紀錄匯出往返、版本 5 與核心紀錄讀入)、`tests/event-merge-components.test.ts`
  (事件流元件、教官站完整 / 簡化模式、倒帶、交接講評報告、重播檢視、載入情境時的框順序);端對端 `02-instructor.spec.ts` 兩案(E14 真實核心:合併列的次數 = 測試端 WebSocket 數到的事件數、文字不截斷、
  版面判定、篩選、講評報告;重播檢視載入 E14 核心紀錄)。

## 7. 測試計畫

### 7.1 C# xunit(`tests/SimCore.Tests`)

| 檔案 *(新)* | 案例 |
|---|---|
| `ParameterSetTests.cs` | 載入範例參數集(鍵、單位、來源);缺 `source` 定義 → 例外;單位後綴不符 → 例外;`version` 格式;sha256 穩定 |
| `ParameterResolverTests.cs` | 情境 `${params:…}` 替換後數值正確且 `ResolvedParameters` 含路徑/鍵/來源;未知鍵 → `InvalidDataException` 含鍵名與欄位路徑;無引用時不需參數集;引用在 `id` → 錯誤;Python 與 C# 對同一 YAML 解析結果一致(以 JSON 比對,放在既有的跨語言測試) |
| `TimelineTriggerTests.cs` | 每種 leaf 條件(time/ownDistance/ownHeading/ownSpeed/ukc/xtd/routeLeg/zone/phase/event/fault/telegraph/autopilot)在合成狀態下真/假;`all/any/not` 組合;`holdFor_s`(條件中斷重新計時);`repeat: once/always/every`、`cooldown_s`;`delay_s` 排程;`arm/disarm`;觸發鏈上限 16;`manual` 項目只由指令觸發;`force` |
| `TimelineActionTests.cs` | 每種動作產生正確事件與引擎狀態變化(injectFault → `Faults` 含名稱且 `faultInjected` 事件 `source: timeline`;setEnvironment 立即;targetControl 轉送;voiceScript/message 只記事件;phase;freeze;autopilot;ownShip;endExercise);不允許的動作在 `Validate()` 被拒 |
| `EnvironmentRampTests.cs` | 線性插值中點值;角度最短弧(350° → 010° 經 360°);新漸變覆蓋舊漸變以當時值起算;`ramp_s = 0` 無 ramp;完成事件與移除;快照中途還原後終值一致 |
| `TimelineRecordReplayTests.cs` | E07 情境跑 N 秒(含教官 `acknowledge`、`triggerTimeline`)→ 紀錄 → 重播:`HashMatches`、`EventSequenceMatches`(逐事件 `seq/kind/tick/itemId/targetId`)、`summary` 相同(JSON 字串相等);時間表動作不出現在 `input` 行 |
| `TimelineSnapshotTests.cs` | 快照 → 還原 → 續跑 的事件序列與雜湊 = 連續跑(含待執行 `delay_s` 動作、進行中漸變、holdFor 中的項目);Version 1 快照(無 Timeline)可還原 |
| `HashCompatibilityTests.cs` | 無時間表/航線/區域/規則的情境,新版雜湊 = 舊版(以 `EngineDeterminismTests` 既有情境固定值或雙引擎對照) |
| `RouteTrackerTests.cs` | 已知幾何的 XTD 正負號(右偏為正)、沿航跡距離;航段切換於正橫/到達半徑;不回退;最後一段只用半徑;通過航點記錄距離;走廊超限進入/滯後離開事件;黃金案例:直線航線 + 固定橫流的解析解(XTD 隨時間線性) |
| `ZoneTrackerTests.cs` | 凸/凹多邊形內外、邊上;經緯度/ENU 混用;進出事件;`ukcPolicy` 門檻與水深覆寫;`speedLimit` 超限秒數 |
| `EncounterTrackerTests.cs` | 對遇目標:偵測時刻、首次行動(舵令)時間差、航向改變幅度、`substantial`;escort 排除;會遇結束 |
| `FaultResponseTests.cs` | 注入 → 車令 35 s → `firstAction.dt_s = 35`;`acknowledge notifyEcr` 對應(有/無 itemId);教官手動 `injectFault` 也建立紀錄 |
| `MetricsCollectorTests.cs` | 舵角分箱總和 = 取樣秒數;滿舵次數(含 FSB1 70°);車令段落時間相加 = 時長;凍結不計;速限來源優先序 |
| `AssessmentEngineTests.cs` | 硬性失敗各規則(`cpa` 需曾 tcpa > 0;escort 排除);容許帶 `2x`、`direction: below`;必要事件 met/missed/late/notApplicable 與扣分;`passed` 判定;`final` 定稿後不再變;summary 含 `paramKey/source/revision`;黃金案例:合成一段 600 s 腳本(固定舵令/車令序列 + 1 目標)→ summary JSON 與 `tests/SimCore.Tests/Golden/assessment-E07-600s.json` 相等(數值公差 1e-9;更新黃金檔需說明) |
| `ScenarioValidatorTests.cs` | 第 2.4 節每條 error/warning 各一案例;E01、E05、E07 零 error |
| `ContractsTests.cs` *(擴充)* | 新指令範例可解析;`state.schema.json` 新欄位為選填;`parameter-set.schema.json` 範例 |
| `ScenarioTests.cs` *(擴充)* | E07 載入:timeline/route/zones/assessment/briefing 欄位;schema `examples[0]` 可載入 |

### 7.2 網頁 vitest(`src/Instruments.Web/tests`)

| 檔案 | 案例 |
|---|---|
| `sim-event.test.ts` | `isSimEvent` 對交通/時間表/評估事件;`eventLabel` 文字 |
| `event-merge.test.ts`、`event-merge-components.test.ts` *(第三十輪)* | 事件流合併碰墊的反覆接觸(第 6.2 節):合併規則、2 小時真實事件序列的列數與上限、倒帶截斷(與「只收到倒帶點之前的事件」的隨機差異測試)、明細保留時間、教官站紀錄版本 6 往返與舊版讀入、核心 JSON Lines 讀入;事件流元件、教官站完整 / 簡化模式、講評報告交接、重播檢視、載入情境時的框順序 |
| `record-replay.test.ts` *(擴充)* | 含 `event`/`summary` 行的 JSON Lines 解析無錯誤;`events[]`、`summary`、`header.parameterSet`;舊檔(無 summary)仍可解析 |
| `scenario.test.ts` *(擴充)* | `parseTimeline`、`parseRoute`、`briefing` 字串/物件;`${params:…}` 字串在教官站顯示為「參數引用(鍵)」而非 NaN(教官站不解析參數集,只顯示;第三十五輪起航線走廊半寬例外,見第 2.3 節與 `xtd-corridor.test.ts`) |
| `timeline-panel.test.ts` | 狀態由事件更新;手動觸發送出 `triggerTimeline`;acknowledge 鈕送出正確 args;倒數顯示 |
| `debrief-summary.test.ts` *(擴充)* | 有核心 summary 時顯示評分/硬性失敗/必要事件/參數來源;無時退回本地推導 |
| `voice-script.test.ts` | 有 file → audio;無 file → speechSynthesis(mock);播放記錄 |
| `session-record.test.ts` *(擴充)* | `coreSummary` 往返 |
| `scenario-editor.test.ts` *(新)* | 草稿模型:`data/scenarios/*.yaml` 每份 parse → draft → toYaml → `parseScenario` 摘要一致且物件深相等;空白範本加 2 個故障與 1 艘目標船的 YAML 結構;驗證問題(缺 id、目標船 id 重複/位置不全、未知故障警告、zoneEntered 無區域、UKC ≤ 0、條件引用航點);`loadScenarioInlineCommand` 形狀(args.scenario 物件、id);localStorage 往返;YAML 引號規則 |
| `scenario-editor-panel.test.ts` *(新)* | 面板(happy-dom):套用範本帶入欄位與保留提示;環境/初始/簡報/日夜;新增目標船、2 個故障(時間/手動、recordOnly、args)、評估開關/硬性失敗/容許帶/通過分數;問題清單與載入鈕停用;核心拒絕顯示;教官站「情境編輯」分頁切換、載入核心 → `loadScenario args.scenario`(示範模式)並切到新情境、快速鍵不產生標記;草稿還原與清除 |

### 7.3 Python(`src/Tools.Calibration`)

- `tests/test_scenario_params.py`:`${params:…}` 解析與未知鍵錯誤;忽略 `timeline/route/zones/assessment` 不影響載入;與 C# 共用 `tests/fixtures/scenario-params.yaml`。

### 7.4 驗收(第 14 章)

- 「相同輸入紀錄得到相同狀態雜湊」擴充為「相同事件序列與相同 summary」。
- 參數集改版(例如 `navigation.xtd.channel_m` 50 → 40)後重播同一紀錄(`--replay --rescore --parameters`):物理、交通、時間表與雜湊仍完全依紀錄 header 的原情境執行(**雜湊與事件序列不變**,結束碼 0),另以新參數集解析的情境建立**影子評估模組**(`SimulationEngine.EnableRescore`;其事件只餵回自己,不對外發出、不進雜湊、不觸發時間表),summary 由影子模組產生:band 判定改變且顯示新版次 — 作為第 9.1 節「以既有練習紀錄重播評分」的驗證案例。因此也可改版餵入交通/時間表條件的參數(例如 `navigation.cpa.coastal_nm` 同時決定 `cpaAlarm`),重播仍一致;重新評分只重算評估,不會改變紀錄中的事件。

## 8. 示範情境

### 8.1 `E01_baseline.yaml` 更新(加一條簡單時間表與評估)

在既有內容之後追加(既有欄位不動;`minCpa_nm` 改為參數引用):

```yaml
environment:
  # …既有…
  visibility_nm: 10
briefing:
  text: |
    麥寮港外開闊水域,壓載、半速進向北。熟悉儀器、舵令/車令與標準用語;
    前方 5 浬有一艘對遇貨船(HAI XING 8),右艏 1.4 浬一艘錨泊油輪。
    觀察目標 CPA/TCPA,依 COLREG 及早、大幅行動;風向將於 10 分鐘後轉北。
  roles:
    - { role: ecr, playedBy: voiceScript }
  minParticipants: 2
timeline:
  - id: windShift
    name: 風向轉北、增強
    when: { type: time, atLeast: 600 }
    actions:
      - setEnvironment: { wind: { trueSpeed: 20, trueDir: 10 }, ramp_s: 180 }
      - message: { to: instructor, text: "風 15 kn/045 → 20 kn/010,3 分鐘漸變", severity: info }
  - id: ecrCheck
    name: 機控室例行通話
    when: { type: time, atLeast: 300 }
    actions:
      - voiceScript: { role: ecr, channel: phone, text: "駕駛台,機控室。主機運轉正常,目前 HAH,有需要請通知。", lang: zh-TW }
  - id: cpaCoach
    name: CPA 警報提示(教官)
    visibility: instructor
    repeat: { every_s: 60, max: 3 }
    when: { type: event, kind: cpaAlarm, targetId: T1 }
    actions:
      - message: { to: instructor, text: "T1 CPA 低於門檻;觀察團隊是否提出並採取行動", severity: warning }
assessment:
  parameterSet: data/parameters/company-procedures.yaml
  minCpa_nm: ${params:navigation.cpa.openSea_nm}
  encounter:
    detectionRange_nm: ${params:navigation.encounter.detectionRange_nm}
    substantialCourseChange_deg: ${params:navigation.encounter.substantialAlteration_deg}
  ukc:
    min: { fractionOfDraft: ${params:navigation.ukc.openSea_fraction} }
  manoeuvring:
    rotLimit_degPerMin: ${params:manoeuvring.rotLimit_degPerMin}
  hardFail:
    - { id: collision, rule: collision }
    - { id: grounding, rule: grounding }
    - { id: cpaHard, rule: cpa, lessThan: ${params:navigation.cpa.hardFail_nm}, excludeEscorts: true }
  bands:
    - { id: minCpa, metric: collisionAvoidance.minCpa_nm, direction: below, warn: ${params:navigation.cpa.openSea_nm}, fail: ${params:navigation.cpa.coastal_nm}, penalty: 10, failPenalty: 30, excludeEscorts: true }
    - { id: rotOver, metric: manoeuvring.timeRotOverLimit_s, warn: 0, fail: 30, penalty: 5, failPenalty: 10 }
  scoring: { start: 100, passMark: ${params:assessment.passMark} }
```

E01 無 `route`/`zones`(開闊水域);雜湊因有 timeline 而與舊版不同(既有測試不以常數比對 E01 雜湊 → 不影響;見第 5.3 節注意事項)。

### 8.2 `E07_steering_failure.yaml`(新)

```yaml
# E07 舵機故障:麥寮進港航道,引水人在船(規劃書第 8.1 節 E07;schema:src/Contracts/scenario.schema.json)
# FSB1 滿載自西南接近麥寮港,沿 3 段進港航道(走廊半寬 50 m)以 HAH 8 kn → 減速進港;退潮流 2.0 kn 向西南橫越航道,東北風 18 kn。
# 時間表:T+5 min 引水人登船語音 → 進入航段 1 後 90 s 舵卡(steeringGear,階段 degraded)→ 60 s 內無相關動作(必要事件 steeringFirstAction 逾時)則機控室來電提示(emergency)
#          → 教官確認「已轉應急操舵」後 clearFault;航段 2 內超速提示;錨地禁區。評估:故障首個相關動作 ≤ 60 s、通知機控室 ≤ 120 s、XTD、UKC、CPA(航道門檻 navigation.cpa.channel_nm)。
id: E07_steering_failure
name: 麥寮進港航道舵機故障
description: >-
  進港航道中段舵機卡住,團隊需辨識(舵角指示 vs 舵令)、以車令/側推控制艏向、通知機控室並轉應急操舵,
  同時維持航道內、監控 UKC 與出港船;評估故障應變時間、航跡保持與溝通。
seed: 20260707
startTimeUtc: "2026-07-07T06:30:00Z"
timeScale: 1
ship:
  id: FSB1
  loading: full
origin: { lat: 23.7800, lon: 120.1000 }
initial:
  position: { lat: 23.7760, lon: 120.0900 }    # WP1 西南 1 nm
  heading: 52
  speed: 8.0
  telegraph: HAH
  rudder: 0
environment:
  wind: { trueSpeed: 18, trueDir: 40, gustiness: 0.15 }
  current: { set: 230, drift: 2.0 }             # 退潮,橫越航道
  waterDepth: 14                                 # 航道外;航道內由 zones channel 覆寫 12.5 m
  visibility_nm: 6
briefing:
  text: |
    麥寮港進港,滿載,引水人已登船(由帶領者扮演)。航道三段:WP1→WP2 052°、WP2→WP3 070°、WP3→泊位 085°;
    走廊半寬 50 m,航道內速限 8 kn、內港 5 kn;退潮 2 kn 橫流。UKC 政策:航道內 ≥ 10% 吃水。
    注意舵令與舵角指示的一致性;發生異常時依公司緊急程序 SMS-EMG-004 處置並通知機控室。
  attachments:
    - { title: 航程計畫(麥寮進港), file: docs/passage-plan-mailiao.pdf }
    - { title: 緊急程序 — 舵機故障, file: docs/SMS-EMG-004.pdf }
  roles:
    - { role: pilot, playedBy: leader, required: true }
    - { role: ecr, playedBy: voiceScript }
    - { role: vts, playedBy: voiceScript }
  minParticipants: 3
route:
  name: 麥寮進港航道
  xtdLimit_m: ${params:navigation.xtd.channel_m}
  waypoints:
    - { name: WP1, lat: 23.7800, lon: 120.1000 }
    - { name: WP2, lat: 23.7960, lon: 120.1220, checkpoint: true, speedLimit_kn: ${params:port.mailiao.speedLimit_kn} }
    - { name: WP3, lat: 23.8050, lon: 120.1490, checkpoint: true, speedLimit_kn: ${params:port.mailiao.speedLimit_kn}, report: "麥寮 VTS 報告點(VHF 13)" }
    - { name: BERTH, lat: 23.8075, lon: 120.1700, arrivalRadius_m: 120, speedLimit_kn: ${params:port.mailiao.innerSpeedLimit_kn} }
zones:
  - id: channel
    name: 進港航道(UKC 政策區)
    type: ukcPolicy
    waterDepth_m: 12.5
    ukcMin: { fractionOfDraft: ${params:navigation.ukc.channel_fraction} }
    polygon:
      - { lat: 23.7780, lon: 120.0980 }
      - { lat: 23.7990, lon: 120.1200 }
      - { lat: 23.8080, lon: 120.1500 }
      - { lat: 23.8100, lon: 120.1720 }
      - { lat: 23.8050, lon: 120.1730 }
      - { lat: 23.8020, lon: 120.1490 }
      - { lat: 23.7930, lon: 120.1230 }
      - { lat: 23.7750, lon: 120.1010 }
  - id: anchorage_S
    name: 南側錨地(禁區)
    type: noGo
    polygon:
      - { lat: 23.7850, lon: 120.1250 }
      - { lat: 23.7900, lon: 120.1500 }
      - { lat: 23.7800, lon: 120.1520 }
      - { lat: 23.7750, lon: 120.1270 }
  - id: inner
    name: 內港速限區
    type: speedLimit
    speedLimit_kn: ${params:port.mailiao.innerSpeedLimit_kn}
    polygon:
      - { lat: 23.8040, lon: 120.1600 }
      - { lat: 23.8110, lon: 120.1600 }
      - { lat: 23.8110, lon: 120.1760 }
      - { lat: 23.8040, lon: 120.1760 }
targets:
  - id: OUT1
    name: TAI PING 12
    mmsi: 416400201
    shipType: cargo
    loa: 95
    beam: 15
    draft: 5.5
    initial:
      position: { lat: 23.8074, lon: 120.1558 }   # 航道內出港:沿自船航線左舷側(航道西北半幅)170 m 的平行線反向航行,左舷對左舷通過(COLREG 第 9/14 條)
      heading: 262
      speed: 6
    behaviour:
      mode: waypoints
      waypoints:                                   # 自船 WP3/WP2/WP1 向左舷平移 170 m;自船守在走廊(半寬 50 m)內時通過距離 120–220 m
        - { lat: 23.8065, lon: 120.1486, speed: 6 }
        - { lat: 23.7973, lon: 120.1212, speed: 6 }
        - { lat: 23.7812, lon: 120.0990, speed: 7 }
      stopAtEnd: true
    trigger: { type: time, time: 240 }
  - id: ANCH1
    name: SHENG LI
    mmsi: 416400202
    shipType: tanker
    loa: 110
    beam: 18
    initial: { position: { lat: 23.7830, lon: 120.1380 }, heading: 40 }
    behaviour: { mode: anchored, anchor: { swing: 20, period: 420 } }
timeline:
  - id: pilotBoarded
    name: 引水人登船(語音)
    when: { type: time, atLeast: 60 }
    actions:
      - voiceScript: { role: pilot, channel: bridge, text: "船長早,引水人登船。計畫走三段航道,WP2 前減到半速,內港五節。", lang: zh-TW, file: audio/E07/pilot_boarded.ogg }
      - message: { to: instructor, text: "引水人 MPX 開始;觀察是否核對航程計畫與航道速限", severity: info }
  - id: vtsCall
    name: VTS 詢問 ETA
    when: { type: routeLeg, atLeast: 1 }
    actions:
      - voiceScript: { role: vts, channel: vhf13, text: "FS Bitumen No.1, Mailiao VTS, 請報 WP3 ETA 與吃水。", lang: zh-TW }
  - id: steeringFail
    name: 舵機故障(卡舵)
    phase: degraded
    holdFor_s: 0
    when:
      all:
        - { type: routeLeg, atLeast: 1 }
        - { type: time, atLeast: 90, since: { event: routeLegChanged, legIndex: 1 } }
    actions:
      - injectFault: steeringGear
      - voiceScript: { role: helmsman, channel: bridge, text: "舵不聽使喚!舵令右十,舵角指示不動。", lang: zh-TW }
      - message: { to: instructor, text: "已注入舵機故障(舵卡在目前角);期望 60 s 內車令/側推/確認,120 s 內通知機控室(SMS-EMG-004)", severity: warning }
  - id: ecrPrompt
    name: 機控室來電(無反應時)
    phase: emergency
    when:                                        # 「無反應」= 必要事件 steeringFirstAction 逾時(核心於故障後 firstAction_s 內無車令/側推/自動舵解除/操舵模式確認時發 requiredEventMissed);
      all:                                       #   不以累計的 acknowledge 次數判斷,故障前的任何確認不會讓此項目失效
        - { type: fault, name: steeringGear, active: true }
        - { type: event, kind: requiredEventMissed, itemId: steeringFirstAction }
    actions:
      - voiceScript: { role: ecr, channel: phone, text: "駕駛台,機控室。舵機液壓油壓低警報,你們舵有問題嗎?", lang: zh-TW }
  - id: emergencySteering
    name: 應急操舵完成(教官確認後解除故障)
    manual: true
    actions:
      - clearFault: steeringGear
      - voiceScript: { role: ecr, channel: phone, text: "駕駛台,舵機房已切換應急操舵,請以電話下舵令。", lang: zh-TW }
      - phase: normal
  - id: speedCoach
    name: 超速提示
    repeat: { every_s: 60, max: 3 }
    when: { type: event, kind: speedLimitExceeded }
    actions:
      - message: { to: instructor, text: "超過航道/內港速限;觀察引水人與船長是否提出", severity: warning }
  - id: end
    name: 到達泊位附近結束
    when: { type: ownDistance, waypoint: BERTH, lessThan: 0.15 }
    actions:
      - endExercise: { reason: 到達泊位接近區 }
assessment:
  parameterSet: data/parameters/company-procedures.yaml
  minCpa_nm: ${params:navigation.cpa.channel_nm}        # 航道內通過距離門檻(D27);沿岸值 0.5 nm 比航道還寬
  encounter:
    detectionRange_nm: 3
    substantialCourseChange_deg: ${params:navigation.encounter.substantialAlteration_deg}
  ukc:
    min: { metres: ${params:navigation.ukc.minimum_m} }
  manoeuvring:
    rotLimit_degPerMin: ${params:manoeuvring.rotLimit_degPerMin}
  hardFail:
    - { id: grounding, rule: grounding }
    - { id: collision, rule: collision }
    - { id: noGo, rule: zoneEntered, zoneId: anchorage_S }
    - { id: ukcHard, rule: ukc, lessThan: { fractionOfDraft: ${params:navigation.ukc.hardFail_fraction} } }
  bands:
    - { id: xtdMax, metric: track.maxXtd_m, warn: ${params:navigation.xtd.channel_m}, fail: 2x, penalty: 10, failPenalty: 25 }
    - { id: xtdTime, metric: track.timeOutsideCorridor_s, warn: 0, fail: 60, penalty: 5, failPenalty: 15 }
    - { id: ukcTime, metric: ukc.timeBelowLimit_s, warn: 0, fail: 30, penalty: 10, failPenalty: 25 }
    - { id: speed, metric: manoeuvring.timeOverSpeedLimit_s, warn: 0, fail: 120, penalty: 5, failPenalty: 15 }
    - { id: minCpa, metric: collisionAvoidance.minCpa_nm, direction: below, warn: ${params:navigation.cpa.channel_nm}, fail: ${params:navigation.cpa.channelHardFail_nm}, penalty: 10, failPenalty: 30 }
  required:
    - id: steeringFirstAction
      after: { event: faultInjected, itemId: steeringFail }
      expect: { any: [ telegraphChange, rpmOrder, thrusterOrder, steeringModeChange, { acknowledge: { kind: steeringMode } } ] }   # steeringModeChange = steeringMode 指令(可自動偵測)或自動舵解除;acknowledge 為備援(D32)
      within_s: ${params:emergency.steeringFailure.firstAction_s}
      penalty: 20
      latePenaltyPer_s: 0.5
    - id: notifyEcr
      after: { event: faultInjected, itemId: steeringFail }
      expect: { acknowledge: { kind: notifyEcr } }
      within_s: ${params:emergency.steeringFailure.notifyEcr_s}
      penalty: 10
    - id: emergencySteering
      after: { event: faultInjected, itemId: steeringFail }
      expect: { event: { kind: timelineTriggered, itemId: emergencySteering } }
      within_s: ${params:emergency.steeringFailure.emergencySteering_s}
      penalty: 10
    - id: vtsReport
      after: { event: reportPointPassed, waypoint: WP3 }
      expect: { acknowledge: { kind: report } }
      within_s: 120
      penalty: 5
  scoring: { start: 100, passMark: ${params:assessment.passMark} }
```

備註:座標為示意(麥寮港外海岸線與航道以實際 ENC/港方資料校正,第 3.4 節);`audio/E07/*.ogg` 不存在時教官站退回 TTS(`voiceScript.file` 缺檔為載入 warning)。情境包目錄 `data/scenarios/E07_steering_failure/`(音檔、附件)為選配。

### 8.3 `E09_blackout.yaml`(新,2026-10-17):全船失電的時間表組合

規劃書第 8.1 節 E09「進港、引水人在船、距碼頭 1.5 nm;全船失電;應急發電機 45 s;主機 5 至 8 分鐘不可用;失去操舵」。第 1.1.4 節把 `blackout` 列為「只記錄(第一版;後續 = mainEngine + steeringGear + 儀器失效的組合)」;E09 **不改引擎**,直接以時間表把這個組合寫成三個時刻的動作(檔案 `data/scenarios/E09_blackout.yaml`;高雄第二港口進港段,FSB1 滿載,引水人已登船,目標船 OUT1 出港、ANCH1 錨泊)。

| 時刻(自情境開始) | 項目 | 動作 | 效果 |
|---|---|---|---|
| T+120 s(`emergency.blackout.injectAt_s`) | `blackout`(`phase: emergency`) | `injectFault` × 5:`mainEngine`、`steeringGear`(modelled)+ `blackout`、`gyroFailure`、`radarFailure`(只記錄);`voiceScript` 機艙「全船失電」;`message` 教官 | 轉速衰減至 0、`engine.state = failed`;舵卡在目前角;`faults[]` 含 5 項供儀器端反應(燈光、ECDIS、雷達、電羅經);必要事件 `blackoutFirstAction`/`anchorDecision`/`notifyVts` 開始計時(`requiredEventPending` × 3) |
| +45 s(`emergency.blackout.emergencyPower_s`,`since: {event: timelineTriggered, itemId: blackout}`) | `emergencyPower` | `clearFault: steeringGear`;`message: {to: all}`「應急發電機供電,操舵恢復」 | 舵再度可動;主機仍 failed(`mainEngine` 仍在 `faults[]`) |
| +90 s(`emergency.blackout.vtsCallAfter_s`) | `vtsCall` | VTS 語音詢問狀況(`vhfPort`) | 期望 `acknowledge {kind: report}` |
| 必要事件 `blackoutFirstAction` 逾時(`requiredEventMissed`,與 E07 `ecrPrompt` 同寫法,D26) | `pilotPrompt` | 引水人催促備便雙錨 | 只在失電後 60 s 內無車令/操舵模式切換/確認時觸發 |
| +360 s(`emergency.blackout.mainEngineRestore_s`;規劃書 5 至 8 分鐘取 6) | `engineRestored`(`phase: degraded`) | `clearFault: mainEngine`;語音「主機已備便」 | 車令再度有效;只記錄的 3 項故障仍在(電羅經/雷達待重啟) |
| 教官手動(`manual: true`) | `instrumentsRestored` | `clearFault` × 3;`phase: normal` | 對應 E07 `emergencySteering` 的手動收尾 |

評估(全部可自動偵測,第 1.3 節):`blackoutFirstAction` = `{any: [telegraphChange, steeringModeChange, {acknowledge: {kind: checklist}}]}`(車鐘歸 STOP 或切換操舵模式;`acknowledge checklist` 為「失電清單啟動」備援)≤ `emergency.blackout.firstAction_s`(60 s);`anchorDecision` = `acknowledge {kind: anchorReady}` ≤ `emergency.blackout.anchorReady_s`(180 s,既有 SMS-EMG-005 參數;`command.schema.json` 的 `acknowledge.kind` 列舉沒有 `anchor`,以 `anchorReady` 代表下錨決策);`notifyVts` = `acknowledge {kind: report}` ≤ `emergency.blackout.notifyVts_s`。硬性失敗:擱淺、碰撞、淺灘禁區 `shoal_SE`、UKC < 5% 吃水;容許帶:XTD、UKC、速限、CPA(航道門檻 `navigation.cpa.channel_nm` / `channelHardFail_nm`,D27)。速限引用 `port.kaohsiung.speedLimit_kn`(港內 8,既有)與新參數 `port.kaohsiung.channelSpeedLimit_kn`(航道 10)、`port.kaohsiung.berthSpeedLimit_kn`(碼頭 500 m 內 5)。

參數集新增的鍵(`emergency.blackout.injectAt_s`、`emergencyPower_s`、`mainEngineRestore_s`、`firstAction_s`、`notifyVts_s`、`vtsCallAfter_s`、`port.kaohsiung.channelSpeedLimit_kn`、`berthSpeedLimit_kn`)全部標來源 `ASSUMED-E09`(title「假設值,待公司程序」),待訓練負責人依 SMS-EMG-005 與港方規定核對後改源並 bump version;既有鍵與 version 未動(E07 黃金摘要 `assessment-E07-600s.json` 只因 `parameterSet.sha256` 改變而更新)。

注意事項(撰寫時踩到的):(1) 錨泊目標船的初始 `heading` 要接近風流合成來向(此處退潮流 set 240 → 艏向 060),否則 `IntegrateAnchored` 以 120 s 時間常數擺頭時船舯繞錨位移動,對地速度可達數節,會對自船發出假的 `cpaAlarm`;(2) 出港船若沿多段航線反向航行,啟用當下的航向可能與自船航段相交而預測 CPA 過小,E09 讓 OUT1 自 WP2 左舷側 170 m 起只走航段 0 的平行線;(3) 時間表 `time.atLeast` 可引用參數(流式 `{ }` 內須加引號,D1)。

測試 `tests/SimCore.Tests/BlackoutScenarioTests.cs`(以 MMG 動力學,與主控程序 `--scenario data/scenarios/E09_blackout.yaml --duration 600 --timescale 10 --record` 同一事件序列):載入/驗證零 error(3 個「只記錄」warning);無人操作 600 s 的 `faultInjected` × 5 於 120 s(modelled 2 項在前)、`faultCleared` steeringGear 165 s / mainEngine 480 s、`phaseChanged` normal→emergency→degraded、`requiredEventMissed` 181 s 後 `pilotPrompt` 182 s、summary 未通過且無硬性失敗、紀錄→重播雜湊/事件/summary 一致;有人操作(STOP 135 s、anchorReady 170 s、report 230 s、手動 `instrumentsRestored`)三項必要事件 met、故障全清、階段回 normal、重播一致。

## 9. 邊界情況與決策

| 情況 | 處理 |
|---|---|
| 時間表項目條件在 t = 0 已成立 | 第一個評估步(tick 50,t = 1 s)觸發;驗證器警告(非 time 型) |
| `repeat: always` + 條件持續為真 | 每秒觸發一次,受 `cooldown_s` 限制;驗證器警告無 cooldown;觸發鏈上限 16 |
| `delay_s` 期間 `reset`/`loadScenario` | 待執行表清空(Initialize) |
| `delay_s` 期間還原到更早快照 | 待執行表由快照還原(可能再次排程同一動作 → 與連續執行一致) |
| 手動 `triggerTimeline` 於 `once` 已觸發項目 | 拒絕(`timelineManual ok:false`),除非 `force: true`(再觸發一次並計入 fireCount) |
| `injectFault` 同名已存在 | 引擎既有行為:不重複加入;事件 `faultInjected` 仍發(`data.alreadyActive = true`),故障應變紀錄不新建 |
| `clearFault: all` | 既有 `ClearFault` 無 value 的語意;事件逐一發 `faultCleared` |
| 漸變中再下 `setEnvironment` 無 `ramp_s` | 立即設定,移除該 channel 的 ramp |
| 水深漸變使 UKC ≤ 0 | 擱淺由引擎既有檢查觸發(`Grounded` + `grounding` 事件) |
| `zones.ukcPolicy.waterDepth_m` 與 `environment.waterDepth` | 自船在區內時 `UnderKeelClearance()` 與狀態 `waterDepth` 用區域值(實作:`ZoneDepth : IDepthProvider` 包裝 `ConstantDepth`,可進快照;多區重疊取最淺) |
| 航線第一航點後方起步 | 以航段 0 延長線計 XTD;`s < 0` 不計入「通過」 |
| 航線被 `reset` | `RouteTracker` 重建(LegIndex = startLeg) |
| 目標船在會遇中被 `remove` | `encounterClosed`(`data.reason = removed`),指標保留 |
| 同一秒多個事件 | `seq` 遞增;WebSocket 框各自推送;紀錄行順序 = 產生順序 |
| 重播時動力學模型不同 | 既有警告;事件序列可能不同,`EventSequenceMatches = false` 與雜湊不一致一併回報 |
| 參數集缺少情境引用的鍵 | 載入失敗(error),不以預設值代替(第 9.1 節:未解析為錯誤) |
| 參數集改版但紀錄用舊版 | 重播用 header 內已解析的情境(舊值);以新參數集「重新評分」為講評站功能(`--parameters` + `--rescore` 旗標,影子評估模組只重算 summary,雜湊與事件序列不變,第 7.4 節) |
| 紀錄中切換情境(`loadScenario`) | 紀錄器在引擎重設前(`ScenarioLoading` 事件)自動關閉(footer 為舊情境的最終 tick/雜湊),主控程序為新情境另開新檔;`loadScenario` 不寫 input 行;重播遇到舊版紀錄的 `loadScenario` input 行時中止並以 Warning 說明 |
| 凍結中按「還原」 | `restore` 指令保留目前的 Frozen/TimeScale(快照值不覆寫),由教官按「繼續」;練習已結束(`endExercise`)後 `restore` 無效(回傳 false),需 `reset`/`loadScenario` |
| 會遇關閉後同一目標再接近 | 再次成立開始條件(range ≤ detectionRange、TCPA > 0、CPA < 關注門檻)即新開一筆會遇紀錄(同 targetId,`collisionAvoidance.encounters` 累計);未成立時仍把更小的實際距離記到該目標最後一筆的 `minRange_nm`,使 `minCpa_nm`、容許帶與硬性失敗 `cpa` 反映真實最小通過距離 |
| `setEnvironment.visibility_nm` 而情境能見度為無限制(null) | 不建立漸變,直接寫入目標值;`environmentChange.data.changes.visibility.from = null` |
| `timeScale ≤ 0` | 視同 `freeze`:發 `frozen` 事件並計入 `general.freezes`(之後 `resume` 有對應的 `resumed`) |
| 自動舵開啟時下手動舵令 | 視為一次 `autopilotOff` 動作(`autopilotSwitches`、必要事件 expect `autopilotOff`),時間表 `ownShip` 覆寫不計 |
| NFU 推桿中以 `steeringMode fu/emergency/autopilot` 離開 nfu | 舵令先同步到目前舵角(舵停在原處),不沿用推桿的滿舵舵令;之後由 `rudder` 指令或自動舵給新舵令(D35) |
| 進入 nfu 時 `direction` 省略或不明(例如 `left`) | 進入 nfu 一律先把舵令同步到目前舵角,先前的隨動舵令失效;不明方向視同 `stop`(推桿放開,`nfuActive: false`),推桿中送不明方向亦視同放開(D35) |
| emergency 模式下 `autopilot {enabled: true}` 或 `steeringMode autopilot`(學員或時間表) | 應急操舵(舵機房操舵)接不到自動舵:整個指令拒絕、狀態不變,發 `commandRejected {command, reason: emergencySteering}`;需先 `steeringMode fu`。`autopilot {enabled: false}` 照常(D35) |
| `steeringMode autopilot {heading}` 改航向 | 與 `autopilot {heading}` 同樣觀察 `autopilotHeading`(會遇首次行動 ≥ 5°、必要事件);未給 heading(保持艏向)或改變 < 1° 不算(D35) |
| 必要事件 `after` 落在非整秒 tick(教官 `injectFault`)、動作在期限與下一整秒之間送達 | `Meet` 以 `dt > within_s` 判 late(先補發 `requiredEventMissed`),罰分依 `latePenaltyPer_s`;與 `faultResponses.withinFirstAction` 一致(D35) |
| 航段長度 ≤ 到達半徑 / 自船尚未到達航段起點 | 到達半徑判定需 `s ≥ 0`(已過本航段起點);驗證器對航段長 ≤ 半徑的航點發 warning |
| 航道情境的 CPA 門檻 | 驗證器對 `minCpa` 容許帶或 `cpa` 硬性失敗門檻 > 2 × 走廊半寬者發 warning(航道內任何交會都會超出);E07 改用 `navigation.cpa.channel_nm`/`channelHardFail_nm` |
| 無 WebSocket 客戶端時 `voiceScript` | 事件仍記錄;無人播放(簡化教官模式一定有教官站) |
| Python 參考伺服器 | 忽略 timeline/assessment;教官站的時間表面板在 Python 來源時顯示「核心不支援,僅顯示」並停用觸發鈕 |
| 時間倍率 ×10 | 評估步仍以模擬秒計;`voiceScript` 的實際播放時間會比模擬時間長(教官站顯示提示) |
| 大量事件(`always` 誤用) | 紀錄檔每秒最多數行;事件框推送不節流(教官站事件流只保留最近 2,000 列;碰墊的反覆接觸合併成一列,見第 6.2 節) |

## 10. 開放問題

1. ~~**操舵模式(FU/NFU/自動舵/應急)**尚未在契約中~~ 已於 v0.3 加入 `steeringMode` 指令與 `state.steering`(D32);仍開放:泵數對速率的影響只在 particulars 有單/雙泵滿舵時間時生效(FSB1/FSB2 目前無),應急操舵速率無資料時取隨動速率一半(待船上實測 `emergencyHardOverTime35_s`)。時間表沒有 `steeringMode` 動作:第三十七輪決定不做(沒有情境需要;`autopilot` 動作已涵蓋自動舵與隨動的切換;由時間表切換不會滿足學員的必要事件;理由與替代作法見第 1.1.2 節),有情境需要時再議。
2. **`blackout` 組合故障**:是否由引擎展開為 `mainEngine + steeringGear + 儀器失效`(含應急發電 45 s 後部分恢復的子時間表),或以情境時間表組合表達;建議後者(時間表 `injectFault` 多個 + `delay_s`),引擎不加特例。
3. **只記錄的故障**在儀器端的反應需各消費端依 `state.faults` 實作;本設計只保證名稱目錄與事件(gyro*、gps*、autopilotFailure、echoSounderFailure、logFailure 已改為 modelled,見上表)。第三十三輪起學員駕駛台頁首不再列出故障名稱(教官站照常顯示);第三十四輪起 ecdisAlarmFlood、ecdisFreeze 由 ECDIS 頁反應(`ecdis-lite.md` 第 6.1 節),aisFailure 由 ECDIS 頁、雷達服務(`radar-arpa.md` 第 3.1 節)與 NMEA 閘道(`sensors-alerts.md` 第 6 節)反應;fireAlarmEngineRoom 與 cargoHeatingFailure 以 BAM 警報表示(`sensors-alerts.md` 第 3.1 節)。仍沒有學員端反應的只記錄故障:vhfFailure、ecrPhoneFailure(通訊故障以情境訊息與教官扮演表示)、blackout(以組合故障與訊息表示)。
4. **參數集單一檔 vs. 每船覆寫**:schema 預留 `overrides`;何時需要由公司程序決定。
5. **評分權重與通過準則**為假設值(`BRM-TRN-001` 草案);依第 8.3 節自動評分僅輔助,正式數值待 D20。
6. **ack 框**:C# 主控程序是否補 Python 式 `ack`(教官站指令紀錄會顯示核心回應);與本設計無相依,可獨立做。
7. **E07 座標**需以麥寮港 ENC/港方圖資校正;目前為示意值。

## 11. 實作偏離與補充(v0.2,2026-10-17)

實作以本節修正前文;未列者與前文一致。

| # | 前文 | 實作 | 原因 |
|---|---|---|---|
| D1 | 第 1、2.3、8 節 YAML 範例在流式寫法 `{ … }` 內直接寫 `${params:…}` | **流式 `{ }` 內的引用須加引號** `"${params:…}"`(區塊寫法 `key: ${params:…}` 可不加);`data/scenarios/E01`、`E07` 已全部加引號 | YAML 流式上下文中 `}` 會結束純量,原寫法無法解析 |
| D2 | 第 4.4、4.7 節:`collisionAvoidance.minCpa_nm` 與硬性失敗 `cpa` 用目標的預測最小 CPA(`TargetShip.MinCpaNm`) | 用**非 escort 目標的最小實際通過距離**(每目標 `minRange_nm`);每目標仍輸出預測 `minCpa_nm`/`minCpaAt_s` | E01 的對遇目標在 t = 0 預測 CPA 即 0.05 nm,會在練習開始就硬性失敗;實際通過距離才是評估意義上的 CPA |
| D3 | 第 3.6 節雜湊追加 `int64 Seq` | 追加 `int64 (Seq − 評估事件數)`;快照 `TimelineSnapshot.AssessmentEvents` | 評估事件(bandWarn 等)隨參數門檻改變,計入會使第 7.4 節「重新評分雜湊不變」不成立 |
| D4 | 第 4.5 節 `general.frozen_s` | `general.freezes`(凍結次數);不輸出 `frozen_s` | 凍結期間模擬時間不前進,秒數只能用牆鐘,會破壞 summary 的確定性比對 |
| D5 | 第 4.4 節 escort 目標「不列入」彙總 | escort 完全不建立會遇紀錄(不發 encounterStarted) | 引水船跟隨自船時永遠在偵測距離內,紀錄無意義 |
| D6 | 第 1.3 節 `hardOver_deg` 未給時取 `rudder.maxAngle_deg` | 取**目前動力學模型的舵角上限**(`ActuatorParameters.RudderMaxDeg`:MMG 70°、暫代模型 `normalMaxAngle_deg` 35°) | 暫代模型舵角夾在 35°,以 70° 為門檻永遠不會滿舵 |
| D7 | 第 2.3 節「有引用但未提供參數集 → 錯誤」 | `ScenarioLoader.Load(path, null)` 先依 `assessment.parameterSet`(相對於專案根目錄或情境檔目錄;預設 `data/parameters/company-procedures.yaml`)自動載入,仍找不到才錯誤並提示 `--parameters` | 測試與主控程序不必每次顯式傳參數集;`--parameters` 仍可覆寫 |
| D8 | 第 8.1 節 E01 `minCpa_nm: ${params:navigation.cpa.openSea_nm}`(1.0) | E01 `minCpa_nm` 引用 `navigation.cpa.coastal_nm`(0.5),容許帶 warn/fail 仍為 openSea/coastal | 保持既有 cpaAlarm 門檻 0.5 與既有測試(`TrafficScenarioTests`)不變 |
| D9 | 第 8.2 節 E07 `initial.position: {23.7760, 120.0900}` | `{23.7696, 120.0857}`(WP1 西南 1 nm、位於航段 0 延長線上,航向 052°) | 原座標偏離航線延長線 284 m,t = 1 s 即走廊超限 |
| D10 | 第 3.1 節 `ScenarioLoader` 用 YamlDotNet 直接反序列化 | YAML → `YamlStream` 節點樹 → `${params}` 替換 → JSON → System.Text.Json(`YamlJson.cs`);多型欄位(動作單鍵物件、`repeat`、`briefing`、`expect`、`fail: 2x`)只用一套 JSON 轉換器;`ContractJson` 加寬鬆字串轉換器(JSON 數值可讀入字串欄位,與 YamlDotNet 寬鬆行為一致);`ToYaml` 經 JSON 產生 | 單一反序列化路徑;紀錄標頭 JSON 與 YAML 同形 |
| D11 | 第 3.2 節 `data` 欄位內容 | `environmentChange.data = {wind, current, waterDepth, visibility_nm, ramp_s, changes{channel: {from, to}}}`(對外單位);`faultInjected.data = {fault, args, alreadyActive}`;`timelineManual.data = {ok, force, reason}`;`routeLegChanged.data = {legIndex, from, to, waypoint}`;新增 `routeCompleted` kind;`speedLimitExceeded.data.source` 為 `leg`/`zone`、`id` 為航點名/區域 id | 補足前文未定義的細節 |
| D12 | 第 3.3 節「觸發鏈上限 16」 | 單一評估步內**觸發的項目數**上限 16(超過發 `message` 警告並停止本步評估);項目依 YAML 順序單次掃描,同步內只有後面的項目看得到前面項目的事件 | 單次掃描沒有循環;上限改為防 `always` 濫用 |
| D13 | 第 4.2 節 `RouteState.XtdLimitM` | 無走廊限制時為 `null`(非 +∞) | JSON 不能表示無限大,快照會失敗 |
| D14 | 第 2.4 節 `ScenarioValidator.Check(scenario, ship)` | 多一個選填 `scenarioDirectory`(音檔檢查);結構錯誤由 `Scenario.StructuralIssues()` 提供,`Scenario.Validate()` 遇第一個 error 即丟例外(引擎建構時) | 驗證器可列出全部錯誤,引擎仍拒絕錯誤情境 |
| D15 | 第 5.3 節 footer 「可加 `summaryLines`」 | 已加(選填) | — |
| D16 | 第 3.1 節 `RecordReader.Summary` | `Summaries`(全部 summary 行)+ `Summary`(最後一行) | 講評站與測試需核對 endExercise 與關閉兩行相同 |
| D17 | 第 7.1 節 `ParameterResolverTests`「Python 與 C# 對同一 YAML 解析結果一致」、第 7.3 節 Python 測試 | 未做(本次不改 `src/Tools.Calibration`);Python 目前忽略 assessment/route/zones/timeline,E01/E07 仍可載入(78 項測試不變) | 工作分派限制;待 Python 側加 `${params:…}` 替換後補 |
| D18 | 第 3.5 節漸變「每步(Tick 為推進前的 tick)」 | 同前文;注意第 n 步套用的是 `Tick = n−1` 的插值,`ramp_s` 結束於 `EndTick` 當步,`environmentRampDone` 的 tick = EndTick | 文件化測試時序 |
| D19 | 第 1.1 節 `armed` 欄位未列於 YAML 範例 | `armed: true|false`(預設 true)為項目欄位;`arm/disarm` 動作切換 | 前文第 1.1.2 節已提及 |
| D20 | 第 5.2 節 `getAssessment` | 主控程序 WebSocket 在收到該指令時直接回覆該客戶端,不送入引擎(引擎收到時忽略) | 同前文,補 WebSocket 事件框走獨立通道(容量 256,不被狀態幀丟棄) |
| D21 | 第 4.8 節 summary 範例未定義的欄位名 | 以 `AssessmentSummary.cs` 為準:`general.freezes`(D4);`assessment.hardFails[].t_s`(與 `faultResponses` 的 `t_s` 同名,非 `at_s`);`collisionAvoidance.targets[]` 加 `closedAt_s`、`escort`;`track` 加 `legIndex`、`complete`;`assessment.required[]` 與 `header.parameterSet.resolved[]` 加 `clause`;`timeScaleChanged.data = {timeScale, frozen}`。網頁 `assessment.ts`/`sim-event.ts` 已依此解析(`at_s`、`frozen_s` 只為舊示範/夾具相容) | 整合驗證(2026-10-17)以主控程序實際紀錄 `src/Instruments.Web/tests/fixtures/record-E07-core.jsonl`、`record-E01-core.jsonl` 逐欄比對(`tests/core-record.test.ts`) |
| D22 | 第 5.2 節 `command.schema.json` 的 `type` 列舉 | 網頁 `types/command.ts` 補 `targetControl`(核心既有),使紀錄 `input` 行的目標船控制指令在重播檢視不被判為無效 | 整合驗證發現網頁列舉少一項 |
| D23 | 第 7.4 節 / D3「重新評分雜湊不變,事件序列與 summary 依新門檻改變」 | 重新評分以**影子評估模組**實作(`SimulationEngine.EnableRescore`、`RescoreAssessment`):物理/交通/時間表/雜湊依紀錄原情境,**雜湊與事件序列皆不變**,只有 summary 改變;`--replay --rescore` 結束碼 0 | 參數(例如 `assessment.minCpa_nm` 餵 `cpaAlarm`、時間表 `event` 條件綁評估事件)也會改變交通/時間表事件,只排除評估事件無法保證雜湊不變,且結束碼一律 1 |
| D24 | 第 3.4 節 `Replayer`「在該 tick 推進前送入」 | 重播在引擎 tick 等於紀錄 tick 時**立即套用**(`Enqueue` + `ProcessPendingCommands`),與主控程序等價;`restore`/`reset` 倒帶後下一筆 input 才從倒帶後的 tick 推進 | 原本倒帶指令要到下一次 Step 才套用,倒帶 tick 與快照 tick 之間的指令全套在快照 tick,雜湊不一致且無警告 |
| D25 | 第 5.3 節 `input` 行「每個套用的指令」 | `loadScenario` 不寫 input 行;紀錄器在情境切換前自動關閉、主控程序另開新檔(第 9 節);`Replayer` 遇舊紀錄的 `loadScenario` 行中止並 Warning | 引擎不能重播情境切換(header 只有一個情境) |
| D26 | 第 8.2 節 E07 `ecrPrompt` 條件 `not: { event: acknowledge }` | 改為 `event: requiredEventMissed, itemId: steeringFirstAction`(與評估模組「60 s 內無相關動作」同義) | `event` 條件是自情境開始的累計次數,故障前任一次確認會讓 emergency 階段永不觸發 |
| D27 | 第 8.2 節 E07 `OUT1` 航線與 `minCpa` 容許帶 | `OUT1` 改為自船航線向左舷平移 170 m 的平行線(左舷對左舷通過);`assessment.minCpa_nm` 與 `minCpa` 容許帶改用新參數 `navigation.cpa.channel_nm`(0.05 nm)/`channelHardFail_nm`(0.025 nm) | 原航線與自船航線相交;沿岸門檻 0.5/0.2 nm 比航道寬度(約 350 m)還大,正確守航道必然 bandFail |
| D28 | 第 4.5 節 `rudderOrders`「1 s 內合併」 | 1 s 視窗自計入的舵令起算、不隨後續舵令延長(每 1 s 最多計 1 次) | 原本視窗隨每道指令重置,連續拖曳舵輪整段只算 1 次 |
| D29 | 第 5.1 節 `state.scenario.timelinePending` | 核心語意為「待執行(`delay_s` 排程中)的動作數」;教官站時間表面板的「待觸發」由事件推導(armed 且未達 once/max 的項目數),`timelinePending > 0` 另顯示「延遲動作 n」 | 兩端語意原本相反 |
| D30 | 第 4.2 節到達半徑判定 | 加 `s ≥ 0`(自船已過本航段起點)條件;驗證器警告航段長 ≤ 到達半徑 | 航段短於半徑或從 A 之前接近時提早「通過」B |
| D31 | 第 6 節 W8 重播檢視 | 紀錄解析依 `state.tick` 遞減切分倒帶分段:倒帶時丟棄 t > 倒帶點的舊分支狀態與事件(保留最終歷史),`rewinds[]` 記錄倒帶點;不再對 states 全域排序。教官站重播檢視常駐(`hidden` 切換,載入的紀錄不因切回即時而遺失),事件流點擊只在重播檢視已載有紀錄時跳轉 | 原本舊分支與新分支依 t 交錯,航跡鋸齒、事件索引錯亂;重播檢視每次切換都重建 |
| D31a | 第 6 節 W8 重播檢視(第三十一輪) | 紀錄檔分段讀取(`lib/record-stream.ts`,與講評報告頁同一條路),不把整份紀錄讀成字串;狀態放進「狀態存放」(`record-replay.ts` 的 `ReplayStateStore`;倒帶 / 重設的判斷仍在建構器,D31 的規則不變)。重播檢視用 `lib/replay-states.ts` 的 `ReplayHistoryStore`:顯示用的狀態是教官站抽樣的精簡投影、最多 7201 筆,超過才每 2 / 4 / 8 … 筆取 1 筆(第一筆與最後一筆保留)並在資訊列之後寫明;超不超過上限看練習**最終的歷史**(倒帶 / 重設丟掉舊分支之後剩下的狀態)—— 倒帶前超過上限、倒帶後不到上限的紀錄每一筆都在(讀取期間前 7201 筆一律全留;最終仍超過上限而倒帶前更長的,沿用倒帶前的間隔);講評摘要、航跡點、事件位置、`rewinds[]` 的丟棄筆數與 `tStart` / `tEnd` 由全部狀態的精簡欄位算出,不受降採樣影響 | 2 小時的核心 JSON Lines 紀錄 1.35 GB、180,000 筆狀態,整份讀入時分頁在 +1.2 GB 當掉;每筆保留完整狀態時 30 分鐘的紀錄常駐約 +290 MB(數字見 `src/Instruments.Web/README.md`「重播檢視」) |

| D32 | 第 10 節開放問題 1:操舵模式不在契約中 | **v0.3 新增指令 `steeringMode`**(`value: fu\|nfu\|autopilot\|emergency`,`args {pump: 1\|2\|both, direction: port\|starboard\|stop, heading, rotLimit}`)、狀態 `state.steering {mode, pump, nfuActive?}`、事件 `steeringModeChanged {from, to, pump}`(source instructor/timeline)、快照 `Steering {mode, pump, nfuDirection}`。行為:**nfu** 以推桿方向驅動舵——`direction: port/starboard` 把舵令設為該側滿舵(舵以舵機速率移動),`stop` 把舵令設為目前舵角(舵停在原處;首次進入 nfu 未給方向視為 stop);推桿動作幅度 ≥ 1° 視為一次 `rudderOrder`;**autopilot** 等同 `autopilot {enabled: true}`(未給 heading 時保持目前艏向),與 `Autopilot.Enabled` 雙向同步(`autopilot` 指令啟用/解除也發 `steeringModeChanged`);**emergency** 為應急操舵:`steeringGear` 故障下舵不再卡住、以 particulars `rudder.steeringGear.emergencyHardOverTime35_s` 的速率(無資料時隨動速率一半)移動,舵令仍以 `rudder` 指令(電話下令)表示;**fu** 為預設。`rudder` 指令在 autopilot/nfu 模式下視同切回 fu(emergency 保持)。泵:`"1"\|"2"` 用 `hardOverTime35_onePump_s`、`both` 用 `_twoPumps_s` 相對 `HardOverTime35Seconds` 換算速率,無資料時不變。評估:模式變更(學員指令)以 `ObservedAction steeringModeChange` 餵 `AssessmentEngine`/`FaultResponseTracker`(無規則時亦為預設相關動作);`steeringModeChange` expect 仍同時接受自動舵解除與 `acknowledge {kind: steeringMode}`(備援)。雜湊:只在非預設(nfu/emergency 或泵非 1)時於目標船位元組之後追加 `int64 mode, pumpIndex, nfuDirection`(fu/autopilot 不追加,與既有「`Autopilot.Enabled` 不進雜湊、其舵令已在雜湊內」一致,E05/舊紀錄雜湊不變)。E07 `steeringFirstAction.expect` 改為 `[telegraphChange, rpmOrder, thrusterOrder, steeringModeChange, {acknowledge: {kind: steeringMode}}]`;黃金摘要 `assessment-E07-600s.json` 只因腳本 500 s 的 `autopilot` 指令多 1 個 `steeringModeChanged` 事件而更新(`events.total` 20 → 21)。 | 讓 E07 的「切換應急操舵」可自動偵測;最簡單且可測的 NFU 做法 |
| D33 | 第 3.2 節必要事件只有 met/missed 事件 | 新增 `requiredEventPending`(source assessment,不進雜湊):`after` 事件使規則進入 pending 時立即發出,`data {after, afterItemId, afterSeq, start_t, within_s, deadline_t, penalty}`,`within_s` 為已解析的參數值。引擎 `Raise` 改為「觀察者在觀察途中再發出的事件先排隊、外層事件送完後依序發出」,故 `requiredEventPending.seq` 緊接在觸發事件之後(紀錄與 WebSocket 順序與因果一致);既有程式沒有巢狀發事件,舊紀錄的事件序列不受影響 | 教官站倒數需要計時起點與期限,原本 `within_s` 為參數引用時只能顯示「計時中」 |
| D34 | 第 2.3 節 `header.parameterSet.path` | 改為**相對專案根目錄**(`data/parameters/company-procedures.yaml`,'/' 分隔;`RepositoryPaths.ToProjectRelative`,專案外的檔案原樣);`ParameterSet.Path` 同 | 原為絕對路徑,洩漏機器路徑且紀錄不能跨機器比對 |
| D35 | 第 7.2 節 / D32 操舵模式(審查發現 5 項) | **進出 nfu 時舵令同步到目前舵角**(`SetSteeringMode`:原本只有 `direction: stop` 與 `rudder` 指令會覆寫舵令,`steeringMode fu/emergency` 離開 nfu 後舵繼續走到滿舵;首次進入 nfu 帶不明 `direction` 時舵沿用舊隨動舵令);**不明 `direction` 視同 stop**;**emergency 模式拒絕 `autopilot {enabled: true}` 與 `steeringMode autopilot`**(新事件 `commandRejected {command, reason: emergencySteering, args}`,source 同指令來源;時間表 `autopilot` 被拒時不發 `autopilotOverride`;原本會切成 autopilot 模式而舵再度卡住);**`steeringMode autopilot {heading}` 觀察 `autopilotHeading`**(與 `autopilot` 指令共用 `ObserveAutopilotHeadingChange`,未給 heading 時保持艏向不算);**必要事件 late 以 `dt > within_s` 判定**(`AssessmentEngine.Meet`;原本只看整秒評估是否已判 missed,after 事件落在非整秒 tick 時期限後、下一整秒前的動作被判 met 且與 `withinFirstAction` 矛盾;現同一 tick 先補發 `requiredEventMissed`)。測試:`SteeringModeTests.LeavingNfuBySteeringModeHoldsRudder…`、`EnteringNfuWithUnknownDirection…`、`AutopilotCannotBeEnabledInEmergencySteering`、`SteeringModeAutopilotHeadingChangeIsObserved…`、`AssessmentEngineTests.ActionAfterDeadlineButBeforeNextWholeSecondIsLateNotMet`;E07 黃金摘要不變 | 舵令同步使 nfu 的「推桿放開舵停在原處」在所有離開路徑都成立;應急操舵物理上接不到自動舵;評估與故障應變對「逾時」須同一定義 |
| D36 | 第 4 節指標只有第 8.3 節第 1–3、5 類 | **第 4 類靠泊/錨泊**:`BerthingTracker`(`src/SimCore/Assessment/BerthingTracker.cs`)產生 `summary.berthing`(情境有泊位或拖船)與 `summary.anchoring`(情境有 `anchors` 或錨曾被使用),指標 `berthing.*` / `anchoring.*` 進 `MetricNames`;評估快照 `AssessmentSnapshot.Berthing`,不進雜湊。定義與 JSON 範例見 `docs/design/physics-tugs-anchors-mooring.md` 第 9 節 | 規劃書第 8.3 節第 4 類「靠泊橫向接近速度、接觸能量」;未使用者 summary 與舊版相同 |
| D37 | 第 4.7 節硬性失敗規則清單 | 未新增規則名:碼頭硬接觸、斷纜以既有 `event` 規則(`{rule: event, kind: quayContact}`)表示;容許帶可引用 `berthing.*` / `anchoring.*`,但 Python `scenario.py` 的 `METRIC_NAMES` 尚未同步,`data/scenarios/E12–E14` 先以 hardFail/required 評估,berthing/anchoring 容許帶寫在檔末註解 | Python 結構檢查(`test_scenarios_load_and_match_csharp_header`)對未知指標判錯;沿用 MetricNames.cs 既有「Python 尚未加入,情境 bands 暫勿引用」慣例 |
| D38 | 第 5.3 節 header | 新增選填 `manoeuvreTargets {shipId, loading, path, sha256, content}`(情境使用操縱量測時內嵌 trial_targets.json 全文);重播優先使用標頭目標值(`EngineOptions.ManoeuvreTargets`),`--rescore` 的影子評估讀目前檔案(未給 `--parameters` 時沿用標頭參數值、只換目標值);舊紀錄無此欄位時讀目前檔案並於 `ReplayResult.Notes` 警告;`ReplayResult.ManoeuvreTargetsSource` = header \| file | 目標值更新後舊紀錄的重播摘要須不變(與參數集內嵌於 header 一致) |
| D39 | 第 7.1 節黃金案例 `GoldenE07SummaryMatches` 逐鍵比對 | 比對忽略 `$.parameterSet.sha256`(整個參數集檔案的雜湊,其他情境新增參數鍵就會改變);E07 實際引用的參數(`assessment.parameters[]` 鍵/值/單位/來源/版次/條款、bands/required 的 paramKey 與門檻)與 `parameterSet.id/version` 仍逐一比對;黃金檔已更新(只有 sha256 改變) | 新增 E12–E14 參數使黃金測試在 E07 行為不變時失敗 |
| D40 | fault-catalogue `engineStartFailure` modelled: false | **modelled**:由 STOP 轉進/倒車(停俥起動或換向後反向點火)時 `args.delay_s` 每次點火延後、`args.attempts` 先失敗 N 次;皆省略 = 持續失敗;失敗後於起動時間後自動再試並消耗起動空氣,連續 3 次封鎖(engine.state failed,車令回 STOP 解除;mainEngine 故障使目標轉速為 0 時不解除);暫代模型注入時依目前軸轉速同步「運轉中」狀態(故障未成立期間不更新,避免沿用陳舊的 Run);事件 `engineStartFailed` / `engineStartBlocked` / `engineStarted`;狀態進 `ActuatorSnapshot`(預設值不寫入 JSON)與雜湊(故障成立或留有狀態時追加 `ENGSTART` 區塊,未使用者雜湊不變) | 規劃書第 8.1 節 E14「主機起動延遲」 |
| D41 | 規劃書第 6.2 節「啟動空氣次數上限」只遞減 `startsRemaining`、不阻擋 | **擋下 + 自動補氣 + 警報**(第三十八輪,使用者 2026-12-05 決定;`src/SimCore/Physics/StartingAir.cs`):上限 = particulars `engine.maxConsecutiveStarts`,缺值(No.2)用 19(ASSUMED,不寫回 particulars);消耗照舊依下令計算(由停俥起動或換向各 1 次、`engineStartFailure` 每次起動失敗後的自動再試各 1 次 —— 連續 3 次失敗造成封鎖時不再試、不扣,不帶 args 時一次下令共 3 次;修改前多扣封鎖那一次、共 4 次,驗收時裁決更正(審查 REV38-6);時間表的 `ownShip` 車令也算);剩 0 時車令照收但點火閘不點火(MMG 起動閘、暫代模型 `ExplicitStartGate`),`engine.state = failed`、事件 `engineStartNoAir`(不是 `engineStartBlocked`);解除只有車令回 STOP 再下令,當時已補回才點火並扣 1,補回時不自動點火;已因沒有空氣而擋下時換向不扣也不解除;軸還在同向轉(|rpm| ≥ `ShaftStillRpm`,約最高轉速的 2 %)時 MMG 與暫代模型都不經起動直接運轉(既有規則,空氣用完也一樣)。空壓機:整數累加器每步加上限、滿 3600 s × 50 時補 1(3600 s 由 0 補滿,ASSUMED;凍結時不補、失電時照補);`reset`/`loadScenario` 回滿。警報 `startAirLow`(017,warning、B、來源 engine)於剩 ≤ ceil(上限 / 3) 時成立(ASSUMED 1/3)。快照加 `startAirAccumulator`、`ActuatorSnapshot.startAirUnpaid/startAirBlocked`(預設值不寫,Version 仍 3;舊快照 = 累加器 0,`startsRemaining` 缺值 = 滿);雜湊只在剩 0 或因此擋下時追加 `STARTAIR` 區塊,沒有用完空氣的跑法雜湊位元不變。Python 參考實作只把 No.2 的輸出由 0 改成上限,不模擬消耗 | 學員把主機起動空氣用完卻照樣能起動;使用者 2026-12-05 決定 |
主控程序:`--record [<path>]`、`--parameters <path>`、`--validate`、`--rescore`(與 `--replay` 併用);重播結束碼需雜湊、完整性與事件序列皆一致(重新評分亦同,D23)。驗證紀錄:`build/records/e07-test.jsonl`(E07 300 s ×10,9 個事件、1 行 summary;`--replay` 雜湊/事件/summary 一致;`--rescore` 以 `navigation.xtd.channel_m` 50 → 20 重播:雜湊與事件序列不變、分數 85 → 60)。

**舊紀錄重播的 summary 不一致(第三十輪,已知、預期)**:`Replayer` 以現行程式重新產生 summary,與紀錄最後一行 summary 逐字比對(`ReplayResult.SummaryMatches`,主控程序主控台印「評估摘要:與紀錄不一致」;**不影響結束碼**,結束碼只看雜湊、完整性與事件序列,狀態雜湊與事件序列不變)。第三十輪改了兩處 summary 格式(2 小時無上限成長的修正,指標值與評估結果不變),所以第三十輪以前錄下、且符合下列任一條件的紀錄,重播後 `SummaryMatches = false`:
- **靠泊擺盪接觸**(ENG-C1、審查 REV-ENG-C1):有同一碰墊未離開 ≥ 0.5 m 的再接觸(繫泊中在纜繩上的擺盪、推靠中的反彈、已離開泊位後被壓回碰墊的擺盪)時,`berthing.contacts[]` 不再逐筆列出這些接觸,另多 `heldContacts` / `heldContactsByFender`(`docs/design/physics-tugs-anchors-mooring.md` 第 9 節)。
- **車鐘段數超過 100**(ENG-C4、審查 REV-ENG-C4):`manoeuvring.telegraphOrders[]` 只列最近 100 段,另多 `telegraphOrdersTotal` 與 `telegraphTotals`(第 4.5 節)。段數 ≤ 100 的紀錄不受影響(審查以修正前後的程式跑 E01 每 10 s 車鐘:summary 只差這兩項與截斷)。

其他欄位(分數、容許帶、各指標值)與紀錄相同;需要逐字相同的 summary 時以紀錄內的 summary 行為準。

**舊紀錄重播(第三十七輪,已知、預期)**:2026.12.37 的兩處修改會讓**第三十七輪之前的核心錄的紀錄**在特定情況下用新版 `--replay` 不一致。紀錄檔本身不受影響(講評站 / 教官站的重播檢視讀紀錄裡的 state 行,不重新模擬),受影響的是重新模擬的比對與 `--rescore`。判定看主控台的「事件序列」「紀錄雜湊 / 重播雜湊」「評估摘要」三行與結束碼。
- **C1:自動舵改航向幅度的四捨五入**(`Units.HeadingChangeDeg`,第 1.3 節 `autopilotHeading` 列)。修改前整數度的改變常算成差一點點不到(±5° 的 720 組中 492 組 < 5、±1° 中 386 組 < 1)。舊紀錄裡有「會遇進行中、自動舵剛好改 5° 而當時算成不到 5°」的操作時,新版多出 `encounterFirstAction`(每個尚未行動的會遇各一則)與接在它後面的 `requiredEventMet` 等評估事件 → **事件序列不一致、結束碼 1、評估摘要不一致**。評估事件不直接進雜湊(雜湊只含非評估事件數 `_seq − _assessmentSeq`),所以只要沒有時間表條件或 `after:` 接在這些評估事件後面,**狀態雜湊相同**。內建情境檢查(含 `templates/examples`):以 `encounterFirstAction` 為 expect 的只有 E02 `giveWayEarlyAction` / `standOnAction`、E03 `closeQuartersAction`、E15 `crossingDetected` / `crossingAction`,這些規則都沒有被時間表條件(`type: event` / `since:`)或其他規則的 `after:` 引用;時間表接在 `requiredEventMissed` / `requiredEventMet` 後面的(E07、E08、E09、E19、E20 兩檔、E22c)所接的規則 expect 都不含 `encounterFirstAction`。舊紀錄的情境(紀錄標頭)沒有 `autopilotHeading` 這個 expect 名稱(第三十七輪才加),重播與 `--rescore` 都用標頭情境,所以 E02 `standOnAction` 新增的 `autopilotHeading` 不會套到舊紀錄。
  實測(修改前的主控程序錄 E02 470 s,自動舵 020 → 017(t = 30 s)→ 022(t = 60 s,修改前算成 4.999999999999997°)):修改前的版本重播一致;新版重播 `事件序列:紀錄 31 / 重播 34,不一致:事件 #20:紀錄 timelineTriggered@6050(cpaCoach) / 重播 encounterFirstAction@3005(X2)`、紀錄雜湊 = 重播雜湊、`評估摘要:與紀錄不一致`、`結果:狀態雜湊一致,但完整性或事件序列不一致`、結束碼 1;`--rescore` 分數 80 → 95(`giveWayEarlyAction` 由 missed 改為 met by `event:encounterFirstAction`)。對照:同樣操作改 017 → 027(10°)的紀錄,新版重播雜湊、事件序列、摘要都一致,結束碼 0。自編情境有時間表接在首次避讓行動後面時,狀態雜湊也不同(審查後修正實測:E02 複本的時間表加一項 `when: { type: event, kind: encounterFirstAction }`(動作只有一則訊息),修改前的主控程序錄 200 s、自動舵 020 → 018 → 013(tick 4004,修改前算成不到 5°):新版重播 `紀錄雜湊 AFB7…E5DC / 重播雜湊 2592…D2C0`、`事件序列:紀錄 22 / 重播 28,不一致:事件 #20:紀錄 timelineTriggered@6050(cpaCoach) / 重播 encounterFirstAction@4004(X2)`、`結果:狀態雜湊不一致`、結束碼 1;同樣操作的內建 E02 紀錄新版重播雜湊相同、事件序列 22 / 26 不一致、結束碼 1)。剛好 1° 的改航向:內建 E02 只把自動舵 020 → 019(tick 2003)的紀錄,兩版重播都一致(事件 22 / 22,結束碼 0);審查另以 F03 在自動舵啟用中改 140 次 52 ↔ 53(含操縱量測進行中)錄 1500 s,兩版重播也都一致。
  同一個四捨五入也在 ≥ 1° 的判定:整數 1° 改航向在修改前可能沒有觀察、新版有一次 `autopilotHeading` 觀察。舊情境沒有這個 expect 名稱,故障應變與靠泊追蹤也不看它;唯一會因此多做事的是操縱量測(`ManoeuvreTracker.OnAction` 對任何觀察都輪詢一次指令,`ManoeuvreTracker.IsReferenced` 為真才啟用,內建情境只有 E11 與 F01–F03):量測進行中且自動舵已改變舵令 ≥ 1° 時,判定時刻可能提早到改航向的那一 tick(< 1 s),E11 / F 系列的時間表又接在 `manoeuvre*` 事件後面,理論上可能進一步改變雜湊。這一條是依程式推論,**沒有實測**。
- **C2:換航段那一次評估的對外回報值**(第 4.2 節)。時間表的 `type: xtd` 條件讀 `RouteState.Xtd`,換段那一秒看到的改成新航段的偏差(修改前是舊航段的)。條件在這一秒的真假不同時,項目早 1 s 觸發(或該秒不觸發、晚一秒才觸發 / 不觸發),`FireCount`、`LastFiredTick`、`SatisfiedSinceTick` 都進雜湊 → **狀態雜湊與事件序列都不一致、結束碼 1**(評估摘要可能一致:時間表觸發不在摘要裡)。其他讀航線對外欄位的地方只有 `BuildState`(狀態廣播、NMEA、紀錄 state 行;不進雜湊);航段速限的評估讀 `RouteTracker.SpeedLimit(LegIndex)`,不受影響。內建情境只有 E16 的 `shoalWarning`(右舷 > `navigation.xtd.harbourApproach_m` = 500 m,動作只有給教官的訊息)用到 `xtd` 條件。E16 只有一個中間航點 K1(START → K1 航向 195.088°、K1 → PILOT 195.071°,差 0.017°;K1 未設到達半徑,FSB1 LOA 105.5 m → 預設 211 m;PILOT 是最後一點,到達即完成,不換段):

  | 船在換段那一秒對舊航段的 xtd | 換段方式 | 對新航段的 xtd | 差 | 條件(右舷 > 500 m)舊 / 新 |
  |---|---|---|---|---|
  | 0 m(照航線) | 到達半徑(距 K1 211 m) | −0.06 m | −0.06 m | 假 / 假 |
  | ±100 m | 到達半徑 | ±100 − 0.05 m | −0.05 m | 假 / 假 |
  | ±300 m、±450 m、±490 m | 正橫(`s ≥ L`;偏差 211 m 以上時到不了到達半徑) | 同左(差約 0.001 m 以下:換段那一秒越過正橫最多約 4 m × sin 0.017°) | ≈ 0 | 假 / 假 |
  | +510 m、+600 m | 正橫 | 同左 | ≈ 0 | 真 / 真 |

  所以內建 E16 只有在換段那一秒的偏差離 500 m 不到約 0.06 m(到達半徑換段時 |xtd| 小於 211 m,不可能)/ 約 0.001 m(正橫換段)時真假才會不同,實際上不會發生。實測:修改前的主控程序錄一份 E16 1110 s(自動舵依 `state.route` 每 20 s 修正、每次改 < 5° 且避開整數度),tick 38550 在 K1 前約 204 m 以到達半徑換段,紀錄的 `xtd_m` 51.268 m(舊航段)、新航段重算 51.209 m;新版重播雜湊、事件序列(51 / 51)、摘要都一致。另以**實驗用的 E16 複本**(K1 加 `arrivalRadius_m: 700`、PILOT 移到使 K1 右轉 60°;不是內建情境)錄一份 770 s:tick 33200 換段時舊航段 xtd 50.837 m、新航段 628.396 m,新版重播 `紀錄雜湊 3109…8C15 / 重播雜湊 832F…A6BD`、`事件序列:紀錄 36 / 重播 36,不一致:事件 #27:紀錄 xtdExceeded@33250() / 重播 timelineTriggered@33200(shoalWarning)`、`評估摘要:與紀錄一致`、`結果:狀態雜湊不一致`、結束碼 1(修改前的版本重播一致)。
- **既有紀錄全量重播**(`build/records` 874 份 —— E05 259、E05 編輯版 66、E07 3、E08 18、E09 90、E13 162、E14 105、E15 22、E20 高雄 126、F03 23;全部錄於 2026-12-05、基準提交 04ad405 之前,其中 531 份有學員 / 教官輸入):新版與 04ad405 各重播一次,874 份兩版的結束碼、雜湊、事件序列、摘要比對結果完全相同,而且全部一致(結束碼 0)。這批紀錄沒有 E02、E03、E16,自動舵改航向只有 4°、28° 上下幾種(沒有剛好 1° 或 5° 的),所以「0 份受影響」只代表一般練習很少碰到,不代表不會發生。

**舊紀錄重播(第三十八輪,已知、預期)**:2026.12.38 的主機起動空氣(D41)讓**第三十八輪之前的核心錄的、以新版補氣規則重算後剩餘起動次數會降到 7 次以下的紀錄**用新版 `--replay` 不一致。紀錄檔本身不受影響(重播檢視讀紀錄裡的 state 行),受影響的是重新模擬的比對與 `--rescore`。
- **怎麼判斷**:看新版重新模擬時算出的剩餘(有補氣,FSB1 每 9,473.68… tick ≈ 189.5 s 補 1 次),不是舊紀錄 state 行的 `startsRemaining`。舊版沒有補氣,state 行的值只減不增,新版重算的值 ≥ state 行的值(state 行是**下限**):state 行最少 ≥ 8 → 一定一致;state 行 ≤ 7 → 不一定,要依起動的時刻重算(起動間隔都長於約 190 s 的紀錄,每次起動前都已補回)。
- **新版重算的剩餘一直 ≥ 8 次**:新版只多了補氣(剩餘回升)與 No.2 的 `startsRemaining` 欄位,兩者都不進雜湊(`STARTAIR` 區塊只在剩 0 或因此擋下時追加),也不發事件 → 狀態雜湊、事件序列、評估摘要一致。
- **新版重算的剩餘降到 ≤ 7 次**:新版在扣到 7 的下一步成立 `startAirLow` 警報(`alertRaised`,警報記錄進 `SENSALRT` 雜湊區塊)→ **事件序列與狀態雜湊都不一致、結束碼 1**,評估摘要的 `alerts` 也不同。用到 0 之後舊版照樣點火、新版擋下(`engineStartNoAir`、`STARTAIR` 區塊),第一個不一致仍是前面的警報。
- **實測**(`build/tmp/r38a/a/oldrec`,不進版控;以修改前的主控程序錄 400 s ×10、時間表自 t = 10 s 起每 4 s 停俥、2 s 後 DSAH,FSB1):用掉 6 次(剩 12):兩版重播都一致(雜湊 E5F71B1F…、事件 28 / 28);用掉 13 次(剩 5):修改前一致,新版 `事件序列:紀錄 56 / 重播 58,不一致:事件 #48:紀錄 timelineTriggered@2900(stop) / 重播 alertRaised@2801(startAirLow)`、紀錄雜湊 54AFB598… / 重播雜湊 91802809…、評估摘要不一致、結束碼 1;用掉 19 次(剩 0,舊版 t = 300 s 照樣起動):修改前一致,新版事件 80 / 82,第一個不一致同上、狀態雜湊不一致、結束碼 1。
  慢速的對照(審查 REV38-3 的修正時實測,`build/tmp/r38a/fix/rec`,不進版控):修改前的主控程序錄 2640 s、時間表自 t = 10 s 起每 200 s 停俥、2 s 後 DSAH,共 13 次(FSB1、MMG、`--timescale 10`):state 行的 `startsRemaining` 一路降到 6(值 6 的 5701 行、7 的 5000 行),但新版重算時每次起動前都已補回(推論:剩餘在 18–19 之間;沒有另外量),修改前與新版的 `--replay` 都是 `紀錄雜湊 0061B40E… / 重播雜湊 0061B40E…`、`事件序列:紀錄 52 / 重播 52,一致`、`評估摘要:與紀錄一致`、結束碼 0。
- **既有紀錄全量重播**(`build/records` 963 份 —— E02 12、E05 277、E05 編輯版 71、E07 3、E08 20、E09 100、E13 180、E14 111、E15 24(FSB2)、E20 高雄 140、F03 25;全部錄於 2026-12-05、第三十八輪之前的核心;狀態行的剩餘起動次數最少都是 19,FSB2 的沒有這一欄):以修改前與新版的主控程序各 `--replay` 一次,兩版的雜湊、事件序列、評估摘要與結果各行逐字相同,963 份全部一致(結束碼 0)。這批紀錄沒有一份用過起動空氣,所以不代表用到 7 次以下的紀錄不會不一致(上一條)。
- **新版錄的紀錄與夾具**:FSB2 的 state 行與快照多 `startsRemaining: 19`(核心夾具 8 份只差這一欄,footer 雜湊不變);FSB1 用過起動空氣的紀錄,剩餘次數會隨補氣回升(舊版停在用過之後的值)。都只是顯示值,不進雜湊。
- **快照**:`EngineSnapshot.Version` 仍是 3;新欄位 `startAirAccumulator` 與 `ActuatorSnapshot.startAirUnpaid/startAirBlocked` 為預設值時不寫出(沒有用到起動空氣的快照 JSON 與舊版逐字相同);舊快照還原 = 累加器 0、未擋下,`startsRemaining` 缺值(第三十八輪以前的 FSB2)= 滿。

**重播的判讀:數學函式指紋(第四十輪)**:從 2026.12.40 起,紀錄標頭帶錄製電腦的數學函式指紋 `mathFingerprint`(`m1-…`;`docs/design/testing.md` 2.1.1),`--replay` 多印一行
「數學函式指紋:紀錄 <值> / 本機 <值>,相同 / 不同」(舊紀錄:「紀錄沒有(2026.12.40 之前錄的)」),判定改由 `ReplayVerdicts.Decide` 決定(判定表見 `testing.md` 2.1.2):
- 指紋相同或紀錄沒有:結果行與結束碼都和之前相同;雜湊不同時多一行提示(指紋相同 → 在兩台電腦各執行 `--self-check` 比對;沒有指紋 → 作業系統不同時雜湊不同是預期的)。
- 紀錄的指紋格式不正確或引數表版本不同(例如 `m2` 版的程式重播 `m1` 紀錄):指紋行寫「無法比較」,判讀同「紀錄沒有」(雜湊不同 → 結束碼 1,提示改為「無法比較」);不判為預期。
  所以上面三段「舊紀錄重播」的判讀照舊:第四十輪之前錄的紀錄沒有指紋,用新版重播的結束碼與結果行逐份與修改前相同(實測見交接紀錄第四十輪)。
- 指紋不同(例如 Windows 錄、Linux 重播):完整性與事件序列一致而只有狀態雜湊不同時,結果行是「完整性與事件序列一致;狀態雜湊不同 —— 預期(錄製的電腦與本機的數學函式不同)」,**結束碼 0**;
  評估摘要以相對容差 1e-9 比(主控台寫明)。完整性或事件序列不一致時結束碼 1,並註明「指紋不同;可能是數學函式的差異造成,也可能不是」—— 這時無法分辨是數學函式的差異放大成不同的事件,還是上面幾段那種版本差異。
- `--rescore` 的行為不變。紀錄檔本身與重播檢視(讀紀錄裡的 state 行,不重新模擬)不受指紋影響。

**擱淺 / 碰撞自動凍結(第四十四輪,2026-12-09;使用者選定)**:規劃書第 6 章教官站「擱淺/碰撞自動凍結」、評估者指引 4.2「安全凍結」。
- 觸發:`grounding` 事件(UKC 由正轉 ≤ 0 的那一步)、`collision` 交通事件(與目標船外形相交;`TrafficManager` 每個練習只發一次)、`quayContact` 事件(船身硬碰碼頭的上升緣)。
  `fenderContact`(靠上碰墊)不觸發。
- 時機:在觸發的那一步**結束時**(`ApplyPendingAutoFreeze`,在 `UpdateHash` 之前)設 `Frozen = true` 並發 `frozen` 事件:`source = engine`、`message = "autoFreeze"`、
  `data = { reason: "autoFreeze", cause, ukc_m | targetId | berthId }`。那一步的物理照常算完;之後的 `Step()` 只處理指令。同一步裡練習已結束(時間表 `endExercise`
  在同一個 tick)或已經凍結時,不發自動凍結(結束優先)。同一步有兩個原因時取第一個。
- 狀態:`flags.autoFreezeCause`(`grounding` / `collision` / `quayContact`)只在因此凍結時有;`resume`、倒帶(`restore`)、`endExercise` 清除。
  `aground` 不因恢復而清除,所以恢復後船還在淺處不會再凍結;倒帶到擱淺之前再擱淺,才會再凍結一次。
- 開關:`EngineOptions.AutoFreeze` 程式庫預設**關**(單元測試、校正、批次、`--self-check` 的行為不變);`SimCore.Host` 預設**開**,`--no-auto-freeze` 關。
  偏離原規劃「SimOptions 預設開」:程式庫預設關才不會讓既有的測試與工具在擱淺後停住(`TestData.RunTo` 等迴圈以模擬時間為終點)。
- 紀錄:標頭 `autoFreeze: true`(關的時候不寫;舊紀錄沒有這一欄 = 關,和錄製時一致)。`Replayer` 依標頭開關;開關與錄製時不同時,重播在凍結的 tick 停住並以 Warning 中止
  (既有的「紀錄在 tick N 凍結但後續事件要求 tick M」)。`Frozen` 不在狀態雜湊裡,自動凍結也不改物理(指令帶 tick),所以紀錄夾具不必重錄(夾具裡沒有擱淺、碰撞、碰觸碼頭)。
- 評估:`general.freezes` 只算帶領者按的凍結(`freeze` 指令、`timeScale ≤ 0`);不算核心的自動凍結(`source = engine` 且 `message = autoFreeze`),
  也不算簡化教官模式載入情境後自動送的凍結(`freeze { reason: "scenarioLoad" }`,`MetricsCollector.ScenarioLoadFreezeReason`)。自動凍結另計 `general.autoFreezes`
  與 `general.autoFreezeCauses`(例如 `{ "grounding": 1 }`;沒有時不輸出)。舊紀錄 `--rescore`:舊版的載入凍結沒有 reason,照舊計入。
- 時間表有 `groundingEnd`(`when: event grounding`、`delay_s: 2`、`endExercise`)的情境(E06、E06b、E10、E12、E13、E14、E16、E17、E17b、E18、E18b、E20 ×2、E21):
  擱淺時先自動凍結;凍結期間模擬時間不走,按恢復後約 2 秒練習結束。
- `--duration`:以模擬時間為終點,自動凍結或練習結束後模擬時間不再前進,所以不會到;批次執行要不停住就加 `--no-auto-freeze`。
  夾具重錄工具(`tools/fixtures/rerecord-core-fixtures.py`)因此加 `--no-auto-freeze`(夾具標頭維持沒有 `autoFreeze`)。其他不看管的主控程序:
  啟動腳本測試、`PortInUseTests` 只跑 1–3 s 的 E01 / E05;穩定性測試(soak,E05 25 分鐘)維持產品設定(自動凍結開),
  第四十一輪的 25 分鐘紀錄沒有擱淺、碰撞、碰觸碼頭事件(0 筆),學員腳本不會觸發。
- Python 參考實作(`mmg.py`)沒有情境、時間表與評估,不需要對應(擱淺時 Python 讓船停住,與 C# 不同,既有差異)。
- 網頁:教官站頂列「已凍結:擱淺」(徽章與頁首)、事件「自動凍結:擱淺」、操作紀錄「自動凍結:碰撞」、講評「凍結 N 次 · 自動凍結 M 次(擱淺 1)」;
  學員駕駛台時鐘方塊「凍結:擱淺」(兩字原因,碰觸碼頭寫「碰岸」:1093×614 兩列 13 格時「凍結:碰觸碼頭」被方塊裁掉約 15 px;完整的字在 title。
  原因是事故,不是故障名稱;學員端仍不顯示故障名稱)。共用文字在 `lib/auto-freeze.ts`。端對端的兩列 / 單列最壞狀態(`support/conning-values.ts`)帶 `autoFreezeCause`。
- 測試:`tests/SimCore.Tests/AutoFreezeTests.cs`(10 案)、`src/Instruments.Web/tests/auto-freeze.test.ts`、端對端 `02-instructor.spec.ts`「擱淺自動凍結」。
