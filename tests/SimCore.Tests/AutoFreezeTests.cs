using System.Text.Json;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Physics.External;
using SimosaBRM.SimCore.Recording;
using SimosaBRM.SimCore.Traffic;
using Xunit;
using static SimosaBRM.SimCore.Tests.ExternalForceTestSupport;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 擱淺 / 碰撞自動凍結(第四十四輪;規劃書第 9 章教官站「擱淺/碰撞偵測與自動凍結」、評估者指引 4.2「安全凍結」;
/// <see cref="EngineOptions.AutoFreeze"/>):三種原因各自凍結、只看轉態、恢復後不再凍結、同一步結束練習時以結束為準、
/// 關閉時不凍結;講評的凍結次數只算帶領者 / 教官按的;紀錄標頭 autoFreeze 與重播。
/// </summary>
public class AutoFreezeTests
{
    private static readonly EngineOptions On = new() { AutoFreeze = true };

    private static double ShallowDepth() => 1.0;

    /// <summary>以 setEnvironment 把水深改成 1 m:下一步 UKC ≤ 0 → 擱淺(第四十二輪 walkthrough 的作法)。</summary>
    private static void MakeShallow(SimulationEngine e)
    {
        e.Enqueue(SimCommand.SetEnvironment(waterDepth: ShallowDepth()));
        e.ProcessPendingCommands();
    }

    /// <summary>目前的講評摘要 general(凍結中 LatestSummary 停在上一個整秒,這裡現算)</summary>
    private static Assessment.SummaryGeneral General(SimulationEngine e) => e.Assessment!.BuildSummary(e.Tick, final: false).General;

    /// <summary>推進到指定秒數,凍結了就停(TestData.RunTo 在凍結中不會結束)。</summary>
    private static void RunToOrFrozen(SimulationEngine e, double seconds)
    {
        var target = (long)Math.Round(seconds / e.Dt);
        while (e.Tick < target && !e.Frozen) e.Step();
    }

    private static SimEvent Single(List<SimEvent> events, string kind) => Assert.Single(events, x => x.Kind == kind);

    [Fact]
    public void GroundingFreezesAtTheEndOfThatStepAndResumeDoesNotFreezeAgain()
    {
        var e = TestData.MinimalEngine(speedKn: 6, options: On);
        var events = TestData.Capture(e);
        TestData.RunTo(e, 2);
        MakeShallow(e);
        RunToOrFrozen(e, 2.1);
        Assert.True(e.Aground);
        Assert.True(e.Frozen);
        Assert.Equal("grounding", e.AutoFreezeCause);
        Assert.Equal("grounding", e.BuildState().Flags!.AutoFreezeCause);

        // 事件順序:觸發事件 → frozen(autoFreeze),同一 tick
        var g = Single(events, SimEventKinds.Grounding);
        var f = Single(events, SimEventKinds.Frozen);
        Assert.Equal(g.Tick, f.Tick);
        Assert.True(f.Seq > g.Seq);
        Assert.Equal(SimEventSources.Engine, f.Source);
        Assert.Equal(SimulationEngine.AutoFreezeReason, f.Message);
        Assert.Equal("autoFreeze", f.DataString("reason"));
        Assert.Equal("grounding", f.DataString("cause"));
        Assert.NotNull(f.DataNumber("ukc_m"));

        // 凍結中模擬時間不前進
        var tick = e.Tick;
        e.Run(100);
        Assert.Equal(tick, e.Tick);

        // 恢復:原因清除;仍在擱淺中(Aground 不清除)→ 不再凍結
        e.Enqueue(SimCommand.Resume());
        e.Step();
        Assert.False(e.Frozen);
        Assert.Null(e.AutoFreezeCause);
        Assert.Null(e.BuildState().Flags!.AutoFreezeCause);
        TestData.RunTo(e, 12);
        Assert.False(e.Frozen);
        Assert.Single(events, x => x.Kind == SimEventKinds.Frozen);
        Assert.Single(events, x => x.Kind == SimEventKinds.Resumed);

        // 講評:帶領者沒按過凍結 → freezes 0;自動凍結另計
        var gen = General(e);
        Assert.Equal(0, gen.Freezes);
        Assert.Equal(1, gen.AutoFreezes);
        Assert.Equal(new Dictionary<string, int> { ["grounding"] = 1 }, gen.AutoFreezeCauses);
    }

    [Fact]
    public void CollisionWithATargetFreezesWithTheTargetId()
    {
        var sc = TrafficTests.CalmScenario(TrafficTests.Target("WALL", 0, 300, 90, 0));
        var e = new SimulationEngine(TestData.Fsb1(), sc, options: On);
        var events = TestData.Capture(e);
        var guard = 0;
        while (!e.Frozen && guard++ < 50 * 120) e.Step();
        Assert.True(e.Collision);
        Assert.True(e.Frozen);
        Assert.Equal("collision", e.AutoFreezeCause);
        var c = Single(events, TrafficEventKinds.Collision);
        var f = Single(events, SimEventKinds.Frozen);
        Assert.Equal(c.Tick, f.Tick);
        Assert.True(f.Seq > c.Seq);
        Assert.Equal("collision", f.DataString("cause"));
        Assert.Equal("WALL", f.DataString("targetId"));

        // 恢復後船體仍相交:TrafficManager 一次練習只發一次 collision → 不再凍結
        e.Enqueue(SimCommand.Resume());
        e.Run(50 * 5);
        Assert.False(e.Frozen);
        Assert.Single(events, x => x.Kind == SimEventKinds.Frozen);
        Assert.Equal(new Dictionary<string, int> { ["collision"] = 1 }, General(e).AutoFreezeCauses);
    }

    private static SimulationEngine AlongsideWithOptions(double v0, bool fenders, double y, EngineOptions options)
        => new(TestData.Fsb1(), Sc(LinearBerthYaml(fenders), x: 0, y: y, headingDeg: 90, currentSet: 0, currentDriftKn: Units.MpsToKn(v0)),
            (_, _) => new PointMassDynamics(PointMassKg, PointMassKg * 625.0),
            new EngineOptions { AutoSnapshotIntervalTicks = 0, AutoFreeze = options.AutoFreeze });

    [Fact]
    public void QuayHardContactFreezesButNormalFenderContactDoesNot()
    {
        // 沒有碰墊、左舷距碼頭面 0.2 m、0.1 m/s 靠向碼頭 → 碼頭硬接觸
        var e = AlongsideWithOptions(0.1, fenders: false, y: 20.8, On);
        var events = TestData.Capture(e);
        var guard = 0;
        while (!e.Frozen && guard++ < 50 * 20) e.Step();
        var q = Single(events, SimEventKinds.QuayContact);
        var f = Single(events, SimEventKinds.Frozen);
        Assert.Equal(q.Tick, f.Tick);
        Assert.Equal("quayContact", e.AutoFreezeCause);
        Assert.Equal("quayContact", f.DataString("cause"));
        Assert.Equal("TB", f.DataString("berthId"));

        // 有碰墊:正常的碰墊接觸(fenderContact)不凍結
        var e2 = AlongsideWithOptions(0.15, fenders: true, y: 19.5, On);
        var events2 = TestData.Capture(e2);
        RunTo(e2, 30);
        Assert.Contains(events2, x => x.Kind == SimEventKinds.FenderContact);
        Assert.DoesNotContain(events2, x => x.Kind == SimEventKinds.QuayContact);
        Assert.DoesNotContain(events2, x => x.Kind == SimEventKinds.Frozen);
        Assert.False(e2.Frozen);
    }

    [Fact]
    public void OffByDefaultAndWhenDisabled()
    {
        foreach (var options in new EngineOptions?[] { null, new EngineOptions { AutoFreeze = false } })
        {
            var e = TestData.MinimalEngine(speedKn: 6, options: options);
            var events = TestData.Capture(e);
            TestData.RunTo(e, 2);
            MakeShallow(e);
            TestData.RunTo(e, 4);
            Assert.True(e.Aground);
            Assert.False(e.Frozen);
            Assert.Null(e.AutoFreezeCause);
            Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.Frozen);
            Assert.Null(General(e).AutoFreezes);
            Assert.Null(General(e).AutoFreezeCauses);
        }
    }

    [Fact]
    public void AlreadyFrozenOrEndedInTheSameStepRaisesNoAutoFreeze()
    {
        // 時間表在擱淺那一步(整秒)就結束練習:以結束為準,不另發自動凍結
        var e = TestData.MinimalEngine("""
            timeline:
              - id: groundEnd
                when: { type: event, kind: grounding }
                actions:
                  - endExercise: { reason: 擱淺 }
            """, speedKn: 6, options: On);
        var events = TestData.Capture(e);
        TestData.RunTo(e, 3.98); // tick 199
        MakeShallow(e);
        e.Step();                // tick 200:擱淺與每秒的評估步同一步
        Assert.Equal(200, e.Tick);
        Assert.True(e.Ended);
        Assert.Contains(events, x => x.Kind == SimEventKinds.Grounding && x.Tick == 200);
        Assert.Contains(events, x => x.Kind == SimEventKinds.ExerciseEnded && x.Tick == 200);
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.Frozen);
        Assert.Null(e.AutoFreezeCause);
        Assert.Null(e.BuildState().Flags!.AutoFreezeCause);
        Assert.Null(e.LatestSummary!.General.AutoFreezes);
    }

    [Fact]
    public void ResumeFromAutoFreezeThenScenarioEndsAfterItsDelay()
    {
        // 情境「擱淺後 2 s 結束練習」(E06、E13 等的 groundingEnd):先自動凍結;按恢復後 2 s 練習結束
        var e = TestData.MinimalEngine("""
            timeline:
              - id: groundingEnd
                delay_s: 2
                when: { type: event, kind: grounding }
                actions:
                  - endExercise: { reason: 擱淺 }
            """, speedKn: 6, options: On);
        var events = TestData.Capture(e);
        TestData.RunTo(e, 2);
        MakeShallow(e);
        RunToOrFrozen(e, 2.1);
        Assert.True(e.Frozen);
        Assert.False(e.Ended);
        e.Run(50 * 10);              // 凍結中不前進,時間表也不前進
        Assert.False(e.Ended);
        e.Enqueue(SimCommand.Resume());
        var guard = 0;
        while (!e.Ended && guard++ < 50 * 10) e.Step();
        Assert.True(e.Ended);
        var g = Single(events, SimEventKinds.Grounding);
        var end = Single(events, SimEventKinds.ExerciseEnded);
        Assert.InRange(end.T - g.T, 1.9, 3.1);
        Assert.Null(e.AutoFreezeCause);
    }

    [Fact]
    public void FreezeCountsOnlyWhatTheLeaderPressed()
    {
        var e = TestData.MinimalEngine(speedKn: 6, options: On);
        // 載入情境時教官站自動送的凍結(reason scenarioLoad)不算
        e.Enqueue(new SimCommand { Type = SimCommandType.Freeze, Args = SimCommand.Obj(new { reason = "scenarioLoad" }) });
        e.Enqueue(SimCommand.Resume());
        e.ProcessPendingCommands();
        TestData.RunTo(e, 1);
        // 帶領者按的凍結照算
        e.Enqueue(SimCommand.Freeze());
        e.Enqueue(SimCommand.Resume());
        e.ProcessPendingCommands();
        TestData.RunTo(e, 2);
        // 時間倍率 0 照算(與 freeze 同路徑)
        e.Enqueue(SimCommand.TimeScale(0));
        e.Enqueue(SimCommand.Resume());
        e.ProcessPendingCommands();
        TestData.RunTo(e, 3);
        // 客戶端假冒 autoFreeze 原因的 freeze 指令:不是核心發的,照帶領者的凍結算
        e.Enqueue(new SimCommand { Type = SimCommandType.Freeze, Args = SimCommand.Obj(new { reason = "autoFreeze" }) });
        e.Enqueue(SimCommand.Resume());
        e.ProcessPendingCommands();
        TestData.RunTo(e, 4);
        MakeShallow(e);
        RunToOrFrozen(e, 4.1);
        Assert.True(e.Frozen);
        var gen = General(e);
        Assert.Equal(3, gen.Freezes);
        Assert.Equal(1, gen.AutoFreezes);
    }

    [Fact]
    public void RewindClearsTheCauseAndRegroundingFreezesAgain()
    {
        var e = TestData.MinimalEngine(speedKn: 6, options: new EngineOptions { AutoFreeze = true, AutoSnapshotIntervalTicks = 50 });
        var events = TestData.Capture(e);
        TestData.RunTo(e, 2.5);
        MakeShallow(e);
        RunToOrFrozen(e, 2.6);
        Assert.Equal("grounding", e.AutoFreezeCause);
        // 倒帶到最近的自動快照(2 s;擱淺前):Aground 回到 false、原因清除(凍結照教官指令路徑保留)
        e.Enqueue(SimCommand.Restore());
        e.ProcessPendingCommands();
        Assert.False(e.Aground);
        Assert.Null(e.AutoFreezeCause);
        e.Enqueue(SimCommand.Resume());
        e.Step();
        // 水深仍是 1 m(setEnvironment 不隨快照還原時)或已還原:兩者都以「再擱淺就再凍結」為準
        RunToOrFrozen(e, 3);
        if (!e.Frozen) MakeShallow(e);
        var guard = 0;
        while (!e.Frozen && guard++ < 50 * 5) e.Step();
        Assert.True(e.Aground);
        Assert.Equal("grounding", e.AutoFreezeCause);
        Assert.Equal(2, events.Count(x => x.Kind == SimEventKinds.Frozen && x.Message == SimulationEngine.AutoFreezeReason));
    }

    [Fact]
    public void RecordHeaderCarriesAutoFreezeAndReplayFollowsIt()
    {
        foreach (var on in new[] { true, false })
        {
            var e = TestData.MinimalEngine(speedKn: 6, options: new EngineOptions { AutoFreeze = on });
            var path = Path.Combine(TestData.TestRecordsDirectory, $"auto-freeze-{on}-{Guid.NewGuid():N}.jsonl");
            var w = new RecordWriter(path, e);
            TestData.RunTo(e, 2);
            e.Enqueue(SimCommand.SetEnvironment(waterDepth: ShallowDepth()));
            RunToOrFrozen(e, 3);
            Assert.Equal(on, e.Frozen);
            if (on)
            {
                e.Enqueue(SimCommand.Resume());
                e.Step();
            }
            TestData.RunTo(e, 6);
            w.Close();
            try
            {
                using (var doc = JsonDocument.Parse(File.ReadLines(path).First()))
                {
                    var has = doc.RootElement.TryGetProperty("autoFreeze", out var v);
                    Assert.Equal(on, has);
                    if (on) Assert.True(v.GetBoolean());
                }
                var replayedFrozen = new List<SimEvent>();
                var r = Replayer.Replay(path, TestData.Ship, configure: eng => eng.EventRaised += (_, ev) => { if (ev.Kind == SimEventKinds.Frozen) replayedFrozen.Add(ev); });
                Assert.True(r.IntegrityOk);
                Assert.True(r.HashMatches, $"{r.ExpectedHash} vs {r.ActualHash}");
                Assert.Equal(on ? 1 : 0, replayedFrozen.Count);
            }
            finally { File.Delete(path); }
        }
    }

    [Fact]
    public void OldRecordWithoutTheHeaderFieldReplaysWithoutAutoFreeze()
    {
        // 舊紀錄(沒有自動凍結、標頭沒有 autoFreeze):擱淺後照常往前跑、之後還有指令。重播依標頭 = 關 → 雜湊相同。
        // 同一份紀錄的標頭若寫成 autoFreeze: true,重播會在擱淺那一步凍結、等不到後面的 tick → 中止;證明 --replay 依標頭建立引擎,不是一律開。
        //(凍結本身不改物理:凍結中 tick 不前進,指令帶 tick,所以開著自動凍結錄、緊接著恢復的紀錄,拿掉標頭欄位重播,狀態雜湊仍然相同)
        var e = TestData.MinimalEngine(speedKn: 6);
        var path = Path.Combine(TestData.TestRecordsDirectory, $"auto-freeze-old-{Guid.NewGuid():N}.jsonl");
        var w = new RecordWriter(path, e);
        TestData.RunTo(e, 2);
        e.Enqueue(SimCommand.SetEnvironment(waterDepth: ShallowDepth()));
        TestData.RunTo(e, 4);
        Assert.True(e.Aground);
        Assert.False(e.Frozen);
        e.Enqueue(SimCommand.Rudder(10));
        TestData.RunTo(e, 6);
        w.Close();
        var forced = path + ".forced.jsonl";
        try
        {
            var lines = File.ReadAllLines(path);
            Assert.DoesNotContain("\"autoFreeze\"", lines[0], StringComparison.Ordinal);
            var r = Replayer.Replay(path, TestData.Ship);
            Assert.True(r.IntegrityOk);
            Assert.True(r.HashMatches, $"{r.ExpectedHash} vs {r.ActualHash}");

            lines[0] = lines[0].Replace("{\"kind\":\"header\",", "{\"kind\":\"header\",\"autoFreeze\":true,", StringComparison.Ordinal);
            Assert.Contains("\"autoFreeze\":true", lines[0], StringComparison.Ordinal);
            File.WriteAllLines(forced, lines);
            var f = Replayer.Replay(forced, TestData.Ship);
            Assert.False(f.HashMatches);
            Assert.NotNull(f.Warning);
            Assert.Contains("凍結", f.Warning, StringComparison.Ordinal);
            Assert.True(f.FinalTick < r.FinalTick);
        }
        finally { File.Delete(path); File.Delete(forced); }
    }
}
