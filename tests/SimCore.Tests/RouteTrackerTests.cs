using SimosaBRM.SimCore.Assessment;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Geo;
using SimosaBRM.SimCore.Physics.Mmg;
using SimosaBRM.SimCore.Scenario;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>航跡保持演算法(情境引擎設計第 4.2 節):XTD 正負號、航段切換、不回退、最後一段只用半徑、走廊事件滯後、橫流解析解。</summary>
public class RouteTrackerTests
{
    private static Situation At(double x, double y, double headingDeg, long tick = 50, double sog = 8)
        => new()
        {
            Tick = tick, Time = tick * 0.02, X = x, Y = y, HeadingRad = Units.DegToRad(headingDeg), SogKn = sog, StwKn = sog, RotDegPerMin = 0,
            RudderDeg = 0, RudderOrderDeg = 0, Telegraph = TelegraphOrder.HAH, Rpm = 0, ThrusterOrder = 0, AutopilotEnabled = false,
            UkcM = 10, SquatM = 0, WaterDepthM = 20, MaxDraftM = 5, LoaM = 100, VelE = 0, VelN = 0,
        };

    private static (RouteTracker Tracker, List<(string Kind, object? Data)> Events) Make(string yaml, double loa = 100)
    {
        var route = ContractJson.Deserialize<ScenarioRoute>(YamlJson.ToJson(yaml))!;
        var events = new List<(string, object?)>();
        var t = new RouteTracker(route, new LocalTangentPlane(23.8, 120.05), loa);
        return (t, events);
    }

    private const string Northbound = """
        xtdLimit_m: 50
        waypoints:
          - { name: A, x: 0, y: 0 }
          - { name: B, x: 0, y: 2000, checkpoint: true, speedLimit_kn: 6 }
          - { name: C, x: 2000, y: 2000, report: "report here" }
          - { name: D, x: 2000, y: 4000, arrivalRadius_m: 100 }
        """;

    [Fact]
    public void XtdIsPositiveToStarboardAndAlongTrackIsCorrect()
    {
        var (t, ev) = Make(Northbound);
        void Raise(string k, string? id, object? d) => ev.Add((k, d));
        t.Update(At(30, 500, 0), Raise);
        Assert.Equal(30.0, t.State.Xtd!.Value, 9);        // 航向北、位於東側 = 右舷 → 正
        Assert.Equal(Math.Sqrt(30.0 * 30.0 + 1500.0 * 1500.0), t.State.DistanceToWpM, 9);
        Assert.Equal(0.0, t.State.LegCourseDeg, 9);
        Assert.Equal(50.0, t.State.XtdLimitM);
        Assert.Equal(6.0, t.State.SpeedLimitKn);
        t.Update(At(-20, 600, 0, 100), Raise);
        Assert.Equal(-20.0, t.State.Xtd!.Value, 9);
        Assert.Equal("B", t.NextWaypointName);
        Assert.Empty(ev);
        // 起點後方(s < 0)仍以延長線計 XTD
        t.Update(At(10, -300, 0, 150), Raise);
        Assert.Equal(10.0, t.State.Xtd!.Value, 9);
        Assert.Equal(0, t.State.LegIndex);
    }

    [Fact]
    public void LegAdvancesAtAbeamOrArrivalRadiusAndNeverGoesBack()
    {
        var (t, ev) = Make(Northbound);
        void Raise(string k, string? id, object? d) => ev.Add((k, d));
        t.Update(At(5, 1500, 0, 50), Raise);
        Assert.Equal(0, t.State.LegIndex);     // 距 B 500 m:半徑(預設 max(2·LOA, 150) = 200)之外、未正橫
        t.Update(At(5, 1990, 0, 60), Raise);
        Assert.Equal(1, t.State.LegIndex);     // 距離 10 m → 在到達半徑內 → 通過
        Assert.Contains(ev, e => e.Kind == SimEventKinds.RouteLegChanged);
        Assert.Contains(ev, e => e.Kind == SimEventKinds.CheckpointPassed);
        Assert.Single(t.State.PassedWaypoints);
        Assert.Equal("B", t.State.PassedWaypoints[0].Name);
        Assert.Equal(5.0, t.State.PassedWaypoints[0].XtdM, 9);
        Assert.Equal(Math.Sqrt(5.0 * 5.0 + 10.0 * 10.0), t.State.PassedWaypoints[0].DistanceM, 9);
        ev.Clear();
        // 正橫:航段 1 向東,自船在 C 之東 400 m(半徑外)→ s ≥ L 切換
        t.Update(At(2400, 2010, 90, 100), Raise);
        Assert.Equal(2, t.State.LegIndex);
        Assert.Contains(ev, e => e.Kind == SimEventKinds.ReportPointPassed);
        ev.Clear();
        // 回到前一航段區域也不回退
        t.Update(At(1000, 2000, 270, 150), Raise);
        Assert.Equal(2, t.State.LegIndex);
        // 最後一段:正橫越過 D 但在半徑外 → 不算完成
        t.Update(At(2300, 4500, 0, 200), Raise);
        Assert.False(t.State.Complete);
        Assert.Equal(2, t.State.LegIndex);
        t.Update(At(2050, 4050, 0, 250), Raise);
        Assert.True(t.State.Complete);
        Assert.Contains(ev, e => e.Kind == SimEventKinds.RouteCompleted);
        Assert.Null(t.State.Xtd);
        var status = t.Status();
        Assert.True(status.Complete);
        Assert.Null(status.NextWaypoint);
    }

    [Fact]
    public void CorridorExcursionEventsHaveHysteresis()
    {
        var (t, ev) = Make(Northbound);
        void Raise(string k, string? id, object? d) => ev.Add((k, d));
        long tick = 0;
        foreach (var x in new[] { 10.0, 55, 60, 45, 38, 30, 55 })
            t.Update(At(x, 500, 0, tick += 50), Raise);
        Assert.Equal(3, ev.Count(e => e.Kind is SimEventKinds.XtdExceeded or SimEventKinds.XtdRestored));
        Assert.Equal(SimEventKinds.XtdExceeded, ev[0].Kind);
        Assert.Equal(SimEventKinds.XtdRestored, ev[1].Kind);      // 45 > 40 仍在滯後內,38 ≤ 0.8·50 才恢復
        Assert.Equal(SimEventKinds.XtdExceeded, ev[2].Kind);
        Assert.Equal(2, t.State.Excursions);
        Assert.Equal(3, t.State.TimeOutsideS);
        var s = t.Summary(0.02, null);
        Assert.Equal(60.0, s.MaxXtdM, 9);
        Assert.Equal(-10.0, s.MinDistanceToCorridorEdgeM!.Value, 9);
        Assert.Equal(7, t.State.Samples);
        Assert.Equal((10 + 55 + 60 + 45 + 38 + 30 + 55) / 7.0, s.MeanAbsXtdM, 9);
    }

    [Fact]
    public void CrossCurrentGivesLinearXtdInEngine()
    {
        // 北向航線、流向正東 1 kn、自船停俥(0 kn)→ XTD(t) ≈ 0.5144 m/s × t(右偏為正)
        var e = TestData.MinimalEngine("""
            route:
              xtdLimit_m: 500
              waypoints: [ { name: A, x: 0, y: -1000 }, { name: B, x: 0, y: 50000 } ]
            """, speedKn: 0.0);
        e.Enqueue(SimCommand.Telegraph(TelegraphOrder.STOP));
        e.Enqueue(SimCommand.SetEnvironment(currentSetDeg: 90, currentDriftKn: 1.0));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 120);
        var xtd = e.Assessment!.Route!.State.Xtd!.Value;
        Assert.InRange(xtd, 0.5144 * 120 - 2.0, 0.5144 * 120 + 2.0);
        var st = e.BuildState().Route!;
        Assert.Equal(xtd, st.XtdM);
        Assert.Equal("B", st.NextWaypoint);
        Assert.Equal(0, st.LegIndex);
        Assert.InRange(st.BearingToWaypointDeg!.Value, 359.0, 360.0);
    }


    /// <summary>到達半徑判定需自船已過航段起點(s ≥ 0):航段短於半徑、或從 A 之前接近時不會提早「通過」B。</summary>
    [Fact]
    public void ArrivalRadiusRequiresAlongTrackPositionAfterLegStart()
    {
        var (t, ev) = Make("""
            waypoints:
              - { name: A, x: 0, y: 100 }
              - { name: B, x: 0, y: 200 }
              - { name: C, x: 0, y: 300 }
              - { name: D, x: 0, y: 5000 }
            """);
        void Raise(string k, string? id, object? d) => ev.Add((k, d));
        t.Update(At(0, 4, 0), Raise);          // 距 B 196 m < 預設半徑 200 m,但 s = −96(尚未到 A)
        Assert.Equal(0, t.State.LegIndex);
        Assert.Empty(ev);
        Assert.Empty(t.State.PassedWaypoints);
        t.Update(At(0, 101, 0, 100), Raise);   // 過 A 後距 B 99 m → 通過 B
        Assert.Equal(1, t.State.LegIndex);
        Assert.Single(t.State.PassedWaypoints, w => w.Name == "B");
        t.Update(At(0, 201, 0, 150), Raise);   // 航段 B→C 長 100 m ≤ 半徑:進入後才通過 C
        Assert.Equal(2, t.State.LegIndex);
        // 最後一段:自船在 C 之前(s < 0)不通過;到達 D 附近才完成
        t.Update(At(0, 250, 0, 250), Raise);
        Assert.False(t.State.Complete);
        Assert.Equal(2, t.State.LegIndex);
        t.Update(At(0, 4900, 0, 300), Raise);
        Assert.True(t.State.Complete);
    }

    // ------------------------------------------------------------------ 第三十七輪 S4:換航段那一次 Update 的對外欄位

    /// <summary>寬 → 窄:航段 0 走廊 300 m(到 B),航段 1 走廊 50 m(航線預設)、速限 6 kn(到 C)。</summary>
    private const string WideToNarrow = """
        xtdLimit_m: 50
        waypoints:
          - { name: A, x: 0, y: 0 }
          - { name: B, x: 0, y: 2000, xtdLimit_m: 300 }
          - { name: C, x: 2000, y: 2000, speedLimit_kn: 6 }
          - { name: D, x: 2000, y: 4000 }
        """;

    [Fact]
    public void LegChangeUpdate_ReportsNewLegBroadcastFields()
    {
        // 修改前:換段的這一次 Update 回報 legIndex 1 / nextWaypoint C,但 xtd、xtdLimit、距離、方位、航段航向、速限都還是航段 0 的(要等下一次 Update,1 s 後)
        var (t, ev) = Make(WideToNarrow);
        void Raise(string k, string? id, object? d) => ev.Add((k, d));
        t.Update(At(-60, 1500, 0, 50), Raise);
        Assert.Equal(0, t.State.LegIndex);
        Assert.Equal(300.0, t.State.XtdLimitM);
        Assert.Null(t.State.SpeedLimitKn);
        // 正橫越過 B(s = 2060 ≥ 2000):換到航段 1(向東)。新航段的 xtd = −(y − 2000) = −60(左),距 C √(2060² + 60²)
        t.Update(At(-60, 2060, 90, 100), Raise);
        Assert.Equal(1, t.State.LegIndex);
        Assert.Contains(ev, e => e.Kind == SimEventKinds.RouteLegChanged);
        Assert.Equal(-60.0, t.State.Xtd!.Value, 9);
        Assert.Equal(50.0, t.State.XtdLimitM);
        Assert.Equal(6.0, t.State.SpeedLimitKn);
        Assert.Equal(90.0, t.State.LegCourseDeg, 9);
        Assert.Equal(Math.Sqrt(2060.0 * 2060.0 + 60.0 * 60.0), t.State.DistanceToWpM, 9);
        Assert.Equal(Units.NormalizeHeadingDeg(Units.RadToDeg(Math.Atan2(2060.0, -60.0))), t.State.BearingToWpDeg, 9);
        var status = t.Status();
        Assert.Equal(1, status.LegIndex);
        Assert.Equal("C", status.NextWaypoint);
        Assert.Equal(-60.0, status.XtdM!.Value, 9);
        Assert.Equal(50.0, status.XtdLimitM);
        Assert.Equal(6.0, status.SpeedLimitKn);
        Assert.Equal(90.0, status.LegCourseDeg!.Value, 9);
    }

    [Fact]
    public void LegChangeUpdate_AssessmentSampleStaysOnTheOldLeg()
    {
        // 換段那一次的取樣照舊算在舊航段:|xtd| 60 在航段 0 的 300 m 走廊內 → 沒有 xtdExceeded、走廊外時間 0、最近邊界 240 m、通過 B 的 xtd 為舊航段的 −60;
        // 雖然新航段(50 m)上 |xtd| 也是 60,偏航事件要到下一次 Update(航段 1 的取樣)才成立(與修改前相同)
        var (t, ev) = Make(WideToNarrow);
        void Raise(string k, string? id, object? d) => ev.Add((k, d));
        t.Update(At(-60, 1500, 0, 50), Raise);
        t.Update(At(-60, 2060, 90, 100), Raise);
        Assert.DoesNotContain(ev, e => e.Kind == SimEventKinds.XtdExceeded);
        Assert.Equal(2, t.State.Samples);
        Assert.Equal(120.0, t.State.SumAbsXtd, 9);
        Assert.Equal(60.0, t.State.MaxAbsXtd, 9);
        Assert.Equal(0, t.State.MaxXtdLeg);
        Assert.Equal(0, t.State.TimeOutsideS);
        Assert.Equal(0, t.State.Excursions);
        Assert.Equal(240.0, t.State.MinEdgeDistance!.Value, 9);
        Assert.False(t.State.XtdExceeded);
        Assert.False(t.State.OffRoute);
        Assert.Equal(-60.0, t.State.PassedWaypoints.Single().XtdM, 9);
        Assert.Equal(2, t.State.HeadingDevSamples);
        // 下一次 Update(航段 1):偏航事件照舊在這裡成立
        t.Update(At(-60, 2060, 90, 150), Raise);
        Assert.Single(ev, e => e.Kind == SimEventKinds.XtdExceeded);
        Assert.Equal(1, t.State.TimeOutsideS);
        Assert.Equal(-10.0, t.State.MinEdgeDistance!.Value, 9);
    }

    /// <summary>
    /// 真實情境回歸(E06 退潮,無人操作 420 s,自動舵 116° 由時間表開):換航段(WP1,300 → 50 m)發生在 tick 17650。
    /// 修改前同一 tick 的 state.route 是 legIndex 1 配 xtdLimit_m 300、距 WP1 0.11 nm、無速限;修改後是航段 1 的 50 m、距 WP2 約 1.61 nm、速限 10 kn。
    /// 狀態雜湊、評估事件序列與 summary.track 都與修改前相同(下列常數取自修改前的主控程序紀錄:基準提交 04ad405,--duration 420,Linux x64 / glibc)。
    /// <para>
    /// 跨作業系統(2026-12-05 ca3b417 的 Windows CI 失敗後改):參考值是 04ad405 在 Linux(x64、glibc)算的。
    /// Windows 的數學函式庫(UCRT)的 Math.Sin / Exp / Pow 等結果最後位元與 glibc 不同(推定,證據由 <see cref="CrossPlatformDeterminismProbeTests"/> 收集),
    /// 累積 21,000 tick 後狀態雜湊與 double 的最後幾位不同。所以 ——
    /// summary.track 的 double 在所有作業系統都以 ±1e-6 的容差比對,整數項照舊相等;逐位元的斷言(雜湊字面值、double 比到 12 位)只在 Linux 執行。
    /// 容差的餘裕(實測,Linux):S4 若誤把換段那一筆的評估取樣改算新航段,MeanAbsXtdM 只差約 2.2e-5 m(E06 在 WP1 換段時新、舊航段的 |xtd| 相近),
    /// 約為容差的 22 倍,1e-6 仍抓得到;最後位元差異造成的漂移推定遠小於 1e-6(Windows 上的實際值由 CI 驗證)。
    /// CI 的 dotnet test 只在 Windows 跑,逐位元的那一段由開發容器(Linux)的全套測試把關。
    /// </para>
    /// </summary>
    [Fact]
    public void E06WideToNarrowLegChange_BroadcastIsNewLeg_AssessmentAndHashUnchanged()
    {
        var sc = ScenarioLoader.Load(Path.Combine(TestData.Root, "data", "scenarios", "E06_taichung_channel_ebb.yaml"));
        var e = new SimulationEngine(TestData.Ship(sc.Ship.Id), sc, (s, l) => MmgDynamics.Load(TestData.Root, s, l));
        var events = TestData.Capture(e);
        RouteStatus? before = null, atChange = null, after = null;
        while (e.Tick < 21000)
        {
            e.Step();
            if (e.Tick == 17600) before = e.BuildState().Route;
            if (e.Tick == 17650) atChange = e.BuildState().Route;
            if (e.Tick == 17700) after = e.BuildState().Route;
        }
        Assert.Equal(17650, events.Single(x => x.Kind == SimEventKinds.RouteLegChanged).Tick);
        Assert.Equal(0, before!.LegIndex);
        Assert.Equal(300.0, before.XtdLimitM);
        Assert.Equal(1, atChange!.LegIndex);
        Assert.Equal("WP2", atChange.NextWaypoint);
        Assert.Equal(50.0, atChange.XtdLimitM);
        Assert.Equal(10.0, atChange.SpeedLimitKn);
        Assert.Equal(after!.LegCourseDeg!.Value, atChange.LegCourseDeg!.Value, 12);
        Assert.InRange(atChange.DistanceToWaypointNm!.Value, 1.60, 1.62);
        Assert.InRange(atChange.XtdM!.Value, -48.0, -46.0);
        // 修改前(04ad405,Linux x64 / glibc)的 summary.track:整數項相等、double 以 ±1e-6 比對(所有作業系統)
        var track = e.Assessment!.BuildSummary(e.Tick, final: false).Track!;
        Assert.Equal(1, track.MaxXtdLeg);
        Assert.Equal(59, track.TimeOutsideCorridorS);
        Assert.Equal(1, track.CorridorExcursions);
        Assert.Equal(1, events.Count(x => x.Kind == SimEventKinds.XtdExceeded));
        const double tol = 1e-6;
        Assert.InRange(track.MeanAbsXtdM, 25.041721599196066 - tol, 25.041721599196066 + tol);
        Assert.InRange(track.MaxXtdM, 64.93468805603504 - tol, 64.93468805603504 + tol);
        Assert.InRange(track.MinDistanceToCorridorEdgeM!.Value, -14.934688056035043 - tol, -14.934688056035043 + tol);
        Assert.InRange(track.MeanHeadingDeviationDeg, 8.195879443727474 - tol, 8.195879443727474 + tol);
        Assert.InRange(track.Waypoints.Single().XtdM, -47.105757151136004 - tol, -47.105757151136004 + tol);
        // 逐位元(只在 Linux):參考值是 04ad405 在 Linux(x64、glibc)算的;Windows 的數學函式庫結果最後位元不同(推定,見 CrossPlatformDeterminismProbeTests),
        // 所以 Windows 上不比字面值。CI 的 dotnet test 只在 Windows 跑,這一段由開發容器的全套測試把關。
        // (注意:Linux arm64 等非 x64 / glibc 的平台未驗證過這些字面值。)
        if (OperatingSystem.IsLinux())
        {
            Assert.Equal("A0CFAC02BC7C6392A22E1386770971ED57893706649430295420F8E9F03EE7B0", e.StateHash);
            Assert.Equal(25.041721599196066, track.MeanAbsXtdM, 12);
            Assert.Equal(64.93468805603504, track.MaxXtdM, 12);
            Assert.Equal(-14.934688056035043, track.MinDistanceToCorridorEdgeM!.Value, 12);
            Assert.Equal(8.195879443727474, track.MeanHeadingDeviationDeg, 12);
            Assert.Equal(-47.105757151136004, track.Waypoints.Single().XtdM, 12);
        }
    }

    /// <summary>
    /// 刻意的語意(第三十七輪 S4;舊紀錄重播的相容性實測後釘住):時間表的 <c>type: xtd</c> 條件讀 <see cref="RouteState.Xtd"/>,
    /// 換航段的那一次評估(同一 tick 的 Route.Update → Timeline.Evaluate)看到的已經是新航段的偏差。
    /// 船向北沿航段 0(x = 0)走,B 的到達半徑 400 m、航段 1 向東(右轉 90°):換段時船在 B 南方約 400 m,
    /// 對航段 0 的 xtd ≈ 0、對航段 1 的 xtd ≈ +400(右舷)→ 條件「右舷 > 300 m」在換段那一 tick 就成立。
    /// 修改前同一 tick 看到的是航段 0 的 ≈ 0,要到 1 s(50 tick)後才觸發 —— 觸發 tick(LastFiredTick、SatisfiedSinceTick)進狀態雜湊,
    /// 這就是舊紀錄在這種情況下重播雜湊不一致的原因(scenario-engine.md「舊紀錄重播(第三十七輪,已知、預期)」)。
    /// </summary>
    [Fact]
    public void TimelineXtdCondition_SeesNewLegOnTheLegChangeEvaluation()
    {
        const string extra = """
            route:
              xtdLimit_m: 50
              waypoints:
                - { name: A, x: 0, y: -1000 }
                - { name: B, x: 0, y: 600, arrivalRadius_m: 400 }
                - { name: C, x: 3000, y: 600 }
            timeline:
              - { id: starboardOff, when: { type: xtd, greaterThan: 300, side: starboard }, actions: [ { message: { to: instructor, text: off } } ] }
            """;
        var e = TestData.MinimalEngine(extra);
        var events = TestData.Capture(e);
        long? legChangeTick = null;
        double? xtdAtChange = null;
        while (e.Tick < 5000 && legChangeTick is null)
        {
            e.Step();
            if (events.Any(x => x.Kind == SimEventKinds.RouteLegChanged))
            {
                legChangeTick = e.Tick;
                xtdAtChange = e.Assessment!.Route!.State.Xtd;
            }
        }
        Assert.NotNull(legChangeTick);
        // 再走 2 s:修改前的語意會在換段後 1 s 才觸發,這樣失敗訊息看得到差 50 tick
        while (e.Tick < legChangeTick + 100) e.Step();
        Assert.Equal(legChangeTick, events.Single(x => x.Kind == SimEventKinds.RouteLegChanged).Tick);
        // 換段那一 tick 的 State.Xtd 是航段 1 的值(≈ +400,不是航段 0 的 ≈ 0)
        Assert.InRange(xtdAtChange!.Value, 380.0, 400.0);
        // 時間表項目在同一 tick 觸發(修改前是 legChangeTick + 50)
        var fired = Assert.Single(events, x => x.Kind == SimEventKinds.TimelineTriggered && x.ItemId == "starboardOff");
        Assert.Equal(legChangeTick, fired.Tick);
        Assert.True(events.IndexOf(fired) > events.FindIndex(x => x.Kind == SimEventKinds.RouteLegChanged));
    }
}
