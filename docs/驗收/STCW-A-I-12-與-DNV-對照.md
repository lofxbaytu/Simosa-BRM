# STCW A-I/12 與 DNV-ST-0033 Class A 功能清單對照表

> **條文內容需以現行版本核對,對照為內部訓練用途,不作為取證依據(D1)。** 本表的條文結構與摘要為撰寫者依其所知整理(STCW Code 2017 合併版 A-I/12;DNV-ST-0033 2021/2025 年版的導航模擬器 Class A 功能要求),段號與用語須依官方文本核對(規劃書附錄 C 第 1、2 項)。
> 用途:規劃書 R12「需求追溯表(對照 STCW A-I/12 與 DNV Class A 功能清單,為日後認證保留)」與第 4.3 節「對齊 STCW A-I/12 全部條文;自船模型與教官功能對齊 DNV Class A 功能清單」。本系統不申請 DNV 認證(D2);DNV 列僅用於標示功能差距。
> 狀態定義與 `docs/驗收/需求追溯表.md` 相同(**已實作**/**部分**/**未實作**/**需實機**),另加 **不適用**(條文不在本系統用途或配置範圍內);狀態以 2026-10-23 儲存庫內容為準,並與需求追溯表 R1–R14 的狀態一致。
> 版本:v0.1(2026-10-23,草案);核准人:待訓練負責人(訪船船長)與專案負責人核准。

## 1. 段號對照說明

| 本表段號 | 任務指派的段號 | 說明 |
|---|---|---|
| 第 1 部分第 1 至 4 段 | 「第 1–10 段」 | 撰寫者所知的 A-I/12 第 1 部分(性能標準)只有第 1 段(訓練用一般標準 1.1–1.6)、第 2 段(評估用一般標準 2.1–2.6)、第 3 段(雷達模擬附加標準)、第 4 段(ARPA 模擬附加標準);ASSUMED:段號以此為準,待核對 |
| 第 2 部分第 5 至 8 段 | 「第 11–16 段」 | 第 5 段訓練目標、第 6 段訓練程序(6.1–6.7)、第 7 段評估程序(7.1–7.6)、第 8 段教官與評估員資格(引用 A-I/6);ASSUMED:同上 |

## 2. STCW A-I/12 第 1 部分:性能標準

### 2.1 第 1 段 訓練用模擬器一般性能標準

| 段 | 條文摘要 | 本系統對應(模組/情境/文件) | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 1.1 | 適合選定的目標與訓練任務 | 用途定為內部 BRM 複訓、船舶熟悉、靠離泊預演(規劃書第 1.4、8.0 節);情境庫 E01–E22、F01–F03 對應 A-II/1、A-II/2、A-VIII/2 與 1.22/1.39(第 8.1 節「對應法規」欄);`docs/訓練/BRM-課程大綱.md` | 部分 | 情境與課程大綱已有;適合性須由試行課程(第 14 章「課程」)確認 → 需實機 |
| 1.2 | 以符合訓練目標的實體擬真程度模擬船上設備的操作能力,含能力、限制與可能誤差 | 儀器頁 `src/Instruments.Web/`(船上以 WebView2 外殼 `src/Shell.WebView2` kiosk 全螢幕顯示;已實作(軟體),實機需 Windows 驗證)、感測器真值/指示值與故障 `src/SimCore/Sensors/`、雷達/ARPA `src/Sensors.Radar/`、故障目錄 `src/Contracts/fault-catalogue.json`(R1);自船動態 `src/SimCore/Physics/`(R2) | 部分 | 同 R1:ECDIS 僅自建簡化頁 `ecdis.html`(非認可、無 ENC;OpenCPN 整合需實機)、磁羅經、機艙操作模式未實作(VHF/DSC 已以內建角色扮演頻道實作,`docs/design/vhf-roleplay.md`);同 R2:浪只有平均漂移力(`Physics/External/WaveDrift.cs`;一階振盪未實作,橫搖為解耦 1 自由度 `Physics/RollModel.cs`)、船間交互作用為單向細長體線源模型(`Physics/External/ShipInteraction.cs`;係數為文獻量級估計) |
| 1.3 | 足夠的行為擬真度使學員能習得符合訓練目標的技能 | MMG 3 自由度模型以 FSB1 試俥校正(`build/calibration/FSB1/validation.full.md`;23/26 在公差內),FSB2 以海報值;淺水/squat/岸壁/側推趨勢由自動測試固定 | 部分 / 需實機 | FSB2 試俥報告與兩船壓載實測待取得;船長/引水人主觀評價 ≥4/5 需實機(第 14 章物理) |
| 1.4 | 可控制的操作環境,能產生各種情況,含與訓練目標相關的緊急、危險或異常情況 | 情境引擎 `src/SimCore/Scenario/`(時間表、觸發、動作、環境漸變)、交通/COLREG `src/SimCore/Traffic/`、故障注入 `src/SimCore/Engine/`;E07–E12、E19 緊急情境 | 已實作 | 時變流場(`TidalStreamTests`)與浪的平均漂移力(`WaveDriftTests`)已實作;浪的一階振盪/橫搖為 R2/R3 缺項,不影響本段的「可控制」要件 |
| 1.5 | 學員與設備、模擬環境及教官互動的介面 | 操船台/儀器頁、雷達頁(WebView2 外殼 `src/Shell.WebView2` 全螢幕,`start-ship-laptop.ps1 -Shell`)、視景 `src/Visual.Godot/`;教官站 `instructor.html`;內建 VHF 角色扮演頻道 `<brm-vhf>`(`src/SimCore.Host/VhfRelayServer.cs`、`src/Instruments.Web/src/components/vhf-panel.ts`;`VhfRelayTests`、vitest `vhf*`) | 已實作 / 需實機 | VHF 為內建軟體模擬(PTT 語音 webm/opus、文字、DSC 簡化、雙守聽;非真實傳播,`docs/design/vhf-roleplay.md` 第 6 節),取代 Mumble;語音腳本仍可用(第 9.1 節);船上麥克風授權與耳麥配置需實機 |
| 1.6 | 教官能控制、監看並記錄練習以利講評 | 教官站執行控制、事件注入、BRM 快速標記 `src/lib/brm-markers.ts`、學員操作紀錄;核心紀錄/重播 `src/SimCore/Recording/`、`?mode=replay`;畫面錄影(含系統音訊)`src/lib/screen-recording.ts` → 核心 `MediaUploadServer` → 紀錄包 `records/media`;講評報告 `report.html` | 部分 | 畫面錄影已實作(軟體;`docs/design/screen-recording.md`;實機確認畫質/磁碟);語音對講(Mumble)未實作;紀錄未簽章(R6) |

### 2.2 第 2 段 評估用模擬器一般性能標準

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 2.1–2.6 | 與 1.1–1.6 相同,但用於能力評估 | 同上;總結性評估練習 E20(`data/scenarios/E20_*.yaml`)、評估引擎 `src/SimCore/Assessment/`、行為標記評估表 `src/Instruments.Web/src/report/` | 部分 | 同第 1 段各列;評估用途另受第 7 段(評分經驗證才使用)約束,見 3.3 節 |

### 2.3 第 3 段 雷達模擬附加標準(僅在用於雷達課程時適用)

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 3(前言) | 模擬符合 IMO 性能標準之航行雷達的操作能力 | `src/Sensors.Radar/`(X/S 頻、量程、增益、海雨雜波、EBL/VRM、平行索引;`docs/design/radar-arpa.md`) | 部分 | 本案定位為「BRM 可信度等級」(D5),不追求型式認可功能 |
| 3.1 | 穩定相對運動模式與海/地穩定真運動模式 | 雷達頁顯示模式(艏向上/北上/航向上、相對/真運動) | 已實作 | — |
| 3.2 | 天候、潮流、海流、陰影扇區、假回波與其他傳播效應;海岸線、浮標、SART | 雜波、陰影、固定物回波(`EchoTests`、`ClutterAndControlTests`) | 部分 | SART/RACON 回波未實作;海岸線以示意港口幾何(待 ENC) |
| 3.3 | 即時環境含至少 2 個自船站、至少 20 艘目標船與通訊設施 | 目標船 `src/SimCore/Traffic/`(數量無上限);自船 1 艘(D19) | 不適用 | 多自船為 R5(未實作,選配);本系統不用於雷達課程 |

### 2.4 第 4 段 ARPA 模擬附加標準(同上)

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 4.1 | 手動與自動目標擷取 | ARPA 追蹤 `Tracker`(`TrackerTests`) | 已實作 | — |
| 4.2 | 過去航跡資訊 | 航跡顯示 | 已實作 | — |
| 4.3 | 排除區(exclusion areas) | — | 未實作 | 不列入 D5 等級 |
| 4.4 | 向量/圖形時間刻度與資料顯示 | 向量、CPA/TCPA 表(`ArpaAccuracyTests` 0.0006–0.0070 nm) | 已實作 | — |
| 4.5 | 試操船 | 試操船功能 | 已實作 | — |

## 3. STCW A-I/12 第 2 部分:其他規定

### 3.1 第 5 段 模擬器訓練目標

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 5 | 訓練目標與任務在整體訓練計畫內定義,選定特定任務與技能,並盡可能貼近船上任務與實務 | `docs/訓練/BRM-課程大綱.md`(每單元學習目標對應 STCW 條文);情境 `briefing.objectives`;兩船專屬 F01–F03 與靠離泊預演使用實船資料與航次資料 | 部分 | 大綱為草案,待訓練負責人核准並納入 SMS 訓練程序(D20) |

### 3.2 第 6 段 訓練程序(教官應確保)

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 6.1 | 事前簡報目標與任務,並給予足夠規劃時間 | 情境 `briefing` 區段(目標、角色、附件)→ 簡化教官模式簡報畫面(R7);課程大綱每單元「簡報 15–20 分鐘」 | 部分 | 「規劃時間」計時未實作(R7 缺項);以大綱規定的簡報時段替代 |
| 6.2 | 足夠的模擬器熟悉時間 | E01(熟悉與交接班)為每期必含;F01–F03 船舶熟悉;課程大綱第 3 節單元 0 | 已實作 | — |
| 6.3 | 指導與練習刺激符合目標與學員經驗 | 三步升級設計規則、課程前段每次只注入一個故障(第 8.1 節;`docs/design/scenario-library.md` 各批「設計規則的落實」表) | 已實作 | 刺激強度的實際適合性需試行回饋 |
| 6.4 | 有效監看,輔以聲音/影像觀察及前後評估報告 | 教官站即時監看、學員操作紀錄、BRM 標記;畫面錄影(含系統音訊)`src/lib/screen-recording.ts` → 核心 → 紀錄包 `records/media`,講評報告列出錄影;紀錄包;講評報告 | 部分 / 需實機 | 畫面錄影已實作(軟體),實機確認畫質/幀率/磁碟;語音對講(VHF)錄音未實作;船上由帶領者現場觀察 |
| 6.5 | 有效講評,確認目標達成與操作技能達標 | 講評摘要 `src/lib/debrief.ts`、講評報告;第 8.4 節五階段講評結構;`docs/訓練/評估者指引.md` 第 4 節 | 部分 | 講評引導問題在情境檔但未於畫面獨立呈現(R7) |
| 6.6 | 鼓勵講評時的同儕評估 | 課程大綱講評流程(學員先自評/互評);評估者指引第 4.3 節 | 部分 | 「同儕評估提示」結構未實作(R7);以指引的流程替代 |
| 6.7 | 練習經設計與測試以確保適合目標 | 每個情境的 xunit 測試(載入/驗證、固定腳本執行、必要事件、紀錄→重播一致)、核心紀錄夾具;`docs/design/scenario-library.md` 為練習設計/測試紀錄 | 已實作 | 教官實機各執行 1 次需實機(第 14 章情境) |

### 3.3 第 7 段 評估程序(評估員應確保)

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 7.1 | 績效準則清楚、明確、有效,且學員可取得 | 情境 `assessment` 區段(硬性失敗、容許帶、必要事件)公開於情境檔與簡報;行為錨定描述 `behavioural-anchors.json`;課程大綱第 5 節「評估方式」 | 部分 | 評分權重、容許帶、通過準則(`assessment.passMark` 70)為假設值,待核准(R8) |
| 7.2 | 評估準則明確以確保可靠性與一致性,盡量減少主觀判斷 | 行為錨定(1/3/5 分可觀察行為)、評估者校準(基準錄影、雙評一致率 `report-marker-form`)、`docs/訓練/評估者指引.md` 第 3、5 節 | 部分 / 需實機 | 錨定描述為草案;基準錄影與校準紀錄需實機與實資料(第 14 章評估第 2 列) |
| 7.3 | 學員被清楚告知受評的任務/技能與判定準則 | 簡報畫面顯示評估規則摘要;課程大綱附「學員須知」 | 部分 | 簡報畫面未逐項列出通過準則(R7) |
| 7.4 | 評估考量正常作業程序及與其他學員/模擬器人員的行為互動 | 評估規則引用公司程序參數集 `data/parameters/company-procedures.yaml`(常規命令、UKC、速限);行為標記涵蓋與引水人/機控室/VTS 角色的互動 | 已實作 | 參數集數值為假設值(R14 核准流程) |
| 7.5 | 評分方法在驗證前謹慎使用 | 自動評分在第 8.3 節明定為輔助;講評報告標示錨定版本與「草案」狀態(`anchorsStatus`);評估者指引第 7 節 | 部分 / 需實機 | 「評分經驗證才使用」須以試行課程驗證 |
| 7.6 | 首要準則為學員能安全有效地完成任務,評估員滿意 | 評估引擎硬性失敗(擱淺、碰撞、CPA/UKC 門檻)為一票否決;最終判定由評估員(評估者指引第 7 節) | 已實作 | — |

### 3.4 第 8 段 教官與評估員資格(A-I/6)

| 段 | 條文摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 8 / A-I/6 | 教官具備受訓能力的知識與理解、模擬器教學技巧指導、該型模擬器實務經驗;評估員另受評估方法指導並有受監督的評估經驗 | D18(訪船船長為主要教官/評估員,示範課程 6.10;兩船船長為第二評估員);`docs/訓練/評估者指引.md` 第 2 節;教官資格紀錄(R10) | 部分 | 教官資格紀錄匯出未實作(R10);資格取得與監督紀錄為組織程序,需實機/實資料 |

## 4. DNV-ST-0033 Class A(Full mission)駕駛台模擬器功能清單主要項目

> 項目依撰寫者所知的 DNV-ST-0033 導航模擬器功能要求整理(Class A 為全部功能,B/C 為子集);條號、數值與用語待依現行版本核對(附錄 C 第 2 項)。本系統為船上 2 螢幕桌面配置(D6),依規劃書第 4.2 節可對應的認證等級為 Class C 或 Class S,故視野、駕駛台實體配置等列為「不適用」而非缺項。

### 4.1 自船模型

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 自由度 | 6 自由度水動力模型 | MMG 3 自由度 `src/SimCore/Physics/Mmg/` + 解耦 1 自由度橫搖 `src/SimCore/Physics/RollModel.cs`(情境 `ship.roll`:迴轉外傾、風傾、`environment.waves` 有效波斜率激勵;`state.roll`;`RollModelTests`,C#↔Python 夾具 `Golden/roll_run.csv`) | 部分 | 橫搖不回饋 3-DOF(無橫搖–艏搖/舵效耦合),係數為文獻量級估計(FSB2 GM、阻尼比 ASSUMED;`docs/design/physics-roll.md`);升沉/縱搖與 6 自由度不在範圍 |
| 開闊水域環境力 | 風、浪、潮流、海流對船體的作用 | 風、流(均勻或空間網格 `current.field`;可隨時間變化:流場表/潮流 `Environment/CurrentModel.cs`)、淺水 `src/SimCore/Environment/`;浪:情境 `environment.waves`(Hs/Tp/來向/PM 或 JONSWAP 譜)→ 平均二階漂移力 surge/sway/yaw `Physics/External/WaveDrift.cs`(`WaveDriftTests`,C#↔Python 夾具) | 已實作 | 浪只有平均漂移力(無一階振盪/橫搖),係數為文獻量級估計(`docs/design/physics-waves.md`);練習中可由 `setEnvironment waves` 變更/關閉、Hs 漸變(Tp/來向/浪譜階躍;physics-waves.md 6.1) |
| 受限水域 | 淺水效應、岸壁效應、船間交互作用、剪切流 | 淺水附加質量/阻尼(Kijima)、squat(ICORELS)、岸壁 `BankEffect.cs`、船間交互作用 `ShipInteraction.cs`(情境 `environment.shipInteraction`;Tuck–Newman 型細長體線源模型,有限水深鏡像級數;`ShipInteractionTests`,C#↔Python 夾具) | 部分 | 船間交互作用為單向(目標船不受自船影響)、係數為文獻量級估計(`docs/design/physics-ship-interaction.md`);岸壁係數為文獻估計(`docs/design/physics-bank-effect.md`);空間變化流場已以 `current.field` 規則網格實作(剪切流需以網格表達;無實測資料) |
| 推進與操縱 | 主機/螺槳/舵/側推含動態響應與限制 | 四象限螺槳、舵機速率(單/雙泵)、側推隨速度衰減 `ActuatorModel.cs` | 已實作 | — |
| 拖船、錨、繫纜 | 拖船力/位置、錨與鏈張力、繫纜 | `Physics/External/*`(`TugTests`、`AnchorTests`、`BerthTests`) | 已實作 | — |
| 故障模式 | 主機、舵機、電力等故障 | 故障目錄與注入(`EngineStartFailureTests`、`BlackoutScenarioTests`) | 已實作 | — |
| 多艘自船模型 | 可選擇多種自船 | FSB1、FSB2 滿載/壓載係數檔 | 已實作 | 壓載係數為估計(R2) |
| 模型驗證 | 以試俥/操縱手冊驗證並文件化 | `uv run simosa-brm validate` → `build/calibration/<船>/validation.*.md` | 部分 | FSB2 試俥報告待取得;驗證報告未經船長/引水人簽核 |

### 4.2 目標船與固定物

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 目標船型數 | 至少 10 種船型 | 目標船定義 `src/SimCore/Traffic/`、情境 `targets` | 部分 | 船型以尺寸/AIS 靜態資料區分,3D 外觀為通用模型(R3) |
| 同時目標數 | 同時 100 艘 | 無程式上限;E02 使用 6–10 目標 | 需實機 | 100 艘下的 50 Hz 無掉拍未測 |
| COLREG 燈號/形狀/聲號 | 目標船具燈號、形狀與聲號 | 燈號於視景(`src/Visual.Godot/`)、聲號事件 | 部分 | 形狀(日間號標)未實作;聲號只有事件,無音訊 |
| 教官個別控制 | 可個別控制每艘目標(航線、速度、行為) | 教官站目標船面板(`targets` vitest)、COLREG 自動/腳本行為 | 已實作 | 拖曳改航點未實作 |
| 固定物 | 浮標、燈塔、RACON、AIS 助航、橋樑、平台 | 區域檔 `data/areas/`(浮標、導燈);AIS 助航 | 部分 | RACON、橋樑淨空、漂移浮標未實作 |

### 4.3 環境

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 日夜與光照 | 日夜循環、月光、背景岸燈 | `state.utc`、日夜(`EnvironmentUtcTests`);月球位置/月相/月光照度與夜間環境光 `Visual.Shared/Env/MoonModel.cs`、`EnvironmentMapper`(`MoonModelTests`、`EnvironmentMoonlightTests`)、Godot 月光 `WeatherNode`;E16 岸燈 | 已實作 / 需實機 | 月光與夜間環境光的亮度係數需實機(暗室、內顯筆電)確認(`docs/design/visual-client.md` 第 11 節) |
| 能見度與降水 | 能見度可變、霧區、雨/雪與雷達雜波 | 能見度/雨區/環境漸變(`EnvironmentRampTests`) | 已實作 | — |
| 風 | 風速/風向含陣風與時間剖面 | 風與陣風、風向轉變(E13、E14、E17) | 已實作 | — |
| 浪與湧浪 | 浪譜、湧浪方向 | 情境 `environment.waves {significantHeight_m, peakPeriod_s, direction_deg, spectrum: pm / jonswap, gamma}`:譜加權的平均漂移力、淺水波長(有限水深色散)、`state.waves`(視景海面波高/浪向取自此)`Physics/External/WaveDrift.cs`、`Visual.Shared/Env/EnvironmentMapper.cs` | 部分 | 平均漂移力已實作,橫搖由解耦 1 自由度模型以 Hs/Tp/來向激勵(`ship.roll`;`Physics/RollModel.cs`);一階振盪運動(升沉/縱搖)、方向擴散未實作(R2/R3);雷達海雜波已依 Hs 推 Douglas 海況(無 Tp/來向調制) |
| 潮流場 | 依海圖隨時間變化的流場 | 時變 + 空間網格:時變均勻流 情境 `environment.current.table`(流場表,向量內插)或 `current.tidal`(由 `environment.tide` 的潮高變化率決定漲/退/平潮);空間變化流場 `current.field`(規則網格 u_kn/v_kn 雙線性內插、格外 edge/zero、`timeScale` tidal/table 以該模型的流速比例縮放整個場,自船與每艘目標船以自身位置取流)`src/SimCore/Environment/CurrentModel.cs`,每步刷新、`state.current` 隨時間/位置變化、`state.currentSource`(table/tidal/field/field+tidal/field+table),`setEnvironment current` 覆寫後停止;E06b 潮流情境(漲 → 平潮 → 退自動切換;`TidalStreamTests`:模型、覆寫/倒帶、紀錄/重播、C#↔Python 夾具 `Golden/current_*.csv`、E06b 無人操作;`CurrentFieldTests`:內插、timeScale、目標船取流、快照/重播、覆寫、結構檢查、C#↔Python 夾具 `Golden/current_field.csv`;Python `test_current`) | 已實作 | 網格由情境手寫;ENC/實測流場資料的匯入與港區流場建置需實機資料;E06 兩檔仍以常數流 + 漸變表示(夾具不變) |
| 潮高 | 潮高隨時間變化影響 UKC | 情境 `environment.tide`(潮高表線性內插或調和潮)`src/SimCore/Environment/TideModel.cs`:有效水深 = 海圖水深(含區域覆寫)+ 潮高(t),UKC/squat/擱淺/警報與 `summary.ukc` 皆用有效水深,`state.tideHeight_m` 輸出;E18b 潮高表情境(`TideTests`:內插/端點、快照還原、C#↔Python 夾具 `Golden/tide_*.csv`、E18b 紀錄/重播;Python `test_tide`) | 已實作 | E18 原檔仍以水深漸變近似(夾具不變);潮高為情境給定的表/調和式,無潮汐資料庫 |

### 4.4 視景

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 水平視野 | ≥240°(其餘可平移),垂直 25° | 船上 2 螢幕約 60–80° 可平移(D6);開發/測試套 3 螢幕約 120° | 不適用 | 桌面配置;對應 Class C/S。「60–80° 可平移」設定項未實作(R3) |
| 更新率 | ≥30 Hz | 內顯 1080p ≥30 fps 門檻、自動降級 `src/Visual.Shared/` | 需實機 | 幀率需內顯基準機實測 |
| 視景內容 | 海面、天空、港口、助航設施、目標船、燈光特性 | `src/Visual.Godot/`(海面、天空、霧、雨、船、港口) | 部分 | 港口為示意幾何、無實船 3D 模型;Godot 匯出檔待匯出範本 |
| 翼橋視角 | 可切換至翼橋觀察靠泊 | 五視角(`ViewDefinitionTests`) | 已實作 | — |

### 4.5 駕駛台設備

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 雷達/ARPA | 符合 IMO 性能標準的功能 | `src/Sensors.Radar/`(第 2.3、2.4 節) | 部分 | 同第 2.3、2.4 節 |
| ECDIS | 航線規劃/監控、警報、ENC | 自建簡化 ECDIS 頁 `src/Instruments.Web/ecdis.html`(`src/components/ecdis/`、`src/lib/ecdis/`;vitest `ecdis-*`;`docs/design/ecdis-lite.md`):情境航線監控(XTD/DTG/TTG/轉向點、抵達切換)、S-52 風格四階水深著色與安全等深線(最大吃水 + UKC 下限)、AIS 目標 CPA/TCPA、禁區/感測器本地警報、GNSS 失效 DR | 部分 | 非型式認可、非 S-57/S-63 ENC(底圖為 `data/areas` 示意幾何,`data/charts/` 空)、無航線規劃與 ENC 管理、警報為頁面本地(不送核心);OpenCPN 整合測試需實機(R1) |
| 操舵系統 | FU/NFU/自動舵/航跡;應急操舵 | `ActuatorModel.cs` `steeringMode`(`SteeringModeTests`) | 已實作 | 航跡模式依 ECDIS,未實作 |
| 主機控制 | 車鐘、轉速/螺距、控制位置、SBE/FWE | 車鐘與主機狀態(儀器頁) | 部分 | 機艙操作模式指示未實作(R1) |
| 羅經 | 電羅經、磁羅經(自差) | 電羅經與故障(E08);磁羅經指示(核心 `sensors.magneticHeading`,駕駛台航向方塊「MAG」,電羅經失效時航向帶的位置改顯示磁羅經讀數;第三十二輪) | 部分 | 磁羅經是簡化模型:真航向 + 情境的常數誤差,沒有自差表、轉向誤差、延遲或擺動;自動舵不能改用磁羅經、沒有 GYRO / MAG 切換(R1) |
| GNSS/AIS/測深/計程儀 | 顯示與故障 | `src/SimCore/Sensors/`、`src/Gateway.Nmea/` | 已實作 | — |
| BNWAS、BAM | MSC.128(75)、MSC.302(87) | `src/SimCore/Alerts/`(`BnwasTests`、`AlertManagerTests`);NMEA ALR 與 IEC 61162-1 ed.5 ALF/ALC `src/Gateway.Nmea/`(`NmeaTests`) | 部分 | responsibility transferred 未實作(ALF 狀態 O 已預留);ALF/ALC 已輸出但只以 `nmea_check` 檢驗,未接真實 BAM 設備 |
| VHF/DSC、內線、PA | 頻道、DSC、角色扮演語音 | 內建 VHF 角色扮演頻道:`src/SimCore.Host/VhfRelayServer.cs`(ws 8767,`--vhf-port`/`--no-vhf`)、`<brm-vhf>` `src/Instruments.Web/src/components/vhf-panel.ts`、`lib/vhf.ts`、`lib/vhf-client.ts`;紀錄 `vhf` 行;協定 `src/Contracts/vhf-protocol.md`(`VhfRelayTests`;vitest `vhf`、`vhf-client`、`vhf-panel`、`vhf-record`) | 已實作(軟體,內建) | 14 個頻道旋鈕、PTT(滑鼠/觸控/空白鍵)語音、同頻道才聽得到、同時發話後發者收「頻道佔用」、文字備援、DSC 簡化(DISTRESS/URGENCY 文字警示)、教官雙守聽、通話/文字/DSC 進紀錄與講評;非真實 VHF 傳播、無 DSC 編碼、內線/PA 無獨立介面(以工作頻道/文字模擬);麥克風授權需實機(`docs/design/vhf-roleplay.md`) |
| 風、傾斜、NAVTEX、航行燈面板、汽笛 | 顯示與操作 | 風向風速、汽笛事件 | 部分 | NAVTEX、航行燈面板、傾斜儀未實作 |
| 實體操控台與駕駛台配置 | 實體舵輪、車鐘、面板,駕駛台空間與照明 | 精簡版操控台(規劃書第 5.4 節):USB 序列操控台服務 `src/Console.Serial`(序列行 ↔ 核心指令與燈號/顯示回寫)、協定 `src/Contracts/console-serial.md`、Teensy 4.0 參考韌體 `firmware/teensy-console`(接腳 ASSUMED)已實作,loopback 與 Host 端對端測試通過;舵輪/車鐘/側推/按鈕實體待製作並實機驗證;兩螢幕顯示以 WebView2 外殼 kiosk 全螢幕(`src/Shell.WebView2`,`--monitor`;已實作(軟體),實機需 Windows 驗證);駕駛台空間與照明為桌面配置(D6) | 部分 / 需實機 | 服務與協定已實作、硬體待製作(追溯表第 4 節);安裝文件第 4.6 節(接線、COM 埠、實機核對第 6 項);外殼驗證列於第 4.5 節第 6 項 |

### 4.6 教官站與講評

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 練習編輯 | 建立/儲存練習:自船、環境、目標、故障、評估 | 情境 YAML + `--validate`;範本 | 部分 | 無編輯器 UI(第 14 章教官第 2 列未實作) |
| 執行控制 | 啟動、暫停、重設時間與位置、重啟 | `src/SimCore/Engine/`(freeze/snapshot/restore) | 已實作 | — |
| 練習中改變環境 | 風、能見度、流等即時變化 | 教官站環境面板、`EnvironmentRamp` | 已實作 | — |
| 故障注入 | 即時注入與清除 | 教官站故障面板、`fault-catalogue.json` | 已實作 | — |
| 與學員通訊 | 教官扮演 VTS/引水/拖船等 | 教官站 `<brm-vhf dualWatch>`(守聽 16 + 工作頻道;完整與簡化教官模式)以 PTT 語音或文字扮演 VTS/引水人/拖船/他船,DSC 警示;事件流「VHF」來源;講評報告「通訊(VHF 角色扮演)」統計 | 已實作(軟體,內建) | 語音腳本(時間表 `voiceScript`)仍可用;通話不錄音,只記次數/頻道/秒數(錄音屬聲音/影像擷取,R6) |
| 監看 | 鳥瞰圖、儀器鏡像、警報與操作紀錄 | 教官站(`instructor-app` vitest) | 已實作 | 3D 任意視角未實作 |
| 紀錄 | 完整紀錄含語音/影像 | 核心紀錄(雜湊鏈)、紀錄包 `src/Tools.Packaging/` | 部分 | 語音/影像未實作;教官站紀錄未簽章 |
| 重播 | 變速、任意點接續 | `?mode=replay`、Host `--replay`、`restore` 倒帶 | 已實作 | — |
| 講評輸出 | 航跡圖、時序、評分、報告 | 講評報告 `report.html`、CSV/JSON | 部分 | 航跡圖的船體輪廓掃掠、GeoJSON/MP4 匯出未實作 |
| 多駕駛台 | 一名教官控制多座駕駛台 | — | 不適用 | R5 選配,D19 下不實作 |

### 4.7 系統與文件

| 項目 | Class A 要求摘要 | 本系統對應 | 狀態 | 缺項/備註 |
|---|---|---|---|---|
| 即時性 | 即時執行、無掉拍 | 核心 50 Hz 固定步長;長時間穩定性工具 `tools/soak-test.*`(容器 10 分鐘(2026-11-05):掉拍 0、tick 率 50.001/s、延遲 p95 8 ms;RSS 斜率 1.8 MB/min 未達準則,該次成長原因未查。2026-11-22 查明並修正核心 WebSocket 傳送迴圈的等待者洩漏(testing.md 6.6);修正後容器 25 分鐘(soak 預設)六項全部合格(掉拍 0、延遲 p95 18 ms、受控堆積 0.071 MB/min、穩定段非 GC 0.022 MB/min、RSS 增量 2.6 MB);10–12 分鐘的執行非 GC 記憶體有一次性階梯,RSS 準則判「無法判定」(先前的全段規則誤判不通過);以實機 2 小時為準;`docs/design/testing.md` 第 6 節) | 需實機 | 2 小時連續與內顯機需實機以同一工具重跑(第 14 章效能) |
| 確定性與重現 | 相同輸入得相同結果 | 雜湊鏈(`EngineDeterminismTests`) | 已實作 | — |
| 文件 | 使用手冊、技術文件、變更紀錄、QA | `docs/ops/`、`docs/design/`、各 README、`docs/dev-log/`;本表 | 部分 | 船上帶領者手冊已製作(草案 v0.1,待訓練負責人核准)(`docs/訓練/船上帶領者手冊.md`);驗證報告未簽核(R12) |
| 變更管理 | 版本與變更紀錄 | 簽章更新包含版本號/雜湊/變更摘要(R13、R14) | 已實作 | — |

## 5. 狀態彙總

| 來源 | 列數 | 已實作 | 部分 | 未實作 | 不適用 | 需實機(含「部分 / 需實機」) |
|---|---|---|---|---|---|---|
| A-I/12 第 1 部分(第 1–4 段) | 16 | 7 | 7 | 1 | 1 | 2(1.3、1.5) |
| A-I/12 第 2 部分(第 5–8 段) | 15 | 5 | 10 | 0 | 0 | 3(6.4、7.2、7.5) |
| DNV Class A 功能清單 | 47 | 23 | 19 | 0 | 2 | 5 |

> 計數規則:依第 4 節各表「狀態」欄逐列點算(「已實作 / 需實機」計入已實作並同時計入需實機欄;「不適用 / 未實作」計入不適用);更新任一列狀態時須重新點算本表。

A-I/12 的「未實作」只有 ARPA 排除區(4.3,不列入 D5 等級);其餘差距集中在語音對講/錄音(畫面錄影已實作,需實機確認)、簡報的規劃時間/同儕評估結構(VHF 角色扮演已以內建頻道實作),以及須以試行課程驗證的評估程序。DNV Class A 的 6 自由度(含浪的一階振盪;平均浪漂移力與解耦 1 自由度橫搖已實作)、雙向船間交互作用(單向模型已實作)、240° 視野與實體駕駛台為桌面配置的結構性差距(實體操控台的服務與協定已實作,硬體待製作),對應規劃書第 4.2 節「可認證等級為 Class C/S」的判斷。

## 6. 待核准事項(ASSUMED)

| # | 假設 | 需核准/核對者 |
|---|---|---|
| 1 | ASSUMED:A-I/12 段號結構(第 1 部分第 1–4 段、第 2 部分第 5–8 段;6.1–6.7、7.1–7.6)與條文摘要依撰寫者所知的 2010 馬尼拉修正案整理;任務指派的「第 1–10 段/第 11–16 段」未能對應,以官方文本為準(附錄 C 第 1 項) | 專案負責人 |
| 2 | ASSUMED:DNV-ST-0033 Class A 功能清單項目與數值(10 種船型、100 艘、240°/25°、30 Hz)為撰寫者所知的 2021 年版摘要;2025 年版條號與增修待核對(附錄 C 第 2 項) | 專案負責人 |
| 3 | ASSUMED:「不適用」的判斷(多自船、視野、實體駕駛台、多駕駛台)依 D6、D19 與第 4.2 節;若 D2 啟動 Class C/S 認證,須改依 DNV 對該等級的要求重列 | 訓練負責人、專案負責人 |
| 4 | ASSUMED:各列狀態與 `docs/驗收/需求追溯表.md` 2026-10-23 版一致;追溯表更新時本表須同步 | 開發團隊 |
| 5 | 本表為 R12 文件之一,核准後載明版本與核准人(第 14 章「文件」列) | 訓練負責人(訪船船長) |
