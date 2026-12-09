using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Physics;
using SimosaBRM.SimCore.Ship;

namespace SimosaBRM.SimCore.Recording;

public sealed record ReplayResult
{
    public required string Path { get; init; }
    public required bool IntegrityOk { get; init; }
    public required string? ExpectedHash { get; init; }
    public required string ActualHash { get; init; }
    public required long FinalTick { get; init; }
    public required long InputsReplayed { get; init; }
    public required string DynamicsRecorded { get; init; }
    public required string DynamicsUsed { get; init; }
    public string? Warning { get; init; }
    public bool HashMatches => ExpectedHash is not null && string.Equals(ExpectedHash, ActualHash, StringComparison.OrdinalIgnoreCase);
    /// <summary>紀錄中的事件數</summary>
    public long EventsRecorded { get; init; }
    /// <summary>重播產生的事件數</summary>
    public long EventsReplayed { get; init; }
    /// <summary>事件序列(seq、kind、tick、itemId、targetId)逐一相同</summary>
    public bool EventSequenceMatches { get; init; }
    /// <summary>重播最終的 summary JSON 與紀錄最後一行 summary 相同(紀錄無 summary 時為 null)</summary>
    public bool? SummaryMatches { get; init; }
    /// <summary>重播產生的最終摘要(--rescore 時為新參數集的評分)</summary>
    public Assessment.AssessmentSummary? Summary { get; init; }
    /// <summary>事件序列第一個不一致處的描述</summary>
    public string? FirstEventMismatch { get; init; }
    /// <summary>操縱量測目標值來源:header(紀錄標頭)| file(目前檔案;舊紀錄或 --rescore)| null(情境未使用操縱量測)</summary>
    public string? ManoeuvreTargetsSource { get; init; }
    /// <summary>目標值相關提示(舊紀錄無標頭目標值而改讀目前檔案、目前檔案與標頭 sha256 不同等;不影響雜湊判定)</summary>
    public IReadOnlyList<string> Notes { get; init; } = Array.Empty<string>();
    /// <summary>事件序列第一個不一致處(結構化;<see cref="FirstEventMismatch"/> 的資料;事件數不同而前面都相同時 Index = 較短一方的長度、缺的一方為 null)</summary>
    public EventMismatch? FirstEventMismatchDetail { get; init; }
    /// <summary>紀錄標頭的數學函式指紋(2026.12.40 之前錄的紀錄沒有:null)</summary>
    public string? MathFingerprintRecorded { get; init; }
    /// <summary>本機的數學函式指紋</summary>
    public string MathFingerprintLocal { get; init; } = "";
    /// <summary>紀錄與本機的指紋比較(<see cref="Platform.MathFingerprint.Compare"/>;格式不正確或引數表版本不同時「無法比較」)</summary>
    public Platform.MathFingerprintComparison MathFingerprintComparison => Platform.MathFingerprint.Compare(MathFingerprintRecorded, MathFingerprintLocal);
    /// <summary>紀錄與本機的指紋相同 true、不同 false、紀錄沒有或無法比較(格式不正確、引數表版本不同)null</summary>
    public bool? MathFingerprintMatches => MathFingerprintComparison switch
    {
        Platform.MathFingerprintComparison.Same => true,
        Platform.MathFingerprintComparison.Different => false,
        _ => null,
    };
    /// <summary>評估摘要以相對容差(<see cref="SummaryComparison.RelativeTolerance"/>)比對(指紋不同時);false = 逐字比對</summary>
    public bool SummaryComparedWithTolerance { get; init; }
    /// <summary>判定(結束碼與結果行;<see cref="ReplayVerdicts.Decide"/>)</summary>
    public ReplayVerdict Verdict => ReplayVerdicts.Decide(IntegrityOk, HashMatches, EventSequenceMatches, MathFingerprintMatches,
        fingerprintIncomparable: MathFingerprintComparison is Platform.MathFingerprintComparison.Malformed or Platform.MathFingerprintComparison.VersionDiffers);
}

/// <summary>事件序列第一個不一致處:紀錄與重播在第 <see cref="Index"/> 個事件的 kind、tick、itemId(或 targetId);缺少的一方為 null。</summary>
public sealed record EventMismatch(int Index, string? RecordedKind, long? RecordedTick, string? RecordedItem, string? ReplayedKind, long? ReplayedTick, string? ReplayedItem);

/// <summary>
/// 重播:以紀錄檔標頭的情境重建引擎,依序在相同 tick 套用相同指令(與主控程序相同:在該 tick 推進前立即套用,倒帶指令因此立即生效),
/// 推進到相同 tick,結果雜湊必須與紀錄一致(規劃書第 5.1 節原則 1、第 14 章確定性驗收)。
/// 紀錄中若出現 <c>loadScenario</c> 指令(舊版紀錄;現行紀錄器在情境切換前關閉檔案、主控程序另開新檔),重播在該行中止並以 Warning 說明。
/// </summary>
public static class Replayer
{
    /// <summary>
    /// <paramref name="shipLoader"/> 依船舶 ID 提供 particulars;<paramref name="configure"/> 可在重播前掛上觀察者(例如再錄一份)。
    /// </summary>
    /// <param name="rescoreTargets">重新評分時讀目前的 trial_targets.json(而非紀錄標頭內嵌的目標值);<paramref name="rescore"/> 未給時
    /// 影子評估沿用標頭參數值,只換目標值</param>
    /// <param name="rescore">以另一參數集重新評分:物理、交通、時間表與雜湊仍依紀錄的原情境執行(雜湊與事件序列不變),
    /// 另以新參數集的門檻建立影子評估模組,<see cref="ReplayResult.Summary"/> 為其評分(情境引擎設計第 7.4 節)</param>
    /// <param name="localMathFingerprint">本機的數學函式指紋;null(預設)= <see cref="Platform.MathFingerprint.Short"/>(只有測試會給別的值)</param>
    public static ReplayResult Replay(string path, Func<string, ShipParticulars> shipLoader,
        Func<ShipParticulars, LoadingCondition, IShipDynamics>? dynamicsFactory = null,
        Action<SimulationEngine>? configure = null, Action<SimulationEngine>? onStep = null, Parameters.ParameterSet? rescore = null,
        bool rescoreTargets = false, string? localMathFingerprint = null)
    {
        var localFingerprint = localMathFingerprint ?? Platform.MathFingerprint.Short;
        // 重播不用快照行(只用標頭、指令、事件、footer 與 summary):不保留,以免整份紀錄的快照常駐於重播全程(第三十輪 ENG-C3)
        var rec = RecordReader.Read(path, includeSnapshots: false);
        var notes = new List<string>();
        var engine = CreateEngine(rec, shipLoader, dynamicsFactory, rescore, rescoreTargets, notes);
        configure?.Invoke(engine);
        if (onStep is not null) engine.Stepped += onStep;
        var replayedEvents = new List<SimEvent>();
        engine.EventRaised += (_, ev) => replayedEvents.Add(ev);

        string? warning = null;
        long replayed = 0;
        var aborted = false;
        foreach (var input in rec.Inputs)
        {
            if (!AdvanceTo(engine, input.Tick, ref warning)) { aborted = true; break; }
            if (input.Command.Type == SimCommandType.LoadScenario)
            {
                warning = $"紀錄在 tick {input.Tick} 切換情境(loadScenario),之後的內容屬於另一情境,無法由此紀錄重播;重播在該 tick 中止";
                aborted = true;
                break;
            }
            // 引擎 tick 已等於紀錄 tick:立即套用(與主控程序在該 tick 的 Step 開頭 / 凍結中直接套用等價,事件 tick 相同);
            // restore/reset 倒帶後,下一筆 input 的 AdvanceTo 才會從倒帶後的 tick 推進,指令各自套在紀錄的 tick
            engine.Enqueue(input.Command);
            engine.ProcessPendingCommands();
            replayed++;
        }
        if (!aborted && rec.Footer is { } f) AdvanceTo(engine, f.FinalTick, ref warning);

        // 事件序列比對(seq、kind、tick、itemId、targetId)
        var recorded = rec.Events.Select(e => e.Event).ToList();
        string? mismatch = null;
        EventMismatch? mismatchDetail = null;
        var n = Math.Min(recorded.Count, replayedEvents.Count);
        for (var i = 0; i < n; i++)
        {
            var a = recorded[i];
            var b = replayedEvents[i];
            if (a.Seq != b.Seq || a.Kind != b.Kind || a.Tick != b.Tick || a.ItemId != b.ItemId || a.TargetId != b.TargetId)
            {
                mismatch = $"事件 #{i}:紀錄 {a.Kind}@{a.Tick}({a.ItemId ?? a.TargetId}) / 重播 {b.Kind}@{b.Tick}({b.ItemId ?? b.TargetId})";
                mismatchDetail = new EventMismatch(i, a.Kind, a.Tick, a.ItemId ?? a.TargetId, b.Kind, b.Tick, b.ItemId ?? b.TargetId);
                break;
            }
        }
        if (mismatch is null && recorded.Count != replayedEvents.Count)
        {
            mismatch = $"事件數不同:紀錄 {recorded.Count} / 重播 {replayedEvents.Count}";
            var ra = n < recorded.Count ? recorded[n] : null;
            var rb = n < replayedEvents.Count ? replayedEvents[n] : null;
            mismatchDetail = new EventMismatch(n, ra?.Kind, ra?.Tick, ra?.ItemId ?? ra?.TargetId, rb?.Kind, rb?.Tick, rb?.ItemId ?? rb?.TargetId);
        }
        // 數學函式指紋(第四十輪):不同時摘要的數值以相對容差比(最後位元的差異不報成不一致);相同、紀錄沒有或無法比較
        // (格式不正確、引數表版本不同;審查後修正 F-B)時照舊逐字比
        var recordedFingerprint = rec.Header.MathFingerprint;
        var tolerant = Platform.MathFingerprint.Compare(recordedFingerprint, localFingerprint) == Platform.MathFingerprintComparison.Different;

        Assessment.AssessmentSummary? summary = null;
        bool? summaryMatches = null;
        if ((engine.RescoreAssessment ?? engine.Assessment) is { } assessment)
        {
            summary = engine.Ended ? assessment.LatestSummary : assessment.BuildSummary(engine.Tick, final: true);
            if (rec.Summary is { } recSummary && rescore is null && !rescoreTargets && summary is not null)
            {
                var recordedJson = ContractJson.Serialize(recSummary.Summary);
                var replayedJson = ContractJson.Serialize(summary);
                summaryMatches = string.Equals(recordedJson, replayedJson, StringComparison.Ordinal)
                    || (tolerant && SummaryComparison.EqualWithin(recordedJson, replayedJson, SummaryComparison.RelativeTolerance));
            }
        }

        return new ReplayResult
        {
            Path = path,
            IntegrityOk = rec.IntegrityOk,
            ExpectedHash = rec.Footer?.StateHash,
            ActualHash = engine.StateHash,
            FinalTick = engine.Tick,
            InputsReplayed = replayed,
            DynamicsRecorded = rec.Header.Dynamics,
            DynamicsUsed = engine.Dynamics.ModelName,
            Warning = warning ?? (rec.Header.Dynamics != engine.Dynamics.ModelName ? "動力學模型與紀錄不同,雜湊預期不一致" : null),
            EventsRecorded = recorded.Count,
            EventsReplayed = replayedEvents.Count,
            EventSequenceMatches = mismatch is null,
            FirstEventMismatch = mismatch,
            FirstEventMismatchDetail = mismatchDetail,
            SummaryMatches = summaryMatches,
            SummaryComparedWithTolerance = tolerant && summaryMatches is not null,
            MathFingerprintRecorded = recordedFingerprint,
            MathFingerprintLocal = localFingerprint,
            Summary = summary,
            ManoeuvreTargetsSource = engine.Assessment?.Manoeuvres is { Enabled: true } mt ? (mt.Targets?.Origin ?? "none") : null,
            Notes = notes,
        };
    }

    /// <summary>
    /// 依標頭情境重建引擎;<paramref name="rescore"/> 時引擎仍以標頭情境執行(物理/交通/時間表/雜湊不變),
    /// 另以新參數集代入標頭 parameterSet.resolved 的欄位得到重新評分情境,交給 <see cref="SimulationEngine.EnableRescore"/> 建立影子評估模組。
    /// </summary>
    /// <summary>
    /// 試俥目標值:標頭有 manoeuvreTargets 時以其內容建立引擎(<see cref="EngineOptions.ManoeuvreTargets"/>);<paramref name="rescoreTargets"/>
    /// 時影子評估改用目前檔案;舊紀錄(無此欄位)且情境使用操縱量測時退回讀目前檔案,並於 <paramref name="notes"/> 警告。
    /// </summary>
    public static SimulationEngine CreateEngine(RecordFile rec, Func<string, ShipParticulars> shipLoader,
        Func<ShipParticulars, LoadingCondition, IShipDynamics>? dynamicsFactory = null, Parameters.ParameterSet? rescore = null,
        bool rescoreTargets = false, List<string>? notes = null)
    {
        var scenario = rec.Header.Scenario;
        scenario.Validate();
        scenario.ParameterSetInfo = rec.Header.ParameterSet;
        var ship = shipLoader(scenario.Ship.Id);
        Assessment.ManoeuvreTargets? headerTargets = null;
        if (rec.Header.ManoeuvreTargets is { } mt)
        {
            if (!string.Equals(mt.ShipId, ship.Id, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException($"紀錄標頭 manoeuvreTargets 的船舶 {mt.ShipId} 與情境 {ship.Id} 不符");
            headerTargets = Assessment.ManoeuvreTargets.FromHeader(mt.Content, mt.Sha256, mt.Path);
            if (Assessment.ManoeuvreTargets.LoadCurrent(ship.Id) is { } current && !string.Equals(current.Sha256, mt.Sha256, StringComparison.OrdinalIgnoreCase))
                notes?.Add($"目前 {current.RelativePath} 已更新(sha256 {Short(current.Sha256)}… ≠ 紀錄 {Short(mt.Sha256)}…);重播使用紀錄標頭的目標值{(rescoreTargets ? ",重新評分使用目前檔案" : "(以 --rescore 改用目前檔案重新評分)")}");
        }
        else if (Assessment.ManoeuvreTracker.IsReferenced(scenario))
            notes?.Add($"紀錄標頭無試俥目標值(舊紀錄):改讀目前 {Assessment.ManoeuvreTargets.RelativePathFor(ship.Id)},目標值若已更新,摘要的操縱比較可能與紀錄不同");
        // 自動凍結依標頭(舊紀錄沒有 autoFreeze = 關;第四十四輪)
        var engine = new SimulationEngine(ship, scenario, dynamicsFactory, new EngineOptions { Dt = rec.Header.Dt, ManoeuvreTargets = headerTargets, AutoFreeze = rec.Header.AutoFreeze == true });
        if (rescore is not null || rescoreTargets)
        {
            Scenario.Scenario rescored;
            if (rescore is not null)
            {
                var info = rec.Header.ParameterSet ?? throw new InvalidDataException("紀錄無參數引用,無法重新評分");
                var node = System.Text.Json.Nodes.JsonNode.Parse(scenario.ToJson())!;
                var resolved = Parameters.ParameterResolver.Rescore(node, info.Resolved, rescore);
                rescored = Scenario.Scenario.FromJson(node.ToJsonString());
                rescored.ParameterSetInfo = rescore.ToInfo(resolved);
            }
            else
            {
                // 只換目標值:影子評估沿用標頭情境與參數值
                rescored = Scenario.Scenario.FromJson(scenario.ToJson());
                rescored.ParameterSetInfo = rec.Header.ParameterSet;
            }
            var current = rescoreTargets ? Assessment.ManoeuvreTargets.LoadCurrent(ship.Id) : null;
            if (rescoreTargets && current is null) notes?.Add($"找不到 {Assessment.ManoeuvreTargets.RelativePathFor(ship.Id)},重新評分沿用紀錄標頭的目標值");
            engine.EnableRescore(rescored, current);
        }
        return engine;

        static string Short(string sha) => sha.Length > 12 ? sha[..12] : sha;
    }

    /// <summary>推進到指定 tick;凍結且佇列已空時無法前進,回傳 false 並記錄警告。</summary>
    private static bool AdvanceTo(SimulationEngine engine, long tick, ref string? warning)
    {
        while (engine.Tick < tick)
        {
            var before = engine.Tick;
            engine.Step();
            if (engine.Tick == before && engine.Frozen && engine.PendingCommandCount == 0)
            {
                warning ??= $"紀錄在 tick {before} 凍結但後續事件要求 tick {tick},重播中止";
                return false;
            }
        }
        return true;
    }
}
