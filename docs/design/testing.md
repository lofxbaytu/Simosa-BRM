# 測試層級與執行方式

> 規劃書第 14 章驗收測試表、第 6.4 節公差;追溯 `docs/驗收/需求追溯表.md` 第 2 節。本文說明儲存庫內四個自動測試層級、各自怎麼跑、常見失敗與不穩(flaky)案例的處理。所有建置輸出、快取與測試紀錄都留在專案資料夾內(`build/`、`.cache/`;CLAUDE.md)。

## 1. 層級總覽

| 層級 | 驗證什麼 | 工具與位置 | 執行時間量級 |
|---|---|---|---|
| **黃金 / 夾具** | 物理與確定性:MMG 核心對試俥/海報目標值(`data/ships/*/trial_targets.json` 公差)、C# 與 Python 參考實作軌跡差異、相同輸入紀錄 → 相同狀態雜湊;全部情境的核心紀錄夾具跨語言(C# 產生 → Python/網頁讀)一致 | `tests/SimCore.Tests/Golden/*.csv`(`export_reference.py` 產生)、`MmgGoldenTests`、`EngineDeterminismTests`、`HashCompatibilityTests`;`src/Instruments.Web/tests/fixtures/`(核心紀錄)、`src/Tools.Calibration/tests/fixtures/nmea/`(NMEA);pytest `test_*_fsb1/fsb2`、`test_determinism`;vitest `core-record` | 秒–分 |
| **單元** | 各模組的純邏輯:情境引擎、感測器/警報、雷達/ARPA、封裝簽章、網頁狀態解析/元件/編輯器、Python 校正 | `dotnet test`(SimCore.Tests、Sensors.Radar.Tests、Shell.Core.Tests、Tools.Packaging.Tests、Visual.Shared.Tests…)、`pnpm test`(vitest,happy-dom)、`uv run pytest` | 分 |
| **子程序** | 以真實程序驗證介面與腳本:Host 實跑情境與 `--replay`/`--validate`、雷達 WebSocket 端對端、NMEA 檢驗工具讀真實 Host 輸出、啟動腳本(bash + PowerShell)、發行建置 | `E05IntegrationTests`、`WebSocketEndToEndTests`、`simosa_brm.nmea_check`;`tools/launch/tests/launch-tests.sh`、`tools/run-ps-tests.sh`(pwsh 在 `.cache/dotnet-tools`)、`tools/build-release.sh --skip-godot`、`tools/visual-headless-check.sh` | 分 |
| **端對端(e2e)** | 真實瀏覽器 + 真實核心:Chromium(headless)載入 Vite 建置輸出,連 `SimCore.Host`、`Sensors.Radar.Host`、`simosa-web`,操作教官站/操船台 UI 並以測試端 WebSocket 客戶端交叉驗證狀態幀與事件框 | `tests/e2e/`(Playwright 1.56.1),一鍵 `bash tools/run-e2e.sh` | 約 4 分(55 案例,Playwright ≈ 189 s;含建置與起停核心 ≈ 223 s —— 第三十一輪審查後修正量的,Linux 容器、本機字型;`01` / `02` / `03` 的 40 案例在 CI 字型下 ≈ 144 s) |

層級越低越多、越快,也是確定性與數值的最後防線;端對端只覆蓋「頁面與核心真的接得起來」的關鍵路徑,不重複單元測試的細節。

## 2. 黃金與夾具

- **公差**:以 `data/ships/*/trial_targets.json` 為準(No.1 實測、No.2 海報讀值);超差項目在 pytest 以 `xfail` 標示並列於追溯表第 3 節。
- **確定性**:固定步長 50 Hz RK4、亂數只來自情境種子;`EngineDeterminismTests`/`RecordReplayTests` 以相同輸入紀錄重播比對狀態雜湊。**任何改動不得改變既有情境/夾具/黃金測試的數值**;新功能若動到狀態序列,必須先確認雜湊不變或明確更新夾具並記錄原因。
- **夾具再生**:`src/Tools.Calibration` 的 `export_reference.py`、`export_external_reference.py` 產生黃金 CSV;核心紀錄夾具由 SimCore.Tests 的情境測試寫出(見各測試註解)。

### 2.1 確定性的範圍:同一種作業系統(2026-12-05 實測)

**結論**:「相同輸入紀錄 → 相同狀態雜湊」保證的範圍是**同一種作業系統(同一套數學函式庫)**。Windows 與 Linux 之間,MMG 模型的狀態雜湊不同;船的運動實際上相同(差在最後 1–3 個位元)。

**原因**:.NET 的 `Math.Sin` 等超越函數直接呼叫作業系統的 C 數學函式庫(Windows 是 UCRT,Linux 是 glibc)。IEEE 754 只要求加減乘除與開根號正確捨入,超越函數的最後一個位元各家可以不同。
狀態雜湊是鏈(每一步把上一步的雜湊算進去),所以某一步差一個位元,之後的雜湊就一直不同。

**實測**(探針 `CrossPlatformDeterminismProbeTests`;Windows 10.0.26100 / .NET 8.0.34 對 Ubuntu 24.04 / .NET 8.0.33,都是 x64、有 FMA、不變文化):

| 項目 | 結果 |
|---|---|
| 數學函式(取樣 203 個引數) | 8 個不同,都剛好差 1 ulp:`Sin` 1/20、`Sinh` 3/16、`Cosh` 3/16、`Asin` 1/14;`Cos`、`Exp`、`Log`、`Log10`、`Atan`、`Atan2`、`Tanh`、`Pow`、`Sqrt` 在取樣範圍內相同 |
| 暫代模型(最小情境) | 3,000 步逐位元相同 |
| MMG(E01、E06) | 第 1 步相同;E01 在第 2 步、E06 在第 5 步之前開始不同。只有 u / v / r 最後 1–3 個位元不同(絕對值 ≤ 1e-17),到第 21,000 步(420 s)沒有放大 |
| 兩次 Windows CI(不同 runner、同一種映像) | E06 第 21,000 步的雜湊相同 |

**影響**:

- 船上與教官筆電都是 Windows:錄製、重播檢視、`--replay` 檢查在正常使用下不受影響(就目前所知;見下一點)。
- **不同的 Windows 之間**(UCRT 版本、處理器不同)數學函式的結果是否相同,事先不知道,所以第四十輪起**用自我檢查比對**:兩台筆電各執行
  `SimCore.Host --self-check`(開始功能表「確定性自我檢查」),確定性代碼相同 = 在檢查涵蓋的範圍內同一份紀錄重新模擬會得到相同的狀態雜湊
  (使用者的說明見 `docs/ops/確定性自我檢查.md`)。代碼相同不是絕對保證(取樣以外的引數仍可能不同),代碼不同也不影響使用。
- Windows 錄的 MMG 紀錄拿到 Linux 用 `--replay` 重新模擬(或反過來),狀態雜湊不同。第四十輪起紀錄標頭帶數學函式指紋,`--replay` 看得出「錄製的電腦與本機的數學函式不同」,
  完整性與事件序列一致時判定為「預期」(結束碼 0;判定表見下)。事件序列與評估摘要預期相同:Linux 錄的 38 份夾具在 Windows CI 重播,事件序列與評估摘要 38 份全部一致(2.1.5 的實測)。
  目前只有開發時會遇到(開發容器是 Linux)。
- 測試在哪裡跑:CI 的 `dotnet test` 只在 Windows 跑;紀錄夾具(`src/Instruments.Web/tests/fixtures/`)由 Linux 開發容器產生,
  `rerecord-core-fixtures.py --check` 也只在 Linux 開發容器跑(CI 不跑)。

**測試規則**(起因:第三十七輪有一項測試把 Linux 算出的完整雜湊寫死,Windows CI 失敗;修正 `7e9e505`):

1. C# 測試**不把完整的狀態雜湊或全精度(15–17 位有效數字)的浮點數寫成字面值**來比對。要驗證確定性,就在同一個測試程序內算兩次互相比(重跑、快照後接續、紀錄重播)。
2. 需要對照固定參考值時用容差,並寫出容差的依據(突變時的差距至少比容差大一個數量級);逐位元的比對只在 `OperatingSystem.IsLinux()` 時做
   (例:`RouteTrackerTests.E06WideToNarrowLegChange_BroadcastIsNewLeg_AssessmentAndHashUnchanged`,容差 1e-6,突變時差 2.2e-5 m)。
3. 探針 `CrossPlatformDeterminismProbeTests` 只收集、不判定;CI 的「.NET 核心(Windows)」工作在 `dotnet test` 之後把輸出印出來,runner 映像換版時可以拿來和前一次比對。
4. 數學函式指紋與確定性代碼的**值**依作業系統而不同,同樣不寫成字面值;可以寫死的只有與平台無關的東西(例:指紋的引數表摘要 `MathFingerprintTests.ArgumentTable_IsPinned_PlatformIndependent`)。

#### 2.1.1 數學函式指紋(第四十輪)

`SimosaBRM.SimCore.Platform.MathFingerprint`:對 `src/` 的 C# 程式用到的每一個超越函數(`Math.Sin/Cos/Tan/Asin/Acos/Atan/Atan2/Sinh/Cosh/Tanh/Exp/Log/Log10/Pow`、
`MathF.Log10`,外加 `Sqrt` 當對照組;`MathFingerprintCoverageTests` 掃描原始碼,出現不在清單、也不在算術白名單(`Abs`、`Max`、`Round`…)的函式就失敗)
計算一組固定的引數,把結果的位元做 SHA-256:

- 引數 = 探針原本的固定表(加上 `Tan`、`Acos`、`MathF.Log10` 各 10–11 個)+ 每個函式 2,048 個虛擬亂數引數,範圍照實際用途(角度 ±4π 並混入大角度、`Asin/Acos` 在 [-1, 1]、
  `Exp` ±50、`Log` 2^-40–2^40、`Pow` 的底數與指數分四類…)。亂數用 SplitMix64,引數只用整數與 2 的次方的乘法組成(結果是精確的),**產生引數不呼叫任何平台的數學函式**;
  引數表本身的摘要寫死在測試裡(每個平台都相同)。共 16 個函式、33,017 個引數。
- 格式:`m1-` 加 16 個小寫十六進位(SHA-256 的前 8 位元組);完整 64 個十六進位寫在自我檢查的報告裡。引數表或函式清單改了就升成 `m2`。
  升版之後,舊版(`m1`)錄的紀錄與本機(`m2`)的指紋**無法比較**(同一台電腦也會不同):`--replay` 照「紀錄沒有指紋」那一列判讀(雜湊不同 → 結束碼 1 加提示),
  不判為「預期」—— 否則同一台電腦上真正的程式回歸造成的雜湊不同會被蓋掉。格式不正確的值(空字串、亂寫)也一樣(`MathFingerprint.Compare`;審查後修正)。
- 每個程序第一次用到時計算一次(執行緒安全),Linux 開發容器約 20–32 ms(`--self-check` 印出的計算時間,多次執行的範圍)。
- `RecordWriter` 把它寫進紀錄標頭的選填欄位 `mathFingerprint`(標頭 `version` 仍是 2;舊紀錄沒有這個欄位)。網頁、講評站與 Python 端接受並忽略;Python 參考伺服器不寫紀錄,所以沒有指紋。
- 紀錄夾具在 Linux 開發容器重錄,標頭帶 Linux 的指紋(刻意的:容器的數學函式庫換版時,`rerecord-core-fixtures.py --check` 會先在標頭看到不同,提醒要重新確認雜湊)。

#### 2.1.2 `--replay` 的判定(第四十輪)

`ReplayVerdicts.Decide`(純函式,`ReplayVerdictTests` 每一列都有測試;主控台多一行「數學函式指紋:紀錄 … / 本機 …,相同 / 不同」或「紀錄沒有(2026.12.40 之前錄的)」):

| 指紋 | 狀態雜湊 | 完整性與事件序列 | 結果行 | 結束碼 |
|---|---|---|---|---|
| 相同,或紀錄沒有 | 一致 | 一致 | 「結果:狀態雜湊、完整性與事件序列一致」(與之前相同) | 0 |
| 相同 | 不一致 | 任意 | 「結果:狀態雜湊不一致」+ 提示:指紋相同而雜湊不同,不是已知的數學函式差異,在兩台電腦各執行 `--self-check` 比對 | 1 |
| 紀錄沒有 | 不一致 | 任意 | 「結果:狀態雜湊不一致」+ 提示:沒有指紋,錄製的電腦若與本機的作業系統不同,雜湊不同是預期的 | 1 |
| 不同 | 一致 | 一致 | 一致(另註明指紋不同) | 0 |
| 不同 | 不一致 | 一致 | 「結果:完整性與事件序列一致;狀態雜湊不同 —— 預期(錄製的電腦與本機的數學函式不同)」 | **0** |
| 不同 | 任意 | 不一致 | 「結果:…不一致」並註明「指紋不同;可能是數學函式的差異造成,也可能不是」 | 1 |

另外,指紋相同或沒有、雜湊一致、完整性或事件序列不一致:「結果:狀態雜湊一致,但完整性或事件序列不一致」,結束碼 1(與之前相同)。
紀錄有指紋但**無法比較**(格式不正確,或引數表版本不同如 `m2` 對本機 `m1`;審查後修正):指紋行寫「…,無法比較(引數表版本不同)」或「(格式不正確)」,
判讀同「紀錄沒有」那一列 —— 雜湊一致而全部一致時是第 1 列的結果行(結束碼 0;夾具工具仍不接受,因為指紋行不是「相同」),雜湊不同時結束碼 1 加提示
「紀錄的數學函式指紋無法與本機比較…在兩台電腦各執行 --self-check 比對確定性代碼」(`ReplayVerdictKind.HashMismatchFingerprintIncomparable`),評估摘要不用容差。
指紋不同時,評估摘要的比對改成數值以相對容差 1e-9 比(主控台寫明);指紋相同或沒有時照舊逐字比。`--rescore` 的行為不變。
夾具重錄工具 `rerecord-core-fixtures.py` **只接受第一列**(結果行逐字相同、指紋行以「,相同」結尾、沒有任何「不一致」;`test_rerecord_gate.py` 核對結果行與 C# 常數相同)。

#### 2.1.3 確定性自我檢查 `SimCore.Host --self-check`(第四十輪)

不開任何埠、不連網路(在建立任何伺服器之前執行並結束;Linux 開發容器約 1.4–1.5 s)。印出並寫成報告檔(預設 `build/records/self-check/self-check-<UTC>.txt`,`--out` 可指定,
受本機資料守則檢查):環境(作業系統、架構、.NET、處理器數、FMA / AVX2、文化;報告另含電腦名稱與版本,不進代碼)、指紋(短的、完整的、探針格式的固定表每一行)、
引擎探針(E06 MMG 21,000 步、最小情境暫代模型 3,000 步、E01 MMG 3,000 步,探針的檢查點)與**確定性代碼** `XXXX-XXXX-XXXX`
(SHA-256(完整指紋 ‖ 各檢查點的狀態雜湊)前 12 個十六進位,大寫)。缺少情境檔時照實寫「缺少」、代碼標「不完整」,結束碼仍是 0;其他錯誤結束碼 2(含情境檔存在但內容有誤 —— YAML 語法錯誤、欄位型別不符:
stderr 一行「自我檢查失敗(InvalidDataException):情境檔 data/scenarios/… 讀不進來…」;原本 YAML 語法錯誤沒有被接住,程式崩潰、結束碼 134,審查後修正)。
同一台連跑兩次,報告除了 `generatedUtc`、`elapsedMs` 兩行以外逐位元相同。報告放在紀錄資料夾的 `self-check/` 子資料夾,紀錄包不會打包它(只打包第一層的 `*.jsonl`、`reports/`、`media/`)。
程式在 `PlatformSelfCheck`;探針測試 `CrossPlatformDeterminismProbeTests` 改成呼叫它(仍寫 `platform-diagnostics-determinism.log`,多了指紋與代碼)。
捷徑:`tools/launch/self-check.ps1`(安裝程式的開始功能表「確定性自我檢查」)與 `self-check.sh`,把代碼以方塊字大大地印出來、印報告檔位置、停在「按 Enter 關閉」。
CI 的「Windows 實機端到端」(`tools/ci/windows-e2e.ps1` 的 install 階段)在安裝後以 Windows PowerShell 5.1 執行 `app\launch\self-check.ps1 -NoWait` 兩次(與開始功能表捷徑相同的呼叫方式):
結束碼 0、`DETERMINISM-CODE` 一行完整(不得有 `INCOMPLETE`)且兩次相同、方塊字與一般大小的代碼、`build\records\self-check\` 的報告檔(`version` = 安裝的版本、`determinism-code` 與畫面相同、
有 `fingerprint m1-…`),開始功能表要有「確定性自我檢查」;Windows 執行器的指紋、代碼與幾行環境記成 INFO(之後與 Linux 的值比對,腳本不比對)。中文輸出是否正確先列為待確認(WARN)。
這一段是第四十輪之二加上的;第一次在 Windows 上執行是提交 `7d45a19` 的 CI,全部通過(含列為待確認的中文輸出;結果見 2.1.5)。

#### 2.1.4 重播的實際資料(第四十輪;`CrossPlatformReplayDiagnosticsTests`)

對每一份核心紀錄夾具(38 份,Linux 錄的)呼叫 `Replayer.Replay`,每份一行寫到 `build/test-records/platform-diagnostics-replay.log`
(ASCII、LF、內容不隨執行而變;CI 的「.NET 核心(Windows)」工作以 `platform-diagnostics*.log` 一起印出)。夾具是縮短過的,footer 的檔案雜湊對不上,
所以測試先把夾具複製到測試資料夾、只重算 `footer.sha256` 再重播。**只斷言與作業系統無關的事**:複本的完整性一致;指紋相同 ⇒ 狀態雜湊與事件序列一致。
指紋不同(Windows CI)只記錄、不斷言。看過第一次的 Windows 輸出(2.1.5:38 份事件序列全部一致)之後的決定:**維持只記錄**。事件在門檻附近時,最後位元的差異原則上可以讓它早或晚一個 tick;CI 執行器的 Windows 映像檔(UCRT)會自己更新,把它寫成斷言,就可能在沒有人改程式的時候讓 CI 失敗。每次 CI 的輸出仍然印出來,有變化時看得到。Linux 開發容器 38 份約 5–8 s(測試輸出的重播耗時;單獨跑 5.3 s,與其他測試一起跑時較長)。


#### 2.1.5 第一次的 Windows 實測(第四十輪;提交 `7d45a19` 的 CI,run 47656750256,2026-12-06)

| | Linux 開發容器 | Windows CI 執行器 |
|---|---|---|
| 環境 | Ubuntu 24.04、.NET 8.0.33、x64、FMA / AVX2 有 | Microsoft Windows 10.0.26100、.NET 8.0.34、x64、FMA / AVX2 有 |
| 數學函式指紋 | `m1-42f7ce80e9380626` | `m1-b505e49b63b3cb3d` |
| 確定性代碼 | `53DC-707F-0ECB` | `A440-7CB1-0D9F` |
| 引數表摘要 | `a25f78d4…`(相同) | `a25f78d4…`(相同) |

- 固定表 249 行裡有 **8 行不同,都差 1 ulp**:`Sin(-2.5)`、`Asin(0.999999)`、`Sinh` 3 行(1e-8、2、3.5)、`Cosh` 3 行(含 10);其餘 241 行逐位元相同。虛擬亂數引數(32,768 個)裡有沒有不同、有幾個,診斷檔沒有列出(只列固定表)。
- 引擎探針:暫代模型(MIN)13 個檢查點的雜湊兩邊**全部相同**;MMG 的 E06 從檢查點 tick 5、E01 從檢查點 tick 2 起不同(43 個檢查點裡 25 個不同)。
- Linux 錄的 38 份夾具在 Windows 重播(`platform-diagnostics-replay.log`):指紋 38 份都「不同」;完整性 38 / 38 一致;**事件序列 38 / 38 一致**;
  **評估摘要 38 / 38 一致**(相對容差 1e-9);狀態雜湊 28 份不同(判定 `ExpectedHashDifference`)、10 份相同(`ConsistentFingerprintDiffers`:
  E03、E10、E13、E14、E22d、F01 的 FSB1 ballast / FSB2 ballast / FSB2 full、F03 兩份);結束碼 38 份都是 0。
  夾具是縮短過的(3,000–30,000 tick,即 60–600 秒);更長的練習沒有量。
- 安裝後以 Windows PowerShell 5.1 執行 `self-check.ps1 -NoWait`(Windows 實機端到端的 install 階段):結束碼 0、代碼 `A440-7CB1-0D9F`(與「.NET 核心(Windows)」工作的探針相同;兩個工作各用一台執行器)、
  方塊字 5 行、報告檔在 `D:\Simosa BRM\build\records\self-check\`、連跑兩次代碼相同、中文輸出(SimCore.Host 直接寫的與腳本 `Write-Host` 的)都正確;
  自我檢查在執行器上約 1.4 s(引擎探針 1,309 ms、指紋 25 ms)。開始功能表有「確定性自我檢查」。這個工作總計通過 112、失敗 0、待確認 0。
- 還不知道的:不同的 Windows 筆電之間(UCRT 版本、處理器)是否相同 —— 要在實機執行自我檢查;實機的代碼若是 `A440-7CB1-0D9F`,就與這台 CI 執行器一致。

## 3. 單元與子程序

```bash
. /etc/profile.d/dotnet.sh                       # 容器/開發機:dotnet 不在 PATH 時
dotnet build SimosaBRM.sln -c Release
dotnet test tests/SimCore.Tests -c Release --no-build   # 其他:Sensors.Radar.Tests、Shell.Core.Tests、Tools.Packaging.Tests、Visual.Shared.Tests…
cd src/Instruments.Web && pnpm test && pnpm exec tsc --noEmit -p .
cd src/Tools.Calibration && uv run pytest -q
bash tools/launch/tests/launch-tests.sh && bash tools/run-ps-tests.sh
```

Windows 以 `tools/setup-windows.ps1` 準備(NuGet/pnpm/uv/Playwright 快取都在 `.cache\`),指令相同。

### 3.1 C# 測試的牆上時間上限與執行緒集區(2026-12-05)

**發生了什麼**:2026-12-05 Windows CI(GitHub 的 4 核心 runner)的「.NET 核心(Windows)」工作偶發失敗三次,每次是不同的測試,都在 `tests/SimCore.Tests`:

| 提交 | 測試 | 失敗內容 |
|---|---|---|
| 46da87a 第一次 | `HostGracefulStopTests` | shutdown ack → 主控程序結束 1624 ms,上限 1.5 s |
| 46da87a 重跑 | `ServerShutdownTests` | VHF 的 `DisposeAsync` 5 s 內沒有返回 |
| d713dbe 第一次 | `AcceptLoopResilienceTests`(錄影上傳端) | 健康檢查 `GET` 等滿 `HttpClient.Timeout` 10 s;測試程序啟動後約 2.85 s 開始 |

同一份程式重跑都通過;同一天其餘五次 Windows 執行(126f55c、三次手動取樣、d713dbe 重跑)與之前幾十次 CI 也都通過。46da87a 沒有改關機相關的程式,d713dbe 沒有改任何 C#。

**推定的原因(Windows 上沒有重現到失敗)**:
- xUnit 2.9.2 把同步的測試本體跑在執行緒集區上,同時最多 4 個 collection(預設每個測試類別自成一個)。`ScenarioLibrary*` 等吃滿 CPU 的同步測試各佔住一條集區執行緒。
- 集區預設下限 = 核心數(4),用完之後約每 0.5 s 才多開一條。同一個測試程序裡的伺服端接續、計時器回呼、`HttpClient` 建立連線因此排不到執行緒;測試啟動的子程序(主控程序)則分不到 CPU。量到的是鄰居的負載,不是產品。
- Windows 取樣的根據:排進集區到開始執行等了 735 ms(在 +105 s、ThreadCount 8 的時候,所以不只發生在程序剛啟動);計時器回呼晚了 2252 ms;`Abort()` / `Cancel()` 本身只花 0–1 ms;
  測試開始後 +1 s 時 ThreadCount 4、PendingWorkItemCount 91(約等於當時的 95 個測試類別減去同時在跑的 4 個 —— 推論,只有一個取樣點)。
- `AcceptLoopResilienceTests` 失敗時,堆疊停在 `HttpConnectionPool` 等新的連線建立,不是等伺服端回應。
- Linux(4 核心)只重現到「變慢」,沒有重現到失敗(3 個吃 CPU 的案例與受測類別全程同時跑):VHF `DisposeAsync` 由平常的 1–2 ms 變成中位數 724 ms、最大 1139 ms;錄影上傳端案例最大 1492 ms。
  `HostGracefulStopTests` 那一半(主控程序是另一個程序)在 Linux 沒有重現,最壞排程最大 401 ms(上限 1500 ms)。

**兩道防線**:都只改「測試在什麼條件下跑」,不放寬任何上限、不改測試條件、不改產品行為。兩道都**不保證不再發生**(runner 本身慢、或其他程序搶 CPU 時仍可能超過)。

1. **測試程序的集區下限**:六個 C# 測試專案(SimCore、Sensors.Radar、Console.Serial、Tools.Packaging、Visual.Shared、Shell.Core)各有一份 `TestThreadPoolFloor.cs`,
   用 `[ModuleInitializer]` 呼叫 `ThreadPool.SetMinThreads`,把工作執行緒與 I/O 完成執行緒的下限調到 32(只往上調)。
   - 執行環境保證模組初始化在本組件任何程式碼之前執行(Linux 實測比第一個測試早 0.17–0.7 s)。各專案的守門測試 `TestThreadPoolFloorTests` 確認下限 ≥ 32;拿掉初始化程式會失敗。
   - **只影響測試程序**:這是 API 呼叫,不是環境變數;測試啟動的子程序(主控程序、雷達服務、封裝工具)不繼承。
   - 效果(Linux):下限不會讓一開始排入的工作變少(整套 SimCore 每 2 ms 取樣,PendingWorkItemCount 峰值有下限 79、預設 85),但排隊很快被消化(Pending ≥ 10 的時間:有下限不到 10 ms,預設約 0.9 s)。
     最壞排程下 VHF `DisposeAsync` 最大 18 ms(下限 16 時測得);錄影上傳端案例由中位數 810 / 最大 1492 ms 降到 284 / 347 ms(下限 32,各 10 次)。
     另一組獨立量測在相同重疊下最大值 1252 → 236 ms,中位數沒有一致的改善 —— 兩組一致改善的是尾端延遲。
   - 為什麼是 32:16、32、64 在 Linux 上分不出差別;32 是為 Windows 多留的餘裕,不是量出來的最佳值。整套 SimCore 的時間沒有變慢。
   - 產品(船上主控程序)不設下限:引擎跑在專用的 "SimCore" 執行緒;三個網路端在集區上沒有同步吃 CPU 的工作(只有錄影上傳端寫片段與定稿時短暫的同步檔案 I/O);主控程序沒有同程序的吃 CPU 鄰居。
2. **不平行的 collection `WallClockBound`**:每個有這類測試的專案各有一份 `tests/<專案>/WallClockBoundCollection.cs`(`[CollectionDefinition("WallClockBound", DisableParallelization = true)]`;xUnit 只在同一個組件裡找 collection 的定義)。
   xUnit 先跑完所有可平行的 collection,再依序跑這個 collection 的類別,所以這些類別彼此不重疊、也不和其他類別重疊;這也處理「子程序要的是 CPU」那一半。
   - **放進來的規則(新增 C# 測試時照這個判斷;符合任一項就放)**:
     - (a) 以牆上時間當失敗判定,而上限 ≤ 10 s(對耗時斷言上限、子程序限時、`Task.Delay` / `WaitAsync` / `Join` / 輪詢迴圈 / `HttpClient.Timeout` / 取消權杖逾時)。
     - (b) 上限不到平常耗時的 20 倍。
     - (c) 一個案例裡對程序內的伺服端或佇列連續做很多次往返,而整段只有一個上限(預防性的)。
     - 把受測程式的逾時設得很短(≤ 1 s),卻期待正常路徑不被它打斷。
     - 有 CI 失敗證據的類別一律放。
     - 純 CPU、沒有牆上時間上限的類別**不要**放(會把整套測試拖慢)。
   - **成員(24 個類別)**:

     | 專案 | 類別 |
     |---|---|
     | SimCore.Tests(11) | `HostGracefulStopTests`、`ServerShutdownTests`、`VhfRelayTests`、`WebSocketAckTests`、`SessionInfoRecordTests`、`WebSocketConnectionReleaseTests`、`MediaUploadTests`、`AcceptLoopResilienceTests`、`ChannelWaitSetTests`、`HostRecorderSwapTests`、`StateServerMessageLimitTests`(第三十七輪) |
     | Sensors.Radar.Tests(6) | `ServerShutdownTests`、`MultiClientRangeTests`、`WebSocketConnectionReleaseTests`、`RadarServerBoundsTests`、`WebSocketEndToEndTests`、`AisOnlyAndReplayTests` |
     | Console.Serial.Tests(3) | `HostEndToEndTests`、`StreamDeviceLinkTests`、`DeviceLineQueueTests` |
     | Tools.Packaging.Tests(3) | `StateLockTests`、`StateLockReviewTests`、`ShipReleaseReportTests` |
     | Visual.Shared.Tests(1) | `StateClientTests` |

   - 刻意維持平行:上限很寬的(SimCore `PortInUseTests` 90 s、`HostStartUtcTests` 120 s;只在 Windows 跑的 `HostRecordPathTests`、`ConsoleOptionsPathTests` 60 s)、Packaging 的三個同步類別(閒置上限 20 s)、純計算的類別。
   - **守門的範圍**:每個專案的 `WallClockBoundCollectionTests` 擋得住「清單上的類別被拿掉 `[Collection]`」「名稱打錯(xUnit 不報錯,只會默默建一個可平行的同名 collection)」「`DisableParallelization` 被改掉」。
     **擋不住新的量牆上時間類別沒有加進清單** —— 這要靠撰寫與審查時照上面的規則,加上 `[Collection(WallClockBoundCollection.Name)]` 並手動加進該專案的 `Members` 清單。
   - 代價(Linux、4 核心):不平行那一段 SimCore 約 12–13.5 s、Tools.Packaging 約 26 s、Sensors.Radar 約 3 s、Console.Serial 約 2.2 s、Visual.Shared 約 1.2 s。

**逾時時的診斷(只加訊息,判定不變)**:
- 關機診斷:每個關機案例(不論成敗)附加一段到 `build/test-records/shutdown-diagnostics-<類別>.log`,CI 在 `dotnet test` 之後把它印出來;主控程序的關機流程 ≥ 500 ms 時印一行「關機各階段耗時」;伺服端的關機診斷行在全部 < 200 ms 時不輸出。
- `AcceptLoopResilienceTests` 與 Radar 的 `RadarServerBoundsTests` 逾時時,訊息多帶:已等多久與比上限多出多少、開始時與失敗當下的集區狀態(ThreadCount、PendingWorkItemCount、下限)、集區探針(只限 AcceptLoop)、伺服端進度、原本的例外(內層堆疊看得出卡在連線建立還是等回應)。
- 怎麼讀:
  - 任一份快照的 PendingWorkItemCount 有幾十以上、計時器晚幾百 ms、探針「5 s 內未執行」,都表示集區飢餓。
  - 「已等」比上限多出很多(例如 1 s 以上),表示逾時回呼本身排不到執行緒,也是飢餓 —— 這時失敗當下的快照可能已經恢復正常(Linux 人為製造飢餓實測:上限 2 s、已等 17.3–17.9 s,失敗當下 PendingWorkItemCount 只有 2)。
  - 「已等」約等於上限、兩份快照與探針都正常時,光看這則訊息無法判定(CI 上 AcceptLoop 那一次屬於這種);看伺服端 Log 有沒有「接受連線失敗」「處理請求失敗」,以及同一時間的其他測試。

**封裝測試的另一個偶發失敗(同一天發現,與上面無關)**:`SyncReleaseStatusTests` 的一個案例在一次整套執行中失敗(`IOException: … state/audit.jsonl.lock … being used by another process`)。
船端的同步服務先送出 bye、再寫 `SyncSessionEnd` 稽核(寫的時候獨占 `audit.jsonl.lock`);客戶端收到 bye 就返回,測試緊接著重新安裝並對整個安裝根目錄算清單的雜湊,連 `state/` 底下的檔一起算。
在那一筆寫入時多持鎖 1 s 就必然重現。修法只在測試端:測試的 `WriteManifest` 不進入 `state/`、`build/`、`config/trusted-keys/`、`config/device/`,把其餘的檔複製到旁邊的暫存目錄、在那裡產生清單(與原本的作法逐位元組相同);
`StateLockReviewTests` 在同步之後讀船上稽核紀錄改用 `AuditLog.ReadAll`(原本的 `File.ReadAllLines` 在 Windows 上遇到仍開著寫入的檔會失敗;這一處只有推理,Linux 重現不了)。同步協定的順序(先 bye、後稽核)沒有改。

**沒有在 Windows 驗證的部分**:以上修正與量測全部在 Linux 容器(4 核心)上做。Windows 上的集區注入節奏、`[ModuleInitializer]` 在 Windows 的 testhost 是否同樣先執行(依執行環境的規則應該相同)、
http.sys 的行為、`FileShare` 的共用模式、三種失敗是否不再出現,都要看之後的 Windows CI(結果記在交接紀錄)。

### 3.2 船上帶領者手冊與畫面文字(第四十二輪,2026-12-06;審查後改寫)

`src/Instruments.Web/tests/leader-manual.test.ts` 防止 `docs/訓練/船上帶領者手冊.md` 與畫面脫節(屬於 `pnpm test`,17 個案例;第四十三輪起):

- 手冊用【…】寫的按鈕、標題、標示,每一個都要列在測試的 `SCREEN_TEXT_FILES`,指定「手冊描述的那個畫面」的原始檔
  (簡化教官模式 `instructor-app.ts`、職務選項 `lib/session-info.ts`、講評報告 `report/report-app.ts`、`report/report-views.ts`…),
  並在每一個指定的檔裡以**完整字面**出現(前後不是中文字、英文字母或數字,所以【凍結】不會因為有「已凍結」就算找到;整行是註解的行不算)。
  沒有列在對照表的【…】、空白的【 】、對照表裡手冊已不用的項目,都會失敗。組合字串只寫固定部分(例如【發行版】、【載入】)。
- **限制(老實寫)**:只檢查「指定的原始檔裡有這個字面」,不檢查它出現在畫面的哪個位置、哪個階段。
  改的若是別的畫面(例如完整教官站的執行控制 `run-control-panel.ts`)而手冊描述的畫面沒變,不會失敗(這是對的);
  但同一個檔裡別處還有同樣字面時,改掉手冊描述的那一處也擋不住。位置與順序靠實際走一遍;第一版寫的「改了畫面上的字就一定失敗」說得太滿,已更正。
  位置有一項由端對端補:「結束練習」鈕在左下角、凍結鈕右邊同一列(`tests/e2e/specs/02-instructor.spec.ts`「主機起動空氣」那一案,對應手冊第 4.5 節)。
- 由資料推導、不靠手抄的檢查:
  - 第 4.9 節「帶領者要按的項目、纜繩與錨」(第四十三輪改寫;第四十二輪時是「簡化教官模式帶不完的情境」):情境檔(`parseScenario`)裡有 manual 時間表項目、
    有泊位纜繩、或用得到錨(`lib/simple-controls.ts` 的 `scenarioUsesAnchors`,與畫面同一個判斷)的情境,每個都要有自己的 `####` 小節(標題裡的情境代號,
    可以一節寫多個,例如「E14、E17、E17b 離泊」),不能多也不能少;每個 manual 項目的名稱(畫面上顯示的字)要以「…」一字不差寫在該情境的小節裡;
    有泊位的小節要寫到纜繩、用得到錨的小節要寫到錨。另一案要求手冊不再出現「帶不完」「按不到」「只能帶前半段」「疊字」(第四十二輪的已知限制已修正)。
    突變確認(第四十三輪):把「錨已抓住(教官確認)」改一個字、把 E21 小節標題的代號拿掉、把「E14、E17、E17b」改成「E14、E17」,三種各自失敗,還原後通過;
  - 第 10.1 節必須解釋簡報上會出現、但 `ROLE_LABEL` / `PLAYED_BY_LABEL` 沒有中文標籤的角色代碼,以及情境檔用到的階段代碼;
  - 第 5.1 節的主機起動空氣次數照 `data/ships/*/particulars.json` 的 `engine.maxConsecutiveStarts`:有值的船寫那個數,沒有值的船(目前 No.2)要寫明「假設值」。
  - 第 4.4 節「按過一次寫凍結 1 次」(載入的凍結不算)的前提(第四十四輪):`instructor-app.ts` 簡化模式載入後送的凍結帶 `reason: scenarioLoad`(`lib/auto-freeze.ts` 的 `SCENARIO_LOAD_FREEZE_REASON`),
    核心 `MetricsCollector.ScenarioLoadFreezeReason` 不計;兩邊的字不一致、或手冊不再寫擱淺自動凍結時失敗。
  - 第 1 節與第 4.5 節寫【結束練習】位置的句子必須是「左下角」(位置由端到端量測,見上);第 6 章的磁碟用量數字(20 GB 建議值、350 MB、60 MB)要在
    (只是釘住第四十二輪的量測,數字重量時一起改)。
- 其他:章節 0–11 依序都在;「適用軟體版本」格式與 `VERSION` 相同且不晚於它;記事本可讀(不用圖片語法、HTML 標籤;表格最多 3 欄,儲存格約 20 個全形字);
  每一句不超過 60 個全形字(內部訓練聲明照課程大綱原文,除外);名詞對照有必要的詞(含視景、參數集);提到的文件存在;
  Windows 路徑都在對照表(`app\launch\…` → `tools/launch/…`,`build\records`、`build\downloads` 是執行時產生的資料夾);
  含「Simosa BRM」的「…」是 `tools/installer/SimosaBRM.iss` 的捷徑名稱、開始功能表資料夾或畫面文字;
  需求追溯表第 4 節(未實作 / 未製作)不再把手冊列為未製作(只剩「Windows 實機確認」)。
- 突變確認(審查後修正,在複本做;`LEADER_MANUAL_ROOT` 指向複本):簡化模式結束確認字、簡化模式凍結鈕字、職務選項字、
  在有時間表的情境加一個手動項目、FSB1 起動上限改值、FSB2 給值但手冊沒改、名詞對照拿掉視景、代碼表拿掉 `oow`、追溯表第 4 節加回手冊、
  寫法說明加回空白【 】、加一句超過 60 字的句子、第 4.9 節漏列 E17b、報告頁標題改字,13 種各自失敗;只改完整教官站執行控制的字,照預期通過。
  新測試對「審查前的版本」(基準 `19b95f3` 加上第一版手冊)執行:15 案中 7 案失敗。
  之後再加的凍結次數 / 結束鈕位置 / 磁碟用量一案另做 5 種突變(簡化模式載入後不送凍結、第 4.5 節與速查改回右下角、第 6 章用量改錯、
  第 4.4 節拿掉「凍結 1 次」),各自失敗,還原後通過。

安裝程式那一端:`tools/installer/check-iss.py` 要求開始功能表有「船上帶領者手冊」捷徑、指向 `{app}\docs\訓練\船上帶領者手冊.md`,且該檔在儲存庫存在;
`tools/ci/windows-e2e.ps1` 的 install 階段在 Windows 執行器上核對捷徑目標存在、第一行(UTF-8)是手冊標題
(判斷寫成純函式 `Find-ShortcutByName`、`Assert-ShortcutTarget`、`Assert-DocFirstLine`;正反案例只在 Linux 的 pwsh 7 試過,Windows 由下一次 CI 實測)。
**第四十二輪的 CI 實測失敗(提交 `8c46525`,「Windows 實機端到端」工作)**:捷徑存在(7 個捷徑都列出),但 `WScript.Shell` 的 `CreateShortcut(...).TargetPath`
讀成空字串(「捷徑沒有目標」)。目標路徑含中文(`docs\訓練\…`),執行器的系統地區設定是英文;WshShortcut 對系統字碼頁以外的字元讀不出來。
第四十三輪改用 `Shell.Application` 的 `ShellLinkObject.Path`(Unicode;`Get-ShortcutTargetPath`),讀不到時才退回 `WScript.Shell`;結果看第四十三輪提交的 CI。
這是檢查方法的問題,不是捷徑壞了(安裝程式以 Unicode 建捷徑);實機上點捷徑能不能打開手冊,仍列在手冊第 11.2 節第 12 項。

## 4. 端對端(Playwright)

### 4.1 架構

```
tests/e2e/
  playwright.config.ts   Chromium headless、每案例 60 s、失敗重試 1 次、單一 worker、trace/截圖只在失敗時保留 → build/e2e/
  global-setup.ts        以 dotnet 啟動 SimCore.Host(E05、--record build/e2e/records/…、--vhf-port、--media-port、--media-dir、--no-udp --no-nmea、--stop-file)、
                         Sensors.Radar.Host(X/S;找不到 dll 或埠未開則雷達案例 skip)、simosa-web(tools/launch/StaticWeb 伺服 build/web/instruments;
                         --status-file build/e2e/release-status.json:本輪寫的 simosa-pkg status --json 形式的檔,發行版取 VERSION、另套用過一個
                         比它新的軟體更新包、沒有降版 — 與靠更新包升級的船上筆電相同,教官站頁首是「軟體更新 <版次>」,全部版面案例都在這個狀態下量測;
                         沒有這個檔時 /_status/release.json 回 200 與各欄 null,教官站不顯示、沒有 console error — 02-instructor 有一案把檔暫時移走驗證);
                         第二個 simosa-web 當作「船上筆電」的網頁伺服(--status-file build/e2e/ship-release-status.json、log ship-web.log、不加 --quiet):
                         教官筆電的教官站跨來源向它取船上的發行版狀態(02-instructor 的「教官筆電的教官站顯示船上筆電的版本…」以 ?shipWeb=http://localhost:<埠>
                         指過去;「既有安裝的教官站網址…」另開一個帶 --host-resolver-rules 的 Chromium,把 http://192.168.77.11:8080 對到它;
                         其他案例的頁面與核心都在 127.0.0.1 = 同一台電腦,不會連到它);
                         埠向作業系統取空埠(E2E_PORT_BASE 可固定:base..base+5),寫 build/e2e/env.json 與 process.env
  global-teardown.ts     寫停止檔讓 Host 寫完紀錄 footer 再結束;切換情境後落在 build/records/ 的本輪紀錄搬到 build/e2e/records/
  support/env.ts         埠、路徑與各頁網址(bridgeUrl/instructorUrl/radarUrl/ecdisUrl/reportUrl)
  support/ws.ts          測試端核心 WebSocket 客戶端(Node 22 內建 WebSocket):等狀態幀條件、等事件框、送 SimCommand
  support/fixtures.ts    test.extend:env、core;ensureScenario / ensureRunning(案例前置條件,不依賴執行順序);nonBlackRatio(2D 畫布)
  support/pages.ts       waitConnected(header .pill「已連線」)、PageErrors(pageerror / console.error)、Shadow DOM 定位說明
  support/vhf.ts         VHF 面板的案例共用(第三十一輪):VhfPeer(測試端直接連 VHF 轉送伺服器當另一站,送文字 / DSC)、vhfGeometry(面板各部分的外框、
                         提示與標題列徽章的位置、紀錄列看得到的訊息)、expectSameBoxes / expectJumpInsideLog / expectBadgeInTitle、waitFrames
  specs/01–08            案例(見 4.3)
```

與船上部署相同的伺服方式:靜態網頁用 `simosa-web`(不是 vite dev server),核心用 Release 建置的 `SimCore.Host`;不開 UDP 多播與 NMEA(容器/CI 不需要,也避免與其他測試互擾)。Playwright 的 CSS 定位器預設穿透 open shadow root,選擇器直接寫 Lit 元件內部的 class(例如 `brm-scenario-panel button.load`)。

### 4.2 執行

```bash
bash tools/run-e2e.sh                 # 建置網頁(vite)與 .NET(SimCore.Host、StaticWeb、Sensors.Radar.Host)→ 安裝 tests/e2e 套件 → 測試 → 摘要
bash tools/run-e2e.sh --skip-build    # 已建置過
bash tools/run-e2e.sh -- --grep 雷達  # 只跑符合的案例;其他 playwright test 參數照傳
pnpm --dir tests/e2e report           # 開 HTML 報告(build/e2e/report)
```

- Chromium:`E2E_CHROMIUM` 指定執行檔;否則用 Playwright 管理的 chromium(`PLAYWRIGHT_BROWSERS_PATH`:本機容器 `/opt/pw-browsers`,CI 以 `npx playwright install chromium --with-deps` 裝到 `.cache/pw-browsers`)。**不要**在船上/開發機隨意 `playwright install`(會連網際網路);Windows 以 `tools/setup-windows.ps1` 一次備妥。
- 啟動旗標:`--use-fake-device-for-media-stream`、`--use-fake-ui-for-media-stream`(VHF PTT 的假麥克風)、`permissions: ['microphone']`;錄影案例以 `page.addInitScript` 用 `canvas.captureStream` 取代 `getDisplayMedia`(headless 沒有畫面可分享)。
- 輸出:`build/e2e/`(`test-results/` 失敗截圖與 trace、`report/`、`results.json`、`records/` 核心紀錄、`media/` 錄影與旁檔、`logs/` simcore/radar/web);Playwright 的 TypeScript 轉譯快取以 `PWTEST_CACHE_DIR` 指到 `.cache/playwright-transform`(腳本與 CI 皆設定)。
- CI:`.github/workflows/ci.yml` 工作「端對端(Playwright + 真實核心)」(ubuntu;setup-dotnet 8、pnpm、Chromium;失敗時上傳 `build/e2e/test-results`、`report`、`logs` 為 artifact `e2e-failures`)。

### 4.3 案例

| 檔案 | 案例 | 關鍵斷言 |
|---|---|---|
| `01-bridge` | 操船台載入並在 5 s 內顯示 HDG/SOG | `brm-heading .hdg .value` 三位數、`brm-speed` SOG 數值、header「已連線」、無 pageerror/console.error |
| | 操船台 1920×1080(conning 條單列 10 至 13 格;第三十一輪) | 真實核心目前的狀態,加上把 conning 條顯示的狀態換成極端數值(`support/layout.ts` 的 `overrideConning` 以實例屬性蓋過元件的存取子;數值組在 `support/conning-values.ts`):10 / 11 / 12(兩種)/ 13 格各兩組數值、「尚未收到資料」,以及 13 格的「再多一位數與沒有空白的長字串」(UKC 1234.5、航線偏移六位數、目標船代號 13 個字元並超限、航點名稱 22 個字元);每一組以 `support/pages.ts` 的 `expectConningSingleRow` 判定 —— 版面判定通過、排成一列、內容不比方塊高、文字不互相重疊、各方塊的圖形與文字都有顯示(允許的例外只有船速方塊 125 px 以下省略標籤的中文部分)、字距加大 3 % 後 conning 條仍沒有水平裁切;平常的位數下主要數值的字級不低於修改前的九成;有浪時浪向玫瑰看得到、10 至 12 格時船速方塊的「對水 / 對地 / 航跡向」看得到、橫搖角超過警報門檻時是警報色的字且沒有底色。其餘版面案例(1093×614 至 1536×864)見 `docs/design/web-layout.md` 第 5 節 |
| | 操船台 1366×768、1536×864 與 1093×614(conning 條兩列 10 至 13 格;第三十一輪) | 核心載入 E20(有航線,11 格)。1366×768 與 1536×864:真實核心目前的狀態,加上 `overrideConning` 把 conning 條的狀態換成 `support/conning-values.ts` 的 `CONNING_TWO_ROW_*`(平常會出現的位數與狀態)—— 10 格、11 格(航線)、12 格(航線 + 浪)、13 格 × 兩組(各種狀態同時出現:感測器無效、凍結、擱淺、主機故障並 EFAS、艏側推不可用、最長的流場來源標示、99:59:59、西經;倒俥滿舵 70°、−150 並「啟動中 100%」、航向可疑):`support/pages.ts` 的 `expectConningTwoRows`(版面判定通過、排成兩列、內容不比方塊高、沒有被方塊邊界切掉的文字 —— `probeConning` 的 `clipped`、各方塊的圖形與文字都有顯示、文字不重疊、字距加大 3 % 後仍通過);主要數值的字級不低於修改前的九成;「L 偏左」一行、「速限」與「能見度」同一列。審查後補:速限的數值到「速限」的距離 ≤ 8 px、「能見度」到速限的數值 ≥ 18 px(原本數值靠右:離自己的標籤約 180 至 190 px、離「能見度」12 px);擱淺時 UKC 的大字在紅底裡上下置中(行框上緣離紅底上緣 ≥ 2 px、上下的留白相差 ≤ 4.5 px;10 格時多出來的高度 ≥ 8 px)。1093×614 的 13 格兩組數值:同樣的判定,整頁的部分只看 conning 條(`scope: 'conning'`)。修改前在「1366×768 10 格」就失敗(UKC 方塊的內容比方塊高 12 px) |
| | 操船台 1280×720 與 1366×768(失電後):VHF 往上捲看舊訊息時的新訊息提示(第三十一輪) | 核心 E09 失電後(紀錄列壓縮成約兩則高)。另一站是測試端直接連 VHF 轉送伺服器的 `VhfPeer`(`support/vhf.ts`;真實核心的轉送,大量訊息才送得快)。先有 12 則(在底部、沒有提示),把「先前 8」捲到紀錄列最上面;對方送 2 則文字 → 提示「2 則新訊息 ↓」、標題列沒有徽章;DSC URGENCY → 「3 則 · DSC URGENCY ↓」(`dsc-urgency`;含 DSC 時看得到的是短字,審查 R31H-REV-6)、徽章「DSC 緊急」;DSC DISTRESS → 「4 則 · DSC DISTRESS ↓」、徽章「DSC 遇險」,兩者的顏色是 `--ob-alarm` / `--ob-alarm-text`。版面(`support/vhf.ts`):使用者在看的兩則沒有被捲走;`expectSameBoxes` —— 面板 14 個部分的外框與沒有提示時逐項相同(0.01 px);`expectJumpInsideLog` —— 提示在紀錄列內、不蓋到捲軸、高 ≥ 22 px、左邊留 ≥ 90 px、面積 < 一半;`expectBadgeInTitle` —— 徽章在副標內、離連線藥丸 ≥ 6 px、標題列高度與副標的外框不變;`BRIDGE_LAYOUT` 的版面判定通過;頻道鈕 / PTT / 文字欄 / 送出 / DISTRESS → 取消 / URGENCY 真實點擊。再來 48 則(共 65 則):則數 52;往上捲著時畫面不移除舊的(審查 R31H-REV-3)—— 65 則都在、最舊的是「VHF 已連線」、兩則 DSC 都在面板裡,使用者在看的兩則仍在原位。點提示(1280×720)或按 Enter(1366×768)→ 看得到最新一則、提示與徽章消失、外框仍相同、版面判定通過、畫面仍是 65 則;之後再來一則直接看得到、不出現提示,畫面回到 60 則、仍在底部(≤ 1 px)。最後再往上捲、對方送一則(則數從 1 算起),滑鼠停在提示上滾動:捲的是紀錄列(`scrollTop` > 0、提示還在),滾到底提示消失、看得到最新一則。約 4 秒 |
| | 操船台 1280×720(觸控):在「N 則新訊息 ↓」上拖曳(第三十一輪審查後修正 R31H-REV-7) | `test.use({ hasTouch: true })`,核心 E13。`VhfPeer` 送 14 則、紀錄列捲在 60 px、再送一則 → 提示「1 則新訊息 ↓」。以 CDP `Input.dispatchTouchEvent`(touchStart → 8 次 touchMove → touchEnd)在提示上往上拖 40 px → `scrollTop` 85(15 px 的容差不捲;與直接拖紀錄列相同)、放開提示還在(不算點);往下拖 40 px → 60;一路往上拖到底 → 提示消失、看得到最新一則。再送一則、`page.touchscreen.tap` 提示 → 捲到最新一則、提示消失(拖到底之後的第一次輕點沒有被吞掉);PTT 仍是「PTT CH16」、沒有本站通話紀錄;沒有 console error。約 2 秒(1.7–1.8 秒) |
| | 操船台 1366×768(E08 真實核心):磁羅經與自動舵面板跟著核心(第三十二輪) | 重新載入 E08、等時間表 T+1 接上自動舵:面板「AUTO」「自動舵 開」、設定航向 029,舵輪「AUTO 自動舵」;航向方塊最後一列「設定 029」與「MAG NNN」= 核心狀態幀的 `sensors.magneticHeading`(三位數)、方塊外框不變;測試端以 WebSocket 注入 `gyroDrift`(−60°/min)後 HDG 與 MAG 的差變大;**按一次開關**送出的是 `enabled:false`、核心的 `state.autopilot.enabled` 變 false、面板「關」;切到應急操舵後按「開」→ 核心以 `emergencySteering` 拒絕(`commandRejected`),面板 1 s 內回到「關」、舵輪不是 AUTO(審查後修正 R32A-REV-1;修正前本地值先行約 2 s,舵輪鈕停用),再切回 FU;注入 `gyroFailure` 後航向方塊「無效」、大字劃掉、不畫航向帶,航向帶的位置是「MAG 磁羅經 NNN°」且與最後一列的 MAG 相同、面板「自動舵 不可用」(`expectHeading`:最後一列文字、兩項在方塊裡且不重疊、磁羅經讀數在航向帶的方框裡、字級比最後一列大 4 px 以上)、兩列版面判定通過;最後重新載入原情境。修改前的建置(鏡像資料夾)在「自動舵 開」就失敗。另外,單列 10 至 13 格(最寬的數值)、兩列(平常的狀態)與 1093×614 13 格各加一次電羅經無效(`expectHeadingGyroInvalid`:`overrideConning` 把 `sensors.headingValid` 設為 false,與有效時比對方塊外框 / 大字字級 / 航向帶方框,讀數在方框裡、字級比最後一列大 4 px 以上,再還原);`support/conning-values.ts` 含 `sensors` 的五組數值(`CONNING_WIDEST`、`CONNING_USUAL`、`CONNING_UNDERWAY`、`CONNING_TWO_ROW_STATUSES`、`CONNING_TWO_ROW_ASTERN`)加了 `magneticHeading` |
| | 教官站注入 gyroDrift:學員駕駛台不顯示故障名稱(第三十三輪) | 核心 E05;駕駛台 1366×768、完整教官站 1536×864。注入前記下整頁「故障」字樣的次數(磁羅經 title 的固定說明);教官站故障面板真實點擊 `button[data-fault="gyroDrift"]` → 核心 `faults` 含 gyroDrift、沒有 `alerts`;教官站頁首「故障:gyroDrift」、故障面板「現行 1」、按鈕 `active`。駕駛台(注入 1 s 後與重新整理後):頁首沒有「故障」;整頁文字(各 shadow root)與 title / aria-label / placeholder / document.title 沒有 gyroDrift、「電羅經漂移」、「故障:」,「故障」次數與注入前相同。約 9 秒 |
| | 只記錄、但有警報的故障:fireAlarmEngineRoom 與 cargoHeatingFailure 進警報面板(第三十三輪) | 核心 E05,駕駛台 1280×720,測試端直接送 `injectFault`。核心 `alerts` 有該 id(015 alarm / 016 warning、來源 fire / cargo、有聲響);面板列 `data-alert` 的文字「機艙火警」/「貨物加熱系統故障」、meta 有「火警」/「貨物」與 015 / 016、靜音鈕可按;標題不折行(高 < 1.5 行)且 `scrollWidth ≤ clientWidth + 1`、meta 不被切;轉移選單沒有「機控室」;頁首沒有「故障」與故障 id;`BRIDGE_LAYOUT` 判定通過。真實點擊「確認」→ 已確認;火警清除故障後警報消失,貨物加熱不清除、以已確認留著。各約 2–4 秒 |
| | 最壞的頁首(第三十三輪) | 合成狀態(`holdWorstHeader`:以實例屬性蓋過 `brm-app` 的狀態、資料可疑清單與核心位址):擱淺 + 碰撞 + 能見度 0.4 nm + 3 項資料可疑 + 12 筆警報未確認(「警報未確認 12」,兩位數)+ BNWAS 第 3 階段 + `ws://192.168.100.200:18765`。1280×720:頁首兩行、`BRIDGE_LAYOUT` 判定全部通過;1093×614:兩行、非關鍵判定通過;1536×864:≥ 1 行(DejaVu Sans 兩行、本機字型一行)、判定全部通過、位址看得到;行數記在 annotation。來源標籤另見「注入 fireAlarmEngineRoom / cargoHeatingFailure」案例:比 meta 的來源段(`.meta .seg`)恰好是「火警」/「貨物」、meta 沒有 fire / cargo |
| | 主機起動空氣(第三十八輪;E05 FSB1,駕駛台 1280×720、完整教官站 1366×768) | 重新載入 E05(起動空氣 19 次)。測試端連送 12 組 STOP / DSAH(每組由停俥起動扣 1 次)→ 核心剩 7 次、`alerts` 有 `startAirLow`;駕駛台警報面板列文字「起動空氣低壓」、meta 的來源段「主機」與 017、標題不被切、轉移選單有「機控室」;駕駛台沒有「起動空氣:剩」字樣;`BRIDGE_LAYOUT` 判定通過。再 7 組 + STOP → 剩 0,倍率 10 等主機 `stopped`(軸轉速低於 2 % 才不算同向續轉),回 1 倍、下 DSAH:車令照收(DSAH)、主機 `failed`、恰好一筆 `engineStartNoAir`(`startsRemaining 0`、`capacity 19`、`telegraph DSAH`),主機方塊 `.bottom .alarm` 有「故障」,判定通過。教官站 `brm-sensor-truth [data-start-air]`「起動空氣:剩 0 / 19 次」且標紅。倍率 10(核心上限)等補回 1 次:主機仍 `failed`、文字跟著變、沒有第二筆 `engineStartNoAir`;STOP + DSAH → 主機運轉、剩 0、主機方塊的「故障」消失。`finally` 重新載入原情境。約 26 秒。修改前的建置(鏡像)在「剩 7 次、startAirLow 成立」逾時失敗 |
| `02-instructor` | 情境清單 → 載入 E07 → 狀態幀情境 id 變更、載入鈕回復 | 清單 ≥ 20 個;核心狀態幀 `scenario.id = E07_steering_failure`;載入鈕回「載入 E07…」、清單「已載入」標籤、header 顯示情境 |
| | 無效內嵌情境 → 教官站顯示核心拒絕 | 以 WebSocket 送 `loadScenario args.scenario`(多邊形 2 點、hardFail 引用不存在區域)→ 事件框 `scenarioLoadRejected`(origin inline、issueCount ≥ 2)→ 面板 `.rejected` 列出問題;核心情境不變 |
| | 下舵令 20° → 操船台舵角指示變化 | 舵輪預設鈕「S 20°」→ 狀態幀 `rudderOrder = 20`;`brm-rudder` 舵令「S 20°」、舵角隨舵機速率到「S 20°」;案例結束回正舵 |
| | 凍結(教官站)→ 事件 frozen、tick 停止;恢復 → 事件 resumed、tick 前進 | 執行控制「凍結」→ 事件框 `frozen`(source instructor)、1.5 s 內 tick 不前進、事件流列出;恢復以 WebSocket 送 `resume`(見下列缺陷)→ 事件 `resumed`、`flags.frozen=false`、tick 前進 |
| | 已知缺陷(`test.fail`):凍結後教官站應顯示「已凍結」且「恢復」鈕可用 | 核心凍結時 `Step` 不 `Advance`/`Broadcast`,沒有任何 `flags.frozen=true` 的狀態幀送達 → header 不顯示「已凍結」、「恢復」鈕停用、藥丸轉「資料逾時」。核心修正後此案例會「意外通過」,屆時移除 `test.fail` |
| | E14 繫泊中碰墊的反覆接觸:事件串流合併成一列(第三十輪 ENG-C9) | 前置 `ensureScenario(E07)`(之後收到的 `fenderContact` 都是 E14 的);教官站真實點擊載入 E14、4 倍速跑到 S03 有 4 筆接觸後凍結;測試端 WebSocket(`CoreClient.collectEvents`)數到的每個碰墊事件數 n 與頁面逐一對照:n ≥ 3 時恰好兩列(第一次接觸 + 合併列,`data-merged-count = n − 1`),合併列在第一次接觸之上、時間欄是它建立的時刻(第一次反覆接觸);測試端在合併列建立之後、最後一次併入之前送一筆教官指令,它的事件排在合併列之上(合併列留在原地更新,不跳到最上面),凍結事件在最上面;合併列文字完整(不以 … 截斷、不溢出)、標題「N 筆(合併前 M)」的 M − N = 被合併掉的筆數、完整教官站版面判定通過、關掉「引擎」篩選時隱藏;「講評報告」新分頁的時間軸 S03 同樣兩列、次數相同 |
| | 重播檢視讀超過上限的核心紀錄(第三十一輪) | 測試當場合成(不進版控;跑完刪除):E13 夾具的狀態行循環複製成 25 Hz × 9,000 筆(約 27 MB),事件 / summary / footer 行放回原位。先載入 E14 夾具,再選合成的檔案:頁面內的 MutationObserver 至少看到 2 個遞增的「讀取 <檔名>… N%(共 26 MB)」且有小於 100% 者,各畫格(`requestAnimationFrame`)也至少看到一次小於 100% 的進度(讀取中有讓出主執行緒、畫面有更新),讀取中資訊列仍是 E14;載入後「狀態筆數超過 7,201:畫面每 2 筆取 1 筆(約每 0.08 秒一筆,⏮ ⏭ 逐筆同此間隔);摘要、事件、航跡仍以全部 9,000 筆計算」、資訊列「9000 筆狀態」;時間軸 `00:00 / 06:00`、拖到 180 s;⏭ / ⏮ 的說明「(約 0.08 秒)」、一次走一筆留下的狀態(conning 列顯示的 tick 與時刻逐步核對);**時間軸的方向鍵**(審查後修正:降採樣時走逐筆 —— 聚焦滑桿按 → 兩次、← 一次,每按一次 conning 列顯示的 tick 換一筆留下的狀態;PageDown 照舊由瀏覽器處理);點事件串流的列跳到事件的時刻、點時間軸上的事件標記;拖到底顯示最後一筆(一律保留);講評摘要 `samples = 9000`、滿舵次數 = 全部狀態中的次數(留下來的狀態裡只有另外保留的最後一筆是滿舵)、航跡點 ≥ 355;1366×768、1093×614、1920×1080 的重播檢視版面判定通過;播放 / 暫停;沒有 console error |
| | 完整教官站的「重播檢視」分頁讀同一種紀錄(第三十一輪) | 核心連線中;E01 夾具循環複製成 7,300 筆:降採樣的說明與「7300 筆狀態」、時間軸 `00:00 / 04:51`、拖到 120 s、版面判定通過;切回「即時」再切回「重播檢視」,紀錄與時刻還在。**超不超過上限看最終的歷史**(審查後修正):同樣的 7,300 筆之後加一行 `restore`(回 tick 2000)與 2,000 筆狀態(最終 3,001 筆 < 7,201)再載入 —— 資訊列「3001 筆狀態 · 1 筆輸入」、沒有降採樣的說明、時間軸 `00:00 / 02:00`、倒帶標記「丟棄 6299 筆狀態」、`stateStats` = 全部 3,001 筆 / stride 1、⏭ 的說明是「下一筆」且一次 0.04 秒(修正前:1,501 筆、每 2 筆取 1 筆、說明自相矛盾) |
| | 重播檢視開啟核心仍在寫入的紀錄(第三十一輪) | `?mode=replay`;E05 夾具去掉 summary / footer,測試每 20 ms 附加一行:(1) 把檔案**拖進重播檢視**(檔案 handle)連做 5 次,每次都一次載入、沒有錯誤訊息、讀到的狀態筆數比上一次多;每一次 `getFile()` 的當下工具列都沒有讀取說明(審查後修正:讀取說明要等讀到第一段才寫 —— 先改字再取檔案時,重繪落在取得與開啟之間,要重讀的比例是 4–6 倍;修正前的建置在這裡五次都是「讀取中…」而失敗);(2) 一般的檔案輸入選取後被改動(`selectThenModify`,不靠時機):工具列是中文說明、沒有「network error」,原本載入的紀錄與時間軸不動;重新選取一次就載入、錯誤清掉 |
| | 檔案拖到不接受檔案的地方(第三十一輪) | 完整教官站(核心連線中):把檔案拖到頁首與「即時」分頁的中央(`dropFiles`),另在 `window` 上記下防護處理之後的事件 —— `dragover` 都已取消預設動作、`dropEffect` 是 `none`、沒有未被取消的事件,網址不變、頁首還在、仍然連線;切到「重播檢視」分頁把同一個檔案拖進去 → 照常載入(`dropEffect` 是 `copy`、有 `drop`);操船台(`index.html`)同樣擋下。防護在 `src/Instruments.Web/src/lib/file-drop-guard.ts`(五個頁面的進入點都裝)。對沒有防護的建置(936c0bf)同樣的事件是「沒有取消、`dropEffect` 是 `copy`」。CDP 的拖放事件不會觸發瀏覽器「在分頁開啟檔案」的預設行為,頁面真的沒有被換掉要在實機以滑鼠確認 |
| | 重播檢視 1920×1080(conning 條單列 11 格)載入 E20 核心紀錄夾具(第三十一輪) | `record-E20_comprehensive_assessment_kaohsiung-core.jsonl`,時間軸 0 % / 50 % / 100 %:`expectConningSingleRow`(同上)、主機轉速 ≥ 50 px、轉速令在轉速的下一行且在方塊內。修改前在 CI 的字型下主機方塊被裁切 3 px |
| | 重播檢視 1920×1080(conning 條單列)載入航線偏移很大的紀錄(第三十一輪) | 由 E02 夾具當場合成(不進版控;跑完刪除):六筆狀態的航線偏移 0 / 386 / 1568(超過限值)/ 左 2345 / 左 999 / 12345 m;每一筆:顯示的數值與左右、`expectConningSingleRow`、偏移的字級 ≥ 25.2 px、數值 / 左右 / 限值 / 位置圓點 / 下方各列都在方塊的內容框裡 |
| | 重播檢視 1920×1080(conning 條單列 12 格)載入 E17b 核心紀錄夾具(第三十一輪審查後) | `record-E17b_typhoon_seakeeping-core.jsonl`(有浪、有能見度;情境庫唯一的 12 格),時間軸 0 % / 50 % / 100 %:`expectConningSingleRow`(12 格)、浪向玫瑰不是 `display: none`、寬高 ≥ 24 px、在方塊的內容框裡、Hs / Tp 的數值沒有疊在圖上;船速方塊寬於 125 px、「STW 對水 / SOG 對地 / COG 航跡向」的中文部分看得到、各列在內容框裡。第一版的修改讓這一格少了玫瑰圖與三個中文標籤,而只判定「不裁切」的案例看不出來 |
| | 完整教官站 1920×945 與 1920×800(瀏覽器沒有全螢幕,conning 條單列只有 170 / 150 px 高;第三十一輪審查後) | 真實核心 + `overrideConning`。1920×945:13 格(航行中平常的值)、12 格(船速兩位數)、13 格(平常的位數裡最寬的)都通過 `expectConningSingleRow`(含字距加大 3 %)。1920×800:13 格、航行中平常的值 —— 主機方塊的內容不比方塊高(≤ 4 px)、主機狀態「運轉中 62%」整行在方塊裡、轉速條由 26 px 縮短(≥ 10 px),其他方塊的內容最多高出 8 px;回到 1080 高時轉速條回到 26 px |
| | 重播檢視載入 E09 核心紀錄夾具、時間軸最後(航線偏移超過限值;第三十一輪審查後) | 1093×614、1366×768、1536×864、1900×1069(兩列)與 1920×1080(單列):conning 條的水平裁切清單是空的(原本兩列時列出 `brm-route div.bar.over scrollWidth 212 > clientWidth 209`)、位置圓點整個在條內並貼著條的一端;1366×768 的重播檢視版面判定通過 |
| | 完整教官站 1366×768 與 1536×864(conning 條兩列 11 與 13 格;另 1536×730 與 1900×700;第三十一輪) | 真實核心 + `overrideConning`。完整教官站給 conning 條的高度是三個頁面裡最矮的(1366×768 時每個方塊 112 px 高)。11 格與 13 格 × 同樣兩組數值:`expectConningTwoRows`;大字(航向、主機轉速、UKC)不低於修改前的九成;主機的車鐘位置與主機狀態的下緣在方塊的內容框裡、轉速條 ≥ 12 px。1536×730 與 1900×700(方塊 107 px 高、字級照視窗寬度;後者是兩列裡最寬而最矮的)10 格與 13 格:同樣的判定(只看 conning 條)、conning 條的高度是下限 220 px。審查後補兩種「方塊寬度剛好在排法門檻上緣」的視窗:1550×872 的 13 格(風方塊約 187 px:玫瑰圖在數值上方、風速兩位數時每一列仍是一行)與 1813×1020 的 10 格(艏側推方塊約 241 px:「令」在「實際」的下一行),都通過 `expectConningTwoRows`(整頁)。修改前在「1366×768 11 格」就失敗(航向 12、主機 8、UKC 20、航線 8 至 9 px) |
| | 教官站按「凍結」後(真實流程;1366×768 與 1536×864,conning 條兩列;第三十一輪) | 核心載入 E20;教官站(`page`)與另一個分頁的駕駛台(`context.newPage()`)都連線後,在教官站按執行控制的「凍結」(真實點擊)並等核心的 `frozen` 事件。兩種視窗 × 兩個頁面:時間方塊的模擬時間列是「HH:MM:SS 凍結」、「凍結」與時間在同一行且整段在方塊的內容框裡,`expectConningTwoRows`(11 格)。按「恢復」後「凍結」消失;`finally` 以 `ensureRunning` 恢復核心並關掉駕駛台分頁。修改前在「教官站 1366×768(凍結後)」失敗(航向 12、主機 8、UKC 5 px) |
| | 重播檢視載入 E06b 核心紀錄夾具(conning 條兩列 11 格;第三十一輪) | `record-E06b_tidal_stream-core.jsonl`(情境庫的夾具裡唯一同時有流場來源、潮高與航線的):標題是「流(潮流)」、UKC 方塊有「潮高」一列。1366×768、1536×864(`expectConningTwoRows`)與 1093×614(只看 conning 條)× 時間軸 0 % / 50 % / 100 %;UKC 方塊下方四列(水深、潮高、Squat、吃水)的下緣都在方塊的內容框裡。審查後補:1366×768 與 1536×864(UKC 方塊是兩欄)每一格的數值到自己的標籤 ≤ 8 px、同一行右邊那一格的標籤離左邊的數值 ≥ 14 px(原本數值靠欄的右緣:「18.0」離「水深」62 px、離「潮高」14 px)。修改前在「1366×768、時間軸 0 %」失敗(航向 12、主機 8、UKC 20 px:「吃水 F/A」整列在方塊之外) |
| | 重播檢視載入 E14 核心紀錄(逐筆的 fenderContact) | 夾具 `record-E14…-core.jsonl`:事件串流 S03 兩列、合併列 ×3(00:16–00:49;時間欄 00:16)、資訊列「n 筆事件(合併前 m)」;時間軸有一段合併列的橫條(寬 > 一半)、點左端跳到 00:16;重播檢視版面判定通過 |
| | 警報列看得到字(第三十一輪;講評摘要與目標船小表) | `?mode=replay` 讀 `record-E08-core.jsonl`(講評摘要有逾時的必要事件與未確認的警報,≥ 3 列)與 `record-E02…-core.jsonl`(跳到結尾,目標船小表有 3 艘 CPA 警報中),逐列讀 `getComputedStyle`:`tr.alarm` 沒有整列的底色、有字的每一格字色不等於列或格子的底色。共用樣式的徽章 `.alarm`(紅底)套到表格列時,列內紅色的數值是紅底紅字 —— 版面判定(裁切 / 重疊 / 遮蓋)查不出這種問題 |
| | 發行版本與降版提醒(第三十輪) | 真實的 `simosa-web`:`/_status/release.json` 只有 `format` / `generatedUtc` / `releaseDowngrade` / `releaseVersion` / `softwareVersion`(狀態檔裡的裝置、金鑰、環境、警告不送出)、`no-store`,`/_status/` 之下其他路徑 404;完整教官站頁首「軟體更新 <VERSION + 1>」(實際執行的那一版,title 寫發行版),`page.route` 回沒套用過更新包的內容時是「發行版 <VERSION>」;**把狀態檔暫時移走**:`/_status/release.json` 回 200 與各欄 `null`,完整與簡化模式頁首都不顯示、沒有 console error;以 `page.route` 回降版內容(夾具取自真實的 `simosa-pkg status`)→ 1366×768 與 1536×864 真實點擊載入 E13 後徽章「發行版 2026.11.1 · 降版提醒」、預設收合、`layoutFailures` 為空;真實點擊展開 → 重點 / 處理 / 完整訊息 / 來源,說明浮貼在頁首下方且整個在視窗內、整頁不捲動;「收合」與 Esc 收起後版面判定仍通過;簡化模式 1366×768 同樣有徽章,展開後點說明裡面不收合、點說明以外的版面收合;駕駛台頁沒有元件、也不請求 `/_status/` |
| | 教官筆電的教官站顯示船上筆電的版本(第三十一輪) | `global-setup` 多啟動一個 `simosa-web` 當作「船上筆電」(不同的埠與狀態檔 `build/e2e/ship-release-status.json`,log `ship-web.log`);頁面在 `http://127.0.0.1:<埠>`、`?shipWeb=http://localhost:<船上埠>` — 兩者在瀏覽器是不同來源,所以是真的跨來源請求、真的 CORS 標頭。真實的 `simosa-web`:Origin 是頁面來源時回 `Access-Control-Allow-Origin` 與 `Vary: Origin`,其他來源沒有;**同一台**(沒有 `shipWeb`、`ws` 在 127.0.0.1):只有同源的一次請求,「船上」的伺服器沒有收到請求;**版本相同**:頁首「船上 <VERSION + 1>」(title 寫本機相同與兩邊的來源)、一次同源 + 一次跨來源的 GET、**伺服器 log 沒有 `OPTIONS`**(只有一行 `GET …(跨來源 http://127.0.0.1:<埠>)`)、完整與簡化模式版面判定通過;**版本不同**(改寫船上的狀態檔;1366×768、1536×864):徽章「船上 <VERSION> · 版本不同」、展開的說明(船上 / 本機 / 哪一台較舊與處理)、收合與展開的版面;**船上降版**(真實 status 的降版輸出;完整與簡化模式 1366×768):徽章「船上 2026.11.1 · 船上降版」、展開的區塊順序是船上 → 本機 → 版本不同 → 來源、船上 status 的完整訊息預設收合(點標題列展開 / 收起)、較舊的船上筆電有降版提醒時「版本不同」的處理指向降版提醒、Esc 與點說明以外收合;**船上沒有發行版狀態**(刪掉船上的狀態檔 → 200、CORS 標頭、各欄 `null`):頁首與只有本機時相同、title 寫「船上筆電沒有發行版狀態」(不是未取得)、4.6 秒內對船上只有一次請求(不重試);以上都沒有 console error。`ship-web.log` 一律以 `expect.poll` 讀(`simosa-web` 先送回應、後寫 log;審查以 strace 把 log 的寫入延後 300 ms 重現過一次性讀取的失敗)。**取不到**三種(另開一頁收集主控台):連不上(沒有監聽的埠)、船上是第三十輪的版本(測試程序內的 HTTP 伺服器回 200、沒有 CORS 標頭)、更舊的版本(404)— 頁首與只有本機時相同(「軟體更新 <版次>」)、title 寫「船上筆電的版本:未取得」、版面判定通過,主控台只容許「對船上那個網址的請求失敗」(`net::ERR_CONNECTION_REFUSED`,或 `blocked by CORS policy` + `net::ERR_FAILED`;瀏覽器記的,網頁端消不掉),其他錯誤照樣不行 |
| | 既有安裝的教官站網址(沒有 `shipWeb` 參數;審查後修正) | 另開一個 Chromium(`--host-resolver-rules`:`192.168.77.11:<核心埠>` → 核心、`192.168.77.11:8080` → 「船上」`simosa-web`;`--no-proxy-server`),網址是 `start-instructor-laptop` 開的形式(`?ws=ws://192.168.77.11:<埠>`,沒有 `shipWeb`):請求送往 `http://192.168.77.11:8080/_status/release.json`、只有 GET(沒有 `OPTIONS`)、伺服器 log 的 Origin 是教官站頁面的來源、頁首「船上 <VERSION + 1>」(完整與簡化模式)、沒有 console error。**1093×614、船上降版**:展開的說明底邊在「凍結」鈕的上緣之上、`INSTRUCTOR_LAYOUT` 的執行控制(凍結 / 恢復 / 重設 / 結束練習)沒有被 `<brm-release-status>` 蓋住、「收合」在說明的可見範圍內;把船上的完整訊息也展開 → 內容在說明裡捲動(`scrollHeight > clientHeight`),同樣不蓋住、「收合」貼在底邊;說明展開著**真實點擊「凍結」**→ 核心送出 `frozen`、頁首「已凍結」、說明收合,再按「恢復」 |
| | 完整教官站 1366×768:VHF 往上捲看舊訊息時的新訊息提示,空白鍵(第三十一輪) | 核心 E13(`ensureScenario`)。教官站(`page`)與另一個分頁的操船台(真實的另一站)。教官先以滑鼠按一次 PTT(假麥克風授權,之後按下就立刻發話;留下一則本站通話紀錄),`VhfPeer` 送 12 則,捲到最上面。操船台送文字 → 提示「1 則新訊息 ↓」;操船台送 DSC URGENCY(二次確認)→ 「2 則新訊息,含 DSC URGENCY ↓」、徽章「DSC 緊急」;操船台按住 PTT → 教官站狀態燈「RX bridge CH16」(標題列最擠:右欄 320 px)時 `expectBadgeInTitle` 通過;放開 → 「3 則…」(對方的通話紀錄也算)。面板各部分相對於面板的外框與沒有提示時相同(1366×768 的 VHF 面板在右欄的捲動範圍裡,頁面座標會隨右欄捲動而變,所以比相對位置)、提示在紀錄列內、`INSTRUCTOR_LAYOUT` 的版面判定通過(判定前把右欄捲回最上面);文字欄 / 送出 / DSC / 守聽選單點得到。鍵盤:由音量滑桿按 Tab(最多兩次)焦點到提示;**按住空白鍵**三個畫格後 PTT 鈕沒有 `transmitting`、仍是「PTT CH16」;放開 → 提示與徽章消失、看得到最新一則(「bridge 發話 …」)、本站通話紀錄仍只有 1 則、焦點在紀錄列;再按空白鍵 → `transmitting`,放開後本站通話紀錄 2 則。**打字到一半用滑鼠點提示**(審查 R31H-REV-1):紀錄列捲回最上面,點文字欄打「Roger VTS,」→ `VhfPeer` 送一則 → 提示「1 則新訊息 ↓」→ 滑鼠點提示 → 焦點仍在文字欄 → 繼續打「 ETA one five zero zero」(含空白)→ 文字欄是完整的「Roger VTS, ETA one five zero zero」、本站通話紀錄仍是 2 則;按 Enter → `VhfPeer` 收到完整的文字,期間沒有收到 pttStart。約 6–9 秒(最後一次 7.6–7.7 秒) |
| | 航跡圖的走廊(E15,半寬引用 `navigation.xtd.pilotage_m` = 450 m;第三十五輪) | 核心 E15。1280×720 與 1366×768 各兩步:完整教官站(`?scenario=E15…` 預選;教官站航跡圖疊圖跟著這一頁選定 / 載入的情境)—— `brm-track-plot.plot` 的 `overlay.route` 各航點半寬 = [450, 450, 450, 450]、`trackPlotCorridor`(`support/pages.ts`:把視圖暫時移到整條航線,同步重畫「有走廊 / 半寬拿掉」比像素)> 200 px(量到 839 / 840)、頁首沒有「參數集不一致」、`INSTRUCTOR_LAYOUT` 判定無問題;重播檢視讀 E15 核心紀錄夾具當場合成的紀錄(`header.scenario.route.xtdLimit_m` 改回參數引用字串、拿掉 `header.parameterSet`,即教官站自己存的紀錄的樣子;寫到 `build/e2e/tmp/`,跑完刪除)—— 同樣 [450 ×4]、像素差 > 200(量到 1569 / 1728)、`REPLAY_LAYOUT` 判定無問題 |
| | 完整教官站再載入同一個情境(E07;第三十六輪 R1) | `page.routeWebSocket` 把頁面送出的 `loadScenario` 延後 300 ms 才轉給核心(`delayLoadScenario`;延後期間轉給頁面的原練習狀態幀計數 > 0,保證舊狀態一定先到)。跑幾秒、下舵令後在情境面板再按「載入」:核心新練習開始後匯出的 `sessionRecord()` 倒帶 0、操作紀錄沒有 `timeReset`、抽樣第一筆 t < 0.5 s、講評累計 ≥ 2.5 s 且不超過核心時間(從新練習算);載入鈕回復 |
| | 情境編輯器同 id 草稿被核心拒絕(第三十六輪 R1) | 編輯器套用 E05 範本載入一次,跑幾秒;再按載入時同樣延後 300 ms 並在路上把內嵌情境的船改成不存在的 `NOPE`(核心送 `scenarioLoadRejected`):被拒之後航跡點數、抽樣筆數、事件與操作紀錄筆數都不少於拒絕前,抽樣第一筆不變,倒帶 0,頁面顯示拒絕,核心仍是原練習並繼續推進 |
| | 剛載入就以同 id 載入被拒的草稿(第三十六輪 R1,審查後補) | 編輯器套用 E05 範本載入,測試端一看到新練習的第一筆狀態就凍結(tick 停在幾個 tick 內,與頁面落後無關;案例仍斷言 ≤ 50 的前提、不重試),頁面記下第一筆狀態之後才下舵令(凍結中舵令照樣改變、頁面記成操作),再按載入時延後 600 ms、在路上把船改成 `NOPE`:延後期間頁面先收到凍結中的原練習狀態(走「以第一筆同 id 狀態判定」的路徑),被拒之後操作紀錄種類、事件、抽樣第一筆與練習開始時刻都與拒絕前相同,倒帶 0、沒有「時間倒退」 |
| | E14 由另一條連線送重設(第三十六輪 R2) | 頁面先連上 E07;測試端另一條連線載入 E14、4 倍速跑到 t > 20 s,`CoreClient.collectEvents(null)` 收全部種類,送 `reset` 後凍結;教官站事件串流的列(種類 × 筆數)與核心重設後實際送出的新分支事件一致、沒有舊分支殘留;紀錄的倒帶比重設前多 1 筆(別的連線載入 E14 本身也是一次重設型的倒退) |
| | 簡化模式「結束練習」後別的連線重設(第三十六輪 R2) | 簡化模式跑一場後按「結束練習」,另一條連線先送 `steeringMode nfu`(駕駛台在結束後的操作;核心已結束仍發 `steeringModeChanged`,審查後補):事件串流的列、`sessionRecord()` 的事件與操作紀錄都不變;再送 `reset`:結束頁的文字、事件串流的列、`sessionRecord()` 的事件與狀態、交給講評報告的紀錄(新分頁的「事件 N 筆」)都維持結束當下;開始下一場才恢復接收 |
| | 重播檢視的講評引導(E20 核心紀錄夾具;第三十六輪 R3) | `?mode=replay` 1366×768 與 1920×1080、完整教官站的「重播檢視」分頁 1366×768:`details.guide` 預設收合、標題「講評引導(情境簡報)N 題 · 提示 M 條」一行不被切、在面板內;收合與展開(真實點擊)時 `REPLAY_LAYOUT` 判定都無問題,展開後引導問題 ≥ 3 條且可見;鍵盤 Enter / 空白鍵開合。沒有引導內容的紀錄不出現這一段由 vitest `replay-view-guide` 涵蓋;`?mode=replay` 1366×768 展開後再載入 E22a 夾具,新的一段預設收合、標題換成「4 題 · 提示 3 條」(審查後補) |
| | E02 直航船行動由自動舵改航向記到(第三十七輪 S2) | 教官站完整模式真實點擊載入 E02;開頭在操舵面板把自動舵設定航向改成 030(三艘目標的會遇首次行動都在這時記下 —— 第一個 ≥ 5° 的改向會先發 `encounterFirstAction`,而 X1 的首次行動也在 `standOnAction` 的 `any` 裡、先發者記為達成方式);倍率 10 跑到時間表 `crossingNoAction`(T+10 min,牆上約 60 s)後倒數列「計時中」、條件文字有「自動舵改航向」與「確認:口頭」;再改成 035(5°)→ 核心事件 `requiredEventMet standOnAction`、`by = autopilotHeading`、不逾時、dt < 60 s,倒數列「達成(autopilotHeading)」,這次改向沒有再發 X1 的 `encounterFirstAction`。修改前的核心(基準提交的鏡像,配新網頁):30 s 內等不到 standOnAction 的結果而失敗 |
| | 簡化模式執行中的起動空氣讀數(第三十八輪;E05,1093×614、1280×720、1366×768) | 真實點擊選 E05、載入、開始練習。下方「凍結 / 結束練習」右邊說明的第二行 `.actions .sum-note > [data-start-air]`「起動空氣:剩 19 / 19 次」、不標紅,整頁只有這一個讀數(頂列沒有);讀數在下方一列裡、在視窗內、不被蓋住(`elementFromPoint`)、一行、讀數與說明不被切、讀數的文字寬(`Range`)不超過說明第一行;下方一列的高度不超過按鈕(說明兩行沒有撐高)。等到模擬 2 s(頂列定下來)後,在**同一個 JS 工作內**量兩次 —— 讀數照常、讀數暫時 `display: none` —— 頂列高度相同、`SIMPLE_RUN_LAYOUT` 的判定項目相同(讀數不讓頂列變高、不多出任何一項;兩次之間不會有狀態幀更新畫面);另做絕對判定:三種視窗、兩種字型都要頂列 ≤ 39.5 px、判定 0 項(第三十九輪頂列固定一行後拿掉原本的例外 —— 第三十八輪時 DejaVu Sans 的 1093×614 只做比對:模擬約 1 s 後 ROT 出現「→ 0.1」頂列就折成兩行 84 px、VHF PTT 不捲動時被蓋住;審查 REV38-2 —— 第一版的斷言能過只是因為開始後 1 s 內量完)。12 組 STOP / DSAH → 剩 7 且 `startAirLow` 成立:「起動空氣:剩 7 / 19 次」標紅,同樣的位置檢查與「讀數顯示 / 隱藏」比對;頂列高度與剩 19 次時相同、判定 0 項,三種視窗都做(第三十八輪時只在 1280 / 1366 做,1093×614 有警報時頂列多「警報未確認 1」折成兩行)。頂列「警報未確認 N」的顏色(第三十九輪之三):低壓警報未確認時,在同一個 `evaluate` 裡讀教官站狀態(`shipState.alerts`)與徽章(`STRIP_TONE`),以 `expect.poll` 等到徽章文字的 N 等於狀態的未確認筆數,再比 class —— 預期值由警報清單算出最高未確認等級(與 `alertCounts` 相同:已確認與 caution 不算;warning / caution → `warning`,其他 → `alarm`;不寫死),三種視窗裡至少一次最高等級真的是 warning(只有低壓警報),否則判定空轉、案例失敗。頂列高度、判定項目、兩行文字寬與徽章的 class 記在 annotation。`finally` 重新載入。約 9 秒。修改前的建置(鏡像)找不到讀數而失敗。第一版放在頂列(1093×614 時折成兩行、PTT 要捲動)、第二版放在側欄 VHF 之下(1280×720 已在側欄的可見範圍外),見 `web-layout.md` 第 2.3 節 |
| | 簡化模式執行中的頂列、訊息橫幅與頁首(第三十九輪與之二;1093×614、1280×720、1366×768 × 剛開始 / 一個未確認警報 / 已凍結 + 警報 / E09 失電後) | 真實點擊選 E05、載入、開始練習,等模擬 ≥ 2 s;12 組 STOP / DSAH → `startAirLow`,再等模擬 2 s;按「凍結」;恢復後另以真實點擊載入 E09、`triggerTimeline blackout`(force)等到 ≥ 2 個故障與警報,再等模擬 2 s。每個狀態三種視窗,每次在頂列(高度、徽章、外框)**連續兩次量到相同**之後,在同一個 `evaluate` 裡量完:(1) 頂列 ≤ 39.5 px、數值區七項同一行且都在頂列內、頂列高度與同一視窗「剛開始」相同;頁首 `.alarms` 沒有頂列已有的六種狀態(已凍結、擱淺、故障:、階段、警報未確認、BNWAS 第 n 階段;第三十九輪之二 —— 四種狀態裡真的出現、因此真的檢查到的是已凍結、故障、階段、警報未確認;擱淺在後面的加字距掃描檢查,BNWAS 第 n 階段案例裡碰不到(要等休眠期 180 s 以上),由 vitest `instructor-app.test.ts`「簡化教官模式執行中的頁首不重複頂列的狀態」涵蓋六種)、頁首高度與「剛開始」相同;側欄與下方一列的外框在四種狀態(含有語音 / 訊息橫幅的 E09 失電後)都與「剛開始」**直接**相同,航跡圖在沒有橫幅的狀態之間相同;有橫幅時在同一個 `evaluate` 裡把橫幅拿掉(`display: none`、拿掉 `has-voice`)再量:側欄外框與有橫幅時相同、航跡圖回到與「剛開始」相同、判定 0 項(第三十九輪第一段比外框時扣掉頁首變高 dh,這一段拿掉);(2) `SIMPLE_RUN_LAYOUT` 0 項,沒有例外(第一段在 E09 失電後的 1093×614 容許「VHF PTT」一項 —— 橫幅那一列橫跨兩欄把側欄壓矮,這一段拿掉);(3) 沒有被裁的徽章(裁切框是徽章區 `.sblist` 的外框,上下左右都比;審查 REV39-2:第一版比的是頂列外框與數值區右緣,徽章左邊被 `.sblist` 切掉 ≤ 10 px 時抓不到 ——
「一個未確認警報」量完後有一次判定自我檢查:把徽章移到 `.sblist` 左緣外 5 px、仍在數值區右邊,判定必須是被裁;改回第一版的判定時這一步失敗),「警報未確認 N」直接顯示(E09 ≥ 2)、顏色跟最高的未確認等級,「階段」的顏色 emergency 是 `alarm`(收進「+N」時「+N」是 `alarm`;第三十九輪之三 —— 同一個 `evaluate` 讀教官站狀態的警報清單與階段算預期值,`stripToneMismatch`;四種狀態的最高未確認等級必須走到 warning(起動空氣低壓)與 alarm(E09 失電後)兩支。`60aa39f` 的鏡像上只換 spec 時這個案例與上一列的案例兩種字型都失敗在「一個未確認警報 / 剩 7 次 1093×614 頂列徽章的顏色」(「警報未確認 1」是 `alarm`);新程式只拿掉「階段」的規則(一律 `warning`)時失敗在「E09 失電後 1093×614 頂列徽章的顏色」),已凍結有徽章或在「+N」的 title、模擬時間 caution 只在凍結時,E09 的「故障 N」= 核心 `faults` 數且每個 id 都在故障徽章或「+N」的 title,階段 `emergency` 找得到。判定的順序先幾何、後徽章:修改前的建置(鏡像)兩種字型都在幾何失敗(本機字型「一個未確認警報 1093×614 頂列高度」84 px;DejaVu Sans「剛開始 1093×614 頂列高度」84 px)。E09 失電後擱淺的加字距掃描每一級也取頁首 `.alarms`,不得有那六種狀態(審查 REV39b-1:原本這一段沒有看頁首,頁首重複「擱淺」與「BNWAS」時案例照樣通過;改回只對擱淺與 BNWAS 拿掉 `inStrip` 的程式時失敗在「徽章字距 0 em … 頁首重複頂列的狀態」(擱淺))。最後(第三十九輪之二)在 E09 失電後擱淺中按兩次「結束練習」:結束頁沒有頂列,頁首 `.alarms` 有「擱淺」「警報未確認 N」、核心 `faults` 每個一項「故障:…」與階段(`inStrip` 不看階段、只看 `pageMode` 時失敗在「結束頁的頁首『擱淺』」;審查實測)。第三十九輪之二的新判定在 `bc99c40`(第一段)的鏡像上只換 spec、逐項拿掉前面的判定各跑一次,每一項都會失敗:「一個未確認警報 1093×614 頁首重複頂列的狀態」→「E09 失電後 1093×614 頁首高度」(65.6 → 67.6 px)→「E09 失電後 1093×614 側欄 / 下方一列的外框」→「橫幅拿掉時的側欄外框」→ 版面判定(VHF PTT)(本機字型;DejaVu Sans 第一步同樣失敗在頁首的狀態,拿掉前面全部判定時失敗在「已凍結 + 警報 1280×720 航跡圖的外框」—— 修改前頁首在這一格折行)。約 22 秒(第一段約 24 秒;這一段多了結束頁的檢查)。
最後(審查 REV39-1)在 1093×614 的 E09 失電後送 `setEnvironment waterDepth 2`(核心真的擱淺),只對徽章加字距 0、1、2、3、4、4.5 … 8 em(模擬很寬的字型;不凍結,讓狀態幀觸發重排),
每一級連續兩次量到相同後:「擱淺」「警報未確認 N」都在 `.sblist` 的上下範圍內(前兩小行)、右端與中央 `elementFromPoint` 點得到(比徽章區寬時左邊被裁是預期的),
「+N」畫出來時也看得到,核心的每個故障 id 與階段都在某個徽章的 title;掃描必須走到 `.sblist.overflow` 而且「+N」排不進、不畫的情形。
第一版的排法(「+N」固定插在第一個固定徽章之後)在這裡失敗:DejaVu Sans 4 em、本機字型 4.5 em 時「警報未確認 N」落在第三小行。`finally` 恢復凍結、重新載入 E05。約 25 秒。`--repeat-each 5`:本機字型與 DejaVu Sans 各 5 / 5(連同上一列的案例)。另有 vitest `tests/strip-badges.test.ts`(組成與順序、故障合併、「+N」與 title、放不下時的排法、`stripBadgeRows` 的 flex-wrap 排法;
顏色(第三十九輪之三):最高未確認等級 emergencyAlarm / alarm / warning / caution / null 各自的 tone 與 title、階段 emergency 與其他、「+N」收了哪一種階段時的顏色、收起來的項目同時有 warning 與 alarm 時是 alarm(warning 在前與 alarm 在前兩種先後、三種都有、經 `fitStripBadges` 收成「+4」;審查 REV39c-2:C2 之後 ALL 的階段也是 alarm,原本的「+4」分不出 alarm 與 warning 的先後,把排序改成 warning 最高的突變擋不住)、顏色不改變排法;
`instructor-app.test.ts`「簡化教官模式執行中頂列徽章的顏色…」以示範模式的真元件直接給狀態:只有 warning 等級 → `warning`、加 alarm 等級 → `alarm`、確認掉 alarm 那一筆 → 回到 `warning`、階段 emergency → `alarm`,完整教官站頁首的規則不變;
四種狀態組合 × 兩種字寬、徽章區寬 400 → 8 px 逐 px 掃描:固定的徽章與畫出來的「+N」都在前兩小行、「+N」只有在任何位置都排不進時才不畫、收起來的每一項都在某個 title;happy-dom 掛上執行階段)。量測與餘裕見 `web-layout.md` 第 2.3 節 |
| `02-instructor` | 簡化教官模式練習結束頁(第四十三輪;1280×720、1280×800、1366×768、1093×614、1600×900、1920×1080) | E01 簡化模式開始 → 跑過 3 s → 按兩次【結束練習】:各視窗的講評摘要內容沒有超出自己的 host(≤ 1 px)、與講評引導問題 / 同儕評估提示互不重疊,各段標題捲入後在面板內、捲到底最後一項看得到,【講評報告】【下載紀錄 JSON】試點得到。修改前的建置失敗(摘要 host 被壓到約 106 px、內容約 1,300 px 蓋住下面兩段;`web-layout.md` 第 2.3 節) |
| `03-vhf` | 文字訊息:同頻道互通、不同頻道不互通 | 教官站 CH16 → 操船台(?station=bridge)CH16 收到(RX、CH16);操船台轉 CH12 後雙向都收不到 |
| | PTT 按住 2 s | 假麥克風 → 面板 TX、對方指示燈「RX bridge CH16」;核心事件 `vhfCall{station: bridge, channel: 16, duration_s ≥ 1.5, endReason: pttEnd}`;教官站事件流與 VHF 面板有通話紀錄 |
| `04-recording` | 錄影開始 3 s 停止 | `--media-dir` 出現唯一新 `.webm`(> 1 KiB、無 `.part`)與旁檔 `.json`(file/station/sizeBytes/chunks/durationS ≥ 2/sha256/truncated=false);面板清單列出檔名 |
| `05-radar` | 雷達頁 PPI 畫布非全黑 | 連線 chip ok;`radar-ppi canvas` 非黑像素 > 1%;雷達服務未啟動時 `test.skip`。雷達服務以 `--localhost-only` 啟動時只接受 `Host: localhost`,頁面網址用 `ws://localhost:<埠>` |
| `06-ecdis` | ECDIS 頁載入、顯示情境航線與自船;只記錄故障的表現(第三十四輪,`ecdis-lite.md` 第 6.1 節) | 前置 `ensureScenario(E07)`;header chip「E07… · 航線」、HDG 三位數;航線監控面板航段/DTG/XTD;`ecdis-chart canvas` 非黑像素 > 5%。三個故障案例(E05,注入後一律在 `finally` 清除):警報氾濫 —— 60 s 內未確認假警報(`data-id` 以 `f:` 開頭)≥ 4 筆、「全部確認」後 15 s 內再出現未確認者、清除後全部變已解除且 6 s 內不再增加;畫面凍結 —— 核心時間前進 > 2.5 s 期間頁首時間與指示位置 3.5 s 不變、連線 chip「已連線」、沒有「資料逾時」或凍結字樣,清除後頁首時間恢復前進;自船 AIS 失效 —— AIS 目標表 0 列、頂列「AIS 無資料」、本地警報 `data-id="ais"`,清除後目標列回來。三案皆檢查頁面文字(含 shadow DOM、`title`、`aria-label`)沒有故障 id 與「故障」字樣。航跡偏差警報與走廊(第三十五輪,`ecdis-lite.md` 第 4 節):每次重新載入 F03_FSB1_channel(起點在航段 0 左側 150 m、走廊半寬引用 `navigation.xtd.channel_m` = 50 m),核心第一筆帶 `route.xtdLimit_m` 的狀態 = 50、偏差 < −50;本地警報 `data-id="xtd"` 文字符合「航跡偏差 N m(左)超過走廊 M m」且 M = 核心 `xtdLimit_m`;航線面板「/ 50 m」、沒有「走廊未知」;`store.routeStatus.xtdLimitSource = 'core'`;海圖在同一個 `evaluate` 裡重畫「有走廊 / 各航點半寬拿掉」兩次比像素(> 500 px 不同,量到 4247);時間表 t = 5 s 之後送自動舵 080°、4 倍速,核心偏差 < 25 m 時改回 051.6°,警報變「已解除,待確認」、頁面不再超限(`finally` 回 1 倍速;本案例 180 s 上限) |
| `07-report` | 報告頁開啟最近的核心紀錄 | 本輪最新且已寫 footer 的 `.jsonl`(`build/e2e/records` 或 `build/records`)→ 「已載入 … 狀態 n 筆」、無錯誤訊息、無 console 錯誤 |
| | 教官站「講評報告」→ 新分頁載入交接紀錄 | `report.html?from=instructor` 顯示「已載入 教官站紀錄」 |
| | 最近載入的紀錄存 Blob(第三十輪) | 開啟核心紀錄 → IndexedDB 的 `record:last` 是 Blob(大小 = 檔案大小)、沒有整份文字;重新整理後訊息與報告內容相同;舊版存的 `{ name, text }` 讀得進來並改存成 Blob |
| | 大檔讀取中主執行緒有讓出(第三十輪審查 A-rA-2) | 合成約 60 MB 的核心 JSON Lines → 頁面內每個畫格(`requestAnimationFrame`)記下狀態列的讀取進度:至少看到 2 個小於 100% 的百分比且遞增(修正前整個讀取是一個長任務,只畫得出 100%) |
| | 核心仍在寫入的紀錄(第三十輪審查 A-rA-1;第三十一輪改以拖放開啟) | 先開一份紀錄,再把每 20 ms 被附加一行的 `.jsonl` **拖進頁面**(`support/pages.ts` 的 `dropFiles`:CDP `Input.dispatchDragEvent`,頁面拿到檔案 handle —— 與「開啟檔案…」的 `showOpenFilePicker` 同一種來源;原生對話框沒有辦法由 Playwright 操作):一次就載入(瀏覽器在取得檔案的當下記下修改時間,開啟時不同就讀不到,頁面這時重新取得檔案再讀;`src/Instruments.Web/README.md`「紀錄讀取」);`record:last` 不可以仍是前一份 — 交易中止(常駐設定檔)→ 清掉並在狀態列寫「未能另存於瀏覽器」,重新整理後沒有紀錄;瀏覽器接受(端對端的無痕視窗:存的是原檔案的參照)→ 重新整理後還原這一份,或讀不到時顯示「無法還原先前載入的紀錄…」並清掉,再重新整理沒有錯誤。原本以 `setInputFiles`(一般的檔案輸入)開:那種 `File` 讀不到時重讀沒有用,這個案例重複 100 次有 7 次第一次失敗(訊息「TypeError: network error」);改後 100 次都一次通過 |
| | 一般的檔案輸入選的紀錄在選取後被改動(第三十一輪) | 不靠時機(`selectThenModify`:攔下 `change` → `setInputFiles` → 先把這個 `File` 讀一段,確定瀏覽器已經記下修改時間 → 附加一行 → 放行 `change`):狀態列是中文說明「無法載入「…」:檔案在選取後被改動或無法讀取(…請重新選取一次…)」,沒有「network error」「TypeError」;原本載入的紀錄與 `record:last` 不動;照說明重新選取一次就載入,筆數含附加的那一行(修改前這裡顯示英文的原始錯誤) |
| `08-scenario-editor` | 開啟範本、改 Hs、驗證通過、YAML 預覽含 waves | 套用範本 E05 → 勾浪、Hs 2.5 → 「結構檢查通過」、`pre.yaml` 含 `waves:`/`significantHeight_m: 2.5`;Hs −1 → 錯誤且載入鈕停用 |
| | 版面(每個範本一案:E17b / E13 / E20 / E08) | 套用範本、展開各區段(兩種互斥組合)後在 1100 / 1366 / 1536 / 1920 / 2560 寬(高 = 寬 × 9/16)量測:面板/欄不水平溢出、面板不重疊、控制項點得到、標籤不逐字換行、輸入框不被擠壓或裁切、頁面無水平捲軸;1100 一欄、1366 / 1536 兩欄、1920 / 2560 三欄、每欄 ≥ 560 px(`probeEditorLayout`;規則見 `scenario-engine.md` 第 6.1 節「版面」) |

| `09-simple-leader` | E04 帶領者要按的項目(第四十三輪) | 簡化模式 E04:「引水人登船(教官)」【觸發】→ 核心 `timelineTriggered`、狀態「已觸發 1 次 @…」、鈕停用;「下風舷確認(教官)」的鈕仍可按 |
| | E12 精簡錨面板 | 錨面板四鈕【拋錨】【鬆鏈】【剎車】【起錨】;「主機失效(教官:緊急下錨)」【觸發】→ 核心故障數增加;【拋錨】→ 核心的錨不再是收存 |
| | E14 精簡纜繩面板(凍結中操作) | 單條【解纜】只動那一條;【全部解纜】→「解纜 3 條」、四條「已解纜」;【全部帶纜】→「帶纜 4 條」、四條「已繫」、沒有被拒;核心四條都受力、繫船柱 P6 / P3 / P4 / P1 |
| | E13 離碼頭還遠時帶纜、繫纜完成結束練習 | 有拖船面板、沒有錨面板;【全部帶纜】→「帶纜 4 條」,等核心對四條都有結果(繫上或 `commandRejected`),至少一條被拒,面板逐條寫出「<纜名> 被拒:繫船柱超出纜長」、各列狀態與核心一致(走查:艏纜被拒、其他三條繫上);「繫纜完成(教官)」【觸發】→ 核心 `exerciseEnded`、頁首【練習已結束】→ 按兩次【結束練習】進講評 |
| | E01 沒有多出的區塊 | 執行中沒有帶領者項目、纜繩、錨面板 |
| | 區塊最多時的版面(E20 高雄、E13 × 1093×614、1280×720、1366×768) | `SIMPLE_RUN_LAYOUT` 判定沒有失敗;凍結 / 結束、PTT 試點得到;截圖 |

修改前的建置(第四十三輪,`build/tmp/r43a/base/`)跑 `09-simple-leader` 與 02 的結束頁案例:E04、E12、E14、E13 與結束頁失敗,E01 通過(預期,畫面沒變)。

容器不可行而略過的項目會以 `test.skip(條件, 原因)` 標示並在報告列為 skipped(目前只有雷達服務未啟動一種)。

### 4.4 常見失敗與處理

| 現象 | 原因 | 處理 |
|---|---|---|
| global-setup 丟「前置條件不足」 | 沒建置網頁或 .NET | `bash tools/run-e2e.sh`(不加 `--skip-build`) |
| `SimCore.Host 未在 45 s 內開啟埠` | 建置過期、情境載入失敗、埠被佔 | 看 `build/e2e/logs/simcore.log`;固定埠時改 `E2E_PORT_BASE` |
| 定位器找不到元素 | Lit 元件標籤名與檔名不同(`brm-heading`、`brm-speed`、`brm-rudder`、`brm-helm`、`brm-run-control`、`radar-ppi`、`ecdis-chart`) | 以 `grep customElement(` 查正確標籤;失敗的 `error-context.md`(頁面快照)可對照 |
| `click` 被 `<div class="panel">` 攔截 | 捲動清單裡的項目被其他區塊遮住 | `scrollIntoViewIfNeeded()` 後 `dispatchEvent('click')`(元件以 `@click` 處理) |
| PTT 案例沒有 `transmitting` | 缺假媒體旗標或麥克風權限 | 保留 config 的 `launchOptions.args` 與 `permissions`;自訂 Chromium 時確認支援 fake device |
| 錄影案例 `unsupported` | `getDisplayMedia` 取代腳本未在頁面腳本前注入 | 必須用 `page.addInitScript`(非 `evaluate`);`MediaRecorder` 需 Chromium 完整版(非 headless shell) |
| 雷達案例 skip | `Sensors.Radar.Host` dll 不存在或 30 s 內未開埠 | 建置 `src/Sensors.Radar.Host`;看 `build/e2e/logs/radar.log` |
| 報告頁案例找不到已寫 footer 的紀錄 | E07 載入案例失敗 → E05 紀錄仍在寫 | 案例退回 `--record` 的第一份紀錄;修好 02 後重跑 |
| 雷達頁「未連線」 | 雷達服務 `--localhost-only` 只接受 `Host: localhost`,頁面用了 127.0.0.1 | `support/env.ts` `radarWsUrl` 用 localhost;正式啟動腳本未加 `--localhost-only` 時兩者皆可 |
| 核心無狀態幀、後續案例全部逾時 | 前一案例把核心凍結後失敗未恢復(凍結中不廣播) | `core` fixture 與 `ensureRunning` 會先送 `resume`;凍結案例的 `finally` 一律恢復 |
| 教官站「載入」鈕點不到 | 1600×1000 視窗下左欄情境面板內容超出格列,鈕被時間表面板蓋住(頁面版面問題) | 案例以 `dispatchEvent('click')` 派發;版面修正後可改回真實點擊 |

**flaky 處理原則**:每案例已允許重試 1 次(`retries: 1`);重試後通過的案例在摘要列為「不穩」,**視為缺陷**而非通過 — 先看 `build/e2e/test-results/<案例>/trace.zip`(`pnpm --dir tests/e2e exec playwright show-trace <trace.zip>`)找時序問題,改用「等條件」(`expect(...).toHaveText`、`core.waitState`)取代固定 `waitForTimeout`;只有外部節奏(舵機速率、PTT 持續時間、錄影 3 s)才允許固定等待。案例之間不得依賴執行順序:需要特定情境時用 `ensureScenario`,凍結過要 `ensureRunning`。CI 若因資源不足逾時,先把 `timeout` 放寬到 90 s 並記錄,不要關掉斷言。

### 4.5 狀態色的對比(第四十一輪,2026-12-06)

規則與量測結果見 `docs/design/web-layout.md` 第 7 節。三層:

1. **vitest `src/Instruments.Web/tests/theme-contrast.test.ts`**(`pnpm test` 的一部分,56 項;審查後修正多 7 項):
   - 解析 `theme.css` 三種主題的變數,計算 WCAG 2.x 對比:各狀態的墨色(`--ob-<狀態>-ink`)在六種一般底色與「上面有墨色字的狀態色淡底」上 ≥ 4.5:1、
     底上字色(`-text`)對原色 ≥ 4.5:1、墨色與原色色相差 ≤ 15°、警告 / 注意 / 警報墨色與 `--ob-text` 分得出來、
     黃昏 / 夜原色已過門檻時墨色等於原色(只有等於原色會分不出來時才准差一階)、夜間墨色不比需要的亮、警報與正常的原色對一般底色 ≥ 3:1;原色釘住不准改。
     審查後修正:警報墨色與警告墨色在第二型 / 第一型色覺模擬(Machado 2009,嚴重度 1.0)下 ΔE76 ≥ 23(三種主題);
     「上面只有一般字色」的淡底,每一種淡底列出上面實際有的字色(含不透明度),三種主題都要 ≥ 4.5:1;BNWAS 兩個元件淡底上的次要字色要有改成 `--ob-text` 的覆寫。
   - 掃 `src/` 原始碼:不准 `color: var(--ob-<狀態>)`(原色當字);警告 / 注意的原色當框線 / 外框 / stroke 時同一條規則要用同色當底;
     寫死的顏色只准測試裡列出的幾處(逐字比對,各附原因;陰影不算);新的狀態色淡底(`color-mix(…, ≤ 30%, …)`)必須在測試裡分類成「上面有墨色字」或「沒有」(附原因)。
     審查後修正:原色當字的檢查也抓包在 `color-mix()` 等函式裡的原色;原色當底色的規則,同一條規則寫出來的字色必須是同一種狀態的 `-text`,
     選擇器在那條規則之下的子元素(例如注入中的故障鈕裡的「警告」小標)不准用墨色;class 帶 `frozen`、又以 `?disabled` 停用的鈕,
     元件的樣式(或它引用的 `instructorStyles`)要有 `.frozen:disabled { opacity: 1 }`(目前是操船台教官鈕與完整教官站執行控制兩處)。
2. **端對端斷言**(`tests/e2e/support/contrast.ts` 的 `expectDayContrast`;不另加案例,接在既有案例的版面檢查後面):
   01-bridge「最壞的頁首(12 筆未確認警報)」與「主機起動空氣(第三十八輪,E05…)」量中央警報面板與頁首(警報、警告)、
   02-instructor「簡化教官模式執行中的頂列」量頂列(一個未確認的警告徽章)、07-report「報告頁開啟最近的核心紀錄」量「評估表」分頁(草稿徽章、正常 / 警告)。
   審查後修正(停用的半透明、填色裡的墨色只有在畫面上量得到):01-bridge「最壞的頁首」在 1280×720 另把操船台教官鈕固定成已凍結,量 `brm-instructor`(注意);
   01-bridge「教官站注入電羅經漂移」最後在教官站再注入測深儀失效(有 BAM 警告),量故障面板(注入中的鈕裡的情境代號與「警告」小標、其他鈕的警報 / 警告小標);
   02-instructor「凍結後教官站顯示「已凍結」且「恢復」鈕可用」量凍結後的 `brm-run-control`(停用的「凍結」鈕)。共 7 處、6 個案例。
   換成日間主題、等兩個畫面更新、量完換回原主題;要求看得到指定的狀態色且 0 項不到門檻,耗時寫進案例的註記「日間狀態色對比」(實測每次 < 2 s)。
   只量日間:黃昏 / 夜的配色由第 1 層計算把關。
3. **量測工具**(`tests/e2e/tools/`,不在套件裡跑;`tools/contrast.config.ts`):`contrast-audit.spec.ts` 走 32 個代表狀態 × 三種主題,
   輸出 `audit.jsonl`;`contrast-report.mjs` 摘要(各主題最低對比、不到門檻的種類、範圍外的低對比文字、沒有量到的狀態色規則)、
   `colors` 比對修改前後的色彩、`boxes` 比對修改前後的外框。用法見 `web-layout.md` 第 7 節;輸出放 `build/tmp/` 之下。

量測的判定:文字 4.5:1、標記(框線、SVG 圖形、沒有字的色塊)3:1;以計算後的顏色(半透明往上合成到實際的底)判定,不含夜間整頁調暗(`filter: brightness(0.85)`;
調暗後的值另記為 `shown`,摘要裡以「顯示 x:1」標出)。量測時取消動畫(含 shadow DOM 內的閃爍),量完再播放。canvas 不量。

## 5. 新增案例的規則

1. 一個案例只驗證一條使用者路徑,斷言落在「核心真的收到/回了什麼」(狀態幀、事件框、檔案)而不只是 UI 文字。
2. 新頁面或新面板先在 vitest 寫元件測試,端對端只加載入與關鍵互動。
3. 不改核心狀態雜湊:端對端只透過既有指令與頁面操作,不加後門。
4. 需要新的 Host 旗標或埠時同步改 `global-setup.ts`、`tools/run-e2e.sh`、本文與 `README.md`「測試」一節。

## 6. 長時間穩定性(soak)

規劃書第 14 章「效能」列:核心 50 Hz 無掉拍、網路延遲 < 50 ms、連續 2 小時(1 次於實機);追溯表第 2 節效能列。`tools/soak-test.sh`(Windows:`tools\soak-test.ps1`,參數相同)把整套服務和合成負載跑一段時間,每 10 s 取樣,結束後產生報告並判定;容器只能證明**軟體面**(50 Hz、延遲量級、記憶體不洩漏),幀率與內顯機 CPU 仍需實機。

### 6.1 組成

```
tools/soak-test.sh         建置(--skip-build 略過)→ 把 build/bin 的三個輸出複製到 build/soak/<run>/bin/(執行中有人 dotnet build 不會覆寫執行中的 dll)
                           → SimCore.Host(--scenario 預設 E05;--record build/soak/<run>/records/;VHF 與錄影端開啟;--no-udp --no-nmea;--stop-file)
                           → Sensors.Radar.Host(x+s)→ simosa-web(build/web/instruments)→ clients.mjs ×N + student.mjs
                           (核心與雷達以 DOTNET_GCgen0size 啟動:--gen0-budget-mb,預設 6;6.2、6.6 節)
                           → 每 --sample-s 取樣 /proc(CPU%、RSS、執行緒)與主控程序 stdout 的 steps/s、掉拍 → stats/host.jsonl
                           → 時間到 stop-all.sh(停止檔 → footer)→ report.mjs → 結束碼
tests/soak/clients.mjs     一個 Node 程序內 N 個客戶端:各一條狀態連線(25 Hz 狀態幀 + 事件框)+ 一條雷達 X 頻連線(SRAD 二進位幀)+ 每 30 s GET index.html;
                           每秒寫幀數、tick 區間、延遲 p50/p95/max、雷達幀數/位元組、斷線/錯誤;結束寫整場延遲直方圖(1 ms 格)
tests/soak/student.mjs     每 10 s 輪流舵令(±10° 以內)/車令(SAH/DSAH/STOP;每 240 s 只有一次停俥再起動,慢於起動空氣的補氣(約 189.5 s 補 1 次),依補氣規則推算 2 小時內剩餘維持 18–19 次(沒有實跑),第三十八輪)、每 60 s 輪流注入/清除感測器故障(gyroDrift、radarDegraded、gpsOffset…)、每 5 min snapshot;
                           每個指令以後續狀態幀確認(rudderOrder / telegraph / faults[])在 3 s 內生效,計 commandRejected
tests/soak/report.mjs      讀 meta.json 與 stats/*.jsonl(選配 dotnet-counters 的 counters.csv)→ build/soak/report-<run>.md 與 .json;可匯入(summarise / renderMarkdown)
tests/soak/lib.mjs         參數解析、JSON Lines、毫秒直方圖、延遲估計器
tests/soak/report.test.mjs 判定準則與工具的單元測試:node --test tests/soak/report.test.mjs(24 案例;合成執行目錄在 build/test-tmp/soak/)
tests/soak/fixtures/       真實執行的摘錄(只留 RSS 準則需要的欄位,各數 KB):實驗 B、e01 截到 12 分鐘、e08、r30 修正後 10 / 25 分鐘、修正前 10 分鐘(6.6 節);
                           extract.mjs 從 build/soak/<run>/ 擷取(刷新分組與 report.mjs 相同)
```

只用 Node 22 內建模組(WebSocket、fetch、node:test),無套件相依;不加任何核心後門、不改狀態雜湊(學員指令皆為 `command.schema.json` 既有指令)。

### 6.2 量測方法

- **延遲**:核心以牆鐘推進(`RealtimeRunner`),第 k 幀的理想到達時刻 = 原點 + `state.t`;原點取連線初期(前 50 幀)「到達時刻 − t」的最小值(最快送達的那一幀),之後每幀延遲 = 到達 − t − 原點(≥ 0)。量到的是核心序列化 + WebSocket 傳送 + 客戶端事件迴圈的總延遲,核心落後牆鐘(掉拍)也會反映為延遲上升;凍結幀不計、時間倍率須為 1。因為核心每 20 ms 週期才推進一步,延遲的底值約 0–20 ms 均勻分布(p50 ≈ 10–20 ms 屬正常)。。**注意**:因此量到的是相對於最快一幀的額外延遲(抖動與落後),固定的鏈路延遲與 RealtimeRunner 的固定相位不計;絕對往返以學員腳本的指令生效時間(送出 → 狀態幀反映,容器 p50 26 ms、max 82 ms)補充,2 小時實機請同時看這兩項
- **tick 率**:客戶端首末狀態幀的 tick 差 / 到達時間差(與主控程序每秒輸出的 `steps/s` 互相印證);**掉拍**取自主控程序輸出的累計值(`RealtimeRunner.DroppedSteps`)。
- **CPU%**:`/proc/<pid>/stat` 的 utime+stime 差 / 牆鐘差(Windows:`TotalProcessorTime`),多執行緒可 > 100;**RSS**:`VmRSS`(Windows:`WorkingSet64`)。
- **GC**:`dotnet-counters`(PATH 或 `.cache/dotnet-tools`;開發機與容器以 `dotnet tool install dotnet-counters --tool-path .cache/dotnet-tools` 安裝,船上筆電離線不裝)存在時收**核心**的 System.Runtime 計數器到 `stats/counters.csv`(未安裝 → 略過並在報告註記)。dotnet-counters 10.x 的計數器名稱帶單位與區間(`Gen 0 GC Count (Count / 10 sec)`、`Gen 2 Size (B)`),報告以名稱前綴比對(第三十輪以前以完整名稱比對,gen0/gen1/gen2 次數一直是 null);一次刷新的分組:時間戳的「時:分:秒」(含上午/下午、AM/PM;日期格式隨地區設定而異,不用)都解析得了時依時間排序、與該組第一列相差 ≥ `--sample-s` / 2(或同一名稱再出現)即下一次刷新,第一次刷新的時刻取 `--sample-s`、之後依時間戳的實際間隔;解析不了時退回「同一名稱再出現」分組、第 i 次 = (i + 1) × `--sample-s`。第三十輪審查(S-F3)看到 dotnet-counters 偶爾把第一次刷新拆成兩段(先寫 3 列,接著第二次刷新整批,再寫第一次刷新的其餘各列;`r30-fix-default`),只靠名稱分組時之後每次刷新都晚一個間隔;依時間戳分組後與取樣的 `elapsed_s` 通常差 1 s 以內(soak 腳本在客戶端啟動前一刻開始收)。大小一律換算成 MiB(counters 的「(MB)」是 10^6 B,RSS 是 MiB)。報告列出 gen0 預算、GC 次數(gen0 計數含所有代)與第一次 GC 的時刻、GC 暫停、GC 已提交量、受控堆積(上次 GC 後 gen1+gen2+LOH+POH)、上次 GC 後各代大小、配置總量、例外次數。
- **gen0 預算**:`--gen0-budget-mb <MB>`(PowerShell `-Gen0BudgetMb`;預設 6;0 = 不設、用執行階段預設)以 `DOTNET_GCgen0size`(十六進位位元組,6 → `0x600000`)只傳給核心與雷達,模擬船上內顯筆電的小 L3 快取。理由:.NET 8 工作站 GC 的 gen0 預算約 L3 / 2,雲端大快取機器可達 136–264 MB,10 分鐘內只 GC 一兩次,第一次 GC 前 RSS 依配置速率上升,RSS 判定分辨不出洩漏(6.6 節)。`meta.json` 的 `gc` 欄位記下設定(`gen0BudgetMb`、實際設的環境變數、從外部繼承的 `DOTNET_GC*` / `COMPlus_GC*`),報告開頭與「GC 與 gen0 預算」節列出設定與 counters 量到的實際預算;`meta.json` 另記 `dotnetRuntimes`(機器上的 .NET 執行階段版本;主控程序 `RollForward=Major`,只有較新的執行階段時會用它)。
- **版本**(第三十輪審查 S-F4):`meta.json` 的 `gitRev` 是 HEAD 的提交、`gitDirty` 是工作樹有沒有未提交的修改(含未追蹤檔;`true` 時 `gitRev` 對不到實際執行的程式)、`hostDllSha256` 是實際執行的 `bin/simcore/SimosaBRM.SimCore.Host.dll`(建置輸出複本)的 SHA-256;報告開頭列出三者。有 git 時以 git 取(`git worktree` 的 `.git` 是檔案也可);沒有 git(船上筆電)時讀 `.git`(鬆散 ref、`packed-refs`、worktree 的 `commondir`),`gitDirty` 為 `null`(`launch_git_info` / `Get-LaunchGitInfo`,測試 `tools/launch/tests/` 的 `test_git_info` 與 PowerShell 版)。第三十輪以前的腳本只讀 `.git/HEAD`:`r30-fix-default` 的 `gitRev` 是 `0a47ca1`(修正前的提交),實際執行的是工作樹裡已修正、尚未提交的程式;審查在 `git worktree` 跑的 `r30-v-prefix`、`r30-v-prefix-g0`(`.git` 是檔案)`gitRev` 是 `null`。

### 6.3 判定(結束碼 1 = 不合格;門檻可用參數調整)

| 準則 | 門檻 | 來源 |
|---|---|---|
| 核心 50 Hz 無掉拍 | 掉拍 0;客戶端量到的 tick 率平均 50 ± 0.5(`--core-hz-tol`)、各客戶端 50 ± 1.0 | 第 14 章效能「核心 50 Hz 無掉拍」 |
| 延遲 | 全部客戶端合併的 p95 < 50 ms(`--max-latency-ms`;max 另列) | 「網路延遲 <50 ms」 |
| RSS 不持續成長 | **有 `counters.csv`**,逐項判定:(1) 擬合時段內 GC ≥ 3 次(不足或整段沒有 GC = 整個準則**無法判定**);(2) 第一次 GC 起受控堆積(上次 GC 後 gen1+gen2+LOH+POH)與 (3) 暖機後 GC 已提交量的全段最小平方斜率 ≤ 1 MB/min(`--max-rss-slope-mb-per-min`;擬合時段至少 300 s,`--min-slope-span-s`);(4) **穩定段**「RSS − GC 已提交量」與 (5) 穩定段 RSS 的斜率 ≤ 1 MB/min(穩定段 = max(暖機, 720 s) 起、至少 600 s,`--steady-from-s` / `--min-steady-s`);(6) 暖機後 RSS 增量 ≤ 64 MB(`--max-rss-growth-mb`)。任一項不通過 = **不通過**;沒有不通過、但有資料不足的項目 = **無法判定**(不合格並註明原因);全部通過 = 通過。最短可判定的執行約 22 分鐘(720 + 600 s),soak 腳本預設 `--minutes 25`。**沒有 `counters.csv`**(或缺必要的計數器):暖機後 RSS 斜率 ≤ 1 MB/min 且增量 ≤ 64 MB,報告註明「無法分辨 gen0 預算填充」。暖機 `--warmup-s` 120(短於 10 分鐘的執行取總時長 × 20%;有 counters 時至少延到第一次 GC 之後一個取樣間隔) | 「連續 2 小時」的軟體面近似;規則與理由見 6.6 節 |
| 無斷線與錯誤 | 客戶端斷線 0、JSON/幀格式錯誤 0、網頁 GET 失敗 0 | — |
| 學員指令皆生效 | 未確認 0、`commandRejected` 0、斷線 0 | — |
| 主控程序 | 存活到結束、結束碼 0、紀錄 footer 已寫(`紀錄已關閉`) | 優雅停止(第十六輪) |

RSS 擬合排除**收尾樣本**:`elapsed_s` 超過設定時長(`meta.minutes × 60`)或合成客戶端已結束(`clients.alive = false`)的取樣不入斜率/增量計算(客戶端時間到斷線時核心釋放連線與訂閱常有一筆 +數 MB 的尖峰,不代表持續成長;報告列「排除收尾 N 筆」,起訖/最大值等原始統計與 `hostSamples` 仍含全部樣本);`tools/soak-test.sh` / `.ps1` 在客戶端與學員都已結束後取到的那一筆也不再寫入 `stats/host.jsonl`。

### 6.4 執行

```bash
bash tools/soak-test.sh --clients 3 --skip-build                     # 容器/開發機(預設 25 分鐘,≈ 26 分鐘;需獨佔 CPU,不要與整套測試併行;短於約 22 分鐘時 RSS 準則無法判定,6.3、6.7 節)
bash tools/soak-test.sh --minutes 120 --clients 3 --note "船上筆電"  # 實機 2 小時(第 14 章)
bash tools/soak-test.sh --minutes 120 --clients 3 --gen0-budget-mb 0 --note "船上筆電,執行階段預設的 gen0 預算"   # 實機另跑一次(6.7 節)
node --test tests/soak/report.test.mjs                               # 報告/判定單元測試
node tests/soak/report.mjs --dir build/soak/<run> --md x.md --json x.json --max-latency-ms 80   # 以不同門檻重新判定既有執行(另有 --steady-from-s、--min-steady-s、--min-slope-span-s)
```

輸出:`build/soak/<run>/`(`bin/` 建置輸出複本、`logs/`(simcore/radar/web/clients/student)、`stats/`(host/clients/student.jsonl)、`records/`、`media/`、`meta.json`)與 `build/soak/report-<run>.{md,json}`。Ctrl+C 會提前收尾並仍產生報告(標示中止、結束碼 1)。Windows 版 `soak-test.ps1 -WhatIf` 只檢查參數與工具鏈(`tools/run-ps-tests.sh` 的 `soak` 步驟);實跑在 Windows 以同參數執行。

### 6.5 容器結果(2026-11-05,第二十四輪;`--minutes 10 --clients 3`,4 vCPU Linux 容器)

`bash tools/soak-test.sh --minutes 10 --clients 3 --skip-build`(執行 `20261105-052453`,報告 `build/soak/report-20261105-052453.md`;不進版控):**不合格**(不通過:RSS 不持續成長)。

| 項目 | 結果 |
|---|---|
| 核心步率 / 掉拍 | tick 率 50.001/s(各客戶端 50.001–50.001);主控程序 steps/s 平均 50.03(每秒值 48–52);掉拍 0 |
| 狀態幀延遲(3 客戶端合併,n = 44831) | p50 3 / p95 8 / p99 9 / max 75.3 ms |
| 狀態幀率 | 每秒 p50 25(核心廣播 25 Hz);雷達 X 頻每客戶端 44.2 幀/s、411.4 KB/s;網頁 GET 57 成功 / 0 失敗 |
| 主控程序 CPU % | 平均 12、最大 29(4 vCPU 容器;雷達服務平均 8.9、最大 23.6) |
| 主控程序 RSS | 起 98.8 → 訖 138.2 MB(最大 138.2);暖機 120 s 後增量 19.4 MB、斜率 1.813 MB/min;雷達服務 96.2 → 108 MB |
| 斷線 / 錯誤 | 客戶端斷線 0、錯誤 0;學員動作 69(確認 68、未確認 0、snapshot 1、commandRejected 0),生效時間 p50 26.1 ms、最大 82.1 ms |
| 主控程序 | 存活到結束、結束碼 0、紀錄 footer 已寫;GC 計數器略過(容器無 dotnet-counters) |

RSS 準則不通過的判讀:主控程序 RSS 自 98.8 MB 起呈階梯式上升(111 s、161 s、303 s、424 s 各 +3–5 MB,最後一筆於客戶端收尾時 +4.6 MB),暖機後斜率 1.8 MB/min、後半段 1.8 MB/min、最後 3 分鐘 0.4 MB/min;型態與 .NET GC 堆積擴張一致而非線性洩漏,但 10 分鐘不足以判定是否平穩,**是否洩漏以實機 2 小時(`--minutes 120`)為準**;若 2 小時後半段斜率仍 > 1 MB/min,優先檢查核心內隨模擬時間成長的容器(事件清單、評估追蹤器的歷史、紀錄器緩衝)。其餘五項(50 Hz 無掉拍、延遲 p95 8 ms、無斷線、學員指令全部生效、優雅停止)在容器通過。

> 後記(2026-11-22,第三十輪):第三十輪查明核心有 WebSocket 傳送迴圈的等待者洩漏(6.6 節,已修正),但**本次的數字與該洩漏不符,不能歸因於它**:該洩漏約每條狀態連線 1.3 MB/min,本次 5 條狀態連線(合成客戶端 3、學員 1、雷達服務 1)應約 6–7 MB/min,且若那台的 gen0 預算也約 L3 / 2(雲端大快取機器),第一次 GC 前 RSS 會先上升上百 MB;本次實際只有 98.8 → 138.2 MB(暖機後 8 分鐘 +19.4 MB)、階梯式。**本次的成長在第三十輪未重現,原因未查**。推測(未證實):那次的容器可能是 .NET 9 以上的執行階段(主控程序 `RollForward=Major`,機器上沒有 .NET 8 時會用較新的版本,GC 與通道實作不同);當時 `meta.json` 沒有記錄執行階段版本,現在的 soak 腳本會記 `dotnetRuntimes`。

### 6.6 RSS 成長的根因與判定規則(2026-11-22,第三十輪;`--clients 2 --no-web`,4 vCPU / 16 GB / L3 260 MiB 容器,.NET 8.0.33)

第二十五、二十六輪記下的「核心 97 → 約 360 MB、雷達 89 → 約 333 MB」以受控實驗查明是兩件事疊加(每次在 `git worktree` 建置與執行;`dotnet-counters` 收 System.Runtime、旁路取樣 `/proc/<pid>/smaps`、`dotnet-gcdump` 取存活物件、另寫獨立探針;實驗資料不進版控,摘錄在 `tests/soak/fixtures/`)。本節的 MB 除特別註明外為 MiB;dotnet-counters 顯示的「MB」是 10^6 B。

**1. 核心:WebSocket 傳送迴圈的等待者洩漏(真的洩漏;已證實,限 .NET 8.0.33;已修正)**
- 機制:`WebSocketStateServer.SendLoopAsync` 在回覆 / 事件 / 狀態三個通道都空時,每圈對三個通道各呼叫一次 `WaitToReadAsync(_cts.Token).AsTask()` 再 `Task.WhenAny`;狀態幀 25 Hz,每條連線每秒 25 圈。回覆通道是 `SingleReader` 的無界通道,新的等待者會取代並取消前一個,但被取代的等待者在伺服器整個生命週期的權杖 `_cts` 上的取消註冊不會釋放,連同 `OperationCanceledException`、其堆疊與 `AsTask()` 的 `Task` 一直存活到程序結束(客戶端離線也不釋放);每個約 1 KB,每條連線約 1.3 MB/min,不會持平。事件通道(有界)的等待者則排隊到下一個事件才喚醒。獨立探針(.NET 8.0.33,同一通道連續 50 000 次 `WaitToReadAsync`):SingleReader 無界通道 + 長壽權杖時 49 999 個被取代的等待者都被取消,每個保留約 1.1 KB,寫入資料後仍在,權杖取消後才釋放;同樣的通道不傳權杖時被取代的等待者不保留(約 11 B);多讀者無界通道與有界通道的等待者不會被取代,而是排隊(每個約 0.4 KB),下一筆寫入時釋放。
- 證據:gcdump(每次先做完整 GC)核心存活堆積 31.3 MB(第 4 分鐘)→ 88.4 MB(第 14.5 分鐘),`OperationCanceledException` 24 606 → 86 824 個(每秒多約 100 個 = 4 條狀態連線 × 25 Hz;合成客戶端 2、學員 1、雷達服務 1);counters 的例外計數每 10 s 約 1000 次(修正後 0);受控堆積 4 條連線 5.3 MB/min、`--no-radar`(3 條)4.0 MB/min,與連線數成正比;`DOTNET_GCHeapHardLimit=0x6400000`(100 MB)時第 15 分鐘 `Out of memory.` 中止(結束碼 134)。
- 修正:`ChannelWaitSet<T>`(`src/SimCore.Host/ChannelWaitSet.cs`)把未完成的等待留到下一圈繼續用,每個通道同時最多一個等待者;回覆 > 事件 > 狀態的優先順序與結束條件不變。回歸測試 `ChannelWaitSetTests`(確定性,不量記憶體):通道閒置時連續 200 次喚醒拿到的是同一個未完成的等待、沒有被取消、建立的等待數 = 喚醒次數 + 2;伺服器層以 `SendWaitsStarted` 確認送出迴圈每送一幀只新建 1 個等待(修正前 3 個)。突變驗證:改回每圈新建時 3 項失敗;送出迴圈改回原本的寫法(不經 `ChannelWaitSet`)時伺服器層那項失敗。
- 修正後:e07(預設 gen0 預算,25 分鐘)受控堆積 8.5 → 9.6 MB(0.08 MB/min)、gcdump 存活 9.3 MB(第 12 分鐘)→ 9.8 MB(第 23 分鐘),上述型別不再累積;e08(100 MB 上限)25 分鐘不中止,受控堆積 5.5 → 10.0 MB(0.09 MB/min)、RSS 110 → 121 MB、例外 0。剩下的緩慢上升來源未查(推測是倒帶快照裡隨模擬時間增加的評估紀錄;證據不足)。
- 雷達服務 `RadarWebSocketServer` 是同樣的寫法,但兩個通道(Frames / Json)都是有界通道、Json 持續有寫入,等待者在下一筆寫入時就喚醒:另對雷達收的 counters 顯示受控堆積 25–30 分鐘斜率 0.03–0.07 MB/min(gen2 約 4.6 MB)持平,當時未修改(雷達的 RSS 在第一次 GC 前同樣有 gen0 預算填充,RSS 不是「不是洩漏」的證據)。**後來的 2 小時搜尋證實**:雷達待機或失效時 Frames 沒有影像幀,每則 Json 就在 Frames 多排 1 個等待者,已改用同一份 `ChannelWaitSet`(第 4 點)。`VhfRelayServer`、`RadarReplayClient` 是單一通道的 `while (await WaitToReadAsync(...))`,第三十輪的重現程式確認不累積。
- 連線關閉後的資源(第三十輪審查 C-F1;修正前就存在,與上述洩漏無關,soak 的連線數固定所以不影響 soak 判定):Linux / macOS 的受控 `HttpListener` 在 WebSocket 連線結束後,只 `WebSocket.Dispose()` 不會關閉底層 socket(`AcceptWebSocketAsync` 的 WebSocket 建在不擁有 socket 的 NetworkStream 上),`HttpConnection` / `HttpListenerContext` / `Socket` 一直留在 listener 內部的連線表,伺服端也不關 TCP。審查探針(同一程序內反覆建立再關閉 2000 條連線,一半正常關閉、一半 Abort):每條留下 1 個檔案描述元(fd 318 → 2320)與約 15 KB 受控記憶體(gcdump:HttpConnection、HttpListenerContext 等各約 2200 個)。修正:三個 WebSocket 伺服器(`WebSocketStateServer`、`VhfRelayServer`、`RadarWebSocketServer`)的收尾在 `socket.Dispose()` 之後呼叫 `HttpListenerStarter.ReleaseWebSocketConnection`(`ctx.Response.Abort()`);修正後同一探針 fd 116 → 120、受控堆積每條約 2 B。回歸測試 `WebSocketConnectionReleaseTests`(SimCore.Tests:狀態、VHF;Sensors.Radar.Tests:雷達;確定性,不量 fd 或記憶體):以最小的原始 TCP WebSocket 客戶端完成關閉握手後,伺服端必須在 10 s 內關閉 TCP(讀到 EOF);修正前三項都逾時失敗(突變驗證:拿掉三處呼叫時 3 項失敗)。**Windows(http.sys)是另一套實作,是否有同樣問題、`Abort()` 有無副作用都未實機驗證,所以 Windows 上不呼叫、測試也只在非 Windows 執行**;船上筆電是 Windows,需要時以實機反覆連線再關閉(例如教官筆電重連)觀察控制代碼數。

**2. 核心與雷達:gen0 預算填充(不是洩漏)**
- 兩個主控程序的 `runtimeconfig.json` 沒有 GC 設定(工作站 GC、Concurrent 開為 .NET 8 預設)。工作站 GC 的 gen0 預算約 L3 / 2:本容器 counters 的 `Gen 0 GC Budget` 為 136 MB(10^6 B,= 130 MiB;探針量到兩次 GC 之間配置 129.6 MiB)。第二十六輪 L3 504 MiB 的容器推論約 252 MiB(= 264 MB;依 L3 / 2 推論,當時未量);船上內顯筆電 L3 8–12 MB 推論約 4–6 MB(**未實測**)。
- 第一次 GC 前 RSS 以配置速率上升(核心約 35 MB/min、雷達約 55 MB/min),本容器核心約第 3.3 分鐘、雷達約第 2 分鐘才第一次 GC,之後重用同一批已提交的記憶體;第二、三次 GC 前後 GC 已提交量再上一兩個階梯(核心 134 → 144 MB)。第二十六輪看到的「第 7 分鐘起持平」是兩次 GC 之間的平台,不是沒有洩漏。

| 實驗(核心;未註明者為修正前) | 設定 | RSS MB(soak 取樣):起 → 5 / 10 分 / 末 | 受控堆積 MB(第一次 GC 後 → 末;斜率) | 截取點:合格 / 無法判定 / 不通過 | 說明 |
|---|---|---|---|---|---|
| e01 基準 30 分 | 預設 | 97 → 231 / 285 / 392 | 26.5 → 150.7(5.2 MB/min) | 0 / 13 / 39 | gen0 預算 136 MB;第一次 GC 約 200 s |
| e02 12 分 | `DOTNET_GCgen0size=0x2000000` | 99 → 155 / 196 / 204 | 12.0 → 70.7(5.3) | 0 / 4 / 12 | 預算 33 MB:成長只是提前開始 |
| e03 12 分 | `DOTNET_GCHeapHardLimit=0xC800000`(200 MB) | 96 → 154 / 187 / 200 | 9.6 → 72.2(5.4) | 0 / 3 / 13 | 預算 20 MB |
| e09 12 分 | `GCgen0size=0x2000000`、`--no-radar`(3 條連線) | 95 → 154 / 182 / 190 | 11.2 → 54.0(4.0) | 0 / 4 / 12 | 與連線數成正比 |
| e05 25 分 | `GCgen0size=0x2000000` + 2 次 gcdump | 98 → 177 / 211 / 292 | 12.0 → 141(5.4) | 0 / 4 / 38 | gcdump 存活 31 → 88 MB |
| e06 25 分 | `DOTNET_GCHeapHardLimit=0x6400000`(100 MB) | 96 → 145 / 176 / 201(15 分) | 5.6 → 87.6(5.4) | 0 / 3 / 20 | 第 15 分鐘 `Out of memory.` 中止 |
| 實驗 B 10 分 | `DOTNET_GCgen0size=0xFC00000`(預算 264 MB) | 96 → 286 / 361 | 45.7 → 45.7(只 GC 1 次) | 0 / 12 / 0 | 第一次 GC 約第 7 分鐘;懷疑者:修正前提案的規則把它判合格;現行規則 GC 次數不足 → 無法判定 |
| r30-v-prefix 10 分(審查) | soak 腳本預設 `--gen0-budget-mb 6` | 94 → 149 / 185 / 185 | 9.0 → 65.8(5.7) | 0 / 3 / 9 | **不通過**:受控堆積 5.749、GC 已提交量 6.033 MB/min(RSS 增量 60.7 MB 未超過 64,判出洩漏靠斜率);例外 6 萬次;`gitRev` null(在 `git worktree` 執行) |
| r30-v-prefix-g0 10 分(審查) | `--gen0-budget-mb 0`(預算 129.7 MiB) | 99 → 232 / 282 / 282 | 26.5 → 46.5(只 GC 2 次) | 0 / 12 / 0 | 無法判定:GC 2 次(< 3) |
| e07 修正後 25 分 | 預設 + 2 次 gcdump | 95 → 218 / 232 / 244 | 8.5 → 9.6(0.08) | 5 / 26 / 11 | 預算 136 MB:GC 已提交量的階梯與 gcdump 的 EventPipe 緩衝(每次約 +9 MB)讓已提交量斜率在 17.5 分鐘以前超過門檻;22.5 分鐘起合格 |
| e08 修正後 25 分 | `DOTNET_GCHeapHardLimit=0x6400000` | 93 → 108 / 114 / 121 | 5.5 → 10.0(0.09) | 5 / 37 / 0 | 預算 10 MB;不中止;22.5 分鐘起合格 |
| r30-v-fixed 修正後 10 分(審查) | soak 腳本預設 `--gen0-budget-mb 6` | 91 → 117 / 124 / 124 | 5.4 → 8.7(0.086) | 0 / 12 / 0 | **無法判定**(穩定段不夠長;受控堆積、GC 已提交量 0.03 MB/min、增量 9.4 MB 通過,例外 0)。先前的全段規則判不通過:RSS − 已提交量 1.443 MB/min(審查 S-F1) |
| r30 修正後 12 分(`r30-fix-default`) | 同上 | 93 → 118 / 124 / 124 | 8.4 → 8.9(0.08) | 0 / 16 / 0 | **無法判定**(穩定段不夠長);預算 5.7 MiB、GC 62 次、例外 0、GC 已提交量 22 MB 持平。先前的全段規則判不通過:RSS − 已提交量 1.23 MB/min(200–530 s 階梯式 +10 MB 後持平;最大一階約 423 s +4 MB,與 JIT 方法數增加約 600 個、第 43 個組件載入同時)。`meta.json` 的 `gitRev` 是 `0a47ca1`(修正前的提交),實際執行的是工作樹裡未提交的修正(6.2 節「版本」) |
| r30 修正後 25 分(`r30-fix-default-25`) | 同上(另旁路取樣 smaps) | 91 → 116 / 120 / 123 | 5.4 → 9.7(0.07) | 5 / 37 / 0 | **合格**(六項):GC 147 次、例外 0、GC 已提交量 −0.02、穩定段 RSS − 已提交量 0.361、RSS 0.132 MB/min、增量 11.9 MB;22.5 分鐘起合格,之前無法判定;截到 1050–1080 s(穩定段約 330 s)RSS 斜率 1.19 / 1.08,穩定段因此至少 600 s。雷達(另收 counters)受控堆積 0.03 MB/min、RSS 101 → 103 MB |
| r30-fix-final 修正後 25 分(本輪) | soak 腳本預設(`--clients 2 --no-web`;含 HttpListener 連線釋放的修正) | 93 → 117 / 121 / 119 | 5.4 → 9.7(0.071) | 5 / 37 / 0 | **合格**(六項):掉拍 0、tick 率 50/s、延遲 p50/p95/max 14/18/39.4 ms、GC 147 次(預算 5.72 MiB)、例外 0、GC 已提交量 −0.147、穩定段 RSS − 已提交量 0.022、RSS −0.296 MB/min、增量 2.6 MB;`gitDirty` true(修正未提交),`hostDllSha256` 對應實際執行的程式 |

截取點:把該次執行截到 4 分鐘起每 30 s 的各時間點(截取點 = 取樣只留前 T 秒、counters 只留到最後一筆取樣),各以本節的規則(6.3 節)判定 RSS 準則,列合格 / 無法判定 / 不通過的個數。修正前的執行沒有一個截取點合格;修正後、gen0 預算小(soak 預設 6 MB 或 e08)的執行沒有一個截取點不通過,22.5 分鐘起(穩定段 ≥ 600 s)合格;e07(預設預算 136 MB)見 6.7 節。

GC 設定的注意事項(第三十輪探針與 soak 實測,.NET 8.0.33,x64 Linux):
- `DOTNET_` 前綴的 GC 值一律十六進位(`2000000` 與 `0x2000000` 同為 32 MiB)。
- Linux 上環境變數名稱區分大小寫:`DOTNET_GCgen0MaxBudget`(小寫 g)無效,正確是 `DOTNET_GCGen0MaxBudget`;第二十六輪 `r26-gen0cap32` 核心第 10 分鐘仍 354 MB 就是這個原因(Windows 的環境變數不分大小寫)。
- .NET 8 的 gen0 預算只能以環境變數調:`runtimeconfig.json` 的 `System.GC.Gen0Size`、`GCgen0size`、`GCGen0MaxBudget` 實測皆無效;`DOTNET_gcConcurrent=0`、`DOTNET_GCConserveMemory=5` 不改變預算;Server GC(`DOTNET_gcServer=1`)預算 641 MB;`GCHeapHardLimit` 把預算壓到約上限的 1/10。Windows 上 `DOTNET_GCgen0size` 的效果未在 Windows 實測(報告的「GC 與 gen0 預算」節列出 counters 量到的實際預算,可據以確認)。
- 產品不設定 gen0 預算(不改 `runtimeconfig.json`、啟動腳本不設環境變數):洩漏修正後,大快取機器上剩下的是一次性的預算填充與有上限的已提交量階梯;soak 腳本預設 6 MB 只是為了讓 10–120 分鐘的量測在雲端機器上也分辨得出洩漏。

**3. RSS 判定規則的理由(6.3 節)**
- RSS = GC 已提交量 + 非 GC 記憶體(原生配置、執行緒堆疊、JIT 程式碼…)。洩漏的存活物件反映在受控堆積(gen0 預算大時 RSS 可以很久不動,實驗 B);GC 自己多提交(碎片)反映在 GC 已提交量;原生洩漏反映在 RSS − 已提交量。各自以斜率判定,再加 RSS 總斜率與增量門檻,全部通過才合格。
- 不用「最後三分之一」或「RSS 平 **或** 受控堆積平」:第三十輪的第一版提案(暖機延到第一次 GC 之後、兩者擇一)在實驗 B(修正前、gen0 預算 264 MB、10 分鐘)六項全合格——第一次 GC 在第 7 分鐘,之後受控堆積與 RSS 都還沒機會上升。現行規則要求擬合時段內 GC ≥ 3 次(第一次 GC 之後至少再兩次,受控堆積才有斜率),不足就是「無法判定」(不合格並註明,建議延長或降低 gen0 預算)。
- GC 已提交量的斜率是懷疑者提出的規則(GC 次數、受控堆積、RSS − 已提交量、增量)之外另加的:合成資料「已提交量每分鐘 +4 MB、受控堆積持平」在 10 分鐘內 RSS 增量只有約 40 MB,不加這一項會判合格。
- **非 GC 與 RSS 總斜率只看穩定段**(max(暖機, 720 s) 起、至少 600 s;第三十輪審查 S-F1):前約 12 分鐘「RSS − GC 已提交量」有一次性的階梯(學員腳本 6 種故障每 120 s 輪到一種新的、最後一種約 660 s;約 280 s 一階不是學員指令造成,推測是情境事件;約 430 s 一階與第一次注入 echoSounderFailure、第 43 個組件載入、JIT 方法數 +665 同時),全段斜率在 10–12 分鐘分不出有沒有洩漏:修正後 `r30-v-fixed`(10 分鐘)1.443 MB/min、修正前 `r30-v-prefix` 1.241 MB/min,同一量級;先前的規則因此把修正後、預設設定的 10 分鐘(`r30-v-fixed`)、12 分鐘(`r30-fix-default`)與 25 分鐘那次截到 12 分鐘以前都判「不通過」(階梯的時間點與 echoSounderFailure 等對照是審查以 counters 與學員紀錄比對的結果)。真正分得出洩漏的是受控堆積(5.749 對 0.086)與 GC 已提交量(6.033 對 0.03),這兩項仍從頭判,10 分鐘就判得出。穩定段至少 600 s:720 s 之後仍偶有一次性階梯(`r30-fix-default-25` 約 860–930 s +4 MB),一次 4 MB 的階梯在 W 分鐘的視窗中最多讓斜率 1.5 × 4 / W MB/min(5 分鐘 1.2、10 分鐘 0.6);截到 1050–1080 s(穩定段約 330 s)時 RSS 斜率 1.19、1.08。受控堆積與已提交量的擬合時段也至少 300 s(GC 已提交量在前一兩分鐘有階梯,2 分鐘的執行斜率可達 3 MB/min)。
- **RSS 總斜率**(穩定段;第三十輪審查 S-F2):各分量各自略低於門檻時(合成資料:受控 0.9 + 原生 0.9 MB/min),RSS 合計約 1.8 MB/min,舊規則 30 分鐘仍合格(增量約 50 MB),要約 35 分鐘以上才因增量攔下;加這一項後 30 分鐘就不通過。以真實資料重判不改變修正後執行的判定(見上表)。
- 逐項判定:任一項確定不通過 → 不通過;沒有不通過、但有資料不足的項目(穩定段不夠長、擬合時段不到 300 s)→ 無法判定;GC 次數不足 → 整個準則無法判定。修正前 10 分鐘的執行因受控堆積與已提交量確定不通過 → 「不通過」;修正後 10 分鐘的執行 → 「無法判定」(兩者都不合格,但不再把正確的程式說成不通過)。
- 暖機在有 counters 時延到第一次 GC 之後一個取樣間隔(gen0 預算填充不算成長);受控堆積的斜率從第一次 GC 起算、不受暖機影響,所以延長暖機不會掩蓋洩漏。
- 懷疑洩漏時以 `dotnet-gcdump collect -p <pid>` 相隔 10 分鐘以上取兩次、比較 `dotnet-gcdump report` 的型別數量(gcdump 會在目標程序開 EventPipe 緩衝,RSS 約 +9 MB,之後的非 GC 斜率不可採信)。

**4. 2 小時內無上限成長的搜尋:主控程式、操控台服務、雷達(2026-11-22,第三十輪後段;容器 Linux、.NET 8.0.33)**

搜尋者列出候選並寫探針,驗證者逐項實測(探針與數字不進版控:`build/tmp/sweep30/`,`verify-host.json`、`verify-radar.json`);修正後以同一支探針(或精簡版,`build/tmp/sweep30/host-fix/`、`radar-fix/`)重量。

| 項目(嚴重度) | 機制 | 修正前(探針) | 修正 | 修正後(同一探針) |
|---|---|---|---|---|
| 接受迴圈結束(major,功能性) | 狀態 WebSocket 與 VHF 的接受迴圈在迴圈本體裡 await 健康檢查的回應;`GET /` 後立刻 RST 時寫出丟例外,迴圈結束、沒有 log,之後所有站都連不上,每次重連在受控 HttpListener 內部留下 1 條沒人取走的連線 | 新程序 6 次:WS 6/6、VHF 5/6 第 1 次 RST 就死(16 次嘗試 12 次觸發);死後每秒重連 300 s:成功 0/300、socket 4 → 309、fd 106 → 420、HttpConnection 305 個、受控堆積 5.3 → 10.1 MB | `HttpListenerStarter.AcceptLoopAsync`(四個伺服器共用,雷達一份相同實作):單一請求的處理一律在背景(健康檢查 `RespondTextAsync`、握手失敗 `CloseResponse`,寫出或關閉失敗即 Abort);取得 context 的非關機例外記 log(有次數限制)後繼續,只有權杖取消或 listener 關閉才結束 | 暖機後 WS、VHF 各 20 次 GET + RST 都沒死;新程序 6 次 × 60 次 × 2 個埠 0 次;之後每秒重連 120 s:成功 590/590、socket 4 → 4 |
| 錄影上傳中途 RST(nit) | 讀 body 丟例外 → 500 也寫不出去 → Close / Abort 都沒執行 | 100 次:socket 4 → 104、HttpConnection 100、受控堆積 +8.7 MB,30 s 與約 4 分鐘後都不釋放;GET + RST 100 次 socket +7 | 回應的寫出一律「成功即 Close、失敗即 Abort」,不拋例外;宣告長度沒收滿的片段不寫入 | 100 次:socket 4 → 4、HttpConnection 7(關閉中)、受控堆積 +0.9 MB;GET + RST 100 次 socket +1(探針自己的 keep-alive) |
| 錄影 body 卡住(minor) | 對端消失(不送 FIN / RST)時讀 body 沒有逾時(Linux 受控 HttpListener 沒有 body 逾時),永久持有依 Content-Length 預先配置的緩衝與連線 | 20 條(宣告 1 MB、送 2 KB):3 s 與 150 s 後受控堆積 35.8 MB、socket +20 | 每次讀取 30 s 沒有進度就 Abort(`BodyIdleTimeout`;`WaitAsync`,不留計時器);預先配置最多 4 MB;錯誤回應前的排空也有逾時 | 3 s 後 27.8 MB(預先配置),逾時後(+40 s)7.7 MB、socket 回到 4(伺服端關閉全部 20 條),+130 s 時 HttpConnection 0、5.9 MB(受控 HttpListener 自己的 90 s 請求計時器持有連線物件到那時,有上限);之後同一序號的片段照常寫入 |
| 被放棄的錄影(nit) | 開始後沒有 stop 的錄影(分頁重新整理、當機、stop 送不出去)留到主控程序結束 | 200 次:active 200、fd 108 → 312、FileStream / IncrementalHash 各 200 | 5 分鐘沒有任何片段請求、且沒有片段正在上傳 → **暫停寫檔**(關閉 `.part`,釋放檔案代號與寫入緩衝;序號與 SHA-256 狀態保留),下一個片段接續寫入;暫停中的錄影超過 16 份時最後活動最早者定稿(`stopReason: idleTimeout`,`stoppedUtc` = 最後一次活動),主控程序結束時暫停中者同樣以 `idleTimeout` 定稿;每 30 s 檢查(`docs/design/screen-recording.md` 第 3 節)。第一版在 5 分鐘時直接定稿,審查 REV-MEDIA 指出畫面靜止、沒有音訊時 MediaRecorder 可能數分鐘不吐片段,定稿後下一片 410、教官站停止錄影,因此改為暫停 | 200 次 + 之後才開始的 1 份「畫面靜止」錄影(`host-fix2/probeE3-suspend.mjs`):第 330 s 起 active 201 → 16(皆暫停)、fd 311 → 109(基準 107)、FileStream 201 → 0、IncrementalHash 201 → 16;靜止 345 s 後的第 2 片 200、接續寫入(stop:2 片、98 304 B、`client`)。同一探針跑第一版:第 330 s 起 active 0、fd 109,靜止錄影已被定稿,第 2 片 404(201 份同時定稿,已定稿清單只留 64 筆;只有它一份時為 410),教官站兩者都當成致命錯誤 |
| 操控台送往裝置的佇列(minor) | 無界通道:裝置仍送心跳但不讀(序列埠寫出每行 1 s 逾時)時 LED / DISP 行無上限累積,顯示延遲也無上限 | 300 s:佇列 49 → 1172(3.9 行/s,線性) | `DeviceLineQueue`:同類行(`LED,名稱`、`DISP,欄位`、`BUZZ`)只留最新、位置不變;其他行超過 64 行丟最舊(`src/Contracts/console-serial.md` 第 5 節) | 300 s:佇列 0–2 行(10 / 100 / 200 / 300 s 時 2 / 1 / 0 / 1),被同類新行取代 1171 行;寫出立即完成的對照組佇列 0、不合併 |
| 雷達送出迴圈的等待者(minor;R1、R3) | 每圈對 Frames / Json 各新建 WaitToReadAsync(有界通道 → 排隊);待機、失效或 `/radar/replay` 時 Frames 沒有資料,每則 Json 在 Frames 多排 1 個等待者與其在 `_cts` 上的註冊 | 待機 7200 模擬秒:Frames 等待者 7205、受控堆積 +2078 KiB、`_cts` 節點 7208(恢復發射後 free list 仍 7196);失效 1800 s × 2 客戶端各 1808;重播 1 萬則 9999、+3085 KiB | `src/Sensors.Radar/Net/ChannelWaitSet.cs`(與 SimCore.Host 同一份實作) | 待機 7200 s:等待者 F1 / J1、+5 KiB、`_cts` 節點 4(free 4);失效 1800 s × 2:各 F1、+110 KiB;重播 1 萬則:F1、+89 KiB |
| 雷達主控程式的 ARPA 對真值紀錄(minor;R2) | 每次追蹤清單的每筆比對都存進兩個 List,只在結束摘要讀 | E02 ×4:cpaErrors 6.4 筆/模擬秒、陣列容量 2048 → 32 768(1.3 MB);推估 2 小時 4–28 MB | `ArpaTruthSummary`:累計值與每組(追蹤編號 × 真值目標)的最後一筆;摘要輸出格式與數值不變(單元測試以 5 萬筆比對修正前的 LINQ 寫法,逐位元相同) | E02 ×4、牆鐘 330 s(1320 模擬秒、6174 筆比對):沒有隨筆數成長的陣列(35 組配對,`PairLast[]` 2 KB);受控堆積 7.5 MB(60 s)→ 7.4 MB(300 s)(修正前 7.8 MB(120 s)→ 10.2 MB(720 s));摘要格式相同 |
| 雷達客戶端的分段訊息(nit;R6) | 不結束的分段訊息 MemoryStream 無上限 | 送 64 MiB 未結束:受控堆積 +64.4 MiB,結尾後 +128.4 MiB 直到連線結束 | 單則上限 1 MB(`MaxMessageBytes`,比照 VHF),超過以 MessageTooBig 關閉 | 送 64 MiB:受控堆積 +0.3 MiB |

回歸測試(確定性,不量記憶體):`AcceptLoopResilienceTests`(SimCore.Tests:狀態、VHF、錄影端各 30 次 GET + RST 後仍可連線;錄影端另以反射數 Linux 受控 HttpListener 的連線表 `_connections`,必須回到基準)、`MediaUploadTests`(body 卡住逾時中止、上傳中途 RST 後連線表回到基準、閒置暫停寫檔與暫停後接續寫入〔可手動前進的時鐘;Linux 以 /proc/self/fd 確認已關檔;內容與 SHA-256 不變;片段上傳中不暫停;主控程序結束時以 idleTimeout 定稿〕、暫停中的錄影上限與背景檢查)、`DeviceLineQueueTests`(Console.Serial.Tests:分類、合併與位置、上限、橋接在裝置卡住時佇列 ≤ 12 行且恢復後收到各欄最新值)、`RadarServerBoundsTests`(Sensors.Radar.Tests:等待者集合、送出迴圈在 Frames 閒置時每則 Json 只新建 1 個等待、MessageTooBig、GET + RST、`ArpaTruthSummary` 與修正前寫法相同)。突變驗證:接受迴圈改回在迴圈裡 await、錄影端寫出失敗不 Abort、body 讀取不設逾時時對應的 5 項失敗;雷達送出迴圈改回每圈新建、拿掉訊息上限時 2 項失敗;錄影閒置改回直接定稿(第一版)時 3 項失敗;操控台佇列不合併且無上限時 2 項失敗。雷達的 GET + RST 測試在修正前也通過(雷達原本把寫出包在 try 裡;只是防回歸)。

未修改(記錄):紀錄檔約 0.95 GB / 2 小時(E05,含 25 Hz 狀態行;沒有剩餘空間檢查,同一秒內切換兩次情境時前一份紀錄被 `FileMode.Create` 蓋掉;RSS 不成長)、操控台的 `_buzzed` 只增不減(每次可聽警報約 100 B,一場小於 50 KB)、操控台 log 量(舵令連續 10 Hz 約 625 B/s、裝置不在 160 B/s;磁碟)、錄影片段的 LOH 配置(GC 已提交量一次性 +7 MB 後持平)、倒帶快照每份隨操作次數變大(另案處理)、雷達的核心離線指令佇列 / 重播相異客戶端量程 / `SimStateClient` 斷線留下的已取消等待(量小或下一次操作即清)、狀態 WebSocket 接收迴圈沒有單則訊息上限(loadScenario 可帶內嵌情境,上限待定)。**Windows(http.sys)未驗證**:反覆重連的控制代碼(`ReleaseWebSocketConnection` 在 Windows 不 Abort)、GET + RST 在 http.sys 上是否同樣丟例外(修正同時涵蓋兩者)、http.sys 的 EntityBody 逾時(約 2 分鐘;本修正的 30 s 先到)。

### 6.7 限制

- 合成客戶端在同一個 Node 程序內,不含瀏覽器繪圖與視景 GPU 負載;內顯筆電的幀率、CPU 與延遲需實機以同一工具(`--minutes 120`)重跑,並與視景同時執行(`start-ship-laptop.ps1` 啟動視景後再跑 `soak-test.ps1 -SkipBuild`,或改用 `--port-base` 避開 8765 系列埠)。
- 延遲為牆鐘估計而非封包往返;教官筆電直連的網路延遲需實機(追溯表第 3 節)。
- 情境固定(預設 E05,不切換情境);學員腳本只做溫和操作,不涵蓋倒帶/重播/情境載入的記憶體行為。
- RSS 準則只看核心;dotnet-counters 只附掛核心,雷達服務的 RSS / CPU 列為參考(第三十輪另對雷達收過 counters,見 6.6 節)。
- soak 的連線數固定(不反覆重連),量不到連線建立 / 關閉的資源洩漏;第三十輪審查找到的 HttpListener 連線未釋放(6.6 節第 1 點)由 `WebSocketConnectionReleaseTests` 涵蓋,只在 Linux / macOS;Windows(http.sys)未驗證。異常的連線(GET 後 RST、上傳中途 RST、body 卡住、被放棄的錄影)由 6.6 節第 4 點的回歸測試涵蓋,soak 不做。
- `--gen0-budget-mb 6` 是對船上內顯筆電的**推論**(L3 / 2,未實測)。gen0 預算小 → GC 次數多(12 分鐘 62 次,GC 暫停合計約 0.1 s),50 Hz 與延遲的結果包含這個影響;實機 2 小時另以 `--gen0-budget-mb 0` 跑一次,量執行階段預設下的真實行為(報告「GC 與 gen0 預算」節會列出 counters 量到的實際預算)。
- 大快取機器上以 `--gen0-budget-mb 0` 執行時,約 20 分鐘以內常因 GC 次數不足(無法判定)或 GC 已提交量的階梯而不合格(6.6 節 e07:17.5 分鐘以前的截取點因已提交量斜率不通過,22.5 分鐘起合格),這是量測方法的限制,不代表有洩漏;判讀以受控堆積與 gcdump 為準。
- **短於約 22 分鐘的執行不足以判定 RSS 準則**:「RSS − GC 已提交量」在前約 12 分鐘有一次性的階梯(新的程式路徑第一次執行),之後也偶有數 MB 的一階,所以非 GC 與 RSS 總斜率只看穩定段(720 s 起、至少 600 s;6.3、6.6 節),較短的執行該兩項判「無法判定」(結束碼 1,報告寫明原因)。soak 腳本預設 `--minutes 25`;10 分鐘的執行仍能判出受控堆積與 GC 已提交量的洩漏(修正前 10 分鐘 → 不通過),但判不出原生記憶體的緩慢洩漏。第三十輪(修正前的全段規則)修正後的兩次執行:12 分鐘那次不合格(1.23 MB/min),25 分鐘那次合格(0.51 MB/min)。旁路 smaps(25 分鐘那次,第 2 → 24 分鐘):GC 區 RSS 22.2 → 21.6 MB(與 counters 的已提交量一致)、RssFile(組件與原生程式庫的檔案頁)39.5 → 39.7 MB、RssShmem(.NET 在 Linux 以 memfd「doublemapper」雙重對映的可執行記憶體,JIT 程式碼與 stub)23.5 → 25.0 MB、其他匿名映射(原生配置、載入器堆積等,內容未查)13.9 → 24.7 MB,其中前 8 分鐘 +7.2 MB、之後到第 20 分鐘再 +3.5 MB 後持平。建議容器量測用 `--minutes 25` 以上,實機仍以 2 小時為準;其他匿名映射的來源未查(若 2 小時執行的後半段仍上升,先以 smaps 與 `dotnet-dump` 查原生配置)。

### 6.8 之後的回歸執行

第三十輪之後不是每一輪都跑 soak;跑過的記在這裡(完整設定:核心 + 雷達 X / S + 網頁 + 3 個合成客戶端 + 學員腳本,E05,25 分鐘,gen0 預算 6 MB;4 核心 Linux 容器;報告與原始資料在 `build/soak/`,不進版控)。

| 日期、版本 | 執行 | 判定 | 50 Hz | 延遲 p50 / p95 / p99 / 最大(ms) | 記憶體(RSS 準則各項) | 其他 |
|---|---|---|---|---|---|---|
| 2026-12-06,2026.12.41(`93e836e`,工作樹乾淨) | `r41-2026-12-41`(`--clients 3 --skip-build`) | **合格**(六項) | 掉拍 0;tick 率 50.001/s;steps/s 平均 50.02(48–52) | 14 / 19 / 20 / 226(112,310 幀) | GC 154 次、例外 0;受控堆積 8.5 → 9.8 MB(0.064 MB/min);GC 已提交量 −0.15 MB/min;穩定段 RSS − 已提交量 0.028、RSS −0.272 MB/min;RSS 95.3 → 114 MB(最大 116.4),增量 −0.4 MB | 斷線 0、錯誤 0;網頁 GET 147 / 失敗 0;學員動作 177(確認 173、未確認 0、拒絕 0);主控程序 CPU 平均 11.1 %;footer 寫完 |

- 與 6.6 節的 `r30-fix-final`(2 客戶端、無網頁)比,GC 次數、受控堆積斜率、穩定段 RSS 斜率幾乎相同。
- 這一次的最大延遲(226 ms)比 `r30-fix-final`(39.4 ms)高:25 分鐘裡有 8 個 1 秒取樣的最大延遲超過 50 ms(五次三個客戶端同時、三次只有一個客戶端;各只出現在單一取樣),
  核心同一時段的 steps/s 是 48 → 50 → 52、掉拍 0,GC 暫停(單次刷新最多 30 ms / 10 s)對不上。原因沒有查(容器與別人共用主機,可能是整台機器短暫停頓);準則看 p95,不影響判定。
  實機 2 小時那一次要看最大延遲與發生的時刻(逐秒的值在 `stats/clients.jsonl` 的 `state.latencyMs.max`)。
