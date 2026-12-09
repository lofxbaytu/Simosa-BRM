using System.Globalization;
using System.Net;
using SimosaBRM.Gateway.Nmea;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Host;
using SimosaBRM.SimCore.Parameters;
using SimosaBRM.SimCore.Physics;
using SimosaBRM.SimCore.Physics.Mmg;
using SimosaBRM.SimCore.Recording;
using SimosaBRM.SimCore.Scenario;
using SimosaBRM.SimCore.Ship;

// 主控程序(規劃書第 5.2 節):啟動引擎、載入情境、WebSocket(ws://0.0.0.0:8765)、UDP 多播狀態匯流排、NMEA 閘道、紀錄/重播。
CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
// 主控台與重導向輸出一律 UTF-8:Windows 預設 OEM 字碼頁會把中文日誌印成「?」(啟動腳本的日誌檔與測試讀取都需要)
try { Console.OutputEncoding = System.Text.Encoding.UTF8; }
catch (Exception) { /* 無主控台或不支援時維持預設 */ }
HostOptions options;
try { options = HostOptions.Parse(args); }
catch (Exception ex)
{
    Console.Error.WriteLine(ex.Message);
    return 2;
}
if (options.Help)
{
    Console.WriteLine(HostOptions.Usage);
    return 0;
}

var root = RepositoryPaths.FindRoot();
// --self-check(第四十輪;docs/ops/確定性自我檢查.md):環境、數學函式指紋、引擎探針與確定性代碼,寫報告檔後結束。
// 在建立任何伺服器、停止檔、紀錄之前執行:不開任何埠、不連網路,可與即時模式的核心同時執行
if (options.SelfCheck)
    return SelfCheckCommand.Run(options, root, Console.Out, Console.Error, LocalDataEnvironment.FromProcess());
// --record <路徑>:相對路徑以專案根目錄為準;在根目錄外的 Windows 系統磁碟時拒絕(本機資料守則;經同意設 SIMOSA_ALLOW_SYSTEM_DRIVE=1)。
// 與 --nmea-file 相同,在建立任何伺服器/紀錄之前驗證
string? recordPathFull;
try { recordPathFull = options.ResolveRecordPath(root, LocalDataEnvironment.FromProcess(), msg => Console.WriteLine(msg)); }
catch (LocalDataRejectedException ex)
{
    Console.Error.WriteLine(ex.Message);
    return 2;
}
// --nmea-file 路徑在建立任何伺服器/紀錄之前驗證(否則失敗時已開的 listener 與紀錄無法優雅收尾;審查第二十三輪)
if (options.NmeaFile is { } nmeaFileArg)
{
    try { FileNmeaSink.Resolve(root, nmeaFileArg); }
    catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException)
    {
        Console.Error.WriteLine(ex.Message);
        return 2;
    }
}
// --media-dir 同理(審查第二十六輪):原本在第一份紀錄開檔之後才由 MediaUploadServer 建構時檢查,失敗會留下 0 位元組的紀錄檔
if (options.EnableMedia)
{
    try { MediaUploadServer.ResolveDir(root, options.MediaDir); }
    catch (ArgumentException ex)
    {
        Console.Error.WriteLine(ex.Message);
        return 2;
    }
}
ShipParticulars LoadShip(string id) => ShipParticulars.LoadFromDataRoot(root, id);

// 動力學工廠(規劃書第 6.2 節):預設 MMG 完整模型(係數檔由 src/Tools.Calibration 產生);--dynamics placeholder 切回 Nomoto 暫代模型
Func<ShipParticulars, LoadingCondition, IShipDynamics> DynamicsFactory(string name) => name switch
{
    "placeholder" => (s, l) => new PlaceholderDynamics(s, l),
    _ => (s, l) => MmgDynamics.Load(root, s, l),
};

// 參數集(情境引擎設計第 2 節):--parameters 指定時先載入;未指定時由 ScenarioLoader 依情境 assessment.parameterSet 自動載入
ParameterSet? parameterSet = null;
if (options.Parameters is { } paramPath)
{
    var full = Path.IsPathRooted(paramPath) ? paramPath : Path.Combine(root, paramPath);
    try { parameterSet = ParameterSetLoader.Load(full); }
    catch (Exception ex)
    {
        Console.Error.WriteLine($"參數集載入失敗:{ex.Message}");
        return 2;
    }
}

// ---------------------------------------------------------------- 重播模式
if (options.Replay is { } replayPath)
{
    var full = Path.IsPathRooted(replayPath) ? replayPath : Path.Combine(root, replayPath);
    Console.WriteLine($"重播:{full}");
    // 依紀錄標頭的模型名稱選擇動力學(紀錄用暫代模型時不會因預設 MMG 而雜湊不一致)
    // 只讀標頭(第一行);完整讀取與雜湊檢查由 Replayer 負責(原本為此整份讀一次,大檔多花數秒與數十 MB)
    var recordedDynamics = RecordReader.ReadHeader(full).Dynamics;
    var replayFactory = DynamicsFactory(recordedDynamics.StartsWith("mmg", StringComparison.OrdinalIgnoreCase) ? "mmg" : "placeholder");
    // 雷達重播(radar-arpa.md 第 5.2 節):雷達服務已連線時,紀錄的 radarControl 行在相同 tick 重放到雷達服務的重播接收端,
    // 並以狀態 WebSocket(唯讀)推送重播中的狀態幀、依 --timescale 即時步調,雷達畫面因此重現學員當時的量程/擷取;無連線則略過並記 note
    RadarReplayClient? radarReplay = null;
    var replayNotes = new List<string>();
    if (options.RadarReplayUrl is { } radarUrl)
    {
        var rc = new RadarReplayClient(radarUrl);
        if (await rc.TryConnectAsync(TimeSpan.FromSeconds(1.5)))
        {
            radarReplay = rc;
            Console.WriteLine($"  雷達服務已連線:{rc.Uri}(radarControl 行將重放;狀態推送埠 {options.Port} 於重播啟動時確認,步調 ×{options.TimeScale ?? 1:F1})");
        }
        else
        {
            await rc.DisposeAsync();
            replayNotes.Add($"雷達服務未連線({rc.Uri}):radarControl 行未重放(以 --no-radar 關閉嘗試)");
        }
    }
    WebSocketStateServer? replayWs = null;
    var pace = options.TimeScale ?? 1.0;
    var wallStart = System.Diagnostics.Stopwatch.StartNew();
    Action<SimulationEngine>? onStep = null;
    if (radarReplay is not null)
    {
        onStep = e =>
        {
            // 即時步調:牆鐘 = 模擬時間 / 倍率(雷達服務依狀態幀時間轉動天線)
            var ahead = e.Time / Math.Max(0.1, pace) - wallStart.Elapsed.TotalSeconds;
            if (ahead > 0.002) Thread.Sleep(TimeSpan.FromSeconds(Math.Min(ahead, 0.5)));
        };
    }
    void ConfigureReplay(SimulationEngine e)
    {
        if (radarReplay is null) return;
        if (options.EnableWebSocket)
        {
            var pushWs = new WebSocketStateServer(e, options.Port) { ReadOnly = true };
            pushWs.Log += msg => Console.WriteLine($"  [ws] {msg}");
            if (pushWs.TryStart(out var pushError))
            {
                replayWs = pushWs;
                e.Broadcast += (_, st) => pushWs.Publish(ContractJson.SerializeToUtf8Bytes(st));
            }
            else
            {
                // 埠被占用(例如即時模式的核心仍在跑):雷達重播只少了狀態推送,radarControl 行仍重放,不中止重播
                pushWs.DisposeAsync().AsTask().GetAwaiter().GetResult();
                replayNotes.Add($"埠 {options.Port} 被占用或無法監聽({pushError}):狀態 WebSocket 未啟動,雷達畫面不會跟著重播(以 --port 改埠)");
            }
        }
        e.CommandApplied += (eng, cmd, _) => { if (cmd.Type == SimCommandType.RadarControl) radarReplay.Send(cmd, eng.Time); };
    }
    // --rescore:影子評估以目前的試俥目標檔(data/ships/<ID>/trial_targets.json)重新比較;另給 --parameters 時同時以新參數集重新評分
    // (未給 --parameters 時沿用紀錄標頭的參數值,只換目標值)
    var result = Replayer.Replay(full, LoadShip, replayFactory, configure: ConfigureReplay, onStep: onStep, rescore: options.Rescore ? parameterSet : null, rescoreTargets: options.Rescore);
    if (radarReplay is not null)
    {
        await radarReplay.FlushAsync(TimeSpan.FromSeconds(3));
        Console.WriteLine($"  雷達重播:送出 {radarReplay.Sent} 則 radarControl(雷達服務接受 {radarReplay.AcksOk}、拒絕 {radarReplay.AcksFailed}){(replayWs is not null ? $";狀態客戶端 {replayWs.ClientCount}" : "")}");
        await radarReplay.DisposeAsync();
    }
    if (replayWs is not null) await replayWs.DisposeAsync();
    Console.WriteLine($"  完整性雜湊:{(result.IntegrityOk ? "一致" : "不一致或缺少 footer")}");
    Console.WriteLine($"  動力學模型:紀錄 {result.DynamicsRecorded} / 目前 {result.DynamicsUsed}");
    Console.WriteLine($"  重播指令數:{result.InputsReplayed},最終 tick {result.FinalTick}");
    Console.WriteLine($"  紀錄雜湊:{result.ExpectedHash}");
    Console.WriteLine($"  重播雜湊:{result.ActualHash}");
    Console.WriteLine($"  事件序列:紀錄 {result.EventsRecorded} / 重播 {result.EventsReplayed},{(result.EventSequenceMatches ? "一致" : "不一致:" + result.FirstEventMismatch)}");
    // 數學函式指紋(第四十輪):錄製的電腦與本機的數學函式是否相同(不同時狀態雜湊不同是預期的;docs/design/testing.md 2.1)
    // 格式不正確或引數表版本不同(m2 對 m1)時「無法比較」,判讀同紀錄沒有指紋(審查後修正 F-B)
    Console.WriteLine(result.MathFingerprintRecorded is { } recFp
        ? $"  數學函式指紋:紀錄 {(recFp.Length == 0 ? "(空字串)" : recFp)} / 本機 {result.MathFingerprintLocal}," + result.MathFingerprintComparison switch
        {
            SimosaBRM.SimCore.Platform.MathFingerprintComparison.Same => "相同",
            SimosaBRM.SimCore.Platform.MathFingerprintComparison.Different => "不同",
            SimosaBRM.SimCore.Platform.MathFingerprintComparison.VersionDiffers => "無法比較(引數表版本不同)",
            _ => "無法比較(格式不正確)",
        }
        : $"  數學函式指紋:紀錄沒有(2026.12.40 之前錄的)/ 本機 {result.MathFingerprintLocal}");
    if (result.SummaryMatches is { } sm)
        Console.WriteLine($"  評估摘要:{(sm ? "與紀錄一致" : "與紀錄不一致")}{(result.SummaryComparedWithTolerance ? $"(數學函式指紋不同:數值以相對容差 {SummaryComparison.RelativeTolerance:0e0} 比較)" : "")}");
    if (result.ManoeuvreTargetsSource is { } mts)
        Console.WriteLine($"  試俥目標值:{(mts == "header" ? "紀錄標頭" : mts == "file" ? "目前檔案" : "無")}{(options.Rescore ? "(重新評分改用目前檔案)" : "")}");
    foreach (var note in result.Notes.Concat(replayNotes)) Console.WriteLine($"  警告:{note}");
    if (options.Rescore && result.Summary is { } rs)
    {
        // 重新評分:物理、交通、時間表與雜湊仍依紀錄的原情境重播(雜湊與事件序列必須一致),只有評估模組以新參數集重算
        Console.WriteLine($"  重新評分(參數集 {rs.ParameterSet?.Id} {rs.ParameterSet?.Version}{(parameterSet is null ? ",沿用紀錄標頭參數值" : "")}):分數 {rs.Assessment.Score:F0}/{rs.Assessment.PassMark:F0},{(rs.Assessment.Passed ? "通過" : "未通過")}");
        Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(rs, ContractJson.Indented));
    }
    if (result.Warning is not null) Console.WriteLine($"  警告:{result.Warning}");
    // 判定(ReplayVerdicts.Decide;判定表見 docs/design/testing.md 2.1):指紋不同而完整性與事件序列一致時,雜湊不同是預期的(結束碼 0)
    var verdict = result.Verdict;
    Console.WriteLine(verdict.ResultLine);
    foreach (var hint in verdict.Hints) Console.WriteLine($"  {hint}");
    return verdict.ExitCode;
}

// ---------------------------------------------------------------- 即時模式
var scenarioPath = Path.IsPathRooted(options.Scenario) ? options.Scenario : Path.Combine(root, options.Scenario);
if (!File.Exists(scenarioPath) && !Path.HasExtension(options.Scenario))
    scenarioPath = Path.Combine(root, "data", "scenarios", options.Scenario + ".yaml"); // 允許以情境代號指定
Scenario scenario;
try { scenario = ScenarioLoader.Load(scenarioPath, parameterSet); }
catch (Exception ex) when (ex is InvalidDataException or FileNotFoundException or System.Text.Json.JsonException)
{
    Console.Error.WriteLine($"情境載入失敗:{ex.Message}");
    return 2;
}
if (options.Ship is { } shipOverride) scenario.Ship.Id = shipOverride.ToUpperInvariant();
if (options.Loading is { } loadingOverride) scenario.Ship.Loading = loadingOverride;
if (options.TimeScale is { } ts) scenario.TimeScale = ts;
scenario.Validate();

var ship = LoadShip(scenario.Ship.Id);

// 靜態檢查(規劃書第 9.1 節自動檢查;--validate 只檢查不執行)
void PrintIssues(Scenario sc, ShipParticulars sh)
{
    var issues = ScenarioValidator.Check(sc, sh, Path.Combine(root, "data", "scenarios", sc.Id));
    foreach (var issue in issues) Console.WriteLine($"  情境檢查 {issue}");
    if (sc.ParameterSetInfo is { } ps) Console.WriteLine($"  參數集 {ps.Id} {ps.Version}(sha256 {ps.Sha256[..16]}…),解析 {ps.Resolved.Count} 個引用");
}
PrintIssues(scenario, ship);
if (options.Validate)
{
    var errors = ScenarioValidator.Check(scenario, ship).Count(i => i.Severity == ScenarioIssueSeverity.Error);
    Console.WriteLine(errors == 0 ? "情境檢查:無錯誤" : $"情境檢查:{errors} 個錯誤");
    return errors == 0 ? 0 : 1;
}
SimulationEngine engine;
// 情境未給 startTimeUtc 時以實際時鐘代入並寫回情境(state.utc、紀錄標頭、NMEA 共用同一起點;ScenarioLoadRequested 的 LoadScenario 沿用 Options.Clock)
try { engine = new SimulationEngine(ship, scenario, DynamicsFactory(options.Dynamics), new EngineOptions { Clock = TimeProvider.System, AutoFreeze = options.AutoFreeze }); }
catch (FileNotFoundException ex) when (options.Dynamics == "mmg")
{
    Console.Error.WriteLine(ex.Message);
    Console.Error.WriteLine("(或以 --dynamics placeholder 使用暫代模型)");
    return 3;
}
// 優雅停止(交接紀錄待辦第 1 項):Ctrl+C / SIGINT / SIGTERM / SIGHUP / ProcessExit、停止檔、WebSocket shutdown 指令與 --duration 都經同一個協調器,
// 主迴圈結束後關閉紀錄(寫 footer)再結束程序
using var shutdown = new ShutdownCoordinator();
shutdown.RegisterProcessSignals();
StopFileWatcher? stopFile = null;
if (options.EnableStopFile)
{
    try { stopFile = StopFileWatcher.Create(root, options.StopFile); }
    catch (ArgumentException ex)
    {
        Console.Error.WriteLine(ex.Message);
        return 2;
    }
}
// 主控程序層指令(sessionInfo / shutdown;不進引擎、不進雜湊):sessionInfo 寫進目前紀錄(session 行)或帶進下一份紀錄的 header
var router = new HostCommandRouter(engine, shutdown);
router.Log += msg => Console.WriteLine($"  [host] {msg}");
// 紀錄(規劃書第 5.3 節):每份紀錄一個 header 情境;loadScenario 時紀錄器在引擎重設前自動關閉,這裡再為新情境開新檔。
// 紀錄器由 router 擁有:開檔/換檔(SwapRecorder,帶入目前的 sessionInfo 寫 header)與 sessionInfo 寫 session 行在同一把鎖內。
// 第一份紀錄不在此開檔,而在下方狀態 WebSocket 成功監聽之後(--no-ws 時亦在同一處):--port 被占用時以結束碼 2 結束,
// 不會留下只有 header+footer、tick 0 的空紀錄(第二十五輪審查第 4 項;R13 紀錄包不收無內容紀錄)
string RecordPathFor(string scenarioId) => recordPathFull is { } rp && router.Recorder is null
    ? rp
    : RecordWriter.DefaultPath(RepositoryPaths.RecordsDirectory(root), scenarioId);
// 情境切換(檔案路徑或內嵌情境物件共用;交接紀錄待辦第 1 項):載入結果 → TryApplyScenarioLoad(驗證錯誤/船舶/動力學失敗 → 拒絕,
// 引擎狀態不變、紀錄不切換,引擎發 scenarioLoadRejected 由下方訂閱者印出並轉給教官站)→ 成功才列印檢查、紀錄另開新檔
void ApplyLoadedScenario(SimulationEngine e, ScenarioLoadResult result, string origin)
{
    if (!e.TryApplyScenarioLoad(result, LoadShip, origin)) return;
    var sc = e.Scenario;
    Console.WriteLine($"已載入情境 {sc.Id}({(origin == "file" ? "檔案" : "內嵌")})");
    PrintIssues(sc, e.Ship);
    if (router.Recorder is { Closed: true } closed)
    {
        var footer = closed.Footer!;
        Console.WriteLine($"紀錄已關閉(情境切換):{closed.Path}(tick {footer.FinalTick},狀態雜湊 {footer.StateHash[..16]}…)");
        // 參與者與休息時間確認沿用到新情境的紀錄 header(同一批人繼續練習;教官站可再送 sessionInfo 覆寫為 session 行);
        // 在 router 的鎖內以當下的 Session 開新檔,與同時到達的 sessionInfo 互斥(不會兩份紀錄都沒有)
        RecordSessionInfo? headerSession = null;
        var next = router.SwapRecorder(session => new RecordWriter(RecordPathFor(sc.Id), e, session: headerSession = session));
        Console.WriteLine($"  紀錄(新情境):{next.Path}{(headerSession is { } si ? $"(header 含 {si.Describe()})" : "")}");
    }
}
engine.ScenarioLoadRequested += (e, path) =>
{
    var p = Path.IsPathRooted(path) ? path : Path.Combine(root, path);
    if (!File.Exists(p) && !Path.HasExtension(path)) p = Path.Combine(root, "data", "scenarios", path + ".yaml"); // 允許以情境代號指定(與 --scenario 相同)
    ApplyLoadedScenario(e, ScenarioLoader.TryLoad(p, parameterSet), "file");
};
// 內嵌情境(loadScenario args.scenario;規劃書第 9.1 節靠離泊預演自動組題):與 YAML 相同的載入路徑,紀錄標頭保存完整情境,可獨立重播
engine.InlineScenarioLoadRequested += (e, element, id) =>
    ApplyLoadedScenario(e, ScenarioLoader.TryFromJsonElement(element, parameterSet, Path.Combine(root, "data", "scenarios"), id), "inline");
engine.ScenarioLoadRejected += (e, ev) =>
{
    Console.Error.WriteLine($"[t={ev.T:F1}] {ev.Message}(引擎狀態不變,情境仍為 {e.Scenario.Id})");
    if (ev.Data is { ValueKind: System.Text.Json.JsonValueKind.Object } d && d.TryGetProperty("issues", out var issues))
        foreach (var issue in issues.EnumerateArray())
            Console.Error.WriteLine($"  [{issue.GetProperty("severity").GetString()}] {issue.GetProperty("path").GetString()}:{issue.GetProperty("message").GetString()}");
};
engine.EventRaised += (e, ev) => Console.WriteLine($"[t={ev.T:F1}] 事件 {ev.Source}/{ev.Kind}{(ev.ItemId is null ? "" : $" {ev.ItemId}")}{(ev.TargetId is null ? "" : $" {ev.TargetId}")}{(ev.Message is null ? "" : $":{ev.Message}")}");

// NMEA 起始 UTC = 引擎解析(或寫回)的開始時刻,與 state.utc 同源;Clock 已給所以不會為 null,保險起見仍保留 fallback
var startUtc = engine.StartUtc ?? DateTime.UtcNow;

Console.WriteLine($"Simosa BRM SimCore Host — {ship.Name} ({ship.Id}),裝載 {scenario.Ship.Loading},情境 {scenario.Id}");
Console.WriteLine($"  dt = {engine.Dt} s(50 Hz)、廣播 25 Hz、快照每 {engine.Options.AutoSnapshotIntervalTicks * engine.Dt:F0} s、動力學 {engine.Dynamics.ModelName}、種子 {scenario.Seed}");
if (scenario.Targets.Count > 0)
    Console.WriteLine($"  目標船 {scenario.Targets.Count} 艘:{string.Join("、", scenario.Targets.Select(t => $"{t.Id}({t.Behaviour.Mode}{(t.Trigger is { Type: not SimosaBRM.SimCore.Scenario.TargetTriggerType.None } ? ",觸發" : "")})"))};最小 CPA 門檻 {scenario.Assessment.MinCpaNm} nm");

if (scenario.Bnwas.Mode != BnwasMode.Off || scenario.Alerts.OffHeadingDeg is not null || scenario.Alerts.HeadingMonitorDeg is not null || scenario.Alerts.ShallowWaterM is not null)
    Console.WriteLine($"  BNWAS {ContractJson.EnumName(scenario.Bnwas.Mode)}(休眠 {scenario.Bnwas.DormantS:F0} s);警報門檻:偏航 {scenario.Alerts.OffHeadingDeg?.ToString("F0") ?? "關"}°、航向監視 {scenario.Alerts.HeadingMonitorDeg?.ToString("F0") ?? "關"}°、淺水 {scenario.Alerts.ShallowWaterM?.ToString("F1") ?? "關"} m;warning 升級 {scenario.Alerts.EscalateS:F0} s、靜音 {scenario.Alerts.SilenceS:F0} s");
// 外力(拖船/錨/泊位;docs/design/physics-tugs-anchors-mooring.md)
if (scenario.Tugs is { Count: > 0 } tugList)
    Console.WriteLine($"  拖船 {tugList.Count} 艘:{string.Join("、", tugList.Select(t => $"{t.Id}({t.BollardPullT:F0} t,{t.Attach?.Named ?? "點"})"))}");
if (scenario.Berth?.Definition is { } berthDef)
    Console.WriteLine($"  泊位 {berthDef.Id}{(berthDef.Name is null ? "" : $" {berthDef.Name}")}:碰墊 {berthDef.Fenders.Count}、繫船柱 {berthDef.Bollards.Count}、繫纜 {scenario.Berth.Lines.Count}{(berthDef.Source is { } bs && bs.Contains("示意") ? "(示意值)" : "")}");
if (engine.External.AnchorSpec is { } anchorSpec)
    Console.WriteLine($"  錨 {anchorSpec.Type} {anchorSpec.AnchorMassKg:F0} kg × 2,鏈 Φ{anchorSpec.ChainDiameterMm:F0} mm 左 {anchorSpec.PortLengthM / anchorSpec.ShackleLengthM:F0}/右 {anchorSpec.StarboardLengthM / anchorSpec.ShackleLengthM:F0} 節;底質 {scenario.Environment.Seabed ?? "sand"}{(anchorSpec.EstimatedFields.Count > 0 ? $";估計欄位 {string.Join(",", anchorSpec.EstimatedFields)}" : "")}{(engine.Dynamics.SupportsExternalForces ? "" : ";動力學不支援外力,拖船/錨/繫纜指令會被拒")}");
if (scenario.Timeline.Count > 0 || scenario.Route is not null || scenario.Zones.Count > 0)
    Console.WriteLine($"  情境引擎:時間表 {scenario.Timeline.Count} 項、航線 {scenario.Route?.Waypoints.Count ?? 0} 航點、區域 {scenario.Zones.Count}、硬性失敗 {scenario.Assessment.HardFail.Count}/容許帶 {scenario.Assessment.Bands.Count}/必要事件 {scenario.Assessment.Required.Count}");

WebSocketStateServer? ws = null;
if (options.EnableWebSocket)
{
    ws = new WebSocketStateServer(engine, options.Port) { HostCommandHandler = router.Handle };
    ws.Log += msg => Console.WriteLine($"  [ws] {msg}");
    if (!ws.TryStart(out var wsError))
    {
        // 狀態 WebSocket 是各站(操船台/教官站/雷達/操控台)的唯一入口,無法監聽就沒有練習可做(交接紀錄第二十四輪待辦第 1 項):
        // 印清楚訊息、釋放已建立的物件,以結束碼 2 優雅結束(不是未處理例外);選配的 VHF/錄影埠被占用則只停用該服務(下方)。
        // 第一份紀錄在本區塊成功之後才開檔(下方),此處 router.Recorder 必為 null:不會留下空紀錄,也沒有 footer 要寫(第二十五輪審查第 4 項)
        Console.WriteLine($"埠 {options.Port} 被占用或無法監聽({wsError}):狀態 WebSocket 未啟動,核心無法提供服務,結束(結束碼 2)。以 --port 改埠,或以 stop-all 清掉占住埠的殘留程序後重新啟動");
        Console.Error.WriteLine($"埠 {options.Port} 被占用或無法監聽:狀態 WebSocket 未啟動,核心結束(結束碼 2)");
        await ws.DisposeAsync();
        shutdown.MarkFinished();
        Console.WriteLine("結束(原因:portInUse)。");
        return 2;
    }
    Console.WriteLine($"  WebSocket:{ws.Prefix!.Replace("http://", "ws://").Replace("*", "0.0.0.0")}(推送 OwnShipState JSON 每 40 ms;接收 SimCommand JSON;sessionInfo / shutdown 由主控程序回 ack)");
}
// 第一份紀錄:狀態埠已在監聽(或 --no-ws)才開檔。ws 開始接受連線到此處之間送達的 sessionInfo 由 router 在同一把鎖內保留
// (紀錄器尚未開啟 → 「下一份紀錄的 header」),SwapRecorder 隨即帶進 header,資訊不會遺失;引擎執行緒尚未啟動,input/state 行一筆不漏,
// header 內容與雜湊鏈與先前在此之前開檔時相同(只有 header.createdUtc 晚了數毫秒)
if (options.Record)
{
    var first = router.SwapRecorder(session => new RecordWriter(RecordPathFor(scenario.Id), engine, session: session));
    Console.WriteLine($"  紀錄:{first.Path}");
}

// 練習錄影上傳端(docs/design/screen-recording.md;R6 影像擷取、R13 錄影與紀錄包同步/上限):獨立 HttpListener,教官站的畫面錄影片段即時上傳,
// 寫成 build/records/media/<mediaId>.webm 與旁檔;旁檔記下當時正在寫的紀錄檔名與 header.createdUtc,紀錄檔本身不改、不進雜湊
MediaUploadServer? media = null;
if (options.EnableMedia)
{
    try
    {
        media = new MediaUploadServer(MediaUploadServer.ResolveDir(root, options.MediaDir), options.MediaPort, options.MediaMaxMb * 1024 * 1024)
        {
            ProjectRoot = root,
            CurrentRecordPath = () => router.Recorder is { Closed: false } rec ? rec.Path : null,
        };
    }
    catch (ArgumentException ex)
    {
        Console.Error.WriteLine(ex.Message);
        return 2;
    }
    media.Log += msg => Console.WriteLine($"  [media] {msg}");
    if (media.TryStart(out var mediaError))
        Console.WriteLine($"  錄影上傳:{media.Prefix!.Replace("*", "0.0.0.0")}media/(POST start/chunk/stop;目錄 {RepositoryPaths.ToProjectRelative(media.MediaDir, root)},每段上限 {options.MediaMaxMb} MB;只接受本機/直連網段)");
    else
    {
        // 錄影為選配:埠被占用(例如同機第二個核心程序)不影響練習,錄影停用,核心照常執行(教官站錄影面板會顯示無法連線)
        Console.WriteLine($"  埠 {options.MediaPort} 被占用或無法監聽({mediaError}):錄影上傳未啟動(錄影停用),核心照常執行;以 --media-port 改埠或 --no-media 關閉");
        await media.DisposeAsync();
        media = null;
    }
}

UdpStateBus? bus = null;
if (options.EnableUdpBus)
{
    bus = new UdpStateBus(options.MulticastGroup, options.MulticastPort);
    Console.WriteLine($"  UDP 狀態匯流排:{options.MulticastGroup}:{options.MulticastPort}(JSON,25 Hz)");
}

// NMEA 閘道:UDP(單播 127.0.0.1 + --nmea-target、多播)與/或檔案(--nmea-file;驗收工具 simosa_brm.nmea_check 與 OpenCPN 離線重播);
// 起始 UTC 跟隨引擎(startUtc = null):loadScenario 後與新情境的 state.utc 同步
NmeaGateway? nmea = null;
if (options.EnableNmea || options.NmeaFile is not null)
{
    var sinks = new List<INmeaSink>(2);
    if (options.EnableNmea)
    {
        var endpoints = new List<IPEndPoint>
        {
            new(IPAddress.Loopback, options.NmeaPort),
            new(IPAddress.Parse(options.NmeaMulticastGroup), options.NmeaMulticastPort),
        };
        endpoints.AddRange(options.NmeaTargets);
        sinks.Add(new UdpNmeaSender(endpoints, options.NmeaBind));
        Console.WriteLine($"  NMEA 0183:udp://127.0.0.1:{options.NmeaPort} 與 {options.NmeaMulticastGroup}:{options.NmeaMulticastPort}{(options.NmeaTargets.Count > 0 ? $" 與 {string.Join("、", options.NmeaTargets)}" : "")}{(options.NmeaBind is { } bind ? $"(綁定 {bind})" : "")}(HDT/THS/ROT/RSA 10 Hz,GGA/RMC/VTG/VBW/DPT/MWV/ALR/ALF 1 Hz,ALC 每 30 s 與清單改變時,指示值;目標 TTM 1 Hz、AIS VDM 位置 10 s/靜態 6 min,自船 VDO 同週期(情境 ship.mmsi 或 particulars.mmsi),起始 UTC 跟隨引擎,目前 {startUtc:O})");
    }
    if (options.NmeaFile is { } nmeaFileOption)
    {
        try
        {
            var nmeaFile = new FileNmeaSink(FileNmeaSink.Resolve(root, nmeaFileOption));
            sinks.Add(nmeaFile);
            Console.WriteLine($"  NMEA 檔案:{RepositoryPaths.ToProjectRelative(nmeaFile.Path, root)}(與 UDP 相同句型,每句 CR LF)");
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine(ex.Message);
            return 2;
        }
    }
    nmea = new NmeaGateway(engine, sinks.Count == 1 ? sinks[0] : new CompositeNmeaSink(sinks));
    nmea.Log += msg => Console.WriteLine($"  NMEA:{msg}");
}

// 內建 VHF 角色扮演頻道(docs/design/vhf-roleplay.md):獨立 WebSocket 轉送 PTT 語音/文字/DSC;通話結束、文字、DSC 寫紀錄 vhf 行(帶外、不進雜湊)
// 並以事件框送教官站(source "vhf",與 scenarioLoadRejected 相同的帶外途徑)
VhfRelayServer? vhf = null;
if (options.EnableVhf)
{
    vhf = new VhfRelayServer(options.VhfPort);
    vhf.Log += msg => Console.WriteLine($"  [vhf] {msg}");
    vhf.Logged += entry =>
    {
        var ev = entry.ToEvent(engine.Tick, engine.Time);
        router.Recorder?.WriteVhf(ev);
        ws?.PublishEvent(ContractJson.SerializeToUtf8Bytes(new { type = "event", @event = ev }));
    };
    if (vhf.TryStart(out var vhfError))
        Console.WriteLine($"  VHF 角色扮演:{vhf.Prefix!.Replace("http://", "ws://").Replace("*", "0.0.0.0")}(頻道 {string.Join("/", VhfRelayServer.Channels)};PTT 語音 webm/opus、文字、DSC;通話寫紀錄 vhf 行)");
    else
    {
        // VHF 為選配:埠被占用等啟動失敗只提示,核心照常執行(學員站/教官站面板顯示「未連線」)
        Console.WriteLine($"  埠 {options.VhfPort} 被占用或無法監聽({vhfError}):VHF 角色扮演未啟動,核心照常執行;以 --vhf-port 改埠或 --no-vhf 關閉");
        await vhf.DisposeAsync();
        vhf = null;
    }
}

OwnShipState? latest = null;
engine.Broadcast += (e, state) =>
{
    latest = state;
    if (ws is null && bus is null) return;
    var frame = ContractJson.SerializeToUtf8Bytes(state);
    ws?.Publish(frame);
    bus?.Publish(frame);
};
// 事件框與結束時的評估框(情境引擎設計第 5.2 節)
engine.EventRaised += (e, ev) =>
{
    if (ws is null) return;
    ws.PublishEvent(ContractJson.SerializeToUtf8Bytes(new { type = "event", @event = ev }));
    if (ev.Kind == SimEventKinds.ExerciseEnded && e.LatestSummary is { } summary)
        ws.PublishEvent(ContractJson.SerializeToUtf8Bytes(new { type = "assessment", final = summary.Final, summary }));
};
// 情境載入被拒(不進紀錄與雜湊的帶外事件):以同樣的事件框送教官站,教官站據此把載入標為失敗並顯示問題清單
engine.ScenarioLoadRejected += (_, ev) => ws?.PublishEvent(ContractJson.SerializeToUtf8Bytes(new { type = "event", @event = ev }));

if (options.Duration > 0)
    engine.Stepped += e => { if (e.Time >= options.Duration) shutdown.Request("duration"); };
if (stopFile is not null)
{
    if (stopFile.RemovedStale) Console.WriteLine($"  已刪除殘留的停止檔:{stopFile.Path}");
    Console.WriteLine($"  停止檔:{stopFile.Path}(每秒檢查,存在即正常結束並寫完紀錄 footer;stop-all 腳本寫入)");
    _ = stopFile.RunAsync(TimeSpan.FromSeconds(1), () => shutdown.Request("stopFile"), shutdown.Token);
}
shutdown.Requested += reason => Console.WriteLine($"收到停止請求({reason}),結束中…");
// 關機診斷(2026-12-05 Windows CI 的關機時間測試失敗;推定原因在測試程序(吃 CPU 的測試佔住集區與 CPU),測試端已加兩道防線 —— 集區下限與不平行的 collection,見 tests/SimCore.Tests/TestThreadPoolFloor.cs、WallClockBoundCollection.cs;不保證不再發生,診斷保留,再慢時直接看得到):記下停止請求的時間,關機各階段耗時見下方「關機各階段耗時」
var shutdownRequestedAt = 0L;
shutdown.Requested += _ => Interlocked.CompareExchange(ref shutdownRequestedAt, System.Diagnostics.Stopwatch.GetTimestamp(), 0);

var runner = new RealtimeRunner(engine);
var thread = new Thread(() => runner.Run(shutdown.Token)) { Name = "SimCore", IsBackground = true };
thread.Start();
Console.WriteLine("執行中(Ctrl+C / SIGTERM / 停止檔 / shutdown 指令結束)…");

var lastTick = 0L;
while (!shutdown.IsRequested)
{
    try { await Task.Delay(1000, shutdown.Token); } catch (OperationCanceledException) { break; }
    var s = latest;
    if (s is null) continue;
    var rate = s.Tick - lastTick;
    lastTick = s.Tick;
    Console.WriteLine(
        $"t={s.T,8:F1}s  HDG {s.Heading,6:F1}  COG {s.Cog,6:F1}  SOG {s.Sog,5:F1}kn  STW {s.Stw,5:F1}  ROT {s.Rot,6:F1}  舵 {s.Rudder,5:F1}/{s.RudderOrder,5:F1}  rpm {s.Rpm,6:F1}  {s.Telegraph}  UKC {s.DepthBelowKeel,5:F1}m  ×{engine.TimeScale:F1}{(engine.Frozen ? " 凍結" : "")}  steps/s {rate}  ws {ws?.ClientCount ?? 0}{(runner.DroppedSteps > 0 ? $"  掉拍 {runner.DroppedSteps}" : "")}{(s.Targets is { Count: > 0 } tg ? $"  目標 {tg.Count}(最近 {tg.MinBy(x => x.RangeNm)!.Id} {tg.Min(x => x.RangeNm):F2} nm,CPA {tg.MinBy(x => x.CpaNm)!.CpaNm:F2} nm)" : "")}{(s.Flags?.Collision == true ? "  碰撞" : "")}{(s.Alerts is { Count: > 0 } al ? $"  警報 {al.Count}(未確認 {al.Count(a => a.State is SimosaBRM.SimCore.Alerts.AlertState.ActiveUnacknowledged or SimosaBRM.SimCore.Alerts.AlertState.ActiveSilenced or SimosaBRM.SimCore.Alerts.AlertState.RectifiedUnacknowledged)}{(al.Any(a => a.Audible) ? ",聲響" : "")})" : "")}{(s.Bnwas is { Active: true } bn ? $"  BNWAS {bn.Stage}/{bn.RemainingS:F0}s" : "")}{(s.Tugs is { Count: > 0 } tgs ? $"  拖船 {string.Join(" ", tgs.Select(t => $"{t.Id}:{t.Status}/{t.ForceT:F0}t@{t.DirectionDeg:F0}°"))}" : "")}{(s.Anchors?.Where(a => a.Status != "stowed").ToList() is { Count: > 0 } ans ? $"  錨 {string.Join(" ", ans.Select(a => $"{a.Side}:{a.Status}/{a.LengthShackles:F1}節/{a.TensionT:F1}t"))}" : "")}{(s.Berth is { } bst && (bst.Contacts.Count > 0 || bst.QuayContact) ? $"  碰墊 {bst.Contacts.Count}{(bst.QuayContact ? " 硬接觸" : "")}" : "")}{(s.Truth is { } tr && (Math.Abs(tr.HeadingErrorDeg) > 0.05 || tr.PositionErrorM > 1) ? $"  [真值 HDG {tr.Heading:F1} 誤差 {tr.HeadingErrorDeg:+0.0;-0.0}° / {tr.PositionErrorM:F0} m]" : "")}");
}

// 關機各階段的時間戳(診斷用;只讀時間,不改變任何步驟與順序)
var phaseLoopExited = System.Diagnostics.Stopwatch.GetTimestamp();
var joined = thread.Join(TimeSpan.FromSeconds(2));
var phaseJoined = System.Diagnostics.Stopwatch.GetTimestamp();
// shutdown 指令的語意:先結束練習(定稿 summary、發 exerciseEnded 並寫入紀錄)再寫 footer;引擎執行緒已停,主執行緒可安全套用
if (joined && shutdown.EndExerciseRequested && !engine.Ended)
{
    engine.Enqueue(SimCommand.EndExercise(shutdown.Reason ?? "shutdown"));
    engine.ProcessPendingCommands();
}
var phaseExerciseEnded = System.Diagnostics.Stopwatch.GetTimestamp();
nmea?.Dispose();
bus?.Dispose();
var phaseUdpClosed = System.Diagnostics.Stopwatch.GetTimestamp();
// 錄影上傳端先停:尚未 stop 的錄影在紀錄關閉前定稿(stopReason = hostShutdown),不留 .part。
// 各網路端的關閉都有上限並記錄耗時:任何一步卡住都不可擋住下面的「寫紀錄 footer」
//(Windows 上曾因 HttpListener.Stop() 在仍有 WebSocket 客戶端時不返回,核心被 stop-all 逾時強制結束、紀錄沒有 footer)
static async Task CloseBoundedAsync(string name, IAsyncDisposable? server)
{
    if (server is null) return;
    var sw = System.Diagnostics.Stopwatch.StartNew();
    var done = true;
    try { await server.DisposeAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(4)); }
    catch (TimeoutException) { done = false; }
    catch (Exception ex) { Console.WriteLine($"  {name} 關閉時發生例外:{ex.Message}"); }
    if (!done || sw.ElapsedMilliseconds >= 500)
        Console.WriteLine($"  {name} {(done ? "已關閉" : "關閉逾時(4 s),不再等待")}({sw.ElapsedMilliseconds} ms)");
}
// 三個網路端同時關閉(彼此獨立;都在下面關閉紀錄之前完成或逾時):最壞情況由 3 × 4 s 降為 4 s,加上停止檔輪詢(≤ 1 s)與
// 引擎執行緒 Join(≤ 2 s)仍低於 stop-all 腳本的等待上限(10 s)— 逐一關閉時三個都逾時會超過上限,核心被強制結束、紀錄沒有 footer
await Task.WhenAll(
    CloseBoundedAsync("錄影上傳端", media),
    CloseBoundedAsync("VHF 頻道", vhf),
    CloseBoundedAsync("狀態 WebSocket", ws));
var phaseServersClosed = System.Diagnostics.Stopwatch.GetTimestamp();
if (router.Recorder is { } recorder)
{
    var footer = recorder.Closed ? recorder.Footer! : recorder.Close();
    Console.WriteLine($"紀錄已關閉:{recorder.Path}(tick {footer.FinalTick},狀態雜湊 {footer.StateHash[..16]}…,檔案 SHA-256 {footer.Sha256[..16]}…,summary 行 {footer.SummaryLines})");
}
var phaseFooterWritten = System.Diagnostics.Stopwatch.GetTimestamp();
shutdown.MarkFinished();
// 關機診斷(2026-12-05 Windows CI:shutdown ack → 程序結束 1624 ms,上限 1.5 s;推定為測試程序佔滿 4 個核心、主控程序分不到 CPU,Windows 上沒有直接證據 —— 同 CI 另四次取樣 ack → 結束 106–165 ms;量牆上時間的測試已改為不平行執行,這是第二道防線,不保證不再發生):整個關機流程(停止請求 → footer 寫完)≥ 500 ms 時
// 印一行各階段耗時與執行緒集區狀態,下一次 CI 的測試輸出(HostGracefulStopTests 附上 stdout 尾段)就看得到是哪一步慢;不到 500 ms 不印(平常的輸出不變)。
// 這一行印在 shutdown.MarkFinished() 之後(審查 F3:ProcessExit 處理常式等的是 MarkFinished,診斷輸出不擋在它前面);各階段的時間戳在那之前已讀好。
// 用字避開其他工具解析 stdout 的字樣(「不再等待」「已關閉(」「紀錄已關閉」「結束(原因」「收到停止請求」、行首 t=、steps/s、無法監聽)。
{
    var requestedAt = Interlocked.Read(ref shutdownRequestedAt);
    var shutdownBegin = requestedAt != 0 && requestedAt <= phaseLoopExited ? requestedAt : phaseLoopExited;
    static long PhaseMs(long from, long to) => (long)System.Diagnostics.Stopwatch.GetElapsedTime(from, to).TotalMilliseconds;
    var totalMs = PhaseMs(shutdownBegin, phaseFooterWritten);
    if (totalMs >= 500)
    {
        ThreadPool.GetAvailableThreads(out var availableWorkers, out var availableIo);
        ThreadPool.GetMinThreads(out var minWorkers, out var minIo);
        Console.WriteLine($"  關機各階段耗時(合計 {totalMs} ms):停止請求 → 主迴圈醒來 {(requestedAt != 0 ? $"{PhaseMs(shutdownBegin, phaseLoopExited)} ms" : "(未記到請求時間)")}、"
            + $"引擎執行緒 Join {PhaseMs(phaseLoopExited, phaseJoined)} ms{(joined ? "" : "(2 s 內未結束)")}、結束練習 {PhaseMs(phaseJoined, phaseExerciseEnded)} ms、"
            + $"NMEA/UDP {PhaseMs(phaseExerciseEnded, phaseUdpClosed)} ms、三個網路端關閉 {PhaseMs(phaseUdpClosed, phaseServersClosed)} ms、寫紀錄 footer {PhaseMs(phaseServersClosed, phaseFooterWritten)} ms;"
            + $"執行緒集區 ThreadCount {ThreadPool.ThreadCount}、PendingWorkItemCount {ThreadPool.PendingWorkItemCount}、可用工作執行緒 {availableWorkers} / 下限 {minWorkers}(IOCP 可用 {availableIo} / 下限 {minIo})、ProcessorCount {System.Environment.ProcessorCount}");
    }
}
if (engine.LatestSummary is { } finalSummary)
    Console.WriteLine($"評估摘要:分數 {finalSummary.Assessment.Score:F0}/{finalSummary.Assessment.PassMark:F0},{(finalSummary.Assessment.Passed ? "通過" : "未通過")}{(finalSummary.Assessment.HardFailed ? "(硬性失敗)" : "")};事件 {finalSummary.Events.Total}");
Console.WriteLine($"結束(原因:{shutdown.Reason ?? "未知"})。");
return 0;
