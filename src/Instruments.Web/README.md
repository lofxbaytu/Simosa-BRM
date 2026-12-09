# Instruments.Web — 駕駛台儀器、操船台與教官站(第一版)

中塑海運 FS Bitumen No.1(FSB1)/ No.2(FSB2)BRM 操船模擬器的網頁前端,兩個進入點共用程式庫與主題:

| 頁面 | 用途 |
|---|---|
| `index.html` | 駕駛台儀器與操船台(規劃書第 7 章第一版 conning 顯示與操船台);船上筆電以瀏覽器全螢幕顯示,或以 WebView2 殼 `src/Shell.WebView2`(`start-ship-laptop.ps1 -Shell`;kiosk,docs/ops/安裝與啟動.md 第 4.5 節)顯示 |
| `instructor.html` | 教官站(第 9.1 節;訪船船長直連時用)、船上簡化教官模式(`?mode=simple`)與重播檢視(`?mode=replay`,第 9.2 節講評站雛型),見下方「教官站」一節 |
| `report.html` | 講評報告、行為標記評估表、個人訓練紀錄、課程班次紀錄與教官/證書(第 8.2、8.4、9.1、9.2 節;列印 / 另存 PDF、JSON/CSV 匯出),見下方「講評報告頁」一節 |
| `ecdis.html` | 簡化 ECDIS(第 7.2 節 ECDIS 列;自建、顯示用、非型式認可、無 ENC):示意幾何底圖、S-52 風格水深著色與安全等深線、情境航線監控、AIS 目標 CPA/TCPA、EBL/VRM、頁面本地警報、GNSS 失效 DR 標示、只記錄故障(警報氾濫、畫面凍結、自船 AIS 失效)的表現;唯讀、不送核心指令;設計 `docs/design/ecdis-lite.md` |

技術:Vite + TypeScript(strict)+ Lit 3;pnpm;Node.js 22。**不使用** `@oicl/openbridge-webcomponents`(授權待核,規劃書附錄 C),所有元件與 CSS 自寫,配色參考 OpenBridge 設計指南的日/黃昏/夜三種主題;紅色只用於警報。字型只用系統字型(船上離線)。

## 畫面

| 區域 | 內容 |
|---|---|
| 上排 conning 條 | HDG 大數字 + 航向帶(含自動舵設定航向與 COG 標記)+ 最後一列「設定 029 / MAG 030」(自動舵設定航向與磁羅經 `sensors.magneticHeading`;電羅經無效時航向帶的位置改顯示磁羅經讀數;第三十二輪)、ROT(±30°/min 弧形)、STW/SOG/COG/漂角、舵角指示器(實際舵角指針 + 舵令標記,量程 ±70°(FSB1 Schilling 舵)或 ±35°(FSB2))、主機轉速(倒車負)與車鐘位置、艏側推、UKC/水深/squat/吃水(UKC ≤ 1.0 m 或擱淺為紅色警報)、真風/相對風、流向流速、本地時鐘/模擬時間/緯經度 |
| 中間 | 鳥瞰航跡圖(本地 ENU、北上):自船外形依 LPP/B 比例、航跡線、航向向量(6 分鐘)、COG/SOG 向量(虛線)、格線與比例尺;滾輪或 +/− 縮放、拖曳平移、「置中」回到跟隨;凍結/擱淺/碰撞/等待資料的提示 |
| 下排操船台 | 舵輪(拖曳或鍵盤 ←/→,Shift 為 5°,`0` 回正;FU 隨動)、NFU 左右按鈕(按住以舵機速率轉舵,放開即停)、舵角快速鍵、車鐘(EFAS…NAVF 11 段,點選送 `telegraph` 指令)、側推桿(−1 至 1,拖曳或 ↑/↓)、自動舵(開/關、設定航向 ±1/±10、ROT 限制、採用現在航向)、教官用凍結/恢復/重設(第一版暫放同頁,重設需按兩次確認) |
| 標題列 | 船名、連線狀態(已連線/連線中/未連線/示範模式/資料逾時)、警報(擱淺、碰撞、資料可疑;**學員駕駛台不顯示故障名稱**,第三十三輪起拿掉「故障:<id>」徽章 —— 故障只透過儀器指示與警報面板讓學員知道,教官站照常顯示現行故障;`docs/design/web-layout.md` 第 2.1 節)、資料來源切換、主題切換、全螢幕、「訓練模擬器,非航行設備」標示(規劃書第 5.5 節) |

畫面以 1920×1080 設計,1366×768 亦可用(conning 條自動折成兩列)。

## 執行

所有套件、快取與建置輸出都留在專案資料夾內(CLAUDE.md):pnpm 套件庫在 `<專案>\.cache\pnpm\`(本目錄 `.npmrc`)、Vite 快取在 `<專案>\.cache\vite\`、建置輸出在 `<專案>\build\web\instruments\`。

```powershell
cd "D:\Simosa BRM\src\Instruments.Web"
pnpm install          # 第一次(或 pnpm install --frozen-lockfile,與 CI 相同)
pnpm dev              # 開發伺服器 http://localhost:5173/,存檔即熱更新
pnpm build            # 型別檢查 + 打包到 ..\..\build\web\instruments\
pnpm preview          # 以 http://localhost:4173/ 預覽建置結果
pnpm test             # vitest 單元與元件測試(一次)
pnpm test:watch       # 監看模式
pnpm typecheck        # 只做 tsc --noEmit
```

網址參數(兩頁共用;教官站另有 `mode` 與 `scenario`,見下):

| 參數 | 說明 | 例 |
|---|---|---|
| `ws` | 模擬核心 WebSocket 位址,預設 `ws://localhost:8765` | `?ws=ws://192.168.10.2:8765` |
| `demo=1` | 啟動即進入示範模式(不連線) | `?demo=1` |
| `ship` | 示範模式的船(`FSB1` / `FSB2`;即時模式由狀態訊息的 `shipId` 決定) | `?demo=1&ship=FSB2` |
| `theme` | `day` / `dusk` / `night`(未指定時沿用上次選擇,預設 dusk;兩頁共用同一個 localStorage 鍵) | `?theme=night` |
| `shipWeb` | **只有教官站**:船上筆電 `simosa-web` 的位址(頁首由它取船上筆電的發行版狀態;見下「發行版本與降版提醒」)。沒給時由 `ws` 的主機推得 `http://<主機>:8080`;只寫埠號(`8081` / `:8081`)= `ws` 的主機配這個埠;`0` / `off` = 不取。頁面與核心在同一台電腦(`ws` 是 localhost / 127.0.0.1)時不取 | `?ws=ws://192.168.77.11:8765&shipWeb=http://192.168.77.11:8081`、`…&shipWeb=8081` |

例:`http://localhost:5173/?demo=1&ship=FSB2&theme=day`、`http://localhost:5173/instructor.html?ws=ws://192.168.10.2:8765`。

## 與模擬核心連線

儀器是 WebSocket **客戶端**,連到 `ws://localhost:8765`(可用 `?ws=` 改);協定為每則訊息一個 JSON:

- **收**:自船狀態,格式依 [`src/Contracts/state.schema.json`](../Contracts/state.schema.json)(25 Hz;角度為度、航向 0–360、舵角右正左負、ROT 右轉正、轉速倒車負)。也接受包在 `{ "type": "state", "state": {...} }` 或 `{ "data": {...} }` 內的信封;缺欄位或型別錯誤時以前一筆值補上並在標題列標示「資料可疑 n」(規劃書第 7.2 節的「可疑」標記)。
- **送**:指令,格式依 [`src/Contracts/command.schema.json`](../Contracts/command.schema.json)。本儀器會送出:

| 指令 | 來源 | 例 |
|---|---|---|
| `rudder` | 舵輪、快速鍵、NFU(`args.mode` 為 `FU` 或 `NFU`,核心可忽略) | `{"type":"rudder","value":-20,"args":{"mode":"FU"}}` |
| `telegraph` | 車鐘 | `{"type":"telegraph","value":"HAH"}` |
| `thruster` | 側推桿(−1 至 1) | `{"type":"thruster","value":0.5}` |
| `autopilot` | 自動舵面板 | `{"type":"autopilot","args":{"enabled":true,"heading":275,"rotLimit":15}}` |
| `freeze` / `resume` / `reset` | 教官按鈕 | `{"type":"freeze"}` |
| `alertAcknowledge` | 中央警報面板「確認」(帶 id)/「全部確認」(不帶) | `{"type":"alertAcknowledge","args":{"id":"gyroFailure"}}` |
| `alertSilence` | 中央警報面板「靜音 30s」(全部) | `{"type":"alertSilence"}` |
| `bnwasReset` | BNWAS 指示「重設」 | `{"type":"bnwasReset"}` |

- **收(事件框)**:C# 核心的情境引擎(`docs/design/scenario-engine.md` 第 5.2 節)另推送 `{"type":"event","event":{…SimEvent}}`;儀器頁只顯示 `visible: true` 的 `message` / `voiceScript` 事件(橫幅,20 s 後消失,點擊可關),其餘忽略。狀態新增的選填欄位 `visibility_nm`、`scenario`、`route` 由 `state-parser` 解析;有 `route` 或 `visibility_nm` 時 conning 條多一格「ROUTE」方塊(XTD 右正 → R 偏右、走廊半寬條、下一航點/距離/方位、航段航向、速限、能見度;第 7.2 節 MSC.252 最低資訊)。

NFU 的實作:按住時每 100 ms 以舵機速率(由 `particulars.json` 的舵機時間推得)遞增舵令送出,放開時送出當時實際舵角作為舵令;因此任何支援 `rudder` 指令的核心都能用,不需額外協定。

斷線時標題列顯示紅色「未連線」並自動重連(1 → 1.7 → … → 5 秒退避);連線中超過 2 秒沒有狀態則顯示「資料逾時」。未連線期間下達的指令會暫存(每種類型保留最後一筆)並在連上後補送。

### Python 參考模擬器

```powershell
cd "D:\Simosa BRM\src\Tools.Calibration"
uv run simosa-brm serve --ship FSB1 --port 8765     # 參考實作的 WebSocket 伺服器(參數依該套件 README)
```

然後開儀器(`pnpm dev` 或 `pnpm preview`),預設即連 `ws://localhost:8765`。

教官站送出的指令(`src/lib/instructor-command.ts`;各欄位同時相容 C# 核心與 Python 參考伺服器,核心未支援的欄位仍照送並在畫面標示):

| 指令 | 格式 | C# SimCore.Host | Python 參考伺服器(2026-10 實測) |
|---|---|---|---|
| `loadScenario` | `{"type":"loadScenario","value":"data/scenarios/E01_baseline.yaml","args":{"id":"E01_baseline","path":"…"}}`(C# 讀 `value` 或 `args.path`) | 支援 | 回 `ok=false`「情境載入尚未實作」 |
| `timeScale` | `{"type":"timeScale","value":5}`(0.5 / 1 / 2 / 5 / 10) | 支援(≤0 視為凍結,上限依 Host 設定) | 支援(實測 ×5 = 5.02 倍) |
| `freeze` / `resume` / `reset` | 同儀器頁 | 支援 | 支援 |
| `snapshot` | `{"type":"snapshot","value":"snap-<tick>","args":{"tick":…,"t":…}}`(C# 只看 type,Python 以 `value` 為名稱) | 支援 | 支援 |
| `restore` | `{"type":"restore","value":"snap-<tick>","args":{"tick":…}}`(C# 回到該 tick 之前最近的快照,Python 依名稱) | 支援(記憶體內最近 60 份) | 支援(名稱須存在,否則 `KeyError`) |
| `setEnvironment` | `{"type":"setEnvironment","args":{"wind":{"trueSpeed","trueDir","gustiness"},"current":{"set","drift"},"waterDepth","visibility_nm"}}`,只放有改的欄位 | 風、陣風、流、水深;能見度未實作 | 風、流、水深;陣風與能見度照收但無作用 |
| `injectFault` / `clearFault` | `{"type":"injectFault","value":"steeringGear"}`;清除逐項送 `clearFault`(不帶名稱的 `clearFault` 只有 C# 會清全部) | `steeringGear`、`mainEngine`、`bowThruster` 會改變行為(`SimCore/Engine/FaultNames.cs`,建置時讀入),其他名稱只記錄與廣播 | 全部只記錄並在 `faults` 廣播(`detail`「僅記錄,故障行為尚未實作」) |
| 自船覆寫 | `command.schema.json` 無專用指令,以 `{"type":"reset","args":{"x","y","heading","speed","loading","tugs"}}` 送出 | 忽略 `args`,回到情境初始狀態 | 依 `x`/`y`/`heading`/`speed` 重設;`loading`、`tugs` 忽略 |
| `setEnvironment` 漸變 | `args.ramp_s`(秒;環境面板「漸變」欄位,0 = 立即)與 `visibility_nm` | 線性/最短弧漸變,`environmentChange` / `environmentRampDone` 事件(設計文件第 3.5 節) | 照收無作用 |
| `triggerTimeline` | `{"type":"triggerTimeline","args":{"id":"emergencySteering"}}`;非 manual 項目需按住「強制」0.8 s → `args.force: true` | 手動觸發時間表項目;拒絕時事件 `timelineManual {ok:false}` | 不支援(面板標「核心不支援,僅顯示」並停用按鈕) |
| `acknowledge` | `{"type":"acknowledge","args":{"kind":"notifyEcr","role":"master","note":"…","itemId":"steeringFail"}}`(`kind`: verbal / notifyEcr / callMaster / report / checklist / steeringMode / anchorReady / other;`itemId` 選填,不給時核心對應最近注入的故障) | 事件 `acknowledge`,餵給必要事件與故障應變 | 不支援 |
| `endExercise` | `{"type":"endExercise","args":{"reason":"…"}}`(執行控制「結束練習」按兩次;簡化模式「結束練習」) | 凍結、定稿 summary 並推送 `{"type":"assessment","final":true,…}` | 不支援(教官站同時送 `freeze`) |
| `getAssessment` | `{"type":"getAssessment"}`(結束後 1 s 內未收到推送時的後備查詢) | 主控程序直接回 `{"type":"assessment","final":false,"summary":{…}}`,不進引擎佇列 | 不支援 |

Python 參考伺服器對每筆指令回 `{"type":"ack","command":…,"ok":…,"detail":…,"tick":…}`,教官站的「教官指令」面板會顯示;C# 核心目前不回應,只顯示「已送出」。

### C# SimCore(之後)

`SimCore.Host` 的 WebSocket 閘道(規劃書第 5.2 節 Instruments 模組)以相同的 state/command JSON 廣播與接收;儀器端不需改動,只要指到該閘道位址(`?ws=`)。船上直連部署時以固定私有 IP(第 5.4 節)。

### 示範模式

沒有核心時可在標題列切到「示範模式」(或 `?demo=1`):內建簡單運動學(`src/demo/demo-sim.ts`)—— 一階 Nomoto 航向響應(K、T 依瞬時速度換算)、速度一階滯後並隨舵角打折、舵機速率限制、轉速一階滯後、側推隨速度衰減、均勻流、相對風、squat/UKC —— 係數只與 FSB1 試俥概略對齊,**不是**第 6 章的 MMG 船模,僅供儀器獨立預覽與操作練習。

為了離線測試教官站的情境引擎面板,示範模式也產生**假的**情境引擎資料(與核心無關):狀態含 `scenario`(階段、參數集版次 `2026.10.1`、已觸發/待觸發數)、`route`(沿初始航向的假航線,下一航點 2 nm,走廊 50 m)與 `visibility_nm`;固定時刻的假時間表事件(30 s 教官訊息、60 s 機控室語音、120 s 學員可見訊息);`injectFault` / `clearFault` / `acknowledge` / `triggerTimeline` / `freeze` / `resume` / `setEnvironment` / `endExercise` 各產生對應事件(首次注入故障時階段轉 `degraded`);`getAssessment` 與 `endExercise` 回假的 summary(通知機控室是否在 120 s 內確認、擱淺為硬性失敗)。

示範模式也模擬**操舵模式**與**假目標船**(離線預覽教官站的操舵面板與航跡圖/CPA 小表):狀態含 `steering`(初始 `fu` / 泵 `both`),`steeringMode` 指令切 `fu` / `nfu` / `autopilot` / `emergency` 與泵;NFU 推桿 `direction: port|starboard` 把舵令推向滿舵、`stop`(或不明方向)舵停在目前舵角,進出 NFU 時舵令同步到目前舵角(D35);`autopilot` 模式與 `autopilot {enabled: true}` 同義、人工舵令切回 `fu`;應急操舵下自動舵(`steeringMode autopilot` 或 `autopilot {enabled: true}`)被拒並發 `commandRejected {command, reason: emergencySteering}`,舵機速率減半;模式/泵變更發 `steeringModeChanged {from, to, pump}`。兩艘直線等速的假目標船:`DEMO-01` 交叉船在右艏 1.5 nm、朝自船艏前駛來(CPA < 0.5 nm,t = 0 即發 `cpaAlarm`,通過後 `cpaClear`;AIS 開)與 `DEMO-02` 錨泊船在左正橫 1.2 nm(AIS 關);`range_nm` / `bearing_deg` / `cpa_nm` / `tcpa_min` 由相對運動每步計算,警報每秒評估。

## 教官站(`instructor.html`)

規劃書第 9.1 節教官站功能的第一版子集,與儀器頁共用 WebSocket 客戶端、狀態解析、conning 條、鳥瞰航跡圖與主題。`?mode=` 選版面:

| `mode` | 版面 | 用途 |
|---|---|---|
| (未指定)`full` | 教官站 | 訪船船長以網路線直連船上筆電時使用(第 5.5 節) |
| `simple` | 簡化教官模式 | 船長在船上筆電單機帶領練習(第 9.1 節 R13、第 8.0 節) |
| `replay` | 重播檢視 | 講評站雛型(第 9.2 節),離線載入紀錄檔,不需核心 |

另可加 `?scenario=E01_baseline` 預先選定情境(只選定、不載入)。

### 教官站(full)

- **標題列**:船名、連線狀態(與儀器頁相同的已連線/連線中/未連線/示範模式/資料逾時)、凍結/擱淺/碰撞/故障/資料可疑標示、「即時 / 重播檢視 / 情境編輯」切換、資料來源(即時連線/示範模式)、「下載紀錄 JSON」、主題、全螢幕、**發行版本**(見下一項)。
- **發行版本與降版提醒**(`<brm-release-status>`:`src/components/instructor/release-status.ts`、`src/lib/release-status.ts`;完整與簡化模式的頁首,重播檢視與駕駛台頁沒有;設計見 `docs/design/packaging-sync.md` 第 5.1 節末、操作說明見 `docs/ops/安裝與啟動.md` 第 4.1 節):頁面載入時取同源的 `/_status/release.json`(靜態網頁伺服 `simosa-web --status-file` 由啟動腳本存下的 `simosa-pkg status --json` 縮成的 `simosa-release-status/1`:發行版本、軟體更新包版次、降版資訊、取得時間)。
  - 取不到(開發模式沒有狀態檔:`simosa-web` 回 200 與各欄 `null` — 不回 404,否則瀏覽器每次載入都記一筆 console error;不帶 `--status-file` 的伺服器是 404;Vite 開發伺服器回 HTML;格式不符;逾時 5 s)→ 什麼都不顯示,不報錯。
  - 正常 → 頁首右側小字「發行版 2026.11.30」(不是按鈕;title 寫明這是提供本頁面的電腦的發行版與取得時間)。發行版是**安裝程式的版本**,套用軟體更新包不會改它:套用過比發行版新的軟體更新包(沒有降版;實際執行的是更新包的程式)時改寫「**軟體更新 2026.12.2**」(title 寫「套用在發行版 2026.12.1 之上」)— 頁首寫的是實際執行的那一版。不把兩個版本並排:寬約 125 px 的差別會讓簡化模式簡報頁 1366×768 的頁首多折一行、把同儕評估提示擠出簡報框(端對端實測);「軟體更新 <版次>」只比「發行版 <版本>」寬一個字。
  - 降版(`releaseDowngrade`:套用更新包之後以較舊的安裝程式重新安裝過)→ 橙色徽章鈕「發行版 2026.11.1 · 降版提醒」,一直在頁首、不擋操作;按一下在頁首下方**浮貼**展開說明(不佔版面高度):目前執行的是較舊的發行版、比它新的各項(先前安裝的發行版 / 曾套用的軟體更新包 / 被安裝覆蓋的軟體更新包最高版本)、`simosa-pkg status` 顯示的軟體版次不是實際執行的程式、建議的處理、status 的完整訊息與資料來源;「收合」、再按一次徽章、Esc 或點說明以外的地方收起(那一下點按照常作用在被點的控制項上)。
  - **同源取到的是提供這個頁面的電腦(本機)的發行版**:船上筆電開的簡化教官站是船上筆電的;教官筆電以 `start-instructor-laptop` 開的教官站是教官筆電的(頁面由教官筆電自己的 `simosa-web` 提供,只有 `?ws=` 指向船上)。
  - **船上筆電的版本**(第三十一輪):頁面由本機迴路位址提供(`http://127.0.0.1:<埠>` / `http://localhost:<埠>`)而核心在另一台電腦時,教官站連上核心後(`<brm-instructor-app>` 把 `shipWebUrl` 與 `shipLinked` 交給元件)另外**跨來源**取 `<船上網頁位址>/_status/release.json`(`shipWebBaseUrl`:`?shipWeb=` 優先,否則 `http://<ws 主機>:8080`;船上的 `simosa-web` 只對本機迴路位址的頁面回 CORS 標頭;簡單請求,沒有 preflight)。取到時頁首的主要資訊改成船上筆電實際執行的版本:
    兩台同一版 → 小字「船上 2026.12.2」(本機的在 title);要提醒 → 警示徽章「船上 <版本> · <標記>」,標記取 `兩台降版` > `船上降版` > `本機降版` > `版本不同`(兩台各取「軟體更新包版次,否則發行版」比較),展開的說明依序寫船上筆電、這台電腦(本機)、版本不同(哪一台較舊;更新較舊的那一台 — 較舊的那一台有降版提醒時改成「依上面降版提醒的處理」)。各台 status 的完整訊息預設收合(`<details>`);最後一列(來源與「收合」)貼在說明的底邊。
    **展開的說明不蓋住執行控制**:`<brm-instructor-app>` 把執行控制第一個鈕(「凍結」)的上緣交給元件的 `detailLimit`(回傳視窗座標 y 的函式;簡化模式沒有執行控制 → `null`),元件在展開與視窗大小改變時把說明的最大高度縮到底邊在它之上 `DETAIL_LIMIT_GAP_PX`(4 px;不小於 120 px、不大於 320 px 與視窗高度的 60%),放不下的內容在說明裡捲動。
    取不到(船上是舊版、連不上、逾時、格式不符)時畫面與只有本機時相同、不顯示錯誤,title 寫「船上筆電的版本:未取得」;連上後約 4、19、49、109、169 秒重試(`SHIP_RETRY_DELAYS_MS`;船上的啟動腳本在核心就緒後最慢約 36 秒才啟動網頁伺服),每次重新連上核心重取;較早的請求晚回來一律丟棄。船上連得到、但沒有發行版狀態(各欄 `null`:`SHIP_NO_STATUS`)時不重試,title 寫「船上筆電沒有發行版狀態」。頁面與核心在同一台電腦(`ws` 的主機是本機迴路位址:開發模式、standalone、船上筆電自己開的)或頁面不是本機迴路位址提供的,不發這個請求。
    class 名稱用 `onboard`(不用 `ship`:頁首的船名是 `header .ship`,端對端的選擇器會穿過 shadow root)。
  - 只有教官站的進入點 `instructor-main.ts` 會發這兩種請求(`src/lib/release-status-enable.ts`,排在 `instructor-app` 之前匯入);`releaseStatusProvider`(`load` 本機、`loadShip` 船上)預設不發請求,單元測試掛上 `<brm-instructor-app>` 時不會真的連線。
- **自船摘要**:與儀器頁相同的 conning 條(`<brm-conning-bar>`)。
- **情境**:建置時以 `import.meta.glob` 匯入 `data/scenarios/*.yaml`(`yaml` 套件解析,`src/lib/scenario.ts`),列出 id、標題、船、裝載、環境摘要、初始狀態、種子與路徑,以及擴充欄位統計「時間表 n 項(手動 m)· 航線 n 航點 · 區域 n · 評估規則 n 條 · 參數引用 n 個 · 目標船 n」(`src/lib/timeline.ts`、`src/lib/assessment.ts` 解析設計文件第 1 節的 `timeline` / `route` / `zones` / `briefing` / `assessment`);`briefing` 物件版顯示角色(扮演者、必要)、最少人數與附件連結(`data/scenarios/<id>/<file>`);`${params:key}` 參數引用在教官站**不解析**,顯示為「參數 key」(核心載入時解析);例外是航線走廊半寬(第三十五輪,見下方「鳥瞰航跡圖」與 `src/lib/parameter-set.ts`)。按「載入」送 `loadScenario`;載入成功以狀態幀判定:目標情境 id 與送出時核心的情境不同時,帶到新 id 即成功;**重載同一個情境**(第三十六輪 R1)核心換好之前的舊狀態也帶這個 id,所以另外要看到 tick 比送出時小(核心載入時 tick 歸零)才算 —— 送出時的 tick 不超過 50(剛載入 1 s 內又重載,新練習的 tick 不會比它小)則以第一筆同 id 狀態判定載入已回應(載入鈕恢復),但本地練習資料先不清、自動錄影先不開始,等核心真正換好時的那一次 tick 倒退(不超過 50)才清(那一次倒退併入這次載入:不記倒帶、不記「時間倒退」,放回倒退前已到的新練習事件);等待上限是牆鐘 3 s(`LOAD_ABSORB_MS`;頁面或連線落後、原練習的狀態送到 1 s 以上才換好也照樣併入),到期仍沒有倒退時新練習從判定那一筆算起:清掉判定之前的本地練習資料,再依到達順序放回等待期間收到的狀態與事件,練習開始時刻取判定時刻(結果與「判定時就清」相同;只在新練習的 tick 從未比頁面看過的小時發生,例如原練習凍結在 tick 2、新練習第一筆也是 tick 2,或簡化模式簡報階段凍結在 tick 0 時重載;到期之後的倒退照別的站重設處理)。等待期間按「開始練習」、本站重設、再載入一次或出現 50 以外的倒退(別的站還原快照),這次載入同樣從判定那一筆算起生效;完整模式的自動錄影在生效時才開始(最多晚 3 s)。核心拒絕(`scenarioLoadRejected`;Python 參考伺服器為 ack ok=false)時,不論送出時的 tick 大小,原練習的航跡、事件、抽樣、操作紀錄與練習開始時刻都保留(審查後修正:送出時 tick ≤ 50 的情形原本在判定時就清掉、被拒後還原不回來),作用中的情境、組題結果與簡化模式階段還原。示範模式下改以情境的船、初始位置(情境 origin 座標系)/航向/速度、風、流、水深、拖船與泊位重建示範運動學。
- **情境編輯**(標題列「情境編輯」分頁;`src/components/instructor/scenario-editor.ts`、`src/lib/scenario-editor.ts`;`docs/design/scenario-engine.md` 第 6.1 節):依範本(任一情境的 YAML 原文或空白範本)組出新練習——基本資料與簡報文字、船與裝載、初始位置/航向/速度、環境(風/流/水深/能見度;開始時刻決定日夜)、目標船(新增/刪除/編輯)、時間表故障(故障目錄列舉、時間/手動/自訂條件觸發、`recordOnly`、參數)、評估(硬性失敗開關與規則、容許帶、通過分數);未涵蓋的欄位原樣保留。**海圖點選編輯**(`components/instructor/scenario-editor-plot.ts`;`docs/design/instructor-plot.md` 第 4 節):航線/區域的「在圖上編輯」、船與初始/目標船的「圖上」鈕開啟內嵌航跡圖(以 `data/areas` 示意幾何為底圖,非海圖),點擊新增航點/頂點或設定自船/目標船初始位置、拖曳移動、右鍵刪除、方向鍵微調(Shift ×10)、游標座標讀數(x/y 與經緯度),與表格雙向同步;環境進階的空間流場有「由均勻流產生網格」「由兩端流速線性內插」產生器與「網格預覽」。即時以 `parseScenario` 與編輯器檢查顯示問題清單;「下載 YAML」或「載入核心」(`loadScenario {args: {id, scenario}}` 內嵌,核心拒絕時顯示原因並還原;**送出前先量指令大小**(第三十七輪 S1):核心狀態 WebSocket 單則訊息上限 1 MiB(1,048,576 bytes,`src/lib/instructor-command.ts` 的 `CORE_MAX_MESSAGE_BYTES`,以 UTF-8 位元組數計),超過時教官站**不送出**,情境編輯器顯示「教官站未送出 <id>(情境太大;核心仍為原情境)」與實際位元組數(`scenarioLoadRejected` 的 origin 為 `station`,與核心拒絕的「核心拒絕載入」分開),原練習的航跡、事件、抽樣與練習開始時刻都不動;沒有這項檢查的話,超量指令會讓核心(2026.12.37 起)以 1009 關閉連線(教官站自動重連一次,不會重送),8 s 的載入逾時到了就當成已載入、切到新情境,核心其實仍在原情境(真實 Chromium 以舊版網頁對新版核心實測),依程式也會清掉原練習的本地資料(happy-dom 模擬量得);大小一定要以 UTF-8 位元組數計(中文一字 3 bytes;以字串長度計會讓約 0.35–1 M 字的中文情境漏過,`tests/instructor-command.test.ts` 與 `tests/scenario-load-rejected.test.ts` 釘住)。目前最大的內建情境指令約 40 KB);expect 建議清單含 `autopilotHeading`(自動舵改航向,第三十七輪 S2);草稿存本機 localStorage,重新整理後還原。
- **時間表**(`src/components/instructor/timeline-panel.ts`):列出情境 `timeline[]` 的 id、名稱、階段、重複規則、條件摘要(遞迴 all/any/not + 14 種 leaf)、動作摘要與狀態(待觸發 / 待手動 / 已觸發 n 次 @時刻 / 已停用 / 核心拒絕;由 `timelineTriggered` / `timelineArmed` / `timelineDisarmed` / `timelineManual` 事件推得,計數優先用 `state.scenario.timelineFired/Pending`,標題列顯示階段);`manual` 項目有「觸發」鈕(`triggerTimeline`),其他項目需**按住「強制」0.8 秒**(`force: true`);**確認**快速鈕列(口頭辨識、通知機控室、呼叫船長、報告、切換操舵模式、備錨、檢查表、其他)含角色(駕駛員/船長/引水人/舵工/瞭望/帶領者)、對應項目(已觸發且含故障注入的項目;預設自動對應)與備註,送 `acknowledge`;**必要事件倒數**:`assessment.required[]` 的 `after` 事件(例如 `faultInjected steeringFail`、`reportPointPassed WP3`)發生後依 `within_s` 顯示「剩 n s」/「逾時 n s」,`requiredEventMet` / `requiredEventMissed` 事件更新為達成/逾時;倒數列以中文列出規則的 expect(`EXPECT_LABEL`,與 `scenario.schema.json` 的 expect 名稱清單一致,`tests/expect-names.test.ts` 檢查;第三十七輪起含 `autopilotHeading`「自動舵改航向」,例如 E02 直航船行動顯示「自動舵改航向 / 確認:口頭」)。`within_s` 為參數引用(教官站不解析)時改由事件 data 取期限:規則 id 的事件(含核心「開始計時」事件)或 `after` 事件本身的 `data.deadline_t` 優先,否則 `data.within_s` + 該事件 `t`(`requiredEventMet` / `Missed` 的 `within_s` 視為自 `after` 事件起算),都沒有才只顯示「計時中」;簡化教官模式的講評摘要同樣顯示剩餘/逾時秒數(核心 summary 的 pending 列,或無 summary 時的「必要事件(即時倒數)」表)。核心不廣播 `state.scenario` 也無事件(Python 參考伺服器)時標「核心不支援,僅顯示」並停用按鈕。
- **執行控制**:凍結/恢復/重設(重設按兩次確認)、**結束練習**(按兩次確認,送 `endExercise`;`state.scenario.ended` 後停用)、時間倍率 ×0.5 / 1 / 2 / 5 / 10、快照(列出最近 8 份的模擬時間與 tick)與還原。
- **參與者與休息時間確認**(`src/components/instructor/session-info-panel.ts`;規劃書第 5.5 節「休息時間相容」):練習開始前填參與者(姓名、職務 master|oow|pilot|helmsman|lookout|observer|instructor、職級、證書號選填)與休息時間確認(確認人、是否符合 STCW A-VIII/1 與公司規定、備註;確認時刻取核心 `state.utc`,無則瀏覽器 UTC),按「確認並送出」以 `{type:"sessionInfo", args:{participants, restHoursConfirmation, course?}}` 送核心(核心寫入紀錄標頭)並存入本站紀錄(`sessionInfo`)。未送出時標題列、執行控制與簡化教官模式的「開始練習」旁顯示警示但**不阻擋**(是否照常開始由訓練負責人決策)。草稿存 `localStorage`(重新整理不必重填)。
- **環境**:真風速/向、陣風、流向/流速、水深、能見度,分組「套用」或「全部套用」(只送有改的欄位);**漸變 s** 欄位附在每次套用上(`ramp_s`,0 = 立即);「帶入目前值」把核心現況(含能見度)填回表單。只有 C# 核心支援的欄位(陣風、能見度、漸變)標示「僅 C# 核心」但仍送出。
- **故障**:目錄按鈕(舵機失效、主機失效、側推失效、電羅經漂移、GPS 跳點、雷達失效、全船失電,名稱優先取自 `src/SimCore/Engine/FaultNames.cs`,讀不到時用內建預設;核心不改變行為者標「僅記錄」;「其他」選單裡會觸發警報的只記錄故障另標「· 警報 / · 警告」,情境編輯器的故障選單標「(只記錄 · 觸發警報)」)、自訂名稱、現行故障清單(由狀態 `faults` 欄位)逐項或全部清除。
- **自船覆寫**:位置 x/y、航向、速度、裝載、拖船數,按兩次確認後以 `reset` 附 `args` 送出(支援情形見上表)。
- **版面**:中欄航跡圖下方的環境 / 故障 / 自船覆寫 / 操舵模式四個面板,寬度 ≤ 1440px(1366×768 筆電)時改為兩列兩欄,列高依面板內容、放不下時整列捲動;左欄(情境 / 時間表 / 執行控制)在同寬度下依內容高度排列並整欄捲動;conning 條單列 11 格時風 / 流 / 時間格加寬。以 Playwright 在 1366×768 與 1920×1080 檢查過無水平捲動、面板不重疊、文字不截斷、console 無錯誤(教官站進入點 `instructor-main.ts` 內嵌 favicon,避免瀏覽器抓 `/favicon.ico` 的 404)。
- **操舵模式**(`src/components/instructor/steering-panel.ts`、`src/lib/steering.ts`;規劃書第 7.2 節,設計文件 D32/D35):顯示 `state.steering`(模式、泵、NFU 推舵中;C# SimCore 產生,Python 參考伺服器不輸出時標「核心未回報」。`state-parser.ts` 不認得此欄位,由 `ws-client.ts` 以原始框補上);按鈕 **FU / NFU / 自動舵 / 應急操舵** 送 `steeringMode`(`value` 為模式);NFU 的 **左 / 右推桿按住**送 `args.direction: port|starboard`、**放開**(含指標離開)送 `stop`,「NFU 停」送 `stop`;舵機泵選擇(No.1 / No.2 / 1 + 2)附在每筆指令的 `args.pump`,已在某模式時改選泵即送同模式 + 新泵;自動舵可帶設定航向與 ROT 限制(`args.heading` / `rotLimit`,只在 `autopilot` 時送)。應急操舵中自動舵鈕停用並提示需先切回 FU;核心仍拒絕時(`commandRejected` 事件,C# 不回 ack 框)把最近一筆同類型的教官指令標為「核心拒絕:應急操舵中不可自動舵」。`compact` 屬性為簡化教官模式用的精簡版(見下)。
- **鳥瞰航跡圖**:與儀器頁相同的 `<brm-track-plot>`,疊上情境的航線(航點、檢查點/報告點空心圓、到達半徑、各航段走廊半寬虛線;`route.xtdLimit_m` / 航點 `xtdLimit_m` 的參數引用以**建置時匯入的參數集**(`data/parameters/*.yaml`,`src/lib/parameter-set.ts`;依情境 `assessment.parameterSet`,沒寫用 `company-procedures.yaml`)解析,查不到才沒有走廊;第三十五輪以前參數引用一律沒有走廊)與區域多邊形(禁區紅、速限橙、UKC 政策藍、報告灰;`src/lib/plot-overlay.ts`,經緯度以情境 `origin` 平面近似換算),以及事件標記(warning 橙、alarm 紅三角,位置取事件時刻的狀態抽樣)。**目標船**(`state.targets[]`,`src/types/target.ts`、`src/lib/targets.ts`):三角形依航向、船名/ID 標籤、COG/SOG 虛線短向量;AIS 關閉者空心虛線並標「(AIS 關)」;處於 `cpaAlarm` 的目標紅色(由事件流 `cpaAlarm` / `cpaClear` 推得);完整模式左上角列 **CPA/TCPA 小表**(目標、距離、方位、CPA、TCPA;警報者在前,其餘依距離,最多 8 列)。簡化教官模式只畫目標船,不列小表。**流場層**(工具列「流」,預設開;`docs/design/instructor-plot.md` 第 3 節):情境 `environment.current.field` 的網格節點箭頭(可見範圍內取樣、最多 40 × 40,長度/顏色依流速、依 `state` 反推的 timeScale 比例 k(t) 縮放,網格外框與說明)與左下角自船位置的流(單一箭頭 + 流向/流速 + 來源;均勻流/時變流時即為唯一的流資訊);`setEnvironment current` 覆寫後網格標「未作用」。
- **事件**(`src/components/instructor/event-stream.ts`):核心推送的 `{"type":"event"}` 框(`src/lib/sim-event.ts` 的 `parseSimEvent` / `eventLabel`;舊 `TrafficEvent` 欄位不變,`source` 缺時由 kind 推得)依時間列出,最新在上,只保留最近 2,000 列;左緣顏色依來源(時間表藍、評估綠、目標船黃、教官灰、引擎),`hardFail` / `collision` / `grounding` / `bandFail` / `requiredEventMissed` 紅字,`cpaAlarm` / `faultInjected` / `xtdExceeded` / `zoneEntered` / `ukcAlarm` / `speedLimitExceeded` 橙字,`visible: true` 標「學員可見」;來源篩選鈕;語音事件有「播放」鈕;點擊事件 → 切到重播檢視並跳至該時刻(需已載入紀錄)。
  - **碰墊的反覆接觸合併成一列**(第三十輪 ENG-C9;`src/lib/event-merge.ts`、`EventStore`;設計與理由見 `docs/design/scenario-engine.md` 第 6.2 節):核心在繫泊擺盪時每碰一次就發一個 `fenderContact`(吹攏風 25 kn 約 16 筆/min,2 小時填滿 2,000 列)。同一個碰墊、未過載、法向速度 ≤ 0.15 m/s、與該碰墊上一筆接觸相隔 ≤ 120 模擬秒的接觸併成一列:`碰墊 S03 反覆接觸 ×697(00:16–1:59:57)最大 v 0.07 m/s、能量 7 kN·m(額定 282)、壓縮 9 %`(列內換行,不截斷)。**合併列留在它建立時的位置**:事件流依「第一次接觸」的時刻排它(時間欄也是),之後每併入一次只在原地更新次數與最大值,不跳到最上面(`event-stream.ts` 的 `displayRows`;`EventStore` 內部仍依最近活動排序)— 每併入一次就移到最上面的話,持續擺盪時清單可見的部分一直被四個碰墊的合併列占著,新的故障、警報、教官指令 1.6–10.7 s 就被推出可見範圍(實測;改後 60 s 的觀察時間內一直在最上面)。新的一段擺盪另起新列,出現在最上面;仍在進行中的合併列即使排到 300 列之外也留在清單最下面。第一次接觸、過載、超過警示速度、隔超過門檻的再碰回照舊各自一列;別的事件不打斷合併列。合併列算一列(2,000 列上限、標題的「N 筆」、來源篩選鈕上的數字都是列數;有合併列時標題另寫「(合併前 M)」)。倒帶時合併列截到倒帶點(次數、時刻、最大值重算)。教官站紀錄(版本 6)、重播檢視、講評報告的事件時間軸是同樣的列;核心的 JSON Lines 紀錄仍逐筆。E14 維持吹攏風 25 kn 2 小時:1,974 筆事件 → 51 列。
  - 完整教官站載入情境時,新情境第一個廣播 tick 的事件(核心先送事件框、再送狀態幀;例:E14 開始即繫妥的四個碰墊在 tick 2 的第一次接觸)不再被「載入成功時清空事件流」一起清掉(簡化模式載入後即凍結在 tick 0,這些事件在「開始練習」之後才送出,原本就不受影響)。
  - **別的站重設(第三十六輪 R2)**:核心的狀態沒有練習序號,教官站只看得到 tick 倒退。不是本站還原快照造成、而且倒退後第一筆狀態的 tick 不超過 50(50 Hz 時 1 s;`RESET_TICK_MAX`)的倒退
    當成「重設型」(駕駛台或另一台教官站按重設、別的站載入情境、核心重啟後頁面在核心啟動 1 s 內就重連):比照核心紀錄的重播(`record-replay.ts`,共用 `sim-event.ts` 的 `restartBranchEvents`)清掉舊分支的**全部**事件,
    放回上一筆狀態之後才到、tick 不晚於這一筆的事件(新分支在第一筆狀態之前送出的,例如 E14 在 tick 2 的四筆碰墊接觸),狀態抽樣照舊記一筆倒帶(`rewinds`,丟棄的事件數不含放回的);
    核心 summary 屬於已不存在的那段練習,清掉。學員操作紀錄、講評累計、練習開始時刻與錄影**不清**(別的站誤按重設不可以把本站還沒匯出的紀錄整份清掉;「別的站重設 = 一次倒帶」與核心紀錄的重播一致)。
    tick 超過 50 的倒退照舊是倒帶(只截掉倒帶點之後的事件);還原到 1 s 以內的快照也被當成重設型(效果相近:那 1 s 內的事件也清掉)。
    **核心重啟**只有在頁面於核心啟動後 1 s 內收到第一筆狀態時才算重設型;核心停機較久時頁面的重連退避(`net/ws-client.ts`,最長 5 s)常讓重連後第一筆已超過 tick 50
    (實測:停 10 s 再啟動,第一筆 tick 232),這時照一般倒帶處理,舊分支在那一刻以前的事件(例如 E14 的四筆碰墊接觸)留著、核心 summary 不清(審查後補記)。修改前只截掉 t 大於新狀態的事件,舊分支一開始的事件留著、新分支的同一批再進來,E14 每個碰墊兩份。
  - **簡化模式「結束練習」之後**(第三十六輪 R2-3):事件流凍結在結束當下,直到「新練習」→ 開始下一場。核心處理結束指令之前已發生、還在路上的事件與結束指令引發的 `exerciseEnded` 照收;
    核心處理了結束指令之後(收到 `exerciseEnded`;Python 參考伺服器以 ack 回 `endExercise`;按下之前核心已自行結束,例如 hardFail)到的事件一律不收 ——
    駕駛台在結束後的操作(核心已結束、凍結,轉向模式等仍會發事件)不會改動交給講評報告的事件,也不推導成學員操作(審查後修正;原本要看到 tick 倒退才凍結);
    看到 tick 倒退或 tick 比目前狀態小的事件(別的站重設、核心重啟、別的站載入情境)之後,核心評估框也不再加進已結束的那一場(在那之前定稿的評估框照收);結束頁必要事件的倒數停在結束當下的模擬時間(`endedSimTime`)。
    結束頁、下載的紀錄與交給講評報告的事件都是結束當下的(抽樣原本就如此,第三十輪 WR1)。
- **語音腳本**(`src/lib/voice-script.ts`):收到 `voiceScript` 事件時,有 `file` 用 `<audio>` 播情境包音檔(`data/scenarios/<id>/<file>`,建置時以 `import.meta.glob` 打包 `*.ogg|mp3|wav|m4a|opus`;找不到或載入失敗退回 TTS),無檔用 `speechSynthesis`(語言依 `lang`,預設 zh-TW);完整教官站按「播放」,簡化教官模式自動播放;每次播放記入學員操作紀錄(kind `voiceScript`,含音檔/TTS/被瀏覽器阻擋/僅顯示),並寫入下載的紀錄。
- **學員操作紀錄**:教官站收不到學員站的指令(指令直接進核心),因此由連續狀態推導(`src/lib/operation-log.ts`):舵令(1 秒內的連續變更合併)、車鐘、轉速令、側推、凍結/恢復、故障注入/清除、擱淺/碰撞、時間倒退、規劃時間結束(`planningTime`,由簡報區塊的倒數到時加入,非狀態推導)、**操舵模式/泵**(`state.steering` 變化,NFU 推桿推舵/放開亦記;核心的 `steeringModeChanged` 事件經 `recordSteering()` 記入,同一模式與泵在 1 s 內已記過時不重複),附模擬時間與本地時鐘。新練習(完整模式載入情境/重設、簡化模式「開始練習」)時清空,只保留本練習情境的「規劃時間結束」(簡報區塊的事件帶情境 id;完整模式的倒數可在載入前跑完);筆數保險上限 10,000(`MAX_OPERATION_EVENTS`,超過丟最舊的推導事件,規劃時間結束不丟;積極操舵約 2,500 筆/模擬小時)。
- **教官指令**:本站送出的每筆指令與核心回應(Python 參考伺服器的 ack;C# 不回應)。
- **參數集版次**:標題列顯示 `state.scenario.parameterSetVersion`(例如「參數集 2026.10.1」)與情境階段(`degraded` 橙、`emergency` 紅)、硬性失敗、練習已結束;以下情形標「參數集不一致」(滑鼠停留看原因):核心載入的情境 id 與所選不同、情境檔有參數引用但核心未回報版次、核心 summary 的版次與狀態不同、**網頁建置時匯入的參數集版次與核心回報的不同**(第三十五輪;「網頁內建的參數集版次 X 與核心 Y 不同;航跡圖與 ECDIS 的走廊依網頁內建值」—— 參數檔改了沒重建網頁,或核心以 `--parameters` 指定了別的參數集)。
- **BRM 快速標記**:第 8.2 節五大類(領導、狀況覺知、溝通、團隊合作、決策)各一鈕,可先填一句備註與 ＋(做得好)/ Δ(待改進)再按類別;鍵盤 1–5 亦可(焦點不在輸入欄時)。標記含模擬時間、tick、本地時鐘、情境 id,不經核心;「匯出 JSON / CSV」下載(`src/lib/brm-markers.ts`;CSV 含 UTF-8 BOM 供 Excel)。
- **下載紀錄 JSON**:本站自己的練習紀錄(`src/lib/session-record.ts`,`format: simosa-brm-instructor-record`,版本 7):`createdUtc`(匯出時刻)、`startedUtc`(練習開始時刻:載入情境/重設/簡化模式「開始練習」後第一筆抽樣時記下,同一練習多次匯出不變;舊紀錄無此欄)、狀態每 1 s 抽樣、學員操作、BRM 標記、指令與回應、本地講評摘要、核心事件(`events`)與核心 summary 原始物件(`coreSummary`,無則 null)、參與者與休息時間確認(`sessionInfo`:練習前以 sessionInfo 指令送核心的 args,未送出為 null;版本 3)、畫面錄影摘要(`recordings`;版本 4)、倒帶點(`rewinds`;版本 5);版本 6 起 `events` 是教官站事件流的列(碰墊的反覆接觸合併成一列,帶 `merged{count, firstT, firstTick, lastT, maxNormalSpeed_mps, maxEnergy_kNm, maxDeflection_pct?, maxReaction_kN?}`,其餘欄位與版本 5 相同;逐筆的接觸在核心紀錄裡);版本 7(第三十二輪)起狀態抽樣多存磁羅經 `sensors.magneticHeading` 與自動舵 `autopilot`(見下);可在重播檢視開啟(版本 1–6 的舊紀錄仍可讀,沒有這兩個欄位時航向方塊顯示「MAG ---」「設定 ---」)。
  - **狀態抽樣(版本 5,第三十輪 W1)**:每筆只存重播檢視、講評報告與事件標記實際讀取的欄位(`sampleState`;`SAMPLED_STATE_KEYS`:位置、航向/COG/SOG/STW/ROT/漂角、舵與舵令、轉速/車鐘/主機、側推、UKC/水深/潮高/艉沉/吃水、風、流與流場來源、故障、旗標、能見度、航線、拖船、泊位、浪/船間交互作用/橫搖/升沉縱搖;感測器只存四個有效性旗標(版本 7 起另加磁羅經指示 `magneticHeading`);目標船只存 id、船名、位置 x/y、航向、COG、SOG、LOA、AIS 開關、距離/方位/CPA/TCPA;錨只存已放出(有位置)者)。真值、警報、BNWAS、操舵模式、情境執行狀態、`utc`、u/v/r、裝載與目標船的 AIS 報告不存(E02 交通密度每筆約 9.7 KB → 4.0 KB);自動舵(`autopilot`)在版本 6 以前不存,版本 7 起存(重播檢視的「設定」依它;E08 2 小時 7201 筆實測 8.96 → 9.95 MB,每筆約 +139 B,E20 / E13 約 +122 B,見 `docs/design/web-layout.md` 第 2.5 節)。倒帶(restore)時截掉倒帶點之後的舊分支樣本,倒帶點另記於 `rewinds`(講評報告的「倒帶次數」與重播檢視的倒帶標記不變);只在記錄中截斷,簡化模式「結束練習」後核心重啟或他站重設造成的 tick 倒退不動已結束練習的抽樣。安全上限 7201 筆(`MAX_STATE_SAMPLES`:1 Hz 剛好 2 小時,含 t = 0 與 t = 7200 兩端):超過時降採樣為一半(保留第一筆與最後一筆,之後抽樣間隔加倍,`sampleInterval_s` 寫降採樣後的間隔),2 小時內不會觸發。
  - **匯出(第三十輪 W2)**:「下載紀錄 JSON」與「講評報告」交接都由 `sessionRecordBlob` 逐欄、逐筆 `JSON.stringify` 後以 `BlobPart[]` 組成 Blob(約 1 MB 字串組成一個子 Blob),不產生整份紀錄的單一字串;內容與 `JSON.stringify(record)` 位元組相同(`tests/session-record-export.test.ts`)。講評報告交接在 IndexedDB 存 Blob(`saveHandoff`),報告頁 `takeHandoff` 取回同一份 Blob 後分段解析,不讀成整份文字(見「講評報告頁」的「紀錄讀取」;舊版 `{ text }` 交接仍可讀)。這不是核心的 JSON Lines 紀錄(那份在核心主機的 `build/records/`),也尚未簽章(第 5.5 節紀錄包待做)。

### 簡化教官模式(`?mode=simple`)

船長在船上筆電單機用的精簡流程,同一頁、大字(頁首與完整教官站相同,也顯示發行版本與降版提醒 — 船上筆電自己開的頁面顯示的是船上筆電的發行版):

1. **選擇練習**:分頁「情境清單」(按「載入」→ 送 `loadScenario` 後立即 `freeze`)或「**靠離泊預演**」(規劃書第 8.0、9.1 節 R13;`<brm-berthing-rehearsal-panel>`、`src/lib/berthing-rehearsal.ts`):輸入船/裝載、泊位(`data/areas/*.json` 的泊位清單,顯示碼頭線走向與水側)、靠泊/離泊、靠泊舷、預定時刻 UTC、潮高與基底水深、潮流、預報風、能見度、拖船數(0–2,拖力預設 40 t、連接點在船體水側艏/艉)、引水人在船、選填風變化,按「組題並載入」由 TypeScript 範本函式組出情境物件(靠泊:泊位外約 0.8 nm、艏向與碼頭線平行;離泊:繫妥於泊位、4 纜 fast;時間表:簡報語音、拖船就位、潮窗提示、風變化;評估引用參數集 `berthing.*`/`navigation.ukc.*`;必要事件 MPX 檢查表、拖船令確認;自動簡報文字),以 `parseScenario` 自我驗證後以 `loadScenario {args: {id, scenario}}`(內嵌情境物件,兩核心皆支援)送核心並 `freeze`(初始 UKC 以與核心相同的最大吃水 max(艏、艉、平均)計算:≤ 0 時列為錯誤、不可載入,低於公司下限 1.0 m 時以警告色提示);「預覽」/「下載 YAML」可檢視或保存產生的情境(簡報頁也有「下載情境 YAML」)。
2. **簡報**:大字顯示情境 YAML 的 `briefing`(字串或 `briefing.text`),下方列出角色/扮演者/最少人數與附件標題;標題顯示核心回報的參數集版次。情境有 `planningTimeMin` / `peerAssessmentPrompts` / `debriefQuestions` 時另由 `<brm-briefing-block>` 顯示規劃時間倒數(本地計時:開始/暫停/重設,剩 1 分鐘變色,到時在學員操作紀錄記一筆「規劃時間結束」;不送核心指令)、同儕評估提示與講評引導問題(R7)。沒有簡報時顯示說明 + 船/裝載 + 初始 + 環境摘要。按「開始練習」送 `resume`,並清空操作紀錄(保留簡報階段的「規劃時間結束」那筆)、標記與講評累計。
3. **執行中**:大字狀態列(頂列;模擬時間、HDG、ROT、STW/SOG、舵、車鐘、UKC)—— 第三十九輪起**任何狀態都固定一行**:數值區不換行(視窗 1366 寬以上字級 30 px 與以前相同,較窄時隨頂列寬度縮小,1093 寬時數值 22 px、標籤 12 px),狀態(擱淺、警報未確認 N、BNWAS n、已凍結、階段、故障)改成頂列右側的小徽章(粗體 13 px,最多兩小行;`src/lib/strip-badges.ts`;顏色照頁首原本的規則 —— 「警報未確認 N」跟最高的未確認等級:warning 等級橘框、alarm / 緊急警報紅底,title 寫最高等級;「階段」emergency 紅底、其他橘框;第三十九輪之三),放不下的由最不重要的開始收成「+N」(滑鼠停留的 title 列出每一項),「擱淺」與「警報未確認 N」永遠直接顯示、永遠在看得到的兩小行內(徽章區窄到一小行只放得下一個徽章時不畫「+N」,收起來的各項改列在「警報未確認 N」的 title);多個故障合成「故障 N」、title 列出中文名稱與 id;每個徽章帶 `data-strip-badge`(aground / alerts / bnwas / frozen / phase / faults / more)。數值區加上必顯的徽章仍放不下時(極端數值 + 較寬的字型)先縮數值間距、1366 寬以下才縮字級(`--strip-tight`);量測與餘裕見 `docs/design/web-layout.md` 第 2.3 節。頁首在執行中不再重複頂列已顯示的六種狀態(已凍結、擱淺、故障、階段、警報未確認、BNWAS;第三十九輪之二),頂列沒有的「● 錄影中」「碰撞」「硬性失敗」「練習已結束」「參數集不一致」「資料可疑」照舊在頁首;選擇 / 簡報 / 結束階段的頁首照舊列出全部狀態。其餘:最近一則語音/訊息橫幅(語音事件**自動播放**,播放中顯示 ▶;第三十九輪之二起只佔航跡圖那一欄、在頂列下面,右側欄不因橫幅變矮,文字長時折成多行完整顯示)、鳥瞰航跡圖(疊航線/區域)、大字 BRM 標記鈕(含備註與 ＋/Δ)、**精簡版操舵面板**(`<brm-steering-panel compact>`:只有目前模式、FU / NFU / 應急操舵三鈕與 NFU 左右推桿,指令與完整教官站相同,不含自動舵、泵與航向/ROT 表單)、精簡版時間表面板(只有必要事件倒數與確認鈕)、學員操作紀錄(側欄依內容高度排列,1366×768 放不下時側欄捲動);「凍結/恢復」、「結束練習」(按兩次確認,送 `endExercise` + `freeze`,並查詢 `getAssessment`)。
   **帶領者要按的項目、纜繩與錨**(第四十三輪):時間表一塊的最上面列情境的 manual 項目(`<brm-timeline-panel compact>`;名稱、狀態、【觸發】,送的指令與完整模式的【觸發】相同);
   核心有泊位纜繩時加精簡纜繩面板(`<brm-mooring-panel compact>`:每條纜【帶纜】【解纜】、【全部帶纜】【全部解纜】、被核心拒絕的原因),
   情境用得到錨或錨已拋出時加精簡錨面板(`<brm-anchor-panel compact>`:【拋錨】【鬆鏈】【剎車】【起錨】)。出現規則在 `src/lib/simple-controls.ts`,版面見 `docs/design/web-layout.md` 第 2.3 節,
   各情境要按什麼見 `docs/訓練/船上帶領者手冊.md` 第 4.9 節。
4. **結束**:講評摘要 —— 有核心 summary 時優先顯示核心評分(分數/及格線/通過或硬性失敗、定稿與否、參數集版次)、硬性失敗、必要事件(達成/逾時/逾時後達成/不適用、時間差與時限、扣分、引用的程序文件與版次/條款)、容許帶、故障應變(首個動作、各確認與時間差)、總覽(含會遇、航跡、UKC 門檻來源、舵角分箱、車令段落、階段)與引用的程序參數;沒有(Python 參考伺服器、離線)時退回本地推導(`src/lib/debrief.ts`:練習時間、航程、平均/最大速度、超過港區速限的時間、最小 UKC 與時刻、UKC 低於門檻的時間、最大舵角與時刻、滿舵次數、舵令次數、最大 ROT 與時刻、ROT 超限時間、車鐘變更次數、擱淺/碰撞;超限以警告色標示);兩者皆有時可「並列顯示」本地推導供交叉核對。另有標記清單與匯出、「下載紀錄 JSON」、「新練習」。

本地推導的閾值為常數(港區速限 8 kn、UKC 警報 1.0 m、ROT 上限 30°/min、滿舵 35°;`DEFAULT_THRESHOLDS`);核心評分的門檻由情境 `assessment` 與公司程序參數集提供(第 9.1 節、第 8.3 節),summary 標示「自動評分僅輔助,最終由評估員判定」。靠離泊預演自動組題的固定範例在 `data/scenarios/templates/examples/`(vitest `berthing-rehearsal.test.ts` 同步,C# `BerthingRehearsalFixtureTests` 驗證/重播)。

### 重播檢視(`?mode=replay`,或教官站標題列「重播檢視」)

以檔案選擇器載入核心的 JSON Lines 紀錄(`src/SimCore/README.md` 第 4 節:`header` / `input` / `state` / `snapshot` / `event` / `summary` / `footer` 各行)或教官站下載的 JSON 紀錄(`src/lib/record-replay.ts` 自動判斷;未知的行種類只計數不列為錯誤,舊紀錄無 `event` / `summary` 行亦可):

- 時間軸拖曳、播放/暫停(×0.25 / 1 / 4 / 16)、上一筆/下一筆;任一時刻顯示 conning 條與鳥瞰航跡圖(航跡畫到該時刻為止,疊 `header.scenario` 的航線走廊與區域(走廊半寬:`header.parameterSet.resolved[]` 同一路徑 → 檔頭情境的數值 → 建置時匯入的參數集;教官站自己存的紀錄檔頭沒有 `parameterSet`,用建置時匯入的;含流場網格的流場層,k(t) 由該筆 state 反推),事件標記畫到該時刻;**目標船**取該時刻那筆 `state.targets[]`,`cpaAlarm` 紅色由 t ≤ 該時刻的事件推得,CPA/TCPA 小表在非 compact 時顯示)。
- 時間軸上方的**事件標記**列:顏色依來源(時間表藍、評估綠、目標船黃、教官灰),warning 橙、`hardFail` / `collision` / `grounding` 紅,階段分界細線,BRM 標記黑;**倒帶標記**(`ReplayData.rewinds[]`,restore/reset 後 tick 倒退處)為橙色雙線,滑鼠停留顯示倒帶至的時刻與 tick(由 `t / header.dt` 推得)、來源時刻與丟棄的舊分支狀態/事件筆數,點擊跳至倒帶點;滑鼠停留看時刻與說明,點擊跳至。
- 輸入事件清單(tick × header.dt 換算時間;點選跳至)、事件流(同教官站,碰墊的反覆接觸同樣合併成一列,時間軸上畫成第一次到最近一次的橫條;點選跳至)、BRM 標記(教官站紀錄才有;SimCore 紀錄不含)、講評摘要(**核心 summary 優先**,取紀錄最後一行 `summary`;顯示評分與是否通過、硬性失敗、必要事件、容許帶、故障應變、參數來源;無則本地推導,兩者皆有可並列)、header 資訊(情境、船、動力學模型、雜湊、**參數集 id/版次與已解析引用數**、評分)、略過的壞行數與未知行種類。
- **講評引導(情境簡報;R7,第三十六輪)**:「講評摘要」面板裡、摘要之前預設收合的一段(`<details class="guide">`),標題「講評引導(情境簡報)N 題 · 提示 M 條」
  (沒有的部分不寫;兩者都沒有、只有規劃時間時寫「規劃時間 X 分鐘」);展開後以 `<brm-briefing-block mode="debrief" planning>` 列講評引導問題、同儕評估提示與簡報後規劃時間
  (教官站紀錄的學員操作有「規劃時間結束」時註明「教官站倒數已計時結束」),不顯示簡報正文。資料由 `src/lib/briefing-guide.ts` 取出(`scenarioBriefingOf` / `briefingGuideOf`;
  核心紀錄的 `header.scenario.briefing` 物件或教官站紀錄的 `header.scenario.briefingDoc`),與講評報告頁的引導段同源、題數相同;紀錄沒有引導內容時整段不出現,畫面與加入前相同。
  展開時最多占面板內容高度的六成、在自己裡面捲動(標題列黏在上緣),講評摘要取其餘高度;右欄已在下限的視窗(1093 至 1366 寬)展開時講評摘要只剩約 5 px(1536×864 約 11 px、1920×1080 約 44 px),收合即恢復;收合時內容以 `display: none` 不排版(`docs/design/web-layout.md` 第 2.3 節)。
- 不需核心連線;航跡圖無海圖,儀器時序曲線、語音影像同步(第 9.2 節)待後續版本。

**讀大檔(第三十一輪;`src/lib/replay-states.ts`)**:2 小時的核心 JSON Lines 紀錄約 1.35 GB、25 Hz × 180,000 筆狀態。原本重播檢視 `file.text()` 把整份讀成一個字串、整份解析、每筆保留完整狀態:30 分鐘的紀錄(337 MB)尖峰約 +1.55 GB、載入時頁面停住 4.4 秒,2 小時的紀錄讀到 +1.2 GB 時分頁當掉。現在:

- **分段讀取**:與講評報告頁同一條路(`lib/record-stream.ts`:整個檔案只開一次 `Blob.stream()`、逐筆解析、每 50 ms 的工作讓出主執行緒一次);核心 JSON Lines 與教官站紀錄 JSON 兩種格式都一樣。8 MB 以上的檔案在工具列顯示「讀取 <檔名>… N%(共 X MB)」,較小的顯示「讀取中…」(檔案輸入選的檔案一選就寫;檔案對話框與拖放的來源等讀到第一段才寫,理由見下方「核心仍在寫入的紀錄」的「取得檔案到開啟之間不更新畫面」);讀取中頁面仍可操作,原本載入的紀錄留到新的讀完才換掉。讀取失敗時工具列顯示中文說明(「檔案在選取後被改動或無法讀取(…請重新選取一次…)」、「找不到檔案…」;不是瀏覽器的英文錯誤),原本的紀錄不動。核心仍在寫入的紀錄偶爾在開啟的瞬間讀不到(Chromium 的 `stream()` 這時是 `TypeError: network error`,同一個 `File` 再讀也一樣):「紀錄檔」在支援的瀏覽器因此改開 `showOpenFilePicker`,紀錄檔也可以直接拖進重播檢視 —— 這兩種來源讀取失敗時自動重新取得檔案、從頭重讀,重讀的那一次讀到第一段之後工具列寫「重新讀取 <檔名>…(檔案在讀取時被改動,第 N 次重新讀取)」(實測、次數與上限見下方講評報告頁的「核心仍在寫入的紀錄」);讀取途中檔案被截短(別的程序把它覆寫成較短的內容)時 Chromium 的 `stream()` 不報錯、交出一部分就結束 —— 讀到的位元組比檔案大小少一律當作讀取失敗(同一則說明),不把半份紀錄當成整份(審查後修正;`record-stream.ts` 的 `forEachBlobTextChunk`,講評報告頁同樣適用);開檔案對話框前清掉上一次的選擇,所以同一個檔案再選一次也會重讀。又選了別的檔案時,先前還沒讀完的那一次在下一段就中止(載入序號:後開的紀錄不會被先開的蓋掉)。壞行、截斷、無法辨識的檔案的行為與錯誤訊息(含行號)與原本相同。
- **顯示用的狀態有上限**(`REPLAY_MAX_STATES` = 7201 筆,與教官站抽樣的上限相同):每筆只留教官站抽樣的精簡投影(`session-record.ts` 的 `sampleState`,教官站紀錄版本 5 / 6 的 `states` 就是這種投影;conning 列、航跡圖、目標船小表只讀這些欄位,畫面與拿完整狀態時相同)。**沒有超過上限的紀錄每一筆都在**(筆數、時刻、畫面與原本相同;教官站自己下載的紀錄最多 7201 筆,不會被降採樣)。超過時才降採樣:每 2 筆取 1 筆(依狀態在歷史中的序號,保留第一筆),仍超過就再對半,最後一筆一律保留 —— 25 Hz 的核心紀錄 4 分 48 秒以內不降採樣,之後是每 2 / 4 / 8 / 16 / 32 筆取 1 筆(9.6 / 19.2 / 38.4 / 76.8 / 153.6 分鐘以內;2 小時是每 32 筆 = 1.28 秒一筆、留 5,626 筆)。
  **超不超過上限看練習最終的歷史**(倒帶 / 重設丟掉舊分支之後剩下的狀態;審查後修正):練習跑到超過上限後倒帶回較早的快照、最後不到 7201 筆的紀錄,每一筆都在、沒有降採樣的說明(原本倒帶只截掉尾端、沿用倒帶前的間隔:以真實核心錄的例子,10,000 筆後倒帶、最終 3,251 筆,只留 1,626 筆,說明還寫「狀態筆數超過 7,201 … 全部 3,251 筆」)。作法:讀取期間前 7201 筆一律全留(超過上限後它們多數只是備用),之後的才依間隔對半,讀完依最後的間隔挑。最終仍超過上限、而倒帶前更長的紀錄沿用倒帶前的間隔 —— 核心保留最近 60 份快照(約 10 分鐘 = 15,000 筆),所以多半是最終筆數所需的 2 倍,最多 4 倍(倒帶前後跨過兩級時),練習繼續跑到超過倒帶前的長度後又是最小的;畫面上寫的一律是實際的間隔。時刻不依序遞增的損壞紀錄倒帶時丟的不是尾端,留下的狀態可能不齊,這時也寫明(「紀錄裡狀態的時刻不是依序遞增…」),不會無聲地少。
- **不得有無聲的降採樣**:降採樣時資訊列之後多一項「狀態筆數超過 7,201:畫面每 32 筆取 1 筆(約每 1.28 秒一筆,⏮ ⏭ 逐筆同此間隔);摘要、事件、航跡仍以全部 180,000 筆計算」,⏮ ⏭ 的說明也寫「上一筆(約 1.28 秒)」。資訊列的「N 筆狀態」是全部狀態的筆數。時間軸的範圍仍是第一筆到最後一筆,停在兩筆留下的狀態之間時顯示該時刻(含)之前最後一筆留下的狀態。降採樣時時間軸的 ← → ↑ ↓ 也走逐筆(與 ⏮ ⏭ 相同;滑桿一格是 0.04 秒,比留下的狀態密,原生的方向鍵多數按下去畫面不變 —— 2 小時的紀錄要按 32 次才換一筆),Home / End / PageUp / PageDown 與沒有降採樣的紀錄照舊。說明裡的秒數取**時刻有前進**的相鄰兩筆的中位數:核心凍結時每 200 ms 記一筆 t 不變的狀態,長時間凍結的紀錄原本會寫成「約每 0 秒一筆」(審查後修正);⏮ 遇到時刻相同的連續狀態(凍結的那一段)會退到時刻更早的那一筆 —— 原本退一筆後時刻不變、永遠停在同一段,沒有降採樣的紀錄也一樣(既有問題,一併修正)。
- **摘要、事件、倒帶、航跡不受降採樣影響**:解析時另把全部狀態的精簡欄位(講評累計讀的 9 個數字、車鐘、旗標;每筆約 76 位元組,放在分塊的 typed array)記下來,倒帶 / 重設要丟掉哪些、丟了幾筆(`rewinds[]`)、`tStart` / `tEnd`、本地講評摘要(與 `summarize(全部狀態)` 相同)、航跡點(與 `trackPoints(全部狀態, 1)` 相同,每 1 秒一點)、航跡圖上各事件的位置(與 `eventMarks` 以全部狀態查到的相同)都由它算出,算完就丟掉。事件(含碰墊合併列)、輸入、標記、倒帶點全部保留;點事件跳到事件的時刻。倒帶與重設的判斷仍在 `record-replay.ts` 的建構器裡(狀態改放進「狀態存放」`ReplayStateStore`:預設是陣列,重播檢視用 `ReplayHistoryStore`),兩種存放的結果相同。
- 記憶體:常駐只有留下來的狀態(每筆約 2–4 KB;上限時約 15–30 MB)、航跡點(每模擬秒一點)與事件 / 輸入;讀取期間另有全部狀態的精簡欄位(2 小時約 14 MB,是唯一隨紀錄長度成長的暫存)與備用的前 7201 筆(見上;連同之後留下的最多約 14,400 筆,讀完剩最多 7201 筆)。
- 量測(真實 Chromium、1366×768;瀏覽器行程樹 `Private_Dirty` 每 100 ms 取樣的尖峰增量,載入後強制 GC 再量常駐與頁面 heap;「停頓」是頁面內 50 ms 計時器在讀取期間的最長間隔;同一支探針分別對修改前後的建置跑,各量一次。「修改前」欄的探針與原始數字在 `build/tmp/r31b/a/`;「修改後」欄是審查後修正之後以審查者的探針重量的,在 `build/tmp/r31b/fix/out/run-matrix.log`;都不進版控):

  | 紀錄 / 進入點 | 修改前 | 修改後 |
  |---|---|---|
  | 教官站紀錄 24.8 MB(7200 筆 E02)/ `?mode=replay` | 0.75 s、尖峰 +179 MB、常駐 +47 MB(heap +23.0 MB)、停頓 669 ms | 0.74 s、+121 MB、常駐 +42 MB(heap +20.9 MB)、停頓 174 ms;7200 筆都在 |
  | 同上 / 完整教官站的「重播檢視」分頁(核心連線中) | 0.62 s、+150 MB、常駐 +39 MB(heap +23.4 MB)、停頓 554 ms | 0.92 s、+123 MB、常駐 +34 MB(heap +20.8 MB)、停頓 164 ms |
  | 核心紀錄 30 分鐘(337 MB、45,000 筆)/ `?mode=replay` | 4.9 s、+1,554 MB、常駐 +293 MB(heap +256 MB)、停頓 4,410 ms | 3.1 s、+264 MB、常駐 +34 MB(heap +13.3 MB)、停頓 140 ms;留 5,626 筆(每 8 筆 = 0.32 秒) |
  | 同上 / 完整教官站 | 4.6 s、+1,596 MB、常駐 +283 MB(heap +258 MB)、停頓 4,132 ms | 3.2 s、+281 MB、常駐 +25 MB(heap +13.3 MB)、停頓 139 ms |
  | 核心紀錄 2 小時(1.35 GB、180,000 筆)/ `?mode=replay` | 1.6 s 後分頁當掉(已 +1,216 MB) | 9.6 s 載入、+298 MB、常駐 +36 MB(heap +14.1 MB)、停頓 194 ms;留 5,626 筆(每 32 筆 = 1.28 秒) |
  | 同上 / 完整教官站 | 1.7 s 後分頁當掉(已 +1,197 MB) | 9.8 s 載入、+309 MB、常駐 +30 MB(heap +14.1 MB)、停頓 160 ms |

  備用的前 7201 筆(倒帶回到上限以內時每一筆都要在)讓核心紀錄讀取期間的尖峰多約 46–74 MB:同一輪量測中,審查後修正之前的建置是 30 分鐘 +205 / +235 MB、2 小時 +224 / +239 MB(`?mode=replay` / 完整教官站;第一次送審時量到 +216–219 / +230–240 MB),教官站紀錄 +118 / +130 MB(不受影響);載入時間、常駐與 heap 不變。倒帶過的紀錄若連「最終仍超過上限」時都要取到最小的間隔,讀取期間得留約 23,600 筆,同樣的 2 小時紀錄量到 +382–421 MB,沒有採用。
  同一頁**再載入別的紀錄**時尖峰比新開頁面的第一次高(上一份紀錄與瀏覽器還沒歸還的記憶體;審查 MEM-3):同一頁依序載入 2 小時、30 分鐘、2 小時、教官站紀錄、2 小時、2 小時、30 分鐘、2 小時,尖峰(相對於載入任何紀錄之前)第一份 +309 MB,之後的核心紀錄 +359–446 MB、教官站紀錄 +181 MB;**常駐不累積**(每份載入後強制 GC:+31–49 MB、heap +13.5–21.3 MB;最後閒置 10 秒 +25 MB)。
  2 小時的核心紀錄載入後的反應時間(修改後;兩種進入點;第一次送審時量的,審查後修正沒有改這一段的程式):`seekTo` 到下一個畫面畫完中位數 17–18 ms(最長 29–33 ms);真實滑鼠拖時間軸、按 ⏭、點事件串流的列,瀏覽器的 Event Timing(輸入到下一次繪製)最長 32–48 ms;×16 播放 5 秒主執行緒最長停頓 51–69 ms —— 與修改前 24.8 MB 的教官站紀錄(16–17 ms、32–40 ms、65 ms)相同量級。
- 等價性:進版控的測試 `tests/replay-states.test.ts`(全部核心紀錄夾具 LF / CRLF、各版本的教官站紀錄、倒帶 / 重設、壞行 / 截斷、Blob 隨機切段 / BOM、隨機破壞 700 輪、存放與陣列存放的隨機操作比對)與 `tests/replay-view-load.test.ts`(分段讀取、進度、載入序號、讀取失敗、降採樣的資訊列與逐筆、精簡投影的畫面 —— conning 列與航跡圖的畫布指令 —— 與完整狀態相同);審查後修正另加:倒帶前超過上限而最終不到上限的紀錄每一筆都在(預設上限的重現、小上限的各種邊界、隨機的 run / restore / reset 結構 160 輪對照獨立的模型)、凍結占多數時的間隔、⏮ 退過凍結的那一段、降採樣時時間軸的方向鍵、讀取途中檔案被截短(`record-stream.test.ts`、`report-record-stream.test.ts` 也各一項);另以修改前程式的複本做過一次性的比對(791 份真實核心紀錄 661 MB、2 份以真實核心錄的倒帶 / 重設紀錄、85 / 111 MB 的 soak 紀錄、隨機破壞 3,000 輪的解析結果;happy-dom 58 份紀錄 × 662 個畫面逐字相同;真實 Chromium 19 份紀錄 × 147 個時刻的航跡圖畫布像素與文字相同),細節在 `docs/dev-log/2026-10-08-工作階段交接.md`「第三十一輪:重播檢視讀大檔」。
- 限制:降採樣後 ×1 播放時畫面每 0.08–1.28 秒才換一筆狀態(2 小時的紀錄與教官站自己的 1 Hz 紀錄相近);讀取期間的尖峰新開頁面第一次約 +260–310 MB、同一頁再載入時約 +360–450 MB(解析時的垃圾、瀏覽器的讀取緩衝與備用的前 7201 筆;30 分鐘與 2 小時的紀錄相近,不隨檔案大小成長);Windows 的 Edge / WebView2 沒有實機量過。降採樣依狀態在歷史中的序號,**凍結中 t 不變的狀態也占名額**:凍結的筆數(每秒 5 筆)多到讓總筆數跨過下一級時,航行段的間隔是只算航行段時的 2 倍(例:航行 10 分鐘 15,000 筆 + 凍結 70 分鐘 21,000 筆 → 每 8 筆,只算航行段是每 4 筆;說明寫的是實際的間隔 0.32 秒),沒有處理 —— 要解決得另定一套不依序號的取法。最終仍超過上限而倒帶過的紀錄,間隔可能是所需的 2–4 倍(見上)。沒有降採樣的紀錄,時間軸的方向鍵仍是原生的一格 0.04 秒(教官站自己 1 Hz 的紀錄要按 25 次才換一筆;既有行為,沒有改)。

### 真實連線測試結果(Python 參考伺服器,2026-10)

以 `uv run simosa-brm serve --ship FSB1 --loading full --port 8765` 測試,結果見上方指令表:`setEnvironment`(風/流/水深)、`injectFault`/`clearFault`(只記錄)、`timeScale`、`snapshot`/`restore`、`freeze`/`resume`、`reset` 附 `args`(位置/航向/速度)皆有作用;`loadScenario` 回 `ok=false`「情境載入尚未實作」;`gustiness`、`visibility_nm`、`loading`、`tugs` 照收無作用。教官站畫面會把 ack 的 `ok`/`detail` 顯示在「教官指令」面板。

## 講評報告頁(`report.html`)

規劃書第 8.2 節(行為標記)、第 8.4 節(講評結構)、第 9.1 節「多站與管理」(個人訓練紀錄、課程班次紀錄)、第 9.2 節(講評報告匯出)與第 14 章評估列的第一版。五個分頁共用一份練習紀錄與本機工作資料(「教官與證書」另存 `admin` 存放區);左邊編輯、右邊是 A4 列印預覽。**不連網、不經核心**:資料存在瀏覽器 IndexedDB(資料庫 `simosa-brm-report`;不可用時退回記憶體並在狀態列標示,請以 JSON 匯出)與匯出檔。

**開啟紀錄**:「開啟檔案…」可一次選多個檔案,依內容自動判斷 —— 核心 JSON Lines 紀錄(`build/records/*.jsonl`)或教官站「下載紀錄 JSON」(分段解析,見下)、BRM 快速標記 JSON(`simosa-brm-markers`)、評估表 JSON、學員名冊 JSON、課程班次 JSON。教官站(完整/重播檢視)標題列與簡化教官模式結束畫面的「**講評報告**」按鈕會把目前的教官站紀錄寫入 IndexedDB 再開 `report.html?from=instructor`(新分頁讀取後刪除交接資料)。重新整理後還原最近的紀錄與工作資料。`?tab=report|form|individual|session|admin` 選起始分頁;報告是紙本文件,預設日間主題(`?theme=` 可覆寫,不影響其他頁記住的主題)。

**紀錄讀取(第三十輪;`src/lib/record-stream.ts`)**:練習紀錄一律分段讀取——教官站交接的 Blob、「開啟檔案」選的檔案(所有檔案輸入)、重新整理後還原的最近紀錄都走同一條路:`Blob.stream()`(整個檔案只開啟一次;每段最多 1 MB)→ `TextDecoder` 串流解碼 → `ReplayStreamParser` 逐筆解析,**不把整份紀錄讀成一個字串**(原本是 `file.text()` / `blob.text()` 後整份 `JSON.parse`,教官站紀錄還要整份解析兩到三次)。教官站的重播檢視自第三十一輪起也用同一組分段讀取(狀態另有筆數上限,見上方「重播檢視」的「讀大檔」)。第三十一輪審查後修正:`stream()` 交出的位元組比檔案大小少(讀取途中檔案被截短;Chromium 不報錯)時當作讀取失敗 —— 報告頁顯示「無法載入「…」:檔案在選取後被改動或無法讀取(…)」、原本載入的紀錄與另存的那一份不動(第三十輪改成分段讀取之後到這次修正之前,這種情形會把半份紀錄當成整份載入;更早的 `file.text()` 會失敗)。

- 核心 JSON Lines 逐行交給 `JsonLinesReplayBuilder`;教官站紀錄 JSON(分段讀取沒有改下載檔的格式:仍是單一 JSON 文件;版本 6 只多了事件合併列的 `merged` 欄)由 `TopLevelObjectScanner` 逐字掃描頂層物件,`states` 每一筆 `JSON.parse` 後立即解析、原始物件隨即可回收,其餘頂層欄位(事件、指令、情境…)收集到結尾由 `SessionReplayBuilder` 一次處理。結果與 `record-replay.parseReplay(全文)` 完全相同(同一組建構器;格式判斷、行號、錯誤訊息、JSON 的重複鍵 / 鍵順序 / 空白規則皆同):`tests/record-stream.test.ts` 以 38 個核心夾具、版本 1 / 4 / 5 的教官站紀錄、2 小時合成紀錄與隨機破壞 × 隨機切段做差異測試。
- 每筆狀態只留講評累計讀取的欄位(`lib/debrief.ts` 的 `DebriefState`:t、tick、位置 x/y、SOG、ROT、舵角、舵令、車鐘、UKC、凍結 / 擱淺 / 碰撞旗標)。報告只用狀態算本地講評摘要(沒有核心 summary 時)與筆數,不畫圖;`buildDebriefReport` 仍接受完整狀態的 `ReplayData`。
- 本機儲存:最近載入的紀錄存 **Blob**(`record:last` = `{ name, blob }`;內容放在瀏覽器設定檔的檔案儲存,不進頁面記憶體),原本存整份文字。舊版存的文字(`{ name, text }`)與舊版的文字交接仍讀得進來,讀到後改存成 Blob。超過 512 MB 的紀錄(約 1 小時以上的核心紀錄)照樣載入,但不另存一份(狀態列寫明,重新整理後需重新開啟檔案)。
- **核心仍在寫入的紀錄**(`build/records` 下正在變大的 `.jsonl`;練習還在進行時就開講評報告或重播檢視)—— 第三十一輪以實測重寫(`src/lib/record-source.ts`;原本這裡寫「讀到選取當下的大小為止」,只對了一半)。量測都在真實的 Chromium 153(Linux 容器,ext4);腳本與原始數字在 `build/tmp/r31g/a/`(實作)、`build/tmp/r31g/rev/`(審查)、`build/tmp/r31g/fix/`(審查後修正),不進版控;**Windows 的 Edge / WebView2 沒有量**。
  - **瀏覽器在選取檔案的當下記下檔案的修改時間,之後每一次開啟都核對,不同就拒絕。** `Blob.stream()` 是第一次 `read()` 就以 `TypeError: network error` 失敗,一個位元組都沒有交出(量到的失敗全部如此,沒有讀到一半才失敗的);`Blob.text()` / `arrayBuffer()` / `bytes()` / `slice().arrayBuffer()` / `FileReader` 是 `NotReadableError`;物件網址的 `fetch` 是 `TypeError: Failed to fetch`。只改修改時間、內容不變也一樣(差 0.3 毫秒也拒絕)。記下修改時間的動作不是在選取完成之前同步做完的:選取一完成就對檔案附加一行,200 次裡有 9 次記到的是附加之後的時間(那 9 次照常讀得到)。開啟成功**之後**檔案再被附加則不受影響(210 MB 的檔案讀取途中每 20 ms 被附加:讀到 `size` 為止、沒有錯誤)—— 所以不能改成分次 `Blob.slice().arrayBuffer()`(每一段都是一次新的開啟)。
  - 所以核心仍在寫入的紀錄是**偶爾**讀不到:選取到開啟之間約 1 毫秒,剛好有一次寫入落在裡面。失敗率 ≈ 這段時間 ÷ 寫入的間隔,與檔案大小無關。空白頁上的檔案輸入、選取後立刻以 `stream()` 讀(失敗次數 / 次數):

    | 檔案與寫入的節奏 | 失敗 |
    |---|---|
    | 300 KB,每 20 ms 附加一行 | 53 / 1000(另兩輪 11 / 200、5 / 200) |
    | 300 KB,每 100 ms 附加一行 | 9 / 1000 |
    | 300 KB,每 1 秒附加一行 | 1 / 1000 |
    | 300 KB,仿核心的寫法(25 Hz 的狀態行,64 KB 的緩衝滿了才寫) | 0 / 1000 |
    | 10 MB,每 20 ms | 10 / 300 |
    | 300 MB,每 20 ms | 1 / 60 |
    | 300 KB,每 20 ms,選取後隔 100 ms 才開始讀 | 60 / 60 |

    真實的核心(`SimCore.Host` 跑 E05):`RecordWriter` 以 64 KB 緩衝的 `FileStream` 寫、關檔時才 `Flush`,檔案上是**約每 0.56 秒寫一次、每次 65,536 位元組**(量 20 秒:35 次,間隔 0.40–0.64 秒;狀態行每行約 4.65 KB),檔案結尾幾乎都停在寫到一半的一行(20 次取樣 20 次)。修改前的頁面開這份紀錄:講評報告頁 400 次失敗 1 次、重播檢視 400 次失敗 2 次。每 20 ms 附加的檔案(各 300 次):講評報告頁 8 次、`?mode=replay` 10 次、完整教官站的「重播檢視」分頁 19 次;以真的檔案對話框選(有畫面的 Chromium 跑在 Xvfb 上,操作 GTK 對話框;各 80 次):講評報告頁 2 次、重播檢視 10 次。畫面上都是英文的原始錯誤「無法載入「…」:TypeError: network error」。
  - **同一個 `File` 再讀沒有用**:失敗之後立刻、隔 0.1 / 0.5 / 1 / 1.2 秒再讀,量到的 500 多次沒有一次成功;`slice()`、`new Blob([file])`、`new File([file])`、`structuredClone(file)`、`new Response(file)`、物件網址、`FileReader`、Worker 的 `FileReaderSync` 也都讀不到 —— 它記著的是選取當下的修改時間,不會更新。一般的檔案輸入(`<input type="file">`)沒有辦法不經使用者再選一次就拿到新的 `File`(`input.webkitEntries` 是空的)。
  - **拿得到新 `File` 的來源**:File System Access API 的檔案 handle(`showOpenFilePicker`、拖放的 `DataTransferItem.getAsFileSystemHandle()`;每次 `getFile()` 都重新記下大小與修改時間)與拖放的檔案項目(`webkitGetAsEntry()` 的 `file()`)。重新取得之後立刻讀,每一次的失敗率與第一次同一個量級(每 20 ms 附加:handle 58 / 1000、檔案項目 102 / 1000;每 100 ms:各 5 / 500;仿核心的寫法:3 / 600、1 / 600),失敗後再取一次多半就讀到(這一組是空白頁上量的;頁面上的數字見下面「取得檔案到開啟之間不更新畫面」)。
  - **作法**:「開啟檔案…」(講評報告頁)與「紀錄檔」(重播檢視)在瀏覽器有 `showOpenFilePicker` 時改開它(`RecordFilePicker`;船上與教官筆電的頁面都是 `http://127.0.0.1`,是安全來源),檔案也可以直接**拖進頁面**(報告頁整頁、重播檢視的畫面);兩者拿到的都是可以重新取得檔案的來源(`RecordSource.reopenable`),到要讀的時候才 `getFile()`(一次選多個檔案時,排在後面的不會因為等前面的讀完而過期)。讀取端失敗時(`readRecordSource`)重新取得檔案、**從頭重讀**:每次都是全新的解析器與狀態存放,讀成功的那一份才拿去另存。
    - 次數與時間:總共最多讀 6 次(第一次 + 5 次重讀),重讀前等 0 / 10 / 30 / 80 / 200 毫秒(各乘 0.5–1.5 的亂數,不與固定節奏的寫入同步;合計最多約 0.5 秒);第一次開始讀之後超過 10 秒就不再開始新的重讀(大檔讀到一半才失敗時,最壞是 10 秒加最後一次讀的時間)。理由(頁面上量到的每次讀取失敗率,見下面「取得檔案到開啟之間不更新畫面」的表):核心實際的節奏約 400 次裡 0–1 次;每 20 ms 附加(比核心密 28 倍)3–5%,重讀 1 次就讀到;每 5 ms 改一次修改時間(密 112 倍)第一次約 19%、重讀的那幾次約 2%,2,000 次裡最多重讀 3 次 —— 6 次在這些條件下都沒有用完過。
    - 只有**讀取端的失敗**才重讀(`isRecordReadFailure`:`read()` 被拒絕、讀到的位元組比 `size` 少、取得檔案失敗)。解析器或進度回呼擲出的例外(內容或程式的事、使用者又選了別的檔案)原樣往外丟;重新取得檔案本身失敗(檔案被刪除、改名、磁碟被移除:`NotFoundError`)就結束;重讀到上限仍失敗也結束(`RecordReadRetryError`)。
    - **取得檔案到開啟之間不更新畫面**(審查後修正)。瀏覽器在 `getFile()` 的當下記下修改時間、開啟時核對,這兩件事之間主執行緒忙多久,檔案被改動的機會就有多大:頁面閒著時約 0.4 毫秒(中位數;九成在 0.7–2 毫秒以內),而狀態列 / 工具列的字每改一次,重播檢視接下來那個畫格主執行緒要忙 5–25 毫秒(Lit 的更新本身只有 0.1–0.3 毫秒;整個畫面跟著更新,沒有再細分是哪一部分),`getFile()` 的回覆排在它後面。原本重播檢視先寫「讀取中…」再取檔案,決定重讀時又先改一次字;現在兩頁的讀取說明都**等讀到第一段(檔案已經開啟)才寫**,取得檔案之前與各次重讀之間畫面不動(檔案輸入選的檔案不能重讀,這段時間與它無關,照舊一選就寫「讀取中…」)。進行中的紀錄拖進頁面(檔案 handle),要重讀的次數 / 載入次數(全部都載入,除了註明的):

      | 條件 | 講評報告頁 | `?mode=replay` | 完整教官站的重播檢視分頁 |
      |---|---|---|---|
      | 每 20 ms 附加一行,修正前 | 11 / 300(審查:9 / 300) | 50 / 300(審查:57、62 / 300;最多重讀 3 次) | 13 / 300(審查:15 / 300) |
      | 每 20 ms 附加一行,修正後 | 9 / 300 | 16 / 300 | 12 / 300 |
      | 每 20 ms 附加一行,修正後,機器同時有 4 個忙迴圈(4 核心) | 12 / 300 | 12 / 300 | 沒有量 |
      | 每 5 ms 只改修改時間,修正前 | 93 / 600(最多重讀 3 次) | 281 / 600(重讀 1–5 次:129、98、46、7、1;審查另一輪 600 次裡有 2 次用完 6 次讀取、顯示「檔案持續被改動…」) | 沒有量 |
      | 每 5 ms 只改修改時間,修正後 | 102 / 600(都是重讀 1 次) | 100 / 600(98 次 1 次、2 次 2 次);另一輪 379 / 2,000(372 次 1 次、5 次 2 次、2 次 3 次) | 99 / 600(最多 3 次) |
      | 真實的核心正在寫的紀錄(E05),修正前(審查量的) | 0 / 400 | 4 / 400 | 1 / 200;連著核心即時畫面 1 / 200 |
      | 真實的核心正在寫的紀錄(E05),修正後 | 1 / 400 | 0 / 400 | 0 / 200;連著核心即時畫面 0 / 200 |

      修正後各列的重讀都是「重讀 1 次就讀到」,除了每 5 ms 那兩列註明的。載入時間的中位數(每 20 ms 附加、300 KB 起跳的紀錄,含拖放):講評報告頁 27 毫秒、重播檢視 60 毫秒;修正沒有加任何等待。
    - 畫面:開啟就失敗的那幾次什麼都還沒有顯示,安靜地重讀(合計最多約 0.5 秒);重讀的那一次讀到第一段之後,狀態列 / 工具列寫「重新讀取 <檔名>…(檔案在讀取時被改動,第 N 次重新讀取)」,8 MB 以上的檔案進度從 0% 重新算、每一格都帶同一句說明。讀到一半才失敗(檔案被截短)時,原本的百分比留到重讀的第一段讀到為止(實測 531 MB 的紀錄:「讀取 … 99%」之後 0.13 秒是「重新讀取 … 1%(…第 1 次重新讀取)」),不會無聲地跳回 0%。重讀期間使用者又選了別的檔案:舊的那一次不再重讀、不報錯,不蓋掉新的紀錄與訊息(重播檢視看載入序號;報告頁看後來的載入是否已經套用)。
    - 退路:沒有 `showOpenFilePicker`(不是安全來源的頁面、非 Chromium 的瀏覽器)、被瀏覽器拒絕、或對話框一開就被取消(100 毫秒內的 `AbortError`:自動化攔截、沒有視窗系統 —— 人按不了這麼快)時,改開檔案輸入自己的對話框,之後不再嘗試。那種 `File` 重讀沒有用,所以**不重讀**,直接顯示中文說明。
    - **在按鈕上按兩下**(審查後修正):對話框還開著時再呼叫 `showOpenFilePicker`,Chromium 約 12–16 毫秒後拒絕(量到兩種訊息:多數是「NotAllowedError: … File picker already active.」,也有「NotAllowedError: … User activation required.」)。原本把這種拒絕也當成「用不了」:這個頁面到重新整理為止都退回一般的檔案輸入(讀取失敗不能重讀),當下還多開一個檔案輸入自己的對話框。現在 `RecordFilePicker` 記著自己開的對話框還沒有結束,這段時間再按只當作沒有選檔(不向瀏覽器要第二個對話框、不停用),選檔由原本那一個對話框交回;不是它開的對話框(瀏覽器回「already active」)同樣不停用。實測(有畫面的 Chromium 跑在沒有視窗管理員的 Xvfb 上,第二下一定送得到頁面;每 20 ms 附加的紀錄):修正前按兩下(間隔 150 / 300 毫秒)兩頁都是停用加一個多出來的對話框;修正後按兩下再從對話框選檔,兩頁各 40 回都載入、每回只呼叫一次 `showOpenFilePicker`、沒有多出來的對話框、之後仍然可用。Windows 的 Edge / WebView2 上第二下會不會送到頁面沒有量。
  - **讀取失敗的說明**(`recordReadErrorText`;兩頁共用,接在「無法載入「檔名」:」/「無法讀取「檔名」:」之後):檔案被改動(`NotReadableError`、讀取端的 `TypeError: network error`、位元組不足)→「檔案在選取後被改動或無法讀取(核心仍在寫入這份紀錄時請重新選取一次,或待練習結束後再開啟)」;檔案不在了(`NotFoundError`)→「找不到檔案(已被刪除、改名或移走,或所在的磁碟已移除):請確認檔案還在之後重新選取一次」;重讀到上限 →「檔案持續被改動,重新讀取 5 次後仍讀不到(請待練習結束後再開啟,或稍後重新選取一次)」;認不出來的讀取失敗 →「無法讀取檔案(請重新選取一次;…)」後面附「原始錯誤:…」;解析器或程式的例外照原樣顯示。
  - **其他讀不到檔案的情形**(實測;「讀取前」= 選取之後、開始讀之前):

    | 情形 | 一般檔案輸入的 `File`(`stream()`) | 檔案 handle(重新 `getFile()`) | 修改前的畫面 → 修改後 |
    |---|---|---|---|
    | 讀取前被刪除、改名,或所在的檔案系統被卸載(tmpfs `umount -l`,隨身碟被拔掉的近似) | `TypeError: network error`(0 位元組;`text()` 是 `NotFoundError`) | `NotFoundError` | 英文原始錯誤 → 檔案輸入:「檔案在選取後被改動或無法讀取…」;handle:「找不到檔案…」 |
    | 讀取前被截短、附加、換成同名的另一個檔案 | `TypeError: network error`(`text()` 是 `NotReadableError`) | 讀到目前的內容 | 英文原始錯誤 → 檔案輸入:「檔案在選取後被改動或無法讀取…」;handle:載入目前的內容 |
    | 讀取途中被刪除、改名、卸載 | 照常讀完(檔案已經開著) | 不需要 | 照常載入(不變) |
    | 讀取途中被截短 | 不報錯、交出一部分就結束(128 MB 的檔案截成 4 KB:交出 29 MB;只截掉結尾 5 KB:比新的大小還少 19 KB)→ 位元組不足,當作讀取失敗 | 重新取得後讀到截短後的內容 | 「檔案在選取後被改動或無法讀取…」(不變)→ handle:重讀後載入 |
    | 讀取途中被附加 | 不受影響 | 不需要 | 照常載入(不變) |

    stream 的錯誤分不出「被改動」與「不見了」(都是 `TypeError: network error`),所以檔案輸入那條路的說明寫「被改動或無法讀取」。以 root 執行的容器裡 `chmod 000` 擋不住讀取,權限被收回的情形沒有量;真的拔掉隨身碟(裝置消失、讀到 I/O 錯誤)也沒有量。
  - **修改後**(同樣的量法):每 20 ms 附加的檔案拖進頁面(檔案 handle),講評報告頁、`?mode=replay`、完整教官站的重播檢視分頁各 300 次(加上先前一輪各 150 次)全部載入;真實的核心正在寫的紀錄拖進頁面,兩頁各 400 次全部載入;真的檔案對話框(`showOpenFilePicker`;同上的 Xvfb)每 20 ms 附加,兩頁各 80 次全部載入。一般檔案輸入那條路(`setInputFiles`)失敗的比例不變(各 300 次:14、7、24 次),訊息改成中文說明。審查後修正之後重量:拖放的數字見上面「取得檔案到開啟之間不更新畫面」的表(全部載入);真的檔案對話框每 20 ms 附加,按一下兩頁各 20 回、按兩下兩頁各 40 回全部載入(重播檢視 60 回共重讀 9 次、講評報告頁 60 回共重讀 3 次 —— 比拖放多,推測是對話框關掉時視窗要重畫,沒有另外驗證);一般檔案輸入各 150 次:講評報告頁 8、`?mode=replay` 11、完整教官站 5 次讀不到,都是中文說明。
  - **重讀不會讓記憶體尖峰加倍**:2 小時的合成核心紀錄(180,000 筆、531 MB)拖進頁面,讀到 80% 時另一個程序把檔案截短 3 KB(Chromium 的 stream 提早結束 → 位元組不足 → 重新取得檔案、從頭重讀)。瀏覽器行程樹 `Private_Dirty` 的尖峰增量(每 100 ms 取樣):重播檢視一次讀成功 +261 / +256 MB、重讀一次 +269 / +261 MB(各量兩次;載入 6.6 / 5.7 秒 → 12.5 / 12.2 秒,常駐都是 +27–29 MB、頁面 heap +9.8 MB);講評報告頁 +284 MB → +295 MB(5.3 → 10.4 秒;常駐 +50 → +52 MB)。被放棄的那一次的解析器與狀態存放沒有人留著,隨著重讀進行被回收。審查後修正之後各重量一次(另外合成的 531 MB、171,375 筆):重播檢視 +235 MB(5.8 秒)→ 重讀一次 +233 MB(10.7 秒),常駐 +7 / +8 MB、頁面 heap +9.5 MB;講評報告頁 +256 MB(4.8 秒)→ +276 MB(9.8 秒),常駐 +53 / +57 MB、heap +34.7 MB。1.35 GB 的紀錄沒有量。
  - **檔案拖到不接受檔案的地方**(主控程序驗收時補):瀏覽器的預設行為是「頁面沒有人接受的檔案,放下去就在這個分頁開啟它」—— 練習進行中,教官站或操船台的畫面會整個被那份檔案的文字取代。現在可以把紀錄檔拖進重播檢視與講評報告頁,拖錯地方(教官站的頁首、「即時」分頁、另一個視窗的操船台)的機會比以前多,所以五個頁面的進入點都裝了防護(`lib/file-drop-guard.ts` 的 `installFileDropGuard`):沒有人接受的檔案拖曳在 `dragover` 取消預設動作、`dropEffect` 設成 `none`(游標是「不能放」,放下去沒有反應);接受檔案的元件(`brm-replay-view`、`brm-report-app`)先取消了預設動作,防護不動它;不是檔案的拖曳不攔。實測(Chromium 153,CDP 的拖放事件,檔案拖到教官站頁首):修改前 `dragover` 沒有被取消、`dropEffect` 是 `copy`(瀏覽器準備開啟檔案);修改後被取消、`dropEffect` 是 `none`,而且不再送 `drop`。**限制**:自動化送的拖放事件不會觸發「在分頁開啟檔案」那個預設行為,所以「頁面真的沒有被換掉」只能在實機以滑鼠拖放確認(Windows 的 Edge / WebView2 也沒有量)。測試:`tests/file-drop-guard.test.ts`(含「每一頁的進入點都呼叫 `installFileDropGuard()`」—— 新增頁面時漏掉會失敗)、端對端 `02-instructor`「檔案拖到不接受檔案的地方…」。
  - 測試:`tests/record-source.test.ts`(重讀的每一種情形 —— 第一次 `read()` 就失敗、讀到一半失敗、每次都失敗、超過時間、解析器與進度回呼的例外、截短、不能重新取得的來源、檔案不見了、被後來的載入取代 —— 以及說明文字、檔案對話框、拖放;15 項,含審查後修正的「對話框還開著時又被呼叫」)、`tests/replay-view-load.test.ts` 與 `tests/report-record-stream.test.ts`(兩頁各 9 項:重讀後的畫面與一次讀成功時相同、進度與說明、上限、換檔案、對話框與退路、拖放,以及審查後修正的兩項 —— 每一次取得檔案的當下還沒有為這次載入改過字也沒有排著的重繪、在按鈕上按兩下);每一項都在複本上把修正的對應處換掉確認會失敗(實作 21 種換法,審查後修正另 11 種)。端對端:`07-report`「核心仍在寫入的紀錄…」改以拖放開啟每 20 ms 被附加的紀錄(修改前以 `setInputFiles` 開,重複 100 次有 7 次第一次失敗;修改後 100 次都一次通過),另加「一般的檔案輸入選的紀錄在選取後被改動…」;`02-instructor` 加「重播檢視開啟核心仍在寫入的紀錄…」(審查後修正:另外記下每一次 `getFile()` 當下工具列的讀取說明,必須都是空的;拿去跑修正前的建置,五次都是「讀取中…」而失敗)。
- 核心仍在寫入的紀錄**不一定記得住**(與原本存整份文字不同;與上一項是兩回事 —— 這裡是載入之後另存到 IndexedDB 的那一步):Blob 的內容在 IndexedDB 交易提交時才寫入,這時檔案又變動了,瀏覽器就讓交易中止(Chromium:請求的 `onsuccess` 先觸發,之後 `DataError: Failed to write blobs (InvalidBlob)`;實測每 15 ms 附加一行時 5 次都中止,每 30 ms 時有時寫得進去)。`IdbKvStore` 的寫入因此以**交易的 `oncomplete`** 為準(`onabort` / `onerror` 拒絕);另存失敗(含儲存空間不足)時報告照樣載入,但清掉先前記下的那一份(否則重新整理會還原成前一份、別的練習的紀錄而沒有任何訊息),狀態列在「已載入…」之後寫明「這份紀錄未能另存於瀏覽器…重新整理後請重新開啟檔案」。無痕視窗(IndexedDB 只在記憶體)存的是原檔案的參照:寫得進去,但檔案之後又變動時重新整理讀不到(`TypeError: network error`)——顯示「無法還原先前載入的紀錄…請重新開啟檔案」並清掉那一份。練習結束、檔案不再變動後開啟就沒有這些情況。
- 評估表、BRM 標記、名冊、班次、教官與證書等小檔案:分段解析時辨識出頂層 `format` 後,以整份文字照舊匯入。8 MB 以上的檔案讀取中在狀態列顯示百分比。
- 讀取中**定時讓出主執行緒**(`forEachBlobTextChunk`:每累計 50 ms 的工作排一個 `MessageChannel` 巨集任務再繼續):`await reader.read()` 本身不保證讓出——檔案已在快取時資料一直備妥,等待只經過微任務,整個讀取會是一個長任務,頁面沒有回應、進度也畫不出來。實測(真實 Chromium,頁面內 50 ms 計時器與 `requestAnimationFrame`;`build/tmp/r30b/fix/probe-yield.mjs`):30 分鐘核心紀錄(337 MB)讓出前全程 2.5–2.8 s 中最長停頓 2.5–2.6 s、只畫得出「100%」,讓出後全程 2.4–2.7 s(沒有變慢)、最長停頓 144–168 ms、畫出 40–44 個不同的百分比;2 小時教官站紀錄(20 MB)最長停頓 337–377 ms → 150–177 ms(最後一段是套用紀錄與重畫報告,不在讀取迴圈內)。
- 量測(真實 Chromium,瀏覽器行程樹 Private_Dirty 的尖峰增量,每 100 ms 取樣;同一支探針分別對修正前後的建置跑;探針與原始數字在 `build/tmp/r30b/`,不進版控):

  | 情境(7200 筆 E02 的教官站紀錄) | 修正前 | 修正後 |
  |---|---|---|
  | 教官站按「講評報告」(24.8 MB,常駐設定檔) | +254 MB;報告頁 heap +23.2 MB | +104 MB;+3.5 MB |
  | 同上(20.9 MB,無痕視窗:IndexedDB 在記憶體) | +259 MB;+19.8 MB | +85 MB;+3.3 MB |
  | 報告頁「開啟檔案」(24.8 MB,常駐設定檔) | +280 MB;heap 24.8 MB | +36 MB;4.4 MB |
  | 重新整理後還原(24.8 MB,常駐設定檔) | +186 MB | +65 MB |
  | 核心紀錄 30 分鐘(337 MB、45,000 筆狀態) | +2,371 MB、5.8 s、heap 258 MB | +156 MB、2.8 s、heap 11 MB |
  | 核心紀錄 2 小時(1.35 GB、180,000 筆狀態) | 1.5 s 後分頁當掉(已 +1.28 GB) | 9.2 s 載入、+265 MB、heap 37 MB |

  「講評報告」剩下的約 +100 MB 裡,教官站自己組 Blob(約 25 MB 的字串片段)、交接 Blob 在瀏覽器程序的暫存與新分頁本身的開銷不屬於讀取端;報告頁單獨讀同一份紀錄是 +36 MB(多為尚未回收的解析垃圾,強制 GC 後 heap 4.4 MB)。報告的 HTML 與 A4 PDF(頁數、文字與排版、每頁點陣圖;頁面時鐘固定)前後逐一相同(2 小時教官站紀錄、E05 與 E07 核心紀錄)。

| 分頁 | 內容 |
|---|---|
| 講評報告 | 頁首「中塑海運內部訓練」+ 課程名稱與版本 + 報告編號;**一、練習資訊**(練習編號/情境、船、裝載、日期、情境時刻、時長、種子、動力學模型、紀錄來源、狀態雜湊/紀錄 SHA-256、倒帶次數、教官、參與者與角色);**二、自動量測與評分**(核心 summary:分數/及格線/通過或硬性失敗、硬性失敗、必要事件、容許帶、故障應變與警報確認時間、警報/BNWAS、會遇、航跡、UKC、操縱;無 summary 時本地推導);**三、操縱量測與試俥目標比較**(summary 有 `manoeuvres[]` 時,F01–F03:量測/目標(範圍目標顯示上下限)/偏差/公差/判定(公差內、超出公差、條件不可比)/資料品質(實測、海報讀值、估計值));**事件時間軸**(核心事件 + BRM 快速標記,依時間;最多 400 列);**行為標記評估**(每位受評者主要評估員的表、類別平均、缺失分類統計、雙評一致率,以及 STCW 準則 → 要素對應表);**講評紀錄**(第 8.4 節五段 + 教官總評;空白段落印書寫格線);**參數集版次與來源文件**(參數集 id/版次/路徑/SHA-256、來源程序文件編號與版次/條款、引用參數);簽名欄。「加入課程班次紀錄」把本練習寫進班次(出席 = 參與者中有學員 ID 者;完成 = 核心 summary 已定稿 `final` 或該學員主要評估員的評估表完整且合規;未完成的評估表在按鈕上標示份數,加入後不計入行為標記分數、標「評估表未完成」) |
| 行為標記評估表 | 每位受評者一份(或「團隊」);十五要素各顯示 **1/3/5 分行為錨定描述**與對應 STCW 準則(滑鼠停留看條文),1–5 分按鈕(再按一次取消);觀察(時刻 `HH:MM:SS` / `MM:SS` / 秒 + 描述)、SIRE 2.0 缺失(硬體/程序/人員,人員再分熟悉度、任務設計、設備、緊張/語言、疲勞)、評語;「新增觀察」的時刻預設空白,須填實際觀察時刻或由 BRM 快速標記帶入;須先載入練習紀錄才能新增評估表;沒有紀錄鍵的評估表(舊版未載入紀錄時建立、或匯入的表缺 `record.key`)不列入任何報告或班次,載入紀錄後評估表分頁提示「綁定到目前紀錄」。**表單驗證**即時顯示:≤ 2 分缺時間戳或觀察描述、人員缺失缺子類、分數不是 1–5 整數、評估員未填為錯誤;未評分、≤ 2 分未標缺失類型、觀察時間超出練習時長為提醒。各類別上方列出該類 BRM 快速標記,選要素按「帶入」成為觀察證據(同一標記不重複帶入)。雙評:新增或匯入同一受評者的「第二評估員」表即顯示一致率(±1 分內比例,目標 ≥ 80%;兩表都評完十五項才判定「達成/未達成」,否則顯示「未完成(缺 n 項)」)、完全一致數、需協調的要素與提醒(不同紀錄、同一評估員、錨定版本不同)。列印版每要素含錨定描述 |
| 個人訓練紀錄 | 課程班次欄位(班次編號、課程名稱/版本、第 8.0 節訓練形式、船、日期、教官、評估員、設備配置、課後評估)、學員名冊(ID、姓名、職級、法定證書到期日;匯出/匯入名冊 JSON)、練習與出席(日期、時數、各學員出席/完成勾選)。列印**每位學員一份**(選「全部」時每人分頁):紀錄編號 `<班次編號>-<學員 ID>`、課程名稱與版本、日期與時數(出席/本期)、出席與完成之練習編號、教官與評估員、評估結果摘要(自動評分(輔助,團隊層級)、行為標記平均/最低(評估表未完成時印「評估表未完成」)、**評估員判定**(通過/未通過)與**備註**、報告編號;判定與備註在本分頁「評估員判定與備註」表輸入,R9),並固定載明「**中塑海運公司內部訓練紀錄,非依《船員訓練檢覈及申請核發證書辦法》核發之專業訓練證書**」(第 9.1 節原文;`INTERNAL_TRAINING_STATEMENT`) |
| 教官與證書(`?tab=admin`) | (a)教官資格紀錄:姓名、STCW A-I/6 訓練師資格(課程/日期)、評估者資格(A-I/6 第 7–8 段;課程/日期)、該型模擬器實務經驗、評估者校準紀錄(日期、基準錄影、一致率;≥80% 方可獨立評分、逾一年提示再校準)、資格到期日;(b)學員證書效期**雙軌追蹤**:法定證書(STCW 類別、號碼、到期日,與名冊的證書到期同步)與公司 BRM 複訓到期日(上次完成 + 5 年;「對齊換證」改為與法定到期同步),依最近到期日排序並標示已逾期 / 90 天內 / 180 天內;(c)**複訓排程**:由到期日產生季度建議(到期前 90 天;逾期者排本季),匯出 CSV/JSON。資料另存於 IndexedDB `admin` 存放區(`src/report/admin-records.ts`、`report-store.ts`),「匯出 JSON」可搬到另一台教官筆電、「匯入 JSON」取代;教官資格與證書效期另有 CSV;文字欄位皆有公式注入防護。列印版為一張 A4 文件(三節 + 簽名欄)。 |
| 課程班次紀錄 | 開課日期與時數、參訓學員與職級、授課教官、使用之情境與設備配置、出席矩陣(每列一位學員、每欄一個練習,完成/出席/—;每張表最多 10 個練習,不隨學員數加寬 A4)、課後評估;匯出 **CSV**(UTF-8 BOM)與 **JSON**,可匯入 JSON;匯出前檢查(缺班次編號、課程版本、無學員、重複 ID、練習無出席或時數) |

**列印 / 另存 PDF**:按「列印 / 另存 PDF」→ 瀏覽器列印對話框選「另存為 PDF」即離線產生 PDF(檔名預設為「講評報告-<報告編號>」等)。`@media print` 只印目前分頁的 `.sheet`(工具列與編輯區不印),A4、邊界 16/13 mm;`@page` 邊界方塊每頁印頁首「中塑海運內部訓練」與課程版本、頁尾分頁名稱與「頁碼 / 總頁數」(Chromium 131 以上;WebView2 相同);表頭每頁重複、表列不跨頁切斷。以 Playwright(Chromium,`page.emulateMedia({media:'print'})`)截圖並以 `page.pdf` 輸出檢查:E07 講評報告 5 頁、評估表 3 頁、3 位學員的個人訓練紀錄各 1 頁、班次紀錄 1 頁,1366×768 無水平捲動,console 無錯誤。

**錨定描述**(`src/report/behavioural-anchors.json`,版本 `0.1.0-draft`,`status: draft`,「**草案,待訓練負責人核准**」):五大類 × 三要素(類別 id 與 BRM 快速標記相同)、每要素 1/3/5 分描述與 STCW 對應(`BRM1`–`BRM5` = A-II/1 BRM 五項評量準則,`LT1`–`LT8` = A-II/1、A-II/2 領導與團隊合作八項準則;條文為規劃書第 2.1 節中文整理,原文待核對)、SIRE 2.0 缺失分類、`lowScoreThreshold: 2`、`agreement: {tolerance: 1, target: 0.8}`。核准後改 `version`(例如 `1.0.0`)、`status: approved`、`approvedBy` / `approvedDate`;評估表記下所用版本(`anchorsVersion`),雙評時版本不同會提醒。第 8.2 節要求錨定描述或評估表改版時重做校準。

**檔案格式**(皆為 JSON;`src/report/*.ts`):

| format | 內容 | 例 |
|---|---|---|
| `simosa-brm-marker-form`(單張)/ `simosa-brm-marker-forms`(整包 `{forms: [...]}`) | 評估表 | `{"format":"simosa-brm-marker-form","version":1,"anchorsVersion":"0.1.0-draft","formId":"F…","record":{"key":"sha256:502CC5…","scenarioId":"E07_steering_failure","shipId":"FSB1"},"trainee":{"id":"T001","name":"王大明","rank":"船長","role":"master"},"assessor":{"name":"陳船長","role":"primary"},"assessedUtc":"…","ratings":[{"elementId":"communication.closedLoop","score":2,"observations":[{"t_s":181,"text":"右舵 10 未複誦","markerId":5,"polarity":"delta"}],"deficiency":{"type":"human","humanFactor":"stressLanguage"},"comment":""},…],"overallComment":""}` |
| `simosa-brm-roster` | 學員名冊 | `{"format":"simosa-brm-roster","version":1,"trainees":[{"id":"T001","name":"王大明","rank":"船長","certificateExpiry":"2029-03-31"}],"staff":[{"name":"陳船長","role":"instructor"},{"name":"林船長","role":"assessor"}]}` |
| `simosa-brm-course-session` | 課程班次紀錄(匯出時另附 `exportedUtc`、`statement`、`totalHours`) | `{"format":"simosa-brm-course-session","version":1,"sessionId":"BRM-FSB1-2026-01","courseName":"中塑海運 BRM 內部訓練課程","courseVersion":"1.0","trainingForm":"full","shipId":"FSB1","startDate":"2026-10-17","endDate":"2026-10-17","instructors":["陳船長"],"assessors":["林船長"],"equipment":"…","trainees":[…],"exercises":[{"exerciseNo":"E07","scenarioId":"E07_steering_failure","date":"2026-10-17","hours":1,"recordKey":"sha256:502CC5…","reportNo":"RPT-20261017-E07-502CC5","instructor":"陳船長","assessors":["林船長"],"equipment":"…","attended":["T001","T002"],"completed":["T001","T002"],"results":{"T001":{"score":85,"passed":true,"hardFailed":false,"markerMean":3.53,"markerMin":3,"formId":"F…","verdict":"pass","remark":"…"},"T002":{"score":85,"passed":true,"hardFailed":false,"formId":"F…","formIncomplete":true}}}],"evaluation":"問卷平均 4.5/5"}` |

班次 CSV 欄位(一列 = 一位學員 × 一個練習;學員無練習時一列,練習欄空白):`sessionId, courseName, courseVersion, trainingForm, shipId, startDate, endDate, sessionHours, instructors, assessors, traineeId, traineeName, rank, exerciseNo, scenarioId, exerciseDate, exerciseHours, exerciseInstructor, exerciseAssessors, equipment, attended, completed, score, passed, hardFailed, markerMean, markerMin, markerFormComplete, verdict, remark, reportNo, individualRecordNo, evaluation`(`attended`/`completed`/`passed`/`hardFailed` 為 Y/N;`markerFormComplete` 有主要評估員評估表時 Y/N;`verdict` 為 `pass`/`fail`(評估員判定,空白 = 未判定);多值以「; 」分隔)。文字欄位以 `=`、`+`、`-`、`@`、Tab、CR 開頭時前加單引號 `'`(防 Excel 公式注入;BRM 標記 CSV 的備註同);匯入班次 JSON 時單行欄位的控制字元換成空白,頁首 `@page` 字串另做 CSS 跳脫。

**識別與預設值**:紀錄鍵 `recordKey` = 核心紀錄 `sha256:<footer.sha256>`,教官站紀錄 `<情境 id>@<startedUtc>`(舊紀錄無 `startedUtc` 時 `<情境 id>@<createdUtc>`;評估表、報告欄位、班次練習依此對應,同一練習再按「講評報告」或另外下載的紀錄都對得上);報告編號預設 `RPT-<本地日期>-<練習編號>-<6 碼>`(核心紀錄取 SHA-256 前 6 碼,教官站紀錄取紀錄鍵 FNV-1a 雜湊前 6 碼;日期與班次練習日期同為本地日期,依 `startedUtc ?? createdUtc`);練習編號由情境 id 前綴取得(`E07_steering_failure` → `E07`);練習預設時數 = 執行時間 + 0.75 h(簡報 + 講評,第 8.1 節標準流程)進位到 0.25 h,可在出席表修改。自動評分為團隊層級並僅作輔助(第 8.3 節);個人判定由評估員填「通過/未通過」與備註(R9);未通過者的補訓與複查流程未定(D20),個人紀錄不顯示「補訓中…」等狀態。

**限制**:不含錄音錄影與語音轉文字;報告與紀錄未簽章(第 5.5 節紀錄包待做);教官資格紀錄、證書效期雙軌追蹤與訓練排程、xAPI/SCORM 未實作;IndexedDB 只在該瀏覽器,換機請匯出 JSON。

## 警報管理(BAM)與 BNWAS(`docs/design/sensors-alerts.md`)

C# SimCore 的感測器故障層、警報管理(MSC.302(87))與 BNWAS(MSC.128(75))在網頁端的對應;Python 參考伺服器不輸出這些欄位,兩頁會標「核心未回報」並停用相關按鈕。

**狀態解析**(`src/types/alerts.ts`、`src/lib/alerts.ts` 的 `applyAlertBlocks`,由 `state-parser` 呼叫;重播檢視也解析):

| 欄位 | 網頁端型別 | 說明 |
|---|---|---|
| `alerts[]` | `AlertItem[]`(`state.alerts`,無警報時 undefined) | `id`、`number`(ALR 編號)、`priority`(emergencyAlarm/alarm/warning/caution)、`category`、`source`、`state`(activeUnacknowledged/activeSilenced/activeAcknowledged/rectifiedUnacknowledged)、`text`、`raisedAt_s`、`acknowledgedAt_s?`、`silencedUntil_s?`、`escalated`、`count`、`audible`;解析後依 `sortAlerts`(優先序 → 成立時間 → 編號,與核心相同)排序 |
| `bnwas` | `BnwasStatus` | `mode`(off/auto/on)、`active`、`stage`(0–3)、`remaining_s?`、`dormant_s` |
| `truth` | `TruthState` | 真值 heading/pos/cog/sog/stw/depthBelowKeel、`headingError_deg`(指示 − 真值,右正)、`positionError_m`;**只在教官站顯示** |
| `sensors` | `SensorStatus` | `headingValid`/`positionValid`/`depthValid`/`stwValid`、`magneticHeading` |
| `autopilot` | `AutopilotStatus` | `enabled`、`setHeading`、`rotLimit_degPerMin`、`available` |

舊狀態沒有這些欄位時為 undefined、不記「資料可疑」;型別錯誤才記入 issues。頂層 heading/pos/cog/sog/stw/depthBelowKeel 一律是**指示值**。

**操船台(`index.html`)**:

- 中間列右側新增警報欄:上方 `<brm-bnwas>`(模式、休眠期、階段、距下一階段倒數、休眠進度條、「重設」送 `bnwasReset`;第 1 階段黃、**第 2 階段以上整格紅色閃爍**;學員端沒有模式開關,實船受鑰匙/密碼保護),下方 `<brm-alert-panel>` 中央警報面板。
- 警報清單依優先序與時間排序;圖示依 IEC 62288 / MSC.302 的概念自繪(`src/components/alert-icon.ts`,非型式認可圖形):**alarm 紅色三角形、warning 黃橙圓形、caution 黃色方形**,緊急警報加外框;**未確認閃爍、caution 不閃**;靜音中加「喇叭 + 斜線」並顯示剩餘秒數;已解除未確認加打勾;已確認不閃。每列「確認」送 `alertAcknowledge {id}`(caution 不需確認、無按鈕),標題列「靜音 30s」送 `alertSilence`、「全部確認」送 `alertAcknowledge`。
- **聲響**(`src/lib/alert-sound.ts`):依 `audible` 警報的最高優先序以 Web Audio 發短嗶聲(緊急警報連續、alarm 三短聲每 2 s、warning 兩短聲每 6 s、caution 無聲);核心靜音後 `audible` 變 false 即停。瀏覽器要求互動後才可發聲,第一次點擊/按鍵才建立 AudioContext。面板的「聲響 開/關」是本頁設定(預設開,存 localStorage `simosa-brm.instruments.alertSound`),不送核心。
- 標題列顯示「警報未確認 n」與「BNWAS 第 n 階段」(第 2 階段以上)。
- 只記錄、但有警報的故障(第三十三輪):教官注入 `fireAlarmEngineRoom`(E19)時警報面板出現 alarm「機艙火警」(015,來源「火警」)、`cargoHeatingFailure`(E21)時出現 warning「貨物加熱系統故障」(016,來源「貨物」);兩者的轉移選單沒有「機控室」。目錄在 `src/lib/alerts.ts` 的 `ALERT_CATALOGUE`(與 `src/SimCore/Alerts/AlertCatalogue.cs` 同順序,vitest 比對),示範模式注入時同樣成立。
- 只記錄、在 ECDIS 頁有表現的故障(第三十四輪;`docs/design/ecdis-lite.md` 第 6.1 節):`ecdisAlarmFlood` 在 ECDIS 頁本地警報清單產生一段 180 s 的假警報發作(12 筆,與真實條件同格式,成立 12 s、消失 8 s 交錯;清除故障時立即解除;情境再注入同一故障時重新開始一段)、`ecdisFreeze` 使 ECDIS 頁停止套用新狀態(連線燈照常「已連線」、不顯示逾時或凍結,本地操作與確認既有警報仍可;清除後恢復)、`aisFailure` 使 ECDIS 頁不顯示任何 AIS 目標(不退回真值)並在頂列顯示「AIS 無資料」與本地警告一筆(雷達服務的 AIS 報告為空、NMEA 閘道停送 VDO/VDM)。畫面不顯示故障名稱;教官站的 ECDIS 鏡像(同一頁面)表現相同。駕駛台頁(`index.html`)對這三種故障沒有變化。
- conning 條依 `sensors.*Valid` 標「無效」並淡化保持的最後值:HDG(電羅經)、STW / SOG / COG(計程儀 / GNSS)、UKC(測深儀,無效時不觸發 UKC 警報)、LAT/LON(GNSS 無效)。
- 自動舵面板(第三十二輪起跟著核心):開 / 關、設定航向、ROT 限制顯示核心 `state.autopilot` 的值 —— 情境時間表或教官站接上的自動舵在面板上就是「開」與核心的設定航向,核心脫開(`autopilotTripped`)或教官站關閉時面板跟著關;本頁按下開關、±1/±10、ROT 限制後送出指令,核心在 2 s 內回報前面板先顯示送出的值(避免來回跳動),2 s 內沒有回報就回到核心的值;核心在這期間脫開(`available = false`,電羅經 / 自動舵失效)或拒絕指令(`commandRejected`,例如應急操舵中要求接上)時立即以核心為準(舵輪不被鎖住)。未開啟時可先調 ROT 限制,按「開」時一起送出;按「開」時設定航向一律取現在的電羅經航向(避免瞬間大轉向;未開啟時調的設定航向不會送出),接上後再調。`autopilot.available = false` 時「自動舵 不可用」並停用開啟。conning 條「設定」也依 `state.autopilot`(核心沒有 `autopilot` 欄位時,例如 Python 參考伺服器,沿用本頁送出的值)。

**教官站(`instructor.html`)** 中欄下方新增兩個面板(寬度 > 1440 px 三欄、≤ 1440 px 兩欄,放不下時捲動):

- `<brm-alert-monitor>` 警報 / BNWAS:現行警報(唯讀狀態 + 「代為確認」送 `alertAcknowledge {id}`、「全部確認」、「靜音 30 s」)、BNWAS 狀態與各階段次數(由事件流 `bnwasStage`/`bnwasReset` 計數)、**模式切換**「關 / 自動 / 開」送 `bnwasMode`(可填休眠期 180–720 s,空白不變更)、重設;**警報歷史**由事件流 `alertRaised/Silenced/Acknowledged/Rectified/Escalated` 推得(最新在上,含確認耗時,> 30 s 橙色、未確認紅色)。簡化教官模式側欄放 `compact` 版(現行警報 + BNWAS 列)。
- `<brm-sensor-truth>` 真值 vs 指示值:航向(電羅經)、磁羅經、位置(GNSS,ENU 公尺)、COG、SOG、STW(計程儀)、龍骨下水深的指示/真值/差距;該感測器有相關故障、旗標無效,或差距超過門檻(航向 1°、位置 30 m、速度 0.3 kn、水深 0.3 m)時整列標紅;另列核心自動舵狀態,與主機起動空氣「起動空氣:剩 N / 上限 次」(第三十八輪;`lib/starting-air.ts`,剩 ≤ ceil(上限 / 3) 標紅;上限由 `ship-config.ts` `maxConsecutiveStarts` 推得,No.2 用假設 19;沒有 `engine.startsRemaining` 的舊紀錄不顯示,Python 參考伺服器來源加註不模擬消耗)。簡化模式執行中在下方「凍結 / 結束練習」右邊說明的第二行同樣顯示「起動空氣:剩 N / 上限 次」(第三十八輪時不放頂列:那時頂列在 1093×614 會多折一行、VHF PTT 要捲動 —— 第三十九輪頂列固定一行,讀數仍留在下方說明;不放側欄:1280×720 時在側欄的可見範圍外;`docs/design/web-layout.md` 第 2.3 節)。學員駕駛台不顯示數值,只有警報 `startAirLow`「起動空氣低壓」與主機方塊的「故障」。
- 故障面板改以 `src/Contracts/fault-catalogue.json` 為目錄(建置時匯入;標籤、練習、警報優先序、參數):核心會改變行為的故障為按鈕(附「警報 / 警告」標記),只記錄者收在「其他故障(僅記錄)」選單;「參數注入」可填 gyroDrift `rate_degPerMin`、gpsJump/gpsOffset `distance_m`/`bearing_deg`/`ramp_s`、logFailure `bias_kn`/`factor`,送 `{"type":"injectFault","args":{"name":"gyroDrift","args":{"rate_degPerMin":-1}}}`(不填參數時仍送 `value` 字串)。
- 時間表面板的確認快速鈕多一個「羅經比對異常」(`acknowledge {kind: gyroCheck}`,E08)。
- 事件流:警報/BNWAS/自動舵脫開事件有中文說明(`alertEventLabel`),alarm 成立/升級與 BNWAS 第 2 階段以上紅、warning 成立與第 1 階段/自動舵脫開橙;`commandRejected` 的 `autopilotUnavailable`、`unknownAlert` 顯示原因,並標到對應的教官指令。
- 講評摘要(核心 summary 優先):新增「警報與 BNWAS」段 —— 成立/確認/未確認/升級/靜音次數、平均與最長確認時間、BNWAS 第 1/2/3 階段次數與重設次數、每筆警報紀錄(確認耗時、升級、解除時刻);故障應變列加「警報確認 +n s」(`faultResponses[].alertAckDt_s`)。

**示範模式**(`src/demo/demo-alerts.ts`,**假的**,只供離線預覽,不是核心實作):`DemoSource` 預設開啟(`DemoSim` 預設關,以維持既有測試的事件序列)。
- 示範假警報:4–150 s「航向監視:電羅經與磁羅經差異(示範假警報)」warning(未確認 300 s 會升級為 alarm)。
- BNWAS:模式開、休眠 180 s,開始時休眠期已過 170 s → 約 10 s 第 1 階段、25 s 第 2 階段(警報升級為 alarm)、115 s 第 3 階段,第 3 階段 30 s 後由示範**自動重設**(`bnwasReset {by: demoAutoReset}`)形成循環;舵令/車令/側推/自動舵/操舵模式/警報確認或靜音皆重設 BNWAS(與核心相同)。
- 故障類警報(依警報目錄 001–014)與 MSC.302 狀態機:確認、靜音 30 s 後重響、已解除未確認、確認後移除;BNWAS 警報重設即解除。
- 感測器故障改變指示值並輸出 `truth`/`sensors`/`autopilot`:gyroDrift(自動舵跟隨指示航向、真航向偏離)、gyroFreeze、gyroFailure(自動舵脫開、不可再啟用,`commandRejected {reason: autopilotUnavailable}`)、gpsJump/gpsOffset/gpsFailure、echoSounderFailure、logFailure;未知警報 id 回 `commandRejected {reason: unknownAlert}`。

**與規範/核心的差異**(同設計文件第 9 節):責任轉移(responsibility transferred)與 Category A 只能在相關工作站確認未實作(任一站可確認);BNWAS 第 3 階段仍為 alarm;圖示與聲響只是 IEC 62288 / MSC.302 的概念示意,非型式認可的圖形與聲音特性。

畫面以 Playwright(Chromium,1366×768 與 1920×1080,示範模式)檢查過:無水平捲動、console 無錯誤。

## 拖船、錨與繫纜(`docs/design/physics-tugs-anchors-mooring.md`)

C# SimCore 物理第 2 階段(拖船 T 項、錨與錨鏈 A 項、碰墊與繫纜;規劃書第 6.2 節、第 8.1 節 E12–E14、第 8.3 節第 4 類)在網頁端的對應;Python 參考伺服器不輸出這些欄位、這三個指令回 ok=false。

**狀態解析**(`src/types/external.ts`、`src/lib/external-forces.ts` 的 `applyExternalForceBlocks`,由 `state-parser` 呼叫;重播檢視也解析):`state.tugs[]`(模式、狀態、實際出力 t、實際/命令方向(相對船艏)、出力令、效能、繫柱拖力、斷纜、示意位置)、`state.anchors[]`(依左、右排序;鏈長 m/節、最大鏈長、錨鏈孔張力/水平張力、躺底長、抓地力、剎車、鏈端、錨位)、`state.berth`(碼頭硬接觸、受壓碰墊、各纜狀態/張力/MBL/繫船柱/未受力纜長)。**舊狀態沒有欄位時為 undefined、不記「資料可疑」、面板不顯示**;型別錯誤才記入 issues。

**指令**(對外度/噸/公尺;`command.schema.json` `$defs`):

| 指令 | 來源 | 例 |
|---|---|---|
| `tugControl` | 教官站拖船面板(模式鈕附上方向/出力草稿;轉盤放開、方向欄 change、出力滑桿 change 時單獨送該欄位) | `{"type":"tugControl","args":{"id":"TG1","mode":"push","direction_deg":270,"power_pct":50}}` |
| `anchor` | 錨面板(目標鏈長以節送 `targetLength_shackles`;空白 = letGo/veer 到鏈端、heave 收妥) | `{"type":"anchor","args":{"side":"starboard","action":"letGo","targetLength_shackles":4}}` |
| `mooring` | 繫纜面板(依動作只放相關欄位;slack 預設 2 m) | `{"type":"mooring","args":{"lineId":"HEAD","action":"makeFast","bollard":"B6"}}` |
| `injectFault tugLineBreak` | 拖船面板「斷纜故障」鈕 | `{"type":"injectFault","args":{"name":"tugLineBreak","args":{"id":"TG2"}}}` |

`direction_deg` 是**作用於自船的力方向**,相對船艏順時針(000 向前、090 向右舷、180 向後、270 向左舷)。

**教官站(`instructor.html`)**:

- `<brm-tug-panel>`:每艘拖船一張卡 —— 狀態(出力中綠、帶纜/換位中黃、拖纜斷裂紅底)、實際出力 / 繫柱拖力、方向(實際 → 命令)、出力令、效能(< 60 % 標示);推頂/拖拉/待命/解纜四鈕(情境 `modes` 不含者停用;斷纜時「拖拉」提示會被拒)、力方向轉盤(船形朝上;點選/拖曳設定、方向鍵 ±5°、Enter 送出;綠線 = 實際、虛線 = 命令、藍點 = 草稿;只有放開 pointerup 才送出,系統取消 pointercancel / lostpointercapture 只還原草稿)、方向欄、出力滑桿(5 % 一格)、斷纜提示與「斷纜故障」鈕。草稿只在編輯中與「已送出、核心尚未回報」時蓋過 state:state 的命令值與送出值一致、或約 2 s(50 次狀態更新)仍未一致(例如被拒)即丟棄,拖船 id 集合改變或教官站重設/載入情境/倒帶/切換來源(`epoch` 遞增)時清空,之後模式鈕附上的方向與出力一律取 state 的命令值。
- `<brm-anchor-panel>`:左/右錨卡 —— 狀態(抓住綠、送出/起錨/離底黃、走錨紅框紅底)、鏈長「n 節(m)/ 最大節數」、張力(水平)、躺底長、抓地力、剎車;水平張力 / 抓地力比例條(≥ 80 % 黃、走錨紅);目標(節)輸入與 拋錨/鬆鏈/起錨/剎車/放鏈 五鈕(明顯會被核心拒絕者停用並附原因:收存時鬆鏈/起錨/剎車、著底(含起錨中 heaving,即使鏈已上下直立、躺底長 0)或送出中再拋、鏈端時鬆鏈/放鏈)。
- `<brm-mooring-panel>`:泊位名稱、碼頭硬接觸警示、受壓碰墊(壓縮 % 相對額定壓縮:< 60 % 綠、60–100 % 黃、過載紅;反力 kN)、各纜張力條(相對 MBL:< 50 % 綠、50–80 % 黃、≥ 80 % 或斷裂紅;**假設**:以 MBL 50 % 為一般工作上限)、繫船柱選單(泊位幾何)+ 帶纜、目標張力 + 絞纜、放出長度 + 鬆纜、解纜。
- 版面:拖船(情境有拖船時)與繫纜(有泊位時)面板排在中欄下方最前面;錨面板在錨使用中、情境初始已錨泊或有泊位/拖船時排前面,否則排在最後(核心有錨資料時一律輸出 anchors,不擠下警報監看)。
- 簡化教官模式執行畫面:情境有拖船時側欄多一個**精簡拖船令**面板(`compact`:每艘一列,推頂/拖拉/待命/解纜、向前/向右舷/向後/向左舷、25/50/75/100 %;預設鈕以 state 的命令值標示選取;供引水人/船長下拖船令的情境)。
- 航跡圖(兩頁共用 `<brm-track-plot>`):碼頭線(硬接觸時紅)、碰墊(碼頭面向水域突出的矩形,受壓時依壓縮比例著色、標 `F06 21%`)、繫船柱、纜繩(導纜孔 → 繫船柱,依張力/MBL 著色、絞/鬆中虛線、標張力)、拖船示意位置(◆,拉時畫拖纜)與作用於連接點的力向量(長度 ∝ 出力)、錨位(⚓)與錨鏈(錨鏈孔 → 錨;抓住綠、走錨紅)。泊位幾何由情境 `berth`(`file` + `id` 以建置時匯入的 `data/areas/*.json` 解析;重播時用紀錄 header 內嵌的 `berth.definition`)以 **WGS-84 曲率半徑**換算(與核心 `LocalTangentPlane` 相同);船體具名點(fwd/aftPort…)與錨鏈孔估計式同核心,錨鏈孔優先用 particulars `anchors.hawsePipe`。
- 事件流與教官指令紀錄:新事件 `tugCommand`、`tugLineParted`、`anchorLetGo`/`anchorCommand`/`anchorBroughtUp`/`anchorDragging`/`anchorHolding`/`anchorAweigh`/`anchorHoused`/`anchorChainFullyOut`/`anchorBrakeSlipping`/`anchorWindlassStalled`、`fenderContact`、`quayContact`、`mooringCommand`、`mooringLineParted` 有中文說明;斷纜、走錨、碼頭硬接觸、碰墊過載為 alarm(紅),剎車滑出/絞盤停轉/鏈端與接觸法向速度 > 0.15 m/s 的碰墊接觸為 warning(**假設**門檻,待公司程序參數集);`commandRejected` 的 19 種外力拒絕原因(`externalForcesUnsupported`、`unknownTug` … `mooringLineParted`)以中文顯示並附對象(拖船 id / 左右錨 / 纜 id)。

**操船台(`index.html`)**:航跡圖左上角浮貼 `<brm-external-readout>`(不佔中央警報面板高度):錨(兩錨收存時一行;使用中顯示狀態、鏈長、張力,走錨紅)、拖船(狀態、出力 t、方向與口語「向左舷」等,斷纜紅);**接近泊位時**(船舯距碼頭面 < 500 m;沒有泊位幾何時以 `state.berth` 存在且 SOG < 4 kn 判斷)顯示艏/艉橫向速度(m/s,右/左)與距碼頭、艏/艉朝碼頭的法向接近速度(> 0.15 m/s 黃)。**state 沒有艏/艉速度欄位,由 `v + r·(±LPP/2)` 推算,畫面註明**:橫向速度為對水(船體座標);碼頭接近速度為**對地**(船體速度轉 ENU 後加 `state.current` 海流,與核心 `BodyFrame.PointGroundVelocity`、碰墊接觸速度 `normalSpeed_mps` 與 `summary.berthing` 同基準)。核心日後提供欄位時改用之。泊位幾何依 `state.scenario.id` 從建置時匯入的情境清單取得(只在 state 有外力欄位時才動態載入,儀器頁一般情況不載 YAML 解析器)。

**示範模式**(`src/demo/demo-external.ts`,**假的**,只供離線測試,不影響示範運動學):兩艘假拖船 TG1(fwd)/TG2(aft)40 t —— 出力一階上升(τ 30 s)、方向 3 °/s 走最短弧、速度效能(推 3/5 kn、拉 4/7 kn)、帶纜 20 s / 推↔拉換位 15 s(示範縮短)、`tugLineBreak` 斷纜與清除;左右錨依 particulars(節數、鏈重、錨鏈孔)—— 拋錨 2 m/s、鬆鏈 0.5 m/s、起錨依起錨速率、著底/離底/收妥、以「水平距離超過鬆弛長度」的線性彈簧近似張力、超過抓地力走錨;自船初始位置右舷 150 m 的示意泊位與三條纜(HEAD/BREAST/STERN;帶纜預張力、T = MBL·(ε/0.18)^1.5、絞/鬆 15 m/min、超過 MBL 斷纜)。拒絕原因與事件 kind/data 與核心同名。教官站載入有 `tugs`/`berth` 的情境時,示範改用情境的拖船與泊位定義(`src/demo/demo-scenario.ts`):本地 ENU 原點 = 情境 `origin`(無則初始緯經度),自船自 `initial.position` 的 x/y(只有 lat/lon 時以 WGS-84 換算到 origin)起算,與航跡圖疊圖同一座標系;纜繩 `initial: fast` 在開始與重設時即帶纜(與核心相同,不發事件;超出纜長則維持收存)。示範目標船、假航線與內建示意泊位皆相對自船初始位置。

畫面以 Playwright(Chromium,1366×768 與 1920×1080,示範模式)檢查過教官站完整/簡化模式與操船台:無水平捲動、console 無錯誤。

## 配色變數(`src/styles/theme.css`)

三種主題(day / dusk / night)各一組 CSS 變數,寫在 `:root[data-theme=…]`,穿透各元件的 shadow DOM;元件裡不寫死顏色。

- 底色與一般文字:`--ob-bg-app` / `--ob-bg-container` / `--ob-bg-surface` / `--ob-bg-surface-raised` / `--ob-bg-input`、`--ob-plot-bg`、
  `--ob-text` / `--ob-text-muted`、`--ob-border`、`--ob-accent` 等。
- 狀態色(第四十一輪起每種三個):警報 alarm(紅)、警告 warning(橘)、注意 caution(黃)、正常 ok(綠)。
  - `--ob-<狀態>`:原色,當**底色**(填色徽章、整列的淡底、粗色條、圓點)。
  - `--ob-<狀態>-ink`:墨色,狀態色**當字**與細框線用;在所有一般底色上 ≥ 4.5:1。
  - `--ob-<狀態>-text`:放在原色底上的字色;對原色 ≥ 4.5:1。
- 規則:不寫 `color: var(--ob-warning)` 這種「原色當字」;警告 / 注意的原色當框線時,同一條規則要用同色當底(填色徽章)。
  這兩條與「不寫死顏色」由 `tests/theme-contrast.test.ts` 掃原始碼把關(允許的少數例外列在測試裡,各附原因);
  配色本身(各主題的對比、色相差、警告 / 注意 / 警報墨色分得出來、警報與警告墨色在紅綠色弱模擬下分得出來)也在同一個測試計算。
- 原色底上的字一律用同一種狀態的 `-text`(墨色放在原色底上只有 1.7–2.1:1);狀態指示兼按鈕(例如已凍結的「凍結」鈕)停用時要寫 `opacity: 1`,
  不套停用鈕的半透明。狀態色淡底上的字用 `--ob-text`(次要字色在淡底上常不到 4.5:1,例外列在 `web-layout.md` 第 7 節)。
- 講評報告的列印版(白紙)用 `report/report.css` 的 `--rp-*` 紙本色,不跟主題。
- canvas 繪圖(ECDIS 海圖、雷達畫面)自有色票,沒有用這些變數。
- 規則的來由、各主題的值與量測結果見 `docs/design/web-layout.md` 第 7 節。

## 程式結構

```
src/Instruments.Web/
├─ index.html                 儀器頁入口(載入 theme.css 與 main.ts)
├─ instructor.html            教官站入口(載入 theme.css 與 instructor-main.ts)
├─ report.html                講評報告頁入口(載入 theme.css 與 report-main.ts)
├─ ecdis.html                 簡化 ECDIS 頁入口(載入 theme.css 與 ecdis-main.ts;components/ecdis/*、lib/ecdis/*)
├─ vite.config.ts             進入點 index / instructor / radar / report / ecdis;輸出到 build\web\instruments、快取到 .cache\vite、@data 別名指到 data\
├─ tsconfig.json              strict、Lit 裝飾器設定
├─ .npmrc                     pnpm 套件庫指到專案 .cache\pnpm
├─ src/
│  ├─ main.ts, app.ts         <brm-app>:儀器頁版面、資料來源、主題、指令路由
│  ├─ instructor-main.ts, instructor-app.ts
│  │                          <brm-instructor-app>:教官站 / 簡化教官模式 / 重播檢視的版面與流程(instructor-main 另啟用頁首的發行版狀態請求)
│  ├─ report-main.ts, report/ <brm-report-app>(report-app.ts,light DOM)與 report.css(A4 列印);behavioural-anchors.json + anchors.ts(錨定描述)、
│  │                          marker-form.ts(評估表、驗證、帶入標記、一致率)、debrief-report.ts(報告模型、manoeuvres[]、參數集來源)、
│  │                          training-record.ts(名冊、班次、個人訓練紀錄、CSV)、report-views.ts(列印樣板)、report-store.ts(IndexedDB、教官站交接)
│  ├─ styles/theme.css        日/黃昏/夜 CSS 變數(穿透 shadow DOM;狀態色的原色 / 墨色 / 底上字色見「配色變數」)
│  ├─ types/                  state.ts(含 scenario/route/visibility_nm/steering/targets/truth/sensors/autopilot/alerts/bnwas)、alerts.ts(警報/BNWAS/真值型別)、
│  │                          target.ts(TargetState、AIS 報告)、command.ts、event.ts(SimEvent、kind 列舉、
│  │                          AcknowledgeKind;對應 Contracts 的 JSON Schema 與設計文件第 3.2 節)
│  ├─ lib/                    angles(正規化、角差)、format(度/分、航向、時間)、state-parser(缺欄位防呆;含 targets[])、
│  │                          targets(cpaAlarm 目標集合、CPA/TCPA 小表列)、steering(steeringMode 指令、由原始框取 state.steering)、
│  │                          command(指令建構與序列化)、ship-config(由 particulars.json 取量程/車鐘表)、
│  │                          ship-geometry(船形、船體→ENU)、track-history、theme(主題讀寫)、download(下載)、
│  │                          scenario(情境 YAML 解析與摘要)、timeline(timeline/route/zones/briefing 與 ${params:…} 解析、
│  │                          條件/動作摘要、經緯度→ENU)、assessment(情境 assessment 規則與核心 summary 解析)、
│  │                          sim-event(事件解析、文字化、嚴重度、EventStore)、event-merge(事件流合併碰墊的反覆接觸)、voice-script(語音腳本播放)、
│  │                          plot-overlay(航線/區域/事件疊圖)、instructor-command(教官指令與故障目錄)、
│  │                          operation-log(學員操作推導)、debrief(本地講評摘要)、brm-markers(BRM 標記與匯出)、
│  │                          session-record(教官站紀錄 v6:精簡抽樣、倒帶截斷、Blob 匯出、事件合併列)、record-replay(JSON Lines / 教官站紀錄解析,含 event/summary)、
│  │                          record-stream(紀錄的分段讀取與逐筆解析:講評報告頁與重播檢視不把整份紀錄讀成字串)、
│  │                          replay-states(重播檢視的紀錄載入:顯示用的狀態最多 7201 筆、超過才降採樣;摘要 / 航跡 / 事件位置以全部狀態計算)、
│  │                          alerts(警報/BNWAS/真值解析、排序、圖示狀態、指令、歷史、事件文字)、alert-sound(Web Audio 嗶聲)、
│  │                          external-forces(拖船/錨/泊位解析、標籤與拒絕原因、指令、事件文字、泊位幾何、艏艉橫向速度)、
│  │                          release-status(頁首的發行版本與降版提醒:/_status/release.json 的解析、版本比較、重點文字;release-status-enable 啟用請求)
│  ├─ net/                    sim-source.ts(來源介面,含非狀態訊息)、ws-client.ts(WebSocket + 重連 + ack/事件框)
│  ├─ demo/                   demo-sim.ts(示範運動學;假事件、情境/航線狀態、假 summary、操舵模式、假目標船)、demo-source.ts(25 Hz 廣播 + 事件框)、
│  │                          demo-alerts.ts(示範感測器故障、警報狀態機、BNWAS 循環)、demo-external.ts(示範拖船、錨、泊位與繫纜)
│  └─ components/             brm-conning-bar 及其各儀器(含 route-readout)、brm-track-plot(含疊圖、目標船)、brm-helm、
│     │                       brm-telegraph、brm-thruster-lever、brm-autopilot、brm-instructor、brm-alert-panel(中央警報面板)、
│     │                       brm-bnwas(BNWAS 指示)、alert-icon(警報圖示)、brm-external-readout(操船台錨/拖船/靠泊讀數)
│     └─ instructor/          scenario-panel、timeline-panel、event-stream、run-control-panel、environment-panel、
│                             fault-panel、ownship-panel、steering-panel、operation-log-view、command-log-view、brm-marker-bar、
│                             debrief-summary(核心/本地)、replay-view、alert-monitor(警報/BNWAS 監看)、sensor-truth-panel(真值 vs 指示值)、
│                             tug-panel(拖船,含精簡版)、anchor-panel(錨)、mooring-panel(泊位碰墊與繫纜)、
│                             release-status(頁首的發行版本與降版提醒徽章)
└─ tests/                     vitest:angles、format、state-parser、command、ship-config、demo-sim、
                              ws-client(假 WebSocket)、components(happy-dom 渲染與指令事件)、
                              scenario、timeline(含設計文件 E07 範例)、assessment(含設計文件 summary 範例)、
                              sim-event、voice-script、session-record、instructor-command、operation-log、debrief、
                              brm-markers、record-replay、timeline-panel(時間表面板與事件流、必要事件倒數三種來源)、
                              targets(targets[] 解析含舊狀態、cpaAlarm 集合、小表)、steering(指令建構、state.steering 取出、WsClient 補欄位、事件文字)、
                              instructor-components(教官站元件事件、操舵模式面板、講評摘要、重播檢視、航線方塊)、
                              instructor-app(重播檢視常駐、示範模式的操舵模式指令/操作紀錄/commandRejected)、
                              core-record(C# 主控程序實際紀錄的契約一致性:header v2/parameterSet/event/summary/state.scenario+route,
                              以及 header.scenario 與 data/scenarios YAML 經 parseScenario 結構相同)、
                              alerts(警報/BNWAS/真值解析含 E08 範例、排序與圖示狀態、指令、BNWAS 倒數、歷史、summary.alerts、假 AudioContext 聲響、
                              fault-catalogue 同步、示範警報與 BNWAS 循環)、alert-components(中央警報面板、BNWAS 指示、conning 無效標示、
                              教官站警報監看/真值面板/講評/故障面板、兩頁示範模式整合)、
                              external-forces(拖船/錨/泊位解析含舊狀態、指令內容、事件文字與嚴重度、19 種拒絕原因、泊位幾何、
                              艏艉橫向速度、情境 berth 解析與疊圖、示範拖船/錨/繫纜)、external-components(拖船/錨/繫纜面板指令與停用規則、
                              精簡拖船令、操船台讀數、教官站只在有欄位時顯示面板、拒絕原因標在教官指令紀錄)
                              fixtures/:E07_steering_failure.yaml、summary-E07.json(取自設計文件第 8.2、4.8 節);
                              record-E07-core.jsonl、record-E01-core.jsonl(`dotnet run --project src/SimCore.Host -- --scenario … --record … --duration 300 --timescale 10` 的縮短版:
                              header、每 5/10 s 一筆 state、全部 event、3 筆 snapshot、summary、footer;footer 的 lines/sha256 為原檔值)
                              report-marker-form(錨定描述檔、表單驗證、時間輸入、標記帶入、一致率、匯出入)、report-debrief(E07 夾具產生報告、
                              manoeuvres 比較表、參數集來源、列印樣板)、report-training-record(聲明文字、加入班次、個人紀錄、CSV 欄位、JSON)、
                              report-app(報告頁元件、交接、教官站入口)、record-stream(分段解析與全文解析的差異測試:夾具、各版本教官站紀錄、
                              2 小時合成紀錄、空白 / 重複鍵 / 格式判斷的邊界、隨機破壞 × 隨機切段)、report-record-stream(報告頁分段讀取:
                              2 小時紀錄的報告與列印版 HTML 與全文解析相同、最近紀錄存 Blob、舊版文字仍可讀、壞檔與讀取失敗)、
                              replay-states(重播檢視的紀錄載入:沒有超過上限 = 與整份讀入相同、超過上限是子集、摘要 / 航跡 / 事件位置以全部狀態計算、
                              倒帶 / 重設(超不超過上限看最終的歷史)、凍結時的間隔、損壞的紀錄、存放與陣列存放的比對)、replay-view-load(重播檢視分段讀取、進度、
                              載入序號、讀取失敗與讀取途中被截短、降採樣的資訊列 / 逐筆 / 時間軸的方向鍵、⏮ 退過凍結的那一段、精簡投影的畫面與完整狀態相同)、report-review-fixes(2026-10-17 審查發現:穩定紀錄鍵 startedUtc、
                              一致率需評完、未完成評估表不計分、未綁定評估表、評估員判定/備註、觀察時刻、損壞檔、CSS/CSV 注入、出席矩陣、本地日期)、
                              release-status(頁首的發行版本與降版提醒:無檔 / 正常 / 降版三種、版本比較、重點文字、訊息不當成 HTML、
                              完整與簡化模式有而重播檢視與駕駛台頁沒有、預設不發請求;fixtures/release-status-downgrade.json 取自真實的 simosa-pkg status;
                              船上筆電的版本:位址推導(含只寫埠號)、同一台不發跨來源請求、兩台的比較、「船上 <版本>」與四種徽章、取不到、沒有發行版狀態、
                              連上核心才取與重試、較早的請求晚回來要丟棄、完整訊息預設收合、展開的說明依 detailLimit 縮小)、
                              theme-contrast(三種主題的狀態色配色:墨色 / 底上字色的對比、色相差、分辨度、黃昏與夜不必要的變動;
                              警報與警告墨色在紅綠色弱模擬下的色差、淡底上的一般字;原始碼掃描:原色當字(含包在 color-mix 裡)、
                              原色底上的字用 -text、警告 / 注意原色當細框線、停用的「凍結」鈕不半透明、寫死的顏色、狀態色的淡底都已分類)
```

船舶參數(LPP、船寬、舵角上限、舵機速率、MCR 轉速、車鐘各段轉速與速度、側推參數、吃水)直接由 `data/ships/FSB1|FSB2/particulars.json` 在建置時匯入(`src/lib/ship-config.ts`),與核心共用同一份資料。

## 已知限制(第一版)

- 自動舵面板跟著 `state.autopilot`(第三十二輪;第三十一輪以前開/關與設定航向由本頁保存,情境時間表接上的自動舵在面板上是「關」);不能改用磁羅經、沒有 GYRO / MAG 切換。磁羅經是核心的簡化模型(真航向 + 情境常數誤差,沒有自差表、轉向誤差、延遲),只顯示讀數,與電羅經差多少都不變色、不提示。
- 學員站儀器頁的操舵模式只有 FU/NFU/自動舵(舵機泵選擇與應急操舵目前只在教官站的操舵模式面板);航跡模式不在本版範圍(雷達見 RADAR.md、簡化 ECDIS 見 `ecdis.html` 與 `docs/design/ecdis-lite.md`、VHF 見「內建 VHF」);BAM 中央警報面板與 BNWAS 指示見上方「警報管理(BAM)與 BNWAS」(ALR/ALF/ALC 句型由核心 NMEA 閘道輸出,網頁不顯示 NMEA)。
- 鳥瞰圖有自船、目標船與情境航線/區域,尚無海圖;目標船只畫真值位置(AIS 報告值 `ais` 已解析但未另畫 AIS 位置);3D 視景另見 `src/Visual.*`。
- 示範模式為簡化運動學,不可用於訓練或驗證。
- UKC 警報門檻先固定 1.0 m(警告 2.0 m),之後改由公司程序參數集提供(規劃書第 9.1 節)。
- 尚未接 USB 操控台(`src/Controls.Hid`);鍵盤與滑鼠操作為第一版替代。
- 教官站:時間倍率與快照清單由本頁保存(狀態訊息沒有這些欄位),核心自動快照不會列出;別的站重設之後,快照清單仍列著重設前的快照(已不能還原;本站不知道別的站重設,第三十六輪沒有處理);重設型與一般倒帶以「倒退後第一筆狀態的 tick 是否不超過 50(1 s)」分辨(核心沒有練習序號),還原到 1 s 以內的快照會被當成重設;本站自己按重設時,核心處理指令前送出的舊狀態偶爾在本地清空之後才到,紀錄仍可能多一筆倒帶與「時間倒退」(以前就有;真實核心實測 6 次 1 次);同 id 重載期間另一個站剛好重設或還原快照時,那一筆可能被當成這次載入成功,之後核心真的換好時記一筆倒帶;同 id 重載、送出時 tick ≤ 50 而以第一筆同 id 狀態判定後的 3 s 等待期間,別的站按重設(tick 倒退到 50 以內)會被當成這次載入生效(清本地練習資料、不記倒帶),頁面或連線落後超過 3 s 才換好時仍記一筆倒帶,等待到期之後才收到的拒絕已無法還原(那時本地資料已清),等待期間簡化模式自動播放的語音劇本不會重記到操作紀錄(放回時只放事件);核心重啟後頁面晚於核心啟動 1 s 才重連時照一般倒帶處理,舊分支較早的事件留著(見上方「別的站重設」);學員操作紀錄由狀態推導,自動舵的舵令也會被記為舵令;`loadScenario` 在 Python 參考伺服器尚未實作;自船覆寫借用 `reset` 指令(C# 核心忽略 `args`);無通訊角色扮演;教官站紀錄與 BRM 標記未簽章、不含錄音錄影;本地推導的講評閾值為常數;重播檢視沒有儀器時序曲線。
- 情境引擎(教官站側):`${params:…}` 不在教官站解析(航線走廊半寬除外:建置時匯入 `data/parameters/*.yaml` 解析,**參數檔改了要重建網頁**,核心以 `--parameters` 指定的別的參數檔網頁看不到),引用的門檻顯示為「參數 key」,必要事件倒數在 `within_s` 為參數引用時需核心事件 data 帶 `deadline_t` 或 `within_s`(否則只顯示「計時中」);情境檔中的參數引用**必須加引號**(`"${params:x}"`)—— 未加引號時在 YAML 流式映射 `{ … }` 內是語法錯誤(`{`、`}` 為流式指示字元),教官站會把該情境標「有問題」;時間表項目的 `holdFor_s` / `delay_s` / `cooldown_s` 只顯示,不在教官站計時;語音音檔由 Vite 於建置時打包(新增音檔需重建),瀏覽器可能要求先有使用者互動才允許自動播放(紀錄標「被瀏覽器阻擋」,仍顯示文字);航線/區域疊圖的經緯度以情境 `origin` 平面近似換算(與核心的投影可能有公尺級差異,只供視覺參考);事件標記的位置取事件時刻的狀態抽樣(1 s)。

雷達 PPI 顯示頁(`radar.html`,雷達服務 WebSocket、示範模式、EBL/VRM/PI、ARPA 表與試操船)見 [RADAR.md](RADAR.md)。簡化 ECDIS 頁(`ecdis.html`:北上/航向上、量程 0.25–24 nm、示意幾何底圖、四階水深著色與安全等深線(吃水 + UKC 下限)、情境航線 XTD/DTG/TTG/轉向點、AIS 目標、EBL/VRM ×2、本地警報、DR)見 [docs/design/ecdis-lite.md](../../docs/design/ecdis-lite.md);`?demo=1` 示範模式。
