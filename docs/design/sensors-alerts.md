# 感測器故障層、警報管理(BAM)與 BNWAS — 設計與契約

> 規劃書依據:第 7.2 節儀器表列(電羅經/自動舵/GNSS/測深儀/計程儀/操舵的可注入故障、BNWAS、中央警報面板)、第 8.1 節 E08、第 8.3 節第 5、7 類指標;
> 法規:MSC.302(87) 駕駛台警報管理(BAM)、MSC.128(75) BNWAS;IEC 61162-1(NMEA 0183)。
> 程式:`src/SimCore/Sensors/SensorModel.cs`、`src/SimCore/Alerts/`(`AlertCatalogue.cs`、`AlertManager.cs`、`Bnwas.cs`)、`src/SimCore/Engine/SimulationEngine.cs`、
> `src/Gateway.Nmea/NmeaEncoder.cs`;測試 `tests/SimCore.Tests/SensorFaultTests.cs`、`AlertManagerTests.cs`、`BnwasTests.cs`、`NmeaSensorTests.cs`、
> `GyroFailureScenarioTests.cs`、`SensorAlertContractsTests.cs`。

## 1. 總覽

| 層 | 責任 | 狀態(進快照 Version 3 與雜湊) |
|---|---|---|
| 感測器層 `SensorModel` | 真值 → 指示值(電羅經、GNSS、測深儀、計程儀、磁羅經) | 漂移起點與速率、凍結/保持值、GNSS 偏移量、計程儀偏差 |
| 自動舵 | 以**電羅經指示航向**操舵;`autopilotFailure`/`gyroFailure` 時脫開並拒絕啟用 | 既有 Autopilot 快照 |
| 操舵物理故障 | `steeringFuOnly`(fu/自動舵下舵不動)、`steeringPumpFailure`(舵速 ×0.5) | 由 faults[] 決定 |
| 警報管理 `AlertManager` | 條件判定 + MSC.302 狀態機 + 升級/靜音計時 | 警報清單、偏航持續起點、航向監視/淺水滯後 |
| BNWAS `Bnwas` | MSC.128 模式/休眠期/三階段/重設 | 模式、階段、計時起點、設定 |
| 評估 | 警報確認時間、BNWAS 第二/三階段次數 → `summary.alerts`;故障應變 `alertAck*` | `MetricsState`(評估快照) |

每步執行順序(`SimulationEngine.Advance`):陣風 → 環境漸變 → **自動舵(指示航向)** → 致動器(FU 失效卡舵、泵失效減速)→ RK4 → 擱淺 → 交通 →
**BNWAS.Update → AlertManager.Update** → 每秒評估步(Route/Zone/Metrics/…→ 時間表 → 規則)→ 雜湊 → 廣播 → 自動快照。
指令(含時間表動作)在推進前處理;故障注入當步即改變指示值與自動舵,警報在**下一步**成立(t + 0.02 s)。

確定性:無新亂數;漂移以封閉式 `drift = base + rate × (tick − start) × dt / 60` 計算;所有計時以 tick 為單位。感測器/警報/BNWAS 的雜湊位元組只在
「非預設」時追加(感測器有偏差、有警報或滯後狀態、BNWAS 非 off 或曾被 `bnwasMode` 改過——off 模式下改了 `dormant_s`/`stage3_s` 或計時起點也算非預設),
**無這些狀態的舊情境雜湊與舊版完全相同**(`HashCompatibilityTests` 仍通過)。

## 2. 感測器層:真值與指示值

### 2.1 對外語意

`state` 頂層的 `heading`、`pos{lat,lon,x,y}`、`cog`、`sog`、`stw`、`depthBelowKeel` 一律為**指示值**(儀器、ECDIS、NMEA、自動舵看到的值);
`state.truth` 為真值(教官站/講評用,學員端儀器不應顯示);`state.sensors` 為有效性旗標與磁羅經。`u/v/r/rot/drift/rudder/…` 仍為真值(ROT 取迴轉率陀螺,不受電羅經故障影響)。
評估(XTD、UKC、CPA、區域、時間表的 `ownHeading` 等條件)一律用真值;`state.route` 也由真值計算(ECDIS 端若要顯示「指示位置的 XTD」需自行以 `pos` 計算)。

無效時頂層數值為**最後有效值**(保持顯示),`sensors.*Valid = false`;儀器端應以「無效/可疑」樣式顯示(規劃書第 7.2 節 conning)。

### 2.2 故障表

| 故障 | args(預設) | 指示值 | 有效旗標 | 警報 |
|---|---|---|---|---|
| `gyroDrift` | `rate_degPerMin`(1.0;正 = 指示值往右) | heading = 真值 + 累積漂移;重複注入自目前誤差以新速率續漂;清除歸零 | 有效 | 無(E08) |
| `gyroFreeze` | — | heading 停在注入時的指示值 | 有效 | 無(可由航向監視偵測) |
| `gyroFailure` | — | heading 保持最後值 | `headingValid` false | `gyroFailure` alarm/B |
| `gpsJump` | `distance_m`(500)、`bearing_deg`(90) | pos 一次跳該距離/方位,持續到清除 | 有效 | 無 |
| `gpsOffset` | `distance_m`(200)、`bearing_deg`(45)、`ramp_s`(60) | pos 於 ramp_s 內線性偏移到該量 | 有效 | 無 |
| `gpsFailure` | — | pos/cog/sog 保持最後值 | `positionValid` false | `gpsFailure` alarm/B |
| `echoSounderFailure` | — | depthBelowKeel 保持最後值 | `depthValid` false | `echoSounderFailure` warning/B |
| `logFailure` | `bias_kn`、`factor`(皆無) | 無 args:stw 保持最後值;有任一:stw = 真值 × factor + bias | 無 args 時 `stwValid` false | 無 args 時 `logFailure` warning/B |
| `autopilotFailure` | — | 自動舵脫開 | `autopilot.available` false | `autopilotFailure` alarm/B |
| `steeringFuOnly` | — | (物理)fu 與自動舵模式下舵停在原處;nfu/emergency 可動 | — | `steeringFuOnly` alarm/B |
| `steeringPumpFailure` | — | (物理)舵機速率 ×0.5(所有模式) | — | `steeringPumpFailure` alarm/B |
| `steeringGear`/`mainEngine`/`bowThruster` | — | 既有行為不變 | — | alarm / alarm / warning(B) |

故障類警報 id = 故障名稱。`src/Contracts/fault-catalogue.json` 的 `modelled`、`effect`、`alert`、`args` 已依此更新(`FaultNames.Modelled`)。

### 2.3 自動舵

- 舵令 = `Autopilot.RudderOrderDeg(指示航向, 真 ROT)`;電羅經未受影響時直接用 `Motion.Psi`(與舊版位元一致)。
- `gyroDrift`:自動舵「準確地」把指示航向保持在設定值,真航向 = 設定值 − 漂移(E08 的關鍵);偏航警報以指示航向判定,不會觸發。
- `gyroFailure` 或 `autopilotFailure` 注入時若自動舵啟用:發 `autopilotTripped {reason: headingInvalid|autopilotFailure, fault}`(source engine)、舵令同步到目前舵角、
  `steeringModeChanged autopilot → fu`(source engine,不視為學員動作);故障期間 `autopilot{enabled:true}` 與 `steeringMode autopilot` 被拒:
  `commandRejected {command, reason: "autopilotUnavailable"}`。
- `steeringMode autopilot` 未帶 `heading` 且原本未啟用自動舵時,設定航向 = **當下的電羅經指示航向**(實船接上自動舵保持羅經讀數,不轉向);
  漂移/凍結期間不可取真航向,否則一接上就以累積誤差轉向並誤發偏航警報。電羅經未受影響時兩者相同(舊情境位元不變)。

### 2.4 磁羅經

`sensors.magneticHeading = 真航向 + scenario.sensors.magneticCompassError_deg`(修正自差/磁差後的剩餘誤差,預設 0),不受電羅經故障影響;航向監視比對它與電羅經指示值。

**駕駛台的顯示(第三十二輪,E08;`docs/design/web-layout.md` 第 2.5 節)**:conning 條航向方塊的最後一列是「設定 029」與「MAG 030」
(磁羅經指示三位數;第三十一輪以前這裡是 COG,COG 的數值在船速方塊),電羅經有效、無效都顯示 —— 學員比對 HDG 與 MAG 就看得出電羅經漂移
(`gyroDrift` 沒有警報,航向監視在 E08 也關閉)。兩者相差多少都不變色、不提示。電羅經失效(`headingValid = false`)時大字仍是最後有效值(劃掉、標「無效」),
**航向帶的位置改顯示磁羅經讀數**(「MAG / 磁羅經 030°」,較大的字),手操時有可以依循的航向。完整教官站與重播檢視的讀數列相同;
教官站存檔版本 7 起抽樣存 `sensors.magneticHeading`(舊存檔顯示「MAG ---」)。
限制:磁羅經是「真航向 + 常數」的簡化模型(沒有自差表、轉向誤差、延遲或擺動);自動舵只用電羅經,不能改用磁羅經(第 2.3 節);
沒有 GYRO / MAG 的切換;NMEA 不輸出 HDG 句型(第 9 節第 8 點)。

自動舵面板也跟著核心的 `state.autopilot`(第 2.3 節的接上、脫開、不可用;`web-layout.md` 第 2.1 節):E08 在 T+1 由時間表接上 029° 時,
駕駛台的面板是「自動舵 開」、航向方塊「設定 029」、舵輪 AUTO,學員第一次按開關就是「關」(第三十一輪以前面板只有本地狀態,顯示「關」,第一次按反而送出「開」)。
本站剛送出自動舵指令、核心還沒回報時電羅經或自動舵失效(核心回報 `available = false`),或核心以 `commandRejected` 拒絕 `autopilot` 指令時,
面板立即「關」、舵輪立即可以手操(第三十二輪審查後修正;原本本地值先行約 2 s,舵輪的鈕停用)。

## 3. 警報管理(BAM,MSC.302(87))

### 3.1 警報目錄(`AlertCatalogue.All`,固定順序 = 判定順序與 ALR 編號)

| # | id | 預設優先序 | 類別 | 來源 | 條件 |
|---|---|---|---|---|---|
| 001 | gyroFailure | alarm | B | gyro | 故障 |
| 002 | gpsFailure | alarm | B | gnss | 故障 |
| 003 | echoSounderFailure | warning | B | echoSounder | 故障 |
| 004 | logFailure | warning | B | log | 故障(無效模式) |
| 005 | autopilotFailure | alarm | B | autopilot | 故障 |
| 006 | steeringGear | alarm | B | steering | 故障 |
| 007 | steeringFuOnly | alarm | B | steering | 故障 |
| 008 | steeringPumpFailure | alarm | B | steering | 故障 |
| 009 | mainEngine | alarm | B | engine | 故障 |
| 010 | bowThruster | warning | B | thruster | 故障 |
| 011 | shallowWater | alarm | A | echoSounder | 指示龍骨下水深 < `alerts.shallowWater_m`(解除 +0.2 m;測深儀無效時不成立) |
| 012 | offHeading | alarm | A | autopilot | 自動舵啟用且 |設定 − 指示航向| > `alerts.offHeading_deg` 持續 `offHeadingDelay_s` |
| 013 | headingMonitor | warning | A | gyro | |電羅經指示 − 磁羅經| > `alerts.headingMonitor_deg`(解除 −1°;電羅經無效時不成立) |
| 014 | bnwas | caution → alarm | B | bnwas | BNWAS 階段 ≥ 1(第 1 階段 caution,第 2 階段起 alarm) |
| 015 | fireAlarmEngineRoom | alarm | B | fire | 故障(只記錄的故障;第三十三輪) |
| 016 | cargoHeatingFailure | warning | B | cargo | 故障(只記錄的故障;第三十三輪) |
| 017 | startAirLow | warning | B | engine | 主機剩餘起動次數 `engine.startsRemaining` ≤ ceil(上限 / 3)(FSB1、FSB2 都是 ≤ 7;高於門檻解除;第三十八輪) |

門檻類(011–013)未在情境設定即關閉;故障類與 017 一律啟用。

**只記錄、但有警報的故障(第三十三輪)**:機艙火警(`fireAlarmEngineRoom`,E19)與貨物加熱系統故障(`cargoHeatingFailure`,E21)在
`fault-catalogue.json` 仍是 `modelled: false`(核心不改變任何物理或感測器行為,情境照舊以 `recordOnly: true` 注入),但目錄有 `alert` 欄位:
警報 id = 故障名稱(常數在 `RecordOnlyFaultNames`,不在 `FaultNames` —— 教官站以 `?raw` 讀 `FaultNames.cs`,檔內每個常數都會被標成 modelled),
`AlertManager` 的預設分支(`faults[]` 含此名稱)成立、清除故障時解除。兩筆在目錄尾端追加,既有 001–014 的順序與編號不動
(沒有注入這兩種故障的練習,事件序列與狀態雜湊逐位元不變)。
- **優先序的選擇**:E19 的是火警偵測系統的煙感警報(fire detection alarm),依 IMO 的警報分類(《Code on Alerts and Indicators》;主控程序的判斷,本輪沒有逐條查證原文)歸在 alarm;
  `emergencyAlarm` 留給召集全船的火警 / 全船警報訊號(general alarm;E19 在 fireConfirmed 之後仍以情境訊息表示,本版沒有這一筆警報)。
  貨物加熱系統故障不是航行安全的緊急警報,用 warning:未確認 `alerts.escalate_s`(預設 300 s)後照既有規則升級成 alarm;
  E21 的故障整場不清除,所以確認後以「已確認」(activeAcknowledged)整場留在面板(不響、不再升級)。
  **這兩個優先序與類別(B)是依 IMO 文件的歸類所做的選擇,未經船上或課程負責人確認。**
- **來源與轉移**:來源 `fire`(網頁標籤「火警」)、`cargo`(「貨物」);兩者都**不能轉移給機控室**(不在 `EcrSources`;火警與貨物警報要留在駕駛台處理),
  只能在駕駛台三站之間轉移(第 3.6 節)。
- **講評**:警報確認時間照既有機制自動填入 `summary.faultResponses[].alertAckAt_s / alertAckDt_s`(第 8.3 節第 5 類),所以 E19 / E21 的講評報告
  多了這兩個故障的警報確認時間;`summary.alerts` 的成立 / 確認 / 升級次數也把它們算進去。情境的時間表、必要事件與扣分不變。
- **確定性**:狀態雜湊從注入那一刻(下一步,+1 tick)起與第三十二輪以前不同 —— 只影響有注入它們的練習(E19 480 s 起、E21 120 s 起,以及教官手動注入);
  舊版錄的、含這兩種故障的完整紀錄,用新版 `--replay` 會在注入的下一步雜湊不符(CHANGELOG 2026.12.33)。

**起動空氣低壓(`startAirLow`,第三十八輪)**:主機起動空氣(`src/SimCore/Physics/StartingAir.cs`;`src/SimCore/README.md` 第 9 節)剩餘次數 ≤ `StartingAir.LowThreshold(上限)` = ceil(上限 / 3) 時成立,補氣到高於門檻時解除(`AlertInputs.StartAirLow`)。上限 = particulars `engine.maxConsecutiveStarts`(No.1 交船文件 19;No.2 缺值用 19)。warning、Category B、來源 `engine`(與 `mainEngine` 相同,可轉給機控室 ecr);標題「起動空氣低壓」,NMEA `START AIR PRESSURE LOW`(本版以次數代替空氣瓶壓力,沒有 bar)。未確認 `alerts.escalate_s` 後照既有規則升級成 alarm。在目錄尾端追加,001–016 的順序與編號不動;沒有把空氣用到 ≤ 7 次的練習不會成立(內建情境只跑時間表時最少剩 18 次(F01–F03),第三十八輪實測),事件序列與狀態雜湊不變。**門檻 1/3、No.2 上限 19、補滿 3600 s 都是假設值,未經船上確認。**上限 1 時門檻 1,滿的時候也成立(沒有這樣的船舶資料)。

### 3.2 狀態機

```
            條件成立                 alertSilence            silence_s 期滿(alertReannunciated)
 (none) ──────────────▶ activeUnacknowledged ─────────▶ activeSilenced ─────────────────────▶ activeUnacknowledged
                          │   ▲     │ alertAcknowledge        │ alertAcknowledge
                          │   │     ▼                         ▼
                          │   │   activeAcknowledged ◀────────┘
          條件解除        │   │     │ 條件解除 → normal(移除;alertRectified state=normal)
                          ▼   │ 再成立(alertRaised repeat=true, count+1)
              rectifiedUnacknowledged ── alertAcknowledge ──▶ normal(移除)
```

- 有聲響(`audible`)= activeUnacknowledged 且優先序為 emergencyAlarm/alarm/warning;caution 只有視覺。
  網頁操船台(`AlertSounder`)依最新 `state.alerts` 發聲;與核心斷線/重連中或資料逾時(> 2 s 未收到狀態)時停止聲響
  (最後一筆狀態已不可信,靜音/確認指令也送不出去;畫面以「連線中/資料逾時」提示),收到新狀態後恢復。
  「未確認 N」徽章(中央警報面板、頁首、教官站)的顏色取**需確認者**的最高優先序(`alertCounts().highestUnacknowledged`),已確認的 alarm 不讓徽章變紅。
- 升級:warning 在 activeUnacknowledged/activeSilenced 持續 `alerts.escalate_s`(預設 300 s,自最近一次成立起算)未確認 → alarm、`escalated = true`、
  回到 activeUnacknowledged(`alertEscalated {from: warning, to: alarm, reason: unacknowledged, after_s}`)。BNWAS 第 2 階段同樣以 `alertEscalated {reason: source}` 表示。
- BNWAS 警報例外:BNWAS 重設即解除指示(直接 normal,不經 rectifiedUnacknowledged)。
- responsibility transferred 與 Category A「只能在相關工作站確認」:見第 3.6 節(工作站);未帶 `station` 的指令視為 bridge,既有情境行為不變。

### 3.3 指令

```json
{"type":"alertAcknowledge","args":{"id":"gyroFailure"}}
{"type":"alertAcknowledge"}
{"type":"alertAcknowledge","args":{"id":"shallowWater","station":"stbdWing"}}
{"type":"alertSilence","value":"bnwas"}
{"type":"alertSilence"}
{"type":"alertTransfer","args":{"id":"mainEngine","station":"ecr"}}
```

`id`(value 字串或 args.id)省略或 `"all"` = 全部;未知 id → `commandRejected {reason: "unknownAlert"}`。`alertAcknowledge` 可帶 `args.station`
(bridge|portWing|stbdWing|ecr,省略 = bridge;第 3.6 節:不能在該站確認 → `alertStationRequired`,未知站 → `unknownStation`;「全部」只確認該站可確認者、不拒絕)。
`alertTransfer {id, station}` 為責任轉移(第 3.6 節;不可轉移 → `alertNotTransferable`,警報不在清單 → `unknownAlert`)。`alertSilence` 也可帶 `args.station`(不限制靜音,只決定是否視為駕駛台操作)。
核心接受且 `station` 為駕駛台三站(省略 = bridge、兩翼)的確認/靜音視為駕駛台操作(重設 BNWAS);機控室(ecr)頁面的確認/靜音與被拒絕的指令(`alertStationRequired`/`unknownAlert`/`unknownStation`)不重設(第 4 節);三者皆寫入 `input` 行。

### 3.4 事件(紀錄 `event` 行、WebSocket `{"type":"event","event":…}`)

`source = "engine"`、`itemId = 警報 id`、`visible = true`,`data` 共同欄位 `{id, priority, category, source, state(事件後), count, raisedAt_s, silencedUntil_s?}`:

| kind | 額外 data |
|---|---|
| `alertRaised` | `repeat`(rectifiedUnacknowledged 期間再成立) |
| `alertSilenced` | `silencedUntil_s` |
| `alertReannunciated` | — |
| `alertAcknowledged` | `ackTime_s`(確認 − 最近一次成立) |
| `alertRectified` | `state` = normal 或 rectifiedUnacknowledged |
| `alertEscalated` | `from`、`to`、`reason`(unacknowledged/source)、`after_s` |
| `alertTransferred` | `station`(目的站)、`from`(原負責站)、`transferredTo`(轉回原站時 null) |

共同欄位另含 `station`、`transferredTo`,**只在站別被使用時**(負責站非 bridge 或已轉移)寫入;`alertAcknowledged` 在非 bridge 確認時加 `ackStation`。未用站別的既有紀錄事件內容不變。

```json
{"kind":"alertRaised","tick":24001,"t":480.02,"source":"engine","itemId":"gyroFailure","message":"電羅經失效","phase":"emergency","visible":true,"seq":23,
 "data":{"id":"gyroFailure","priority":"alarm","category":"B","source":"gyro","state":"activeUnacknowledged","count":1,"raisedAt_s":480.02,"repeat":false}}
{"kind":"alertEscalated","tick":27751,"t":555.02,"source":"engine","itemId":"bnwas","message":"BNWAS 值班警報","phase":"emergency","visible":true,"seq":30,
 "data":{"id":"bnwas","priority":"alarm","category":"B","source":"bnwas","state":"activeUnacknowledged","count":1,"raisedAt_s":540.02,"from":"caution","to":"alarm","reason":"source"}}
```

時間表可用 `{type: event, kind: alertRaised, itemId: gyroFailure}` 觸發;必要事件 expect 可用 `{event: {kind: alertAcknowledged, itemId: gyroFailure}}`
指定是哪一個警報(結構檢查對 `alert*`、`bnwas*` 事件的 itemId 視為警報 id,不比對時間表項目 —— `Scenario.ItemIdRefersToTimeline`;
其他事件的 itemId 仍須是時間表項目 id)。

### 3.5 `state.alerts[]`

依 priority、raisedAt_s 排序;無警報時省略。

```json
"alerts": [
  {"id":"gyroFailure","number":1,"priority":"alarm","category":"B","source":"gyro","state":"activeUnacknowledged","text":"電羅經失效",
   "raisedAt_s":480.02,"escalated":false,"count":1,"audible":true},
  {"id":"bnwas","number":14,"priority":"alarm","category":"B","source":"bnwas","state":"activeSilenced","text":"BNWAS 值班警報",
   "raisedAt_s":540.02,"silencedUntil_s":585.0,"escalated":true,"count":1,"audible":false}
]
```

### 3.6 工作站與責任轉移(MSC.302(87) 第 6、7.3 節;`AlertStations`、`AlertRecord.Station/TransferredTo`)

- 站別:`bridge`(駕駛台主工作站,預設)、`portWing`/`stbdWing`(兩翼)、`ecr`(機控室)。每筆警報有**負責站** `station`(本版成立時皆 bridge)與
  **責任轉移** `transferredTo`(null = 未轉移);`state.alerts[]` 輸出 `station`、`transferredTo`(未轉移省略)。
- 確認規則(`AlertRecord.CanAcknowledgeAt`):已轉移者只能在接收站確認;Category A(需在相關工作站以圖形資訊判斷:淺水、偏航、航向監視)只能在負責站確認;
  Category B 未轉移時任一站(中央警報面板)皆可。未帶 `station` 的 `alertAcknowledge` = bridge → 既有情境/測試行為不變。
- 轉移規則(`AlertCatalogue.TransferTargets`):BNWAS 不可轉移(MSC.128 要求在駕駛台);機艙類來源(engine/thruster/steering;engine 含第三十八輪的 `startAirLow`)可轉到任一站含 ecr;
  其他(導航感測器、門檻類 Category A、第三十三輪的火警 fire 與貨物 cargo)只在駕駛台三站之間。轉回原負責站即解除轉移。靜音不受站別限制。
- 快照:`AlertRecord` 的兩個欄位隨 `AlertManagerState` 序列化(舊快照無欄位 → bridge/未轉移)。雜湊:只在任一警報站別非 bridge 或已轉移時,
  在警報區塊後追加標記 `ALRTSTNS` + 每筆(站索引、轉移站索引);未使用站別的情境雜湊不變,轉回後區塊消失(`AlertStationTests.HashOnlyChangesWhileStationsAreInUse`)。
- 網頁:操船台 `?station=bridge|portWing|stbdWing|ecr`(預設 bridge)決定警報面板的站別(標題顯示站名);確認與靜音指令帶 `station`(bridge 省略;ecr 的確認/靜音不重設 BNWAS,第 4 節);
  不能在本站確認者顯示「須在 ○○ 確認」而無確認鈕;每列「轉移…」選單只列核心允許的目的站(送 `alertTransfer`),已轉移者標 `→ 機控室`;
  教官站監看標示 Category A 的負責站與已轉移的接收站(`lib/alerts.ts` `parseStation/canAcknowledgeAt/transferTargets`,與核心規則相同;`tests/alert-station.test.ts`)。
- 教官「代為確認」不帶 station(= bridge):已轉到 ecr 的警報會被核心拒絕(`alertStationRequired`),需在 ecr 站頁面確認或先轉回駕駛台。
- **示範模式**(`src/demo/demo-alerts.ts`、`demo-sim.ts`)與核心同規則:`alertAcknowledge/alertTransfer` 的 `args.station` 省略 = bridge、列舉外 → `commandRejected {reason: unknownStation}`;
  拒絕順序與核心 `AlertManager` 相同:**先查 id 再查站**(`alertAcknowledge` 未知 id(不在警報目錄)→ `unknownAlert`;`alertTransfer` 警報不在目前清單 → `unknownAlert`;之後才檢查站別),
  未知 id + 未知站回 `unknownAlert`;指定 id 而不能在該站確認(Category A 非負責站、已轉移者非接收站)且仍需確認 → `alertStationRequired`;id 省略時只確認可在該站確認者(不拒絕);
  `alertSilence` **不驗證站別**(與核心 `SimulationEngine.AlertSilence` 相同:只有未知 id 拒絕 `unknownAlert`;`args.station` 只決定是否視為駕駛台操作,列舉外的站視為非駕駛台操作、仍靜音、不重設 BNWAS);
  只有駕駛台三站且未被拒絕的確認/靜音重設 BNWAS(事件順序同核心:先 `alertAcknowledged`/`alertSilenced` 再 `bnwasReset`;ecr 不重設);`alertTransfer` 依
  `transferTargets`(BNWAS 不可、gyro 等來源不可轉 ecr)發 `alertTransferred {station, from, transferredTo}`,`state.alerts[]` 輸出 `station/transferredTo`。測試 `tests/demo-alert-station.test.ts`。

## 4. BNWAS(MSC.128(75))

- 模式:`off`(預設)/`auto`(自動舵啟用時作動)/`on`。作動開始(off→作動、模式切換、auto 下接上自動舵)時休眠期自該步起算。
- 階段:休眠 `dormant_s`(180–720 s,預設 720)未重設 → **1**(駕駛台視覺,警報 bnwas caution)→ `stage2_s`(15 s)→ **2**(駕駛台聲響,警報升級 alarm)
  → `stage3_s`(90 s)→ **3**(後備值班官/船長;`bnwasStage {stage: 3}`)。停止作動 → 階段 0(`reason: inactive`)。
- 重設:`bnwasReset` 指令,或任何學員/教官經指令佇列下的駕駛台操作:`rudder`、`telegraph`、`rpm`、`thruster`、`autopilot`、`steeringMode`,以及核心**接受**且 `station` 為駕駛台三站
  (省略 = bridge、portWing、stbdWing)的 `alertAcknowledge`、`alertSilence`(MSC.128(75) 4.1.4 的重設只能來自駕駛台上值班官可辨識的操作:機控室 `ecr` 頁面的確認/靜音、
  被拒絕的確認都不重設、不發 `bnwasReset`、不計入 `summary.alerts.bnwas.resets`;`AlertStationTests.EcrAcknowledgeDoesNotResetBnwas`/`RejectedAcknowledgeDoesNotResetBnwas`)。
  時間表動作(`ownShip`、`autopilot` 覆寫)不是駕駛台上的人為操作,不重設;`acknowledge`(教官記錄口頭動作)也不重設。確認引起的 `bnwasReset` 事件發在 `alertAcknowledged` 之後。
- 事件:`bnwasStage {stage, from, reason: dormantElapsed|notReset|inactive}`(source engine)、`bnwasReset {fromStage, by: 指令名}`(source = 指令來源;
  作動中一般操作只在階段 ≥ 1 時發事件,`bnwasReset` 指令一律發;未作動(off,或 auto 而自動舵未啟用)時重設不動作、不發事件,網頁示範模式相同)、`bnwasModeChanged {from, to, fromStage, dormant_s, stage2_s, stage3_s}`。
- 指令:

```json
{"type":"bnwasMode","value":"on","args":{"dormant_s":540}}
{"type":"bnwasMode","value":"auto"}
{"type":"bnwasReset"}
```

  `dormant_s` 夾在 180–720;模式開關在實船受保護(鑰匙/密碼),由教官站操作。
- 狀態:

```json
"bnwas": {"mode":"on","active":true,"stage":2,"remaining_s":45.02,"dormant_s":540}
```

  `remaining_s`:階段 0 為距第 1 階段、階段 1/2 為距下一階段;未作動或第 3 階段省略。

## 5. 評估(規劃書第 8.3 節第 5、7 類)

`summary.alerts`(每次成立一筆紀錄;BNWAS 次數在 `bnwas` 子區塊;以下為示意值):

```json
"alerts": {
  "raised": 2, "acknowledged": 1, "unacknowledged": 1, "escalations": 1, "silences": 0,
  "meanAckTime_s": 4.98, "maxAckTime_s": 4.98,
  "records": [
    {"id":"gyroFailure","priority":"alarm","raisedAt_s":480.02,"acknowledgedAt_s":485.0,"ackTime_s":4.98,"rectifiedAt_s":560.02,"escalated":false,"silences":0},
    {"id":"bnwas","priority":"alarm","raisedAt_s":540.02,"escalated":true,"silences":0}
  ],
  "bnwas": {"stage1": 1, "stage2": 1, "stage3": 0, "resets": 0}
}
```

BNWAS 警報不需確認(重設即解除指示,第 3.2 節):`bnwasReset` 事件(`fromStage` ≥ 1;不論由 `bnwasReset` 鍵、一般駕駛台操作或 `alertAcknowledge` 觸發)
把該筆 bnwas 紀錄的 `acknowledgedAt_s`/`ackTime_s` 填為重設時刻,因此正確重設的 BNWAS 計入 `acknowledged`、不計入 `unacknowledged`;
只有未經重設就解除(切 off、auto 下解除自動舵)或至結束仍成立的 bnwas 紀錄才算未確認(上例的 bnwas 紀錄即屬後者)。
`bnwas.resets` 只計階段 ≥ 1 的重設(休眠中按重設鍵仍發 `bnwasReset {fromStage: 0}` 事件,但不計次)。教官站由事件流推得的
警報歷史(`alertHistory`)與次數(`bnwasCounts`)依同一規則。

`faultResponses[]` 新增 `alertAckAt_s`、`alertAckDt_s`(該故障對應警報的第一次確認時刻與距注入秒數)。容許帶可引用的新指標(`MetricNames`):
`alerts.meanAckTime_s`、`alerts.maxAckTime_s`、`alerts.unacknowledged`、`alerts.escalations`、`bnwas.stage2Count`、`bnwas.stage3Count`
(Python `scenario.py` 的 `METRIC_NAMES` 尚未加入,資料夾內情境暫勿在 bands 引用)。

## 6. NMEA(`Gateway.Nmea`)

所有句型取指示值(MWV(T) 例外:相對船艏的真風角由相對風與船速在船體座標推得、不經電羅經,故以真航向 `truth.heading` 計算,
電羅經漂移/凍結/失效不影響,狀態維持 A)。無效時(依 IEC 61162-1):

| 句型 | 正常 | 無效 |
|---|---|---|
| HDT(HE) | 指示航向 | 電羅經無效:**停送** |
| THS(HE,IEC 61162-1 ed.5;與 HDT 同批 10 Hz) | 指示航向、模式 A(自主;漂移/凍結等仍「有效」的故障亦為 A) | 電羅經無效:航向欄空白、模式 **V**(不停送,接收端據此判斷) |
| GGA(GP) | 品質 1 | GNSS 無效:品質 0、衛星 00、位置/HDOP 空白 |
| RMC(GP) | 狀態 A、模式 A | 狀態 V、模式 N、位置/SOG/COG 空白(日期保留) |
| VTG(GP) | 模式 A | 數值空白、模式 N |
| VBW(VD) | 對水/對地狀態 A | 計程儀無效:對水欄位空白 + V;GNSS 或電羅經無效:對地欄位空白 + V |
| DPT(SD) | 龍骨下水深 | 測深儀無效:**停送** |
| ALR(II) | — | 每個非 normal 警報 1 Hz 一句:`$IIALR,hhmmss.ss,nnn,A/V(條件),A/V(確認),英文文字*hh` |
| ALF(II,IEC 61162-1 ed.5 / IEC 62923-1 BAM) | — | 每個 `state.alerts[]` 警報 1 Hz 一句(與 ALR 同批):`$IIALF,1,1,序號 0–9,最近一次狀態改變時刻,類別 A/B/C,優先序 E/A/W/C,狀態 V/S/A/O/U/N,SIM,識別碼 nnn(= ALR 編號),實例 1,修訂 1–99,升級 0/1,英文文字*hh` |
| ALC(II,IEC 61162-1 ed.5 週期警報清單) | — | 第 1 秒、之後每 30 s,以及清單或任一修訂改變的那一秒:`$IIALC,句數,句號,序號 00–99,本句項目數,{SIM,識別碼,實例,修訂}…*hh`;每句 ≤ 4 項、無警報時 0 項(接收端據此知道清單為空) |
| VDO(AI) | 自船 AIS:類型 1 位置報告每 10 s(sec ≡ 0 mod 10)、類型 5 靜態資料第 1 秒後每 6 min;MMSI 取情境 `ship.mmsi`,無則 `particulars.mmsi`,皆無則**不送**並記一次 log | GNSS 無效:位置 91°/181°、COG 360.0、SOG 102.3、定位精度 0(ITU-R M.1371「無資料」值);電羅經無效:航向 511;ROT 仍送 |

```
$IIALR,133800.00,001,A,V,GYRO FAILURE*hh
$IIALR,133800.00,010,V,V,BOW THRUSTER FAILURE*hh
$IIALF,1,1,3,133800.00,B,A,V,SIM,001,1,1,0,GYRO FAILURE*hh
$IIALC,01,01,05,2,SIM,001,1,1,SIM,010,1,2*hh
$HETHS,274.1,A*hh        $HETHS,,V*hh(電羅經失效)
!AIVDO,1,1,,A,16<lf`@0ww<tSF0l4Q@>41JD0000,0*hh
```

ALR/ALF 文字取警報目錄的 ASCII `NmeaText`(中文不進 NMEA)。ALF 的狀態字元:V 成立未確認、S 已靜音、A 已確認、O 責任已轉移(`transferredTo`)、
U 已解除未確認、N 正常;「最近一次狀態改變時刻」首次出現用 `raisedAt_s`、確認用 `acknowledgedAt_s`(核心精確值),靜音/解除用閘道偵測到的整秒;
修訂計數每次狀態改變 +1(99 後回 1);升級計數 = `escalated`;製造商代碼 SIM(非 IEC 62923-2 標準識別碼);`loadScenario` 後警報追蹤與序號重設。
ALC 只列現行(非 normal)的警報,每句最多 4 項:目錄 17 個警報(第三十八輪起;第三十三輪 16 個、原本 14 個)全部同時成立時是 5 句(前 4 句各 4 項、
最後一句 `$IIALC,05,05,..,1,SIM,017,…*hh` 1 項),每句 ≤ 82 字(`NmeaTests`)。實測(E05 注入兩個新故障,`--nmea-file`):
`$IIALR,…,015,A,V,ENGINE ROOM FIRE ALARM`、`$IIALF,1,1,0,…,B,A,V,SIM,015,1,1,0,ENGINE ROOM FIRE ALARM`、`$IIALF,…,B,W,V,SIM,016,…,CARGO HEATING FAILURE`、
`$IIALC,01,01,01,2,SIM,015,1,1,SIM,016,1,1`;確認火警後 ALF 狀態 A、修訂 2,清除後 015 不再送出、ALC 只剩 016。
序號 00–99 每次清單 +1。THS 的 E/M/S 模式本版不用(模擬器對外扮演真實電羅經)。
自船 VDO 的船名/呼號/IMO 取 particulars,船型 80(油輪;FSB1/FSB2 為瀝青船),天線視為船舯、吃水取 `state.draft` 最大者;OpenCPN 須把該 MMSI 標為 Own ship
(`config/opencpn/README.md`)。ROT(TI)不受電羅經故障影響。

**自船 AIS 失效**(只記錄故障 `aisFailure`;第三十四輪):核心不改狀態,閘道依 `state.faults`(`e.BuildState()`,與其他句型同一份狀態)與
`NmeaGateway.AisFailureFaults`(預設 `["aisFailure"]`,空集合 = 關閉)在故障期間**停送他船 `!AIVDM` 與自船 `!AIVDO`**,其他句子(TTM、HDT/THS、
GGA/RMC/VTG、VBW、DPT、ALR/ALF/ALC…)與沒有故障時逐句相同(`NmeaAisFailureTests`)。外接的 OpenCPN 上 AIS 目標依其自身的逾時設定消失
(OpenCPN 的 AIS 目標逾時與「遺失」判定由 OpenCPN 決定,沒有實機測試);雷達的 TTM 照送,所以 ARPA 目標仍在。清除後依原排程恢復:位置報告
在下一個 10 s 排程點,**類型 5 靜態資料要到下一個 6 分鐘排程點才再送**(OpenCPN 已有該 MMSI 的靜態資料時不影響;在故障期間才第一次接上的
OpenCPN 會有一段時間只顯示 MMSI 沒有船名)。

## 7. E08 情境(`data/scenarios/E08_gyro_failure.yaml`)

夜間彰化外海沿岸北上(FSB1 滿載 11 kn、自動舵 029°、BNWAS on 休眠 540 s、偏航警報 10°、淺水警報 5 m;航向監視關閉以符合「漂移無警報」)。

| 時間 | 項目 | 內容 |
|---|---|---|
| T+1 s | autopilotOn | 自動舵 029° |
| T+20 s | masterOrders | 船長交班語音 |
| T+60 s(`emergency.gyroFailure.driftAt_s`) | gyroDrift | `injectFault {name: gyroDrift, args: {rate_degPerMin: −1}}`(參數 `driftRate_degPerMin`;指示值偏左 → 真航向偏右往岸側),階段 degraded |
| 必要事件 driftDetected 逾時 | lookoutCue | 瞭望員提示燈塔方位異常 |
| 漂移 + 420 s(`failAfter_s`) | gyroFail | `gyroFailure`:alarm、HDT 停送、自動舵脫開;階段 emergency |
| 教官手動 | gyroRestored | 清除兩故障、階段 normal |
| T+1800 s | end | endExercise |

必要事件:`driftDetected`(漂移後 300 s 內 autopilotOff/steeringModeChange/rudderOrder 或 `acknowledge {kind: gyroCheck}`)、
`alarmAck`(失效後 30 s 內 `alertAcknowledged`,限定 `itemId: gyroFailure` —— 確認的必須是電羅經失效警報本身)、`manualSteering`(60 s 內舵令或操舵模式)、`callMaster`(180 s 內 `acknowledge callMaster`)。
參數來源 `ASSUMED-E08`(假設值,待公司程序);`bnwas.dormant_s` 暫寫 540(= `bridge.bnwas.dormantPeriod_s`;Python 參考實作尚未保留 `bnwas` 區段,引用會使跨語言檢查失敗)。

無人操作 600 s(`dotnet run --project src/SimCore.Host -c Release -- --scenario E08_gyro_failure --record build/records/e08.jsonl --duration 600 --timescale 10 --no-ws --no-udp --no-nmea`)
共 31 個事件,序列固定於 `GyroFailureScenarioTests.HandsOffEvents`:電羅經失效 480.02 s 警報、BNWAS 第 1 階段 540.02 s、第 2 階段 555.02 s;
600 s 時真航向 37.2°、指示航向保持 28.3°(誤差 −8.9°);`--replay` 狀態雜湊、事件序列、summary 一致。

## 8. 情境 YAML 新區段(全部選填;`scenario.schema.json`)

```yaml
sensors:
  magneticCompassError_deg: 1.0
alerts:
  escalate_s: 300
  silence_s: 30
  offHeading_deg: 10        # 未設 = 關閉
  offHeadingDelay_s: 10
  headingMonitor_deg: 5     # 未設 = 關閉
  shallowWater_m: 5.0       # 未設 = 關閉
bnwas:
  mode: "on"                # off | auto | on(YAML 的 on/off 請加引號)
  dormant_s: 540            # 180–720
  stage2_s: 15
  stage3_s: 90
```

結構檢查(`Scenario.StructuralIssues`):秒數必須為正、門檻必須為正、`dormant_s` 在 180–720。數值欄位可寫 `"${params:…}"`(`mode` 不可),
但 Python 參考實作目前不保留這三個區段,資料夾內情境請先寫數值。`acknowledge` 新增 kind `gyroCheck`(羅經交叉核對發現異常)。

## 9. 偏離與限制

1. responsibility transferred 與 Category A 站別已實作(第 3.6 節);所有警報的原始負責站皆為 bridge(目錄無每警報的相關工作站欄位),翼站只能經轉移取得責任。Category C 未使用。
2. BNWAS 第 3 階段仍為 alarm 優先序(以 `bnwasStage {stage: 3}` 區分),不使用 emergencyAlarm。emergencyAlarm 保留給召集全船的火警 / 全船警報訊號
   (general alarm,人命危急;本版沒有這一筆)。機艙火警偵測系統的煙感警報(`fireAlarmEngineRoom`,第 3.1 節)是 alarm,不是 emergencyAlarm:
   前者是偵測到火警的設備警報,後者是船長決定召集全船後發出的訊號(E19 在 fireConfirmed 之後仍以情境訊息表示)。
3. `state.route`(XTD)以真值計算;`gpsJump/gpsOffset` 時 ECDIS 的指示 XTD 由儀器端以 `pos` 自算。
4. ROT 與 `u/v/r` 為真值;`gpsJump` 不產生 COG/SOG 尖峰。
5. 偏航/航向監視/淺水警報預設關閉,以維持舊情境(E01/E05/E07/E09)的事件序列;故障類警報一律啟用,故 E07/E09 的事件序列多了 `alertRaised/alertRectified`
   (E09 固定序列的 `BlackoutScenarioTests` 已更新為含警報;E07 黃金檔 `Golden/assessment-E07-600s.json` 更新:新增 `alerts` 區塊,以及因參數集附加 E08 參數而改變的 `parameterSet.sha256`)。
6. E09 情境檔註解仍寫 gyroFailure「只記錄」;實際已 modelled(E09 不在本任務檔案範圍,待更新註解)。
7. Python 參考實作(`src/Tools.Calibration`)尚未實作感測器層/警報/BNWAS(不輸出 truth/sensors/alerts/bnwas,新指令應回 ok=false),
   `METRIC_NAMES`、情境 `sensors/alerts/bnwas` 區段待補;網頁儀器/教官站待讀取 `state.truth/sensors/alerts/bnwas` 與送新指令。
8. HDG(磁羅經)、XDR 句型未輸出;ALF/ALC/THS/VDO 已於第二十四輪加入(第 6 節),ALF 的靜音/解除改變時刻只有整秒精度、實例恆為 1。
9. (已處理;第三十二輪更正這一條的舊說法)E08 必要事件 `alarmAck` 的 `expect` 已是 `{ event: { kind: alertAcknowledged, itemId: gyroFailure } }`
   (第七輪起;結構檢查對警報事件的 itemId 視為警報 id,第 3.4 節):變化題(`alerts.headingMonitor_deg: 5`)下只確認 headingMonitor 不會判 met。
   這裡原本寫「未限定 itemId、待該檔更新」,是情境檔改了之後沒有跟著更新的說法。
10. 起動空氣低壓(`startAirLow`,第三十八輪)以剩餘次數判定,沒有空氣瓶壓力(bar)模型;門檻 ceil(上限 / 3)、No.2 上限 19、補滿 3600 s 都是假設值;全船失電時空壓機照樣補氣;實船駕駛台(主機遙控台)有起動空氣壓力表,本模擬器的學員駕駛台沒有,也沒有剩餘次數的數值(學員只靠這個警報與主機方塊的「故障」),教官站在感測器真值面板與簡化模式執行中下方說明的第二行顯示「起動空氣:剩 N / 上限 次」。Python 參考實作不輸出警報,也不模擬消耗(第 7 項)。
