# 簡化 ECDIS 頁設計(ecdis.html;ECDIS-lite)

對應規劃書第 7.2 節儀器列「ECDIS」(需求 R1)、第 5.2 節 Instruments、第 8.3 節航程計畫監控指標;需求追溯表 R1 的 ECDIS 缺項
(第一階段 OpenCPN 整合未做整合測試、自建 S-52 未做、ENC 管理無)。本頁是**自建、簡化、顯示用**的 ECDIS:提供學員在駕駛台以海圖監控航線、
水深、AIS 目標與警報的「可信度」(D5),**不是**型式認可的 ECDIS,**不讀 S-57/S-63 ENC**,底圖為 `data/areas/*.json` 的示意幾何。

| 項目 | 位置 |
|---|---|
| 頁面 | `src/Instruments.Web/ecdis.html`、`src/ecdis-main.ts`(Vite 多頁進入點,與 index/instructor/radar/report 同一套設定與主題) |
| 元件 | `src/components/ecdis/`:`ecdis-app.ts`(`<brm-ecdis-app>` 版面與連線)、`chart-canvas.ts`(`<ecdis-chart>` 海圖畫布)、`toolbar.ts`、`route-panel.ts`、`target-panel.ts`、`alarm-panel.ts`、`ecdis-shared.ts`(基底、樣式、配色) |
| 程式庫 | `src/lib/ecdis/`:`projection.ts`(投影/EBL/VRM)、`safety-depth.ts`(水深模型與安全等深線)、`route-monitor.ts`(航線監控)、`alarms.ts`(本地警報)、`chart-data.ts`(底圖組裝)、`ecdis-store.ts`(狀態容器與警報評估)、`fault-effects.ts`(只記錄故障的本頁表現,第 6.1 節) |
| 測試 | `tests/ecdis-projection`、`ecdis-safety-depth`、`ecdis-route-monitor`、`ecdis-alarms`、`ecdis-store`、`ecdis-faults`、`ecdis-components`、`xtd-corridor`(走廊半寬與航跡偏差警報,第三十五輪)(vitest;後者 happy-dom);端對端 `tests/e2e/specs/06-ecdis.spec.ts` |
| 外殼/啟動 | `SimosaBRM.Shell --page ecdis`(`src/Shell.Core/ShellOptions.cs`、`ShellOptionsTests`);`config/ship-laptop.json`、`config/instructor-laptop.json` 的 `web.openPages` 含 `ecdis.html` |

## 1. 範圍與分工

- **資料來源**:與儀器頁、教官站相同的核心 WebSocket 狀態(`ws://<主機>:8765`,`?ws=` 覆寫;`?demo=1` 為示範模式)。頁面**唯讀**:不送任何
  `command.schema.json` 指令(含 `acknowledge`/`alertAcknowledge`),因此不影響核心狀態、評估與狀態雜湊(確定性驗收不受影響)。
- **與 OpenCPN 的分工**(規劃書第 7.2 節「第一階段 OpenCPN」):OpenCPN 仍是「真 ENC 海圖 + NMEA 輸入」的路線,需要 Windows 實機、ENC 授權與
  `src/Gateway.Nmea` 的句子;本頁是離線、零安裝、與其他儀器頁同一套建置與主題的替代/補充顯示,可在 OpenCPN 整合測試完成前供訓練使用,
  並提供 OpenCPN 不方便做的情境耦合(情境航線/區域/禁區、公司 UKC 政策推得的安全等深線、與核心一致的 CPA 警報:即時模式的危險目標取自核心 cpaAlarm/cpaClear 事件)。兩者可並存。
- **情境耦合**:依 `state.scenario.id` 在建置時匯入的情境清單(`lib/scenario.ts loadScenarioList`,與教官站同一來源)找到情境,取 `origin`、
  `route`、`zones`、`assessment.minCpa_nm`、`assessment.ukc.min`、`environment.waterDepth`。情境不明(無 `scenario` 或清單找不到)時由狀態的
  `pos.lat/lon` 與 `pos.x/y` 反推核心原點(`projection.inferOrigin`),示意幾何仍可疊到正確位置,但無航線監控(頂列顯示「原點推估」)。

## 2. 海圖顯示(簡化 S-52 規則)

| 項目 | 作法 |
|---|---|
| 投影 | 本地 ENU 平面(與教官站航跡圖、`lib/timeline.latLonToEnu` 同一近似:111 320 m/度),畫面中心 + 量程 + 旋轉;座標轉換沿用雷達頁 `radar/geometry` 的 `enuToScreen`/`screenToPolar`(`projection.toPpiView`) |
| 定向 | 北上(N UP)/ 航向上(C UP:選擇時擷取的參考航向,「重設」改用目前航向);**電羅經無效時退回北上**(海圖以地理為基準,與雷達頁「只能艏向上」相反) |
| 量程 | 0.25 / 0.5 / 0.75 / 1.5 / 3 / 6 / 12 / 24 nm(畫面中心到上緣);滾輪或 +/− |
| 平移 | 拖曳(自動關閉跟隨),「置中」恢復跟隨自船 |
| 自船 | 放大到 LPP > 24 px 且航向有效時畫真比例外形(`lib/ship-geometry`),否則雙圓符號;航向線(電羅經有效時);COG/SOG 向量(預設 6 分鐘,虛線,每分鐘一點);GNSS 無效時符號虛線、旁標 **DR** |
| 航跡 | `lib/track-history`,間隔 關/10/30/60/180 s,最多 2000 點;DR 時不累積 |
| AIS 目標 | `state.targets[]` 中 `aisOn` 者:等腰三角形依航向、COG/SOG 向量、名稱與「CPA x / TCPA y'」標籤;位置/航向/COG/SOG 優先取 `ais` 報告值(含注入誤差),無則真值;危險(CPA < 門檻且 0 ≤ TCPA < 12 分)紅色加粗;點選顯示資料(MMSI、呼號、船型、尺寸、吃水、航行狀態、目的地、BCR/BCT) |
| 距離圈 | 量程的 1/4 間距 |
| EBL/VRM | 兩組,以自船為原點、真方位;工具模式點海圖同時設定該組 EBL 方位與 VRM 距離;亦可輸入數值 |
| 游標 | 經緯度(有原點時)、自船到游標的真方位與距離、游標處有效水深 |
| 水深著色 | 四階(S-52 概念):淺於**吃水**(very shallow)、淺於**安全等深線**(shallow)、淺於**深水等深線**(medium)、其餘(deep);水深區邊界跨越安全深度者以粗線標示(= 安全等深線) |
| 示意幾何 | `data/areas` 的陸地(米色填色)、防波堤、淺灘(有 `depth_m` 時併入水深區)、錨地(點線)、速限區(虛線)、岸壁(粗線);名稱標籤 |
| 情境區域 | `noGo` 紅色實線 + 淡紅填色;`speedLimit` 洋紅點劃線(附速限);`ukcPolicy` 藍虛線;`reporting` 點線 |
| 航線 | 航段虛線、目前航段實線加粗、走廊(各航段 `xtdLimit_m`;參數引用以建置時匯入的參數集解析,第 4 節)淡紅底;航點圓圈、下一航點加粗、抵達半徑虛圓 |
| 其他 | 北箭頭(隨旋轉)、比例尺、「簡化 ECDIS — 示意幾何,非 ENC,不可用於航行」常駐提示 |

配色依日/黃昏/夜主題(`ecdis-shared.ts ECDIS_PALETTE`),紅色只用於危險目標、禁區與警報;非 S-52 色票。

## 3. 水深模型與安全等深線(`lib/ecdis/safety-depth.ts`)

- **圖載水深**:基底水深(情境 `environment.waterDepth`;無情境時 `state.waterDepth − tideHeight_m`;皆無時 20 m 並標「基底未知」)+ 水深區
  (情境 `zones[].waterDepth_m`、區域檔 `shoals[].depth_m`、`channel.depth_m`);**多區重疊取最淺**(與核心 `ZoneDepth` 相同)。
- **有效水深** = 圖載水深 + `state.tideHeight_m`(情境有潮汐時;潮高顯示於工具列與頂列)。
- **安全等深線** = 自船**最大吃水**(`ship-config.maxDraft`,與核心 UKC/擱淺判定同一值)+ **UKC 下限**:情境 `assessment.ukc.min` 的 `metres` 與
  `fractionOfDraft × 吃水` 中可解析者取較大;UKC 的參數引用 `${params:…}` 在網頁端仍不解析(網頁只解析航線走廊半寬,第 4、9 節),此時與未給時皆用**公司 UKC 政策最小值 1.0 m**
  (`data/parameters/company-procedures.yaml navigation.ukc.minimum_m` 的預設;工具列標示來源「情境/公司」)。淺水等深線 = 吃水,深水等深線 = 2 × 安全深度。
- **前方掃描**:沿 COG 以 SOG 前進向量長度(預設 6 分鐘;上限 24 nm)每 25 m 取有效水深,第一個 < 安全深度的點即「安全等深線接近」警報,
  海圖以紅叉標出;SOG < 0.1 kn 時只檢查自船位置。

## 4. 航線監控(`lib/ecdis/route-monitor.ts`)

以情境 route 的 ENU 航點(`lib/plot-overlay.overlayRoute`,航點 `xtdLimit_m` 為到達該航點的航段走廊半寬)計算:目前航段、XTD(右正左負)、
走廊超限、到下一航點 DTG、以 SOG 的 TTG(SOG < 0.1 kn 為 `--:--`)、預定航向(航段航向)、到航點方位、下一航段航向與轉向量、轉向點倒數(= TTG)、
剩餘總程。**抵達切換**:進入航點抵達半徑(`arrivalRadius_m`,預設 185 m)或越過航點處與航段垂直的線;可連跳多個已過航點;抵達終點標「已抵達終點」
(caution 警報)。航線面板可手動切換航段。

本模組是頁面本地計算;核心 `state.route`(`legIndex`、`xtd_m`、`distanceToWaypoint_nm`)仍是評估依據,兩者的切換規則可能略有不同(核心以
`routeLeg` 觸發條件/`passedWaypoint` 定義),本頁不以本地結果送任何指令。

**走廊半寬(第三十五輪)**:情境的 `route.xtdLimit_m` 與各航點 `xtdLimit_m` 幾乎都寫成公司參數引用 `${params:navigation.xtd.*}`。
網頁在建置時以 `import.meta.glob` 匯入 `data/parameters/*.yaml`(`lib/parameter-set.ts`;與情境、示意幾何同樣離線可用),
`overlayRoute` 依情境 `assessment.parameterSet`(沒寫時 `data/parameters/company-procedures.yaml`,與核心 `ScenarioLoader` 相同的找檔順序)
把引用換成數值;航點自己的值優先於航線預設(與核心 `RouteTracker.XtdLimit` 相同)。查不到(鍵不存在、值不是數值、參數集找不到)時該航段「走廊未知」,不丟錯。
**警報門檻**:頁面目前航段與核心 `state.route.legIndex` 相同、且核心有回報 `state.route.xtdLimit_m` 時用核心的值(核心是評估依據;船上只換了參數檔而沒有重建網頁時,
警報門檻仍跟核心),否則用海圖上該航段的值(兩邊航段切換的那幾筆不同步時,用頁面自己航段的值)。
**核心剛換航段的 1 s 不用核心的值**(審查後修正 R35-REV-1):核心的航線評估每 1 s 模擬時間才更新(`SimulationEngine` 在 `Tick % _stepsPerSecond == 0` 才呼叫),
而 `RouteTracker.Update` 先以舊航段算好 `xtdLimit_m` / `xtd_m`、最後才把 `legIndex` 加 1,所以核心換航段後的 1 s 內 `state.route` 是「新航段的 `legIndex` 配上一航段的 `xtdLimit_m`」。
頁面記下看到核心 `legIndex` 改變的那一筆的 `state.t`,之後 `CORE_ROUTE_UPDATE_PERIOD_S`(1 s)內改用海圖上該航段的值(頁面開啟、倒帶 / 重設、換情境後的第一筆不算改變)。
看到改變的時間不早於核心實際換段的時間,所以等滿 1 s 時核心一定已更新,最多多用海圖的值一兩筆。以前寬 → 窄的航段交界(E06 漲 / 退潮與 E06b 的 WP1:300 → 50 m;
E20 兩檔的航段 2 → 3(0 起算):450 → 150 m),船在交界處偏出約 190 m 以上、頁面比核心先換段時,警報會「成立 → 解除 → 1 s 後再成立」(已確認的被刪掉、以未確認再響),
兩個門檻都超過時文字在「超過走廊 300 m / 50 m」之間跳(真實核心 + Chromium 重現,E06 漲潮的複本起點改在 WP1 前、偏右 250 / 400 m);修正後同樣的條件警報一直成立、count 1、文字只有 50 m。
**核心已在 2026.12.37 修正(第三十七輪 S4)**:`RouteTracker.Update` 在換段的那一次就把 `state.route` 的 `xtd_m`、`xtdLimit_m`、到航點距離與方位、航段航向、速限改成新航段的值
(評估取樣照舊算在舊航段;`scenario-engine.md` 第 4.2 節)。實測(E06 退潮、真實核心的即時狀態幀):換段那一幀(tick 17650)修正前是 `legIndex 1` 配 `xtdLimit_m 300`、
到 WP1 的距離 0.112 nm,要到 tick 17700 才變成 50 m;修正後 tick 17650 就是 50 m、到 WP2 1.609 nm、速限 10 kn。頁面的 1 s 窗**保留**:對新核心無害(最多多用海圖的值幾筆,
兩者在換段後本來就相同),而 2026.12.36 以前的核心與它們錄的紀錄(重播檢視)仍需要。
在船上只換了參數檔(核心值與網頁內建不同)時,換段後這 1 s 用的是網頁內建值。**海圖的走廊**一律畫建置時匯入的值。
重建網頁之前若核心改用別的參數集版次,教官站頁首的「參數集不一致」徽章會提示(滑鼠移上去:「網頁內建的參數集版次 X 與核心 Y 不同;航跡圖與 ECDIS 的走廊依網頁內建值」)。
同一個解析也用在教官站航跡圖、情境編輯器內嵌圖與重播檢視(重播的優先序:紀錄檔頭 `header.parameterSet.resolved[]` 同一欄位路徑的值 > 檔頭情境本身的數值 > 建置時匯入的參數集;
核心錄的紀錄兩者相同,只有手改過的紀錄會不同,這時照定案設計用 `resolved[]`)。

## 5. 警報(`lib/ecdis/alarms.ts`,頁面本地)

| 種類 | 優先序 | 條件 |
|---|---|---|
| 安全等深線 `safetyContour` | alarm | 前方掃描命中(第 3 節) |
| 航跡偏差 `xtd` | warning | \|XTD\| > 走廊半寬(同一航段時用核心 `state.route.xtdLimit_m`,否則海圖該航段的值;走廊未知時不判;第 4 節)。文字「航跡偏差 N m(左/右)超過走廊 M m」 |
| CPA/TCPA `cpa:<id>` | alarm | **即時模式**:目標處於核心 `cpaAlarm` 狀態(與操船台/教官站同源;核心排除跟隨自船的引水船/拖船,`cpaClear` 解除、重設/倒帶清空)。**示範模式/無事件來源**:本頁門檻 CPA < 門檻且 0 ≤ TCPA < 12 分(門檻 = 情境 `assessment.minCpa_nm` 可解析時,否則 0.5 nm;TCPA < 12 分為本頁額外條件);CPA/TCPA 數值顯示兩種模式皆用本頁計算 |
| 區域進入 `zone:<id>` | alarm | 自船位置在 `noGo` 區域內 |
| GNSS `gnss` | warning | `sensors.positionValid = false`(位置凍結於最後有效值,符號標 DR) |
| 電羅經 `gyro` | warning | `sensors.headingValid = false`(航向線隱藏、航向上不可用) |
| 計程儀 `log` | caution | `sensors.stwValid = false` |
| 航線終點 `routeEnd` | caution | 抵達終點 |
| AIS `ais` | warning | 自船 AIS 失效(`state.faults` 含 `aisFailure`):「AIS 無資料」(第 6.1 節);警報氾濫的「AIS 目標遺失」假警報也用這個種類 |

警報氾濫(`ecdisAlarmFlood`)期間,清單另混入 12 筆假警報條件(id 前綴 `f:`,種類/優先序/文字格式與上表同類真實警報一致;第 6.1 節),
與真實條件走同一個狀態機、同一個聲響。

狀態機(MSC.302 概念的簡化):新條件 → **未確認**(alarm/warning 有聲響,caution 無);確認後條件仍成立 → 留在清單、無聲;條件消失且已確認 → 移除;
條件消失但未確認 → 保留為「已解除,待確認」直到確認;已確認者消失後再成立視為新警報。聲響沿用操船台 `lib/alert-sound.AlertSounder`
(同一嗶聲型式;「警報聲響」可關,存 `localStorage` 鍵 `simosa-brm.ecdis.alarmSound`;瀏覽器需先有一次點擊/按鍵)。

**與核心警報的關係**:核心 BAM(`state.alerts[]`,`src/SimCore/Alerts/`)與情境引擎的 `cpaAlarm`/`shallowWater`/`xtd` 評估是訓練評估的依據;
本頁警報只是 ECDIS 顯示層對相同狀態的獨立判斷(門檻可能不同,例如安全等深線前方 6 分鐘、公司 UKC 預設),**本頁的確認不送 `acknowledge`/
`alertAcknowledge`**,不會被評估為學員的確認動作;學員的確認仍須在操船台警報面板(或教官站)進行。這樣可避免 ECDIS 頁的本地門檻影響評估與雜湊。

## 6. 感測器故障顯示

| 故障 | 狀態欄位 | 本頁表現 |
|---|---|---|
| GNSS 失效(`gnssFailure`/`gnssDrift` 等) | `sensors.positionValid = false`;核心把頂層 `pos/cog/sog` 凍結在最後有效值 | 頂列紅色閃爍「DR 位置凍結(GNSS 無效)」、自船符號虛線加 **DR**、COG/SOG/位置淡化、航跡停止累積、GNSS 警報;AIS 目標仍以報告位置畫出 |
| 電羅經失效 | `sensors.headingValid = false` | 頂列「航向無效(北上)」、HDG 顯示 ---、航向線隱藏、C UP 停用並退回北上、電羅經警報;目標符號仍以 AIS 航向 |
| 計程儀失效 | `sensors.stwValid = false` | STW 淡化、caution |
| 測深儀失效 | `sensors.depthValid = false` | 工具列「龍骨下(測深)」以警示色標示;安全等深線以圖載水深計算,不受影響 |
| 核心凍結/擱淺 | `flags.frozen` / `flags.aground` | 頂列 chip |

與雷達頁一致:指示值(`heading/pos/cog/sog`)驅動顯示,真值(`state.truth`)不使用。

### 6.1 只記錄故障(`ecdisAlarmFlood`、`ecdisFreeze`、`aisFailure`;第三十四輪)

核心對這三種故障只把名稱放進 `state.faults[]`(`src/Contracts/fault-catalogue.json` `modelled: false`;不改狀態、不改雜湊),本頁**依
`state.faults` 反應**(與雷達服務 `RadarConfig.FailureFaults` 的先例相同;`lib/ecdis/fault-effects.ts`、`ecdis-store.ts`)。
畫面上**不出現故障 id、也不標示「氾濫」「假」「凍結」**(學員要自己判斷;第三十三輪起學員端不顯示故障名稱;e2e 06 斷言 ECDIS 頁的文字、`title`、
`aria-label` 沒有這三個 id 與「故障」字樣)。本頁沒有任何依角色 / 職位改變行為的參數:**教官筆電上的 ECDIS 鏡像(同一頁)與學員的行為相同**
(氾濫時也會響、凍結時也凍結);真值看教官站(教官站各處、駕駛台與教官站的航跡圖不受這三種故障影響)。

| 故障 | 本頁表現 |
|---|---|
| 警報氾濫 `ecdisAlarmFlood` | 一次氾濫是一段 **180 秒的「發作」**:12 筆固定的假警報條件(安全等深線 ×3 alarm、航跡偏差 ×3 warning、區域進入 ×3 alarm、AIS 目標遺失 ×3 warning;交錯排列)混進本地警報清單。發作內 te = 距起點秒數:第 i 筆(i = 0…11)在 **te = 5·i** 第一次成立,之後**成立 12 s、消失 8 s** 週期重複(相位依 i 錯開,發作期間每 5 s 內至少一次新的或再成立);**te ≥ 180** 全部解除(未確認者留在清單「已解除,待確認」)。完全是 te 的決定性函數(`floodConditions`;不用亂數、牆上時間)。起點:頁面收到這個故障的 `faultInjected` 事件時用事件的 `t`(**故障已成立時再注入一次,`alreadyActive`,重新開始一段發作**);頁面在故障成立之後才開啟 / 重新整理(沒有收到事件)時用第一次看到這個故障的 `state.t`。清除故障 → 假條件立刻全部解除。假「航跡偏差」的文字寫目前航段真的走廊半寬(第三十五輪起;例如 E15「超過走廊 450 m」,與真的航跡偏差警報同格式),沒有航線或走廊未知時寫 100 m。重設 / 倒帶(`state.t` 變小)照既有規則清空清單,**發作起點不重來**:頁面記下收到的注入事件時間(與沒有事件時第一次看到故障的時間)、以及看到故障不在的時間,起點取不晚於倒帶後 `state.t` 的最後一筆(倒帶時捨去晚於倒帶後時間的紀錄,時間表到時核心會再送注入事件)—— 所以倒帶到發作結束之後不會再發作、倒回發作中途接著原本的節奏(清單已清空,仍成立的假警報以新的未確認出現)、倒回第二次注入之前也不會被當成新發作(審查 R34-REV-1);倒回到頁面第一次看到故障之前(頁面沒收到注入事件)才會從倒帶後第一次看到的時間新開一段。換情境 / 換船時這些紀錄清空。畫面凍結期間不評估警報,所以不產生新的 |
| 畫面凍結 `ecdisFreeze` | 故障成立期間**停止套用新的狀態**:海圖上的自船與目標、所有讀數、頂列的時間、航跡、警報條件的評估都停在凍結前最後一筆(第一筆含這個故障的狀態不套用;頁面開啟 / 重新整理時故障已成立 → 套用第一筆後停住,即凍在開啟當下;不做 sessionStorage 之類的保存)。**沒有任何警報、標示或變色**,連線狀態照常「已連線」,也不顯示「資料逾時」(逾時改依收到的狀態幀計數判斷;凍結期間狀態幀照常到達、但不重繪)。本地操作(平移、量程、EBL/VRM、目標選取)與已在清單上的警報的確認照常可用(確認時刻記凍結的時間)。清除故障 → 從當下的狀態恢復(航跡在凍結期間沒有點,恢復時直接接上)。凍結期間 `state.t` 變小(重設 / 倒帶)或情境 / 船改變 → 套用該筆(照既有清除邏輯)後若故障仍在再停住;重載情境時核心清掉故障,直接恢復 |
| 自船 AIS 失效 `aisFailure` | 故障期間**不顯示任何 AIS 目標**(`ecdisTargets` 直接回傳空,**不退回真值位置**;目標表「無 AIS 目標」);頂列照感測器失效的樣式加「**AIS 無資料**」chip;本地警報加一筆 `ais`(warning,「AIS 無資料:未收到 AIS 報告,AIS 目標不顯示」),清除後依既有規則解除。CPA 警報在故障期間照「沒有目標」處理(既有的轉為已解除待確認;即時模式的核心 `cpaAlarm` 集合不影響,因為沒有目標可標危險),不留永遠不解除的項目 |

雷達服務與 NMEA 閘道對 `aisFailure` 的處理見 `docs/design/radar-arpa.md` 第 3.1 節與 `docs/design/sensors-alerts.md` 第 6 節。

## 7. 啟動與部署

- 建置:`pnpm build`(`vite.config.ts` 進入點 `ecdis`)→ `build/web/instruments/ecdis.html`;發行版 `app/web/ecdis.html`。
- 啟動腳本:`config/ship-laptop.json web.openPages` 含 `ecdis.html`(`shellMonitors` 第 4 項),`config/instructor-laptop.json` 含
  `ecdis.html?ws=ws://{ship}:{stateWs}`(教官筆電鏡像;與學員的 ECDIS 是同一頁、行為相同,只記錄故障時也會氾濫 / 凍結,見第 6.1 節);WebView2 外殼 `--page ecdis [--ws …]`(`?ws=` 為唯一參數;使用者資料夾 `build/webview2/ecdis`)。
- 網址參數:`?ws=`、`?demo=1`、`?theme=day|dusk|night`、`?ship=FSB1|FSB2`(示範船)、`?range=<nm>`。快捷鍵:+/− 量程、N 北上、C 航向上、Home 置中、Esc 平移工具、A 全部確認。
- 離線:無任何網路資源;示意幾何與情境在建置時匯入(`import.meta.glob`)。

## 8. ENC 匯入後的計畫

1. **底圖替換**:`chart-data.ts` 的 `sketch`/`depth` 改由 ENC 轉出的向量圖層(岸線 COALNE/LNDARE、水深區 DEPARE/DRGARE、航道 FAIRWY、禁區 RESARE、
   浮標/燈標)產生;S-57 → 本地 ENU 的轉檔工具放 `src/Tools.Calibration`(Python,離線批次),輸出 `data/charts/<cell>.json`(含 `chartDatum`、
   `compilationScale`、`issueDate`);`data/charts/` 目前為空,ENC 需正式授權(規劃書附錄 C)。
2. **S-52 顯示庫**:以 ENC 的 DEPARE `DRVAL1/DRVAL2` 取代目前的多邊形最淺值;安全等深線由實際等深線選擇(≥ 安全深度的最近等深線)而非著色邊界;
   加入燈標/浮標符號(簡化 S-52 點符號)與 SCAMIN 依量程取捨。
3. **ENC 管理**:圖檔清單、版次、更新(以簽章更新包 kind=data 派送,`docs/design/packaging-sync.md`)、載入的圖格顯示。
4. **航線**:ENC 到位後可加航線規劃(航點編輯)並匯出為情境 `route`;目前只監控情境航線。
5. **OpenCPN**:整合測試仍列於需求追溯表「需實機」,本頁不取代。

## 9. 限制(需明示於訓練說明)

- 非型式認可(IEC 61174/IHO S-52/S-57/S-63/S-64 皆非目標);底圖為示意幾何(誤差可達數百公尺),**不可用於航行**;畫面常駐提示。
- 平面近似投影(公尺級差異)、情境原點不明時由狀態反推。
- 水深只有多邊形常數值(無等深線插值),潮高為單一值(情境潮汐模型),無 squat 修正(測深儀的龍骨下水深另顯示)。
- 航線監控與核心 `state.route` 的切換規則可能略異;本地警報與核心 BAM 獨立、不送確認。
- 參數引用 `${params:…}`:**只解析航線走廊半寬**(第三十五輪,第 4 節;以前不解析,附航線的情境 ECDIS 頁不發真的 `xtd` 警報、不畫走廊,
  第三十四輪審查 R34-REV-2 查出)。現在 E15 / E20 的警報氾濫裡會有可以被淹沒的真偏航警報,氾濫的假「航跡偏差」文字也寫真的半寬(E15 為 450 m;沒有半寬時才用 100 m)。
  其他參數引用仍不解析:安全等深線的 UKC 與 CPA 門檻退回公司預設 1.0 m / 0.5 nm。與情境實際引用的值不同的有(建置時匯入的 2026.10.1 版次):
  UKC(情境 `assessment.ukc.min` 解析後,核心取 `metres` 與 `fractionOfDraft × 吃水` 的較大者、沒有 1.0 m 下限;核心在有 `ukcMin` 的區域內另用區域的值,本頁不看區域)—
  E01 1.08 m、E08 1.14 m(`navigation.ukc.openSea_fraction` × 吃水)、E18 / E18b 0.72 m、E21 0.57 m(`navigation.ukc.channel_fraction` × 吃水;本頁的 1.0 m 比核心嚴);
  CPA — E03 1.0 nm(`navigation.cpa.restrictedVisibility_nm`)、E06 ×3、E07、E09、E20 ×2 0.05 nm(`navigation.cpa.channel_nm`)。
  即時模式的 CPA 警報跟核心 `cpaAlarm`(核心用解析後的值),上述 CPA 退回值影響示範模式的本頁門檻,以及 CPA 警報文字裡寫的「門檻 … nm」。
- 走廊半寬是**建置時**匯入的參數集:改了 `data/parameters/*.yaml` 要重建網頁(`pnpm build`)才會更新海圖的走廊;沒重建時警報門檻仍跟核心(同一航段時;核心剛換航段的 1 s 除外,第 4 節),
  教官站頁首出現「參數集不一致」。核心以 `--parameters` 指定別的參數集檔時網頁看不到該檔(只看得到版次不同)。
- 目標只畫 AIS(無雷達目標疊圖;雷達 ARPA 見雷達頁);無航線規劃、無 ENC 管理、無 NMEA 輸出。
- 效能:Canvas 2D 每筆狀態重繪(25 Hz 上限 rAF 合併),示意幾何量小;ENC 到位後需加視野裁切與圖層快取。
- 只記錄故障(第 6.1 節):警報氾濫的內容是固定的 12 筆、節奏是固定的時間函數;學員在 ECDIS 上的確認不進紀錄(講評仍靠教官按 acknowledge);
  頁面重新整理後氾濫的發作從頭開始(以第一次看到故障的時間為起點;重新整理後頁面沒有之前的注入紀錄,之後倒回重新整理之前也會新開一段),畫面凍結凍在重新整理當下;E15 第二次氾濫(T+20)以外,
  其他情境要第二次發作由教官再注入一次(`alreadyActive`);同時開兩個 ECDIS 頁(學員 + 鏡像)時,若都在注入前開啟則節奏相同,晚開的一頁從開啟時起算。
  Windows(Edge / WebView2)上沒有實測。
