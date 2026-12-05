using System.Text.Json;
using SimosaBRM.SimCore.Assessment;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Scenario;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 第三十七輪 S2:自動舵改設定航向(核心觀察 autopilotHeading)可以當必要事件的 expect。語意與舵令同樣寬鬆:
/// 自動舵啟用中、學員站或教官站(source instructor)改設定航向 ≥ 1°、任何方向都算;時間表改的不算(既有:時間表的 autopilot 動作發 autopilotOverride、不觀察)。
/// 另以 <see cref="ExpectNamesContractTests"/> 確認 C# 的簡單名稱清單與契約 scenario.schema.json 的 enum 相同。
/// </summary>
public class ExpectAutopilotHeadingTests
{
    /// <summary>t = 2 時間表開自動舵 000°(不觀察);t = 10 時間表項目 cue 觸發 → 必要事件 standOn 開始計時 60 s。</summary>
    private const string Yaml = """
        timeline:
          - id: apOn
            when: { type: time, atLeast: 2 }
            actions: [ { autopilot: { enabled: true, heading: 0 } } ]
          - id: cue
            when: { type: time, atLeast: 10 }
            actions: [ { message: { to: instructor, text: cue } } ]
        assessment:
          required:
            - { id: standOn, after: { event: timelineTriggered, itemId: cue }, expect: autopilotHeading, within_s: 60, penalty: 10 }
        """;

    private static RequiredResult StandOn(SimulationEngine e) => e.LatestSummary!.Assessment.Required.Single(r => r.Id == "standOn");

    private static SimulationEngine Engine(string yaml = Yaml) => TestData.MinimalEngine(yaml, speedKn: 8);

    [Fact]
    public void ScenarioWithAutopilotHeadingExpect_Loads()
    {
        // 修改前:Scenario.StructuralIssues 報「未知的 expect:autopilotHeading」,情境載入失敗
        var e = Engine();
        Assert.NotNull(e.Assessment);
        Assert.Contains("autopilotHeading", ExpectSpec.SimpleNames);
    }

    [Theory]
    [InlineData(5.0)]     // 向右
    [InlineData(-5.0)]    // 向左(沒有方向條件:與 rudderOrder 相同,方向是否恰當由教官判斷)
    [InlineData(1.0)]     // 下限 1°
    public void InstructorSourceHeadingChangeWhileEnabled_MeetsRequiredEvent(double deltaDeg)
    {
        var e = Engine();
        var events = TestData.Capture(e);
        TestData.RunTo(e, 20);
        Assert.True(e.Autopilot.Enabled);
        e.Enqueue(SimCommand.Autopilot(true, Units.NormalizeHeadingDeg(deltaDeg)));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 25);
        var r = StandOn(e);
        Assert.Equal("met", r.State);
        Assert.Equal("autopilotHeading", r.By);
        Assert.InRange(r.DtS!.Value, 9.9, 10.1);
        Assert.Single(events, x => x.Kind == SimEventKinds.RequiredEventMet && x.ItemId == "standOn");
    }

    /// <summary>
    /// 審查發現 R37-REV-1:設定航向以度輸入、存成弧度,來回換算後整數度的 1° 差常算成 0.99999…(720 組整數 ±1° 中 386 組),
    /// 修改前 10→11、20→19、0→359 都不算(0→1、20→21 剛好算得出 ≥ 1.0,所以原本的 deltaDeg 1 測試擋不到)。
    /// </summary>
    [Theory]
    [InlineData(10.0, 11.0)]
    [InlineData(20.0, 19.0)]
    [InlineData(0.0, 359.0)]
    [InlineData(3.0, 4.0)]
    [InlineData(359.0, 0.0)]
    [InlineData(20.0, 21.0)]
    public void IntegerOneDegreeChangeFromAnyHeading_MeetsRequiredEvent(double fromDeg, double toDeg)
    {
        var e = Engine(Yaml.Replace("enabled: true, heading: 0", $"enabled: true, heading: {fromDeg.ToString(System.Globalization.CultureInfo.InvariantCulture)}"));
        TestData.RunTo(e, 20);
        Assert.Equal(fromDeg, Units.RadToDeg(e.Autopilot.HeadingRad), 9);
        e.Enqueue(SimCommand.Autopilot(true, toDeg));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 25);
        var r = StandOn(e);
        Assert.Equal("met", r.State);
        Assert.Equal("autopilotHeading", r.By);
    }

    /// <summary>
    /// 駕駛台自動舵面板連按「+1」:6→7→8→9→10 每一次都觀察到(四條必要事件各自的窗口內各按一次,都由 autopilotHeading 達成)。
    /// 修改前四次都算成 0.99999…,四條都 missed。
    /// </summary>
    [Fact]
    public void RepeatedPlusOnePresses_AreEachObserved()
    {
        const string yaml = """
            timeline:
              - id: apOn
                when: { type: time, atLeast: 2 }
                actions: [ { autopilot: { enabled: true, heading: 6 } } ]
              - { id: c1, when: { type: time, atLeast: 10 }, actions: [ { message: { to: instructor, text: c1 } } ] }
              - { id: c2, when: { type: time, atLeast: 20 }, actions: [ { message: { to: instructor, text: c2 } } ] }
              - { id: c3, when: { type: time, atLeast: 30 }, actions: [ { message: { to: instructor, text: c3 } } ] }
              - { id: c4, when: { type: time, atLeast: 40 }, actions: [ { message: { to: instructor, text: c4 } } ] }
            assessment:
              required:
                - { id: p1, after: { event: timelineTriggered, itemId: c1 }, expect: autopilotHeading, within_s: 8, penalty: 1 }
                - { id: p2, after: { event: timelineTriggered, itemId: c2 }, expect: autopilotHeading, within_s: 8, penalty: 1 }
                - { id: p3, after: { event: timelineTriggered, itemId: c3 }, expect: autopilotHeading, within_s: 8, penalty: 1 }
                - { id: p4, after: { event: timelineTriggered, itemId: c4 }, expect: autopilotHeading, within_s: 8, penalty: 1 }
            """;
        var e = Engine(yaml);
        var heading = 6.0;
        foreach (var t in new[] { 15.0, 25.0, 35.0, 45.0 })
        {
            TestData.RunTo(e, t);
            heading += 1.0;
            e.Enqueue(SimCommand.Autopilot(true, heading));
            e.ProcessPendingCommands();
        }
        TestData.RunTo(e, 60);
        Assert.Equal(10.0, Units.RadToDeg(e.Autopilot.HeadingRad), 9);
        var required = e.LatestSummary!.Assessment.Required;
        foreach (var id in new[] { "p1", "p2", "p3", "p4" })
        {
            var r = required.Single(x => x.Id == id);
            Assert.True(r.State == "met" && r.By == "autopilotHeading", $"{id}: {r.State} by {r.By}");
        }
    }

    /// <summary>
    /// 同一個換算誤差也在會遇首次行動的 ≥ 5° 判定(EncounterTracker 讀同一個觀察幅度):整數 ±5° 的 720 組中 492 組算成 4.99999…,
    /// 修改前 006→011 的自動舵改航向不記 encounterFirstAction。
    /// </summary>
    [Theory]
    [InlineData(6.0, 11.0)]
    [InlineData(0.0, 355.0)]
    public void IntegerFiveDegreeAutopilotChange_IsEncounterFirstAction(double fromDeg, double toDeg)
    {
        const string headOn = """
            targets:
              - id: T1
                initial: { position: { x: 0, y: 7408 }, heading: 180, speed: 6 }
            assessment:
              minCpa_nm: 0.5
              encounter: { detectionRange_nm: 3 }
            """;
        var e = TestData.MinimalEngine(headOn, speedKn: 8);
        var events = TestData.Capture(e);
        e.Enqueue(SimCommand.Autopilot(true, fromDeg));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 400);
        Assert.Single(events, x => x.Kind == SimEventKinds.EncounterStarted && x.TargetId == "T1");
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.EncounterFirstAction);
        e.Enqueue(SimCommand.Autopilot(true, toDeg));
        e.ProcessPendingCommands();
        var first = Assert.Single(events, x => x.Kind == SimEventKinds.EncounterFirstAction && x.TargetId == "T1");
        Assert.Equal("autopilot", first.DataString("action"));
    }

    [Fact]
    public void SteeringModeAutopilotWithHeading_MeetsRequiredEvent()
    {
        // steeringMode autopilot {heading} 與 autopilot 指令共用 ObserveAutopilotHeadingChange
        var e = Engine();
        TestData.RunTo(e, 20);
        e.Enqueue(SimCommand.SteeringMode(SteeringMode.Autopilot, heading: 10));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 25);
        Assert.Equal("met", StandOn(e).State);
        Assert.Equal("autopilotHeading", StandOn(e).By);
    }

    [Fact]
    public void ChangeBelowOneDegree_DoesNotMeet()
    {
        var e = Engine();
        TestData.RunTo(e, 20);
        e.Enqueue(SimCommand.Autopilot(true, 0.5));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 75);
        Assert.Equal("missed", StandOn(e).State);
    }

    [Fact]
    public void HeadingChangeWhileAutopilotDisabled_DoesNotMeet()
    {
        // 自動舵沒有啟用時改設定航向不算(核心不觀察);關閉本身是 autopilotOff,不是 autopilotHeading
        var e = Engine(Yaml.Replace("enabled: true, heading: 0", "enabled: false, heading: 0"));
        TestData.RunTo(e, 20);
        Assert.False(e.Autopilot.Enabled);
        e.Enqueue(SimCommand.Autopilot(false, 40));
        e.ProcessPendingCommands();
        TestData.RunTo(e, 75);
        Assert.Equal("missed", StandOn(e).State);
    }

    [Fact]
    public void TimelineHeadingChange_DoesNotMeet()
    {
        // 時間表的 autopilot 動作(source timeline)不觀察學員動作 → 不滿足
        var e = Engine(Yaml.Replace("  - id: cue\n", "  - id: apChange\n    when: { type: time, atLeast: 20 }\n    actions: [ { autopilot: { enabled: true, heading: 30 } } ]\n  - id: cue\n"));
        var events = TestData.Capture(e);
        TestData.RunTo(e, 75);
        Assert.Contains(events, x => x.Kind == SimEventKinds.AutopilotOverride && x.ItemId == "apChange");
        Assert.Equal(30.0, Units.RadToDeg(e.Autopilot.HeadingRad), 9);
        Assert.Equal("missed", StandOn(e).State);
    }
}

/// <summary>
/// 必要事件 expect 的簡單名稱(C# <see cref="ExpectSpec.SimpleNames"/>)與契約 src/Contracts/scenario.schema.json $defs.expectSpec 的字串 enum 相同(順序也相同)。
/// Python(test_scenario_params.py)與網頁(tests/expect-names.test.ts)各自對同一份契約比對;以後新增名稱時漏改任何一處都會失敗。
/// </summary>
public class ExpectNamesContractTests
{
    [Fact]
    public void SimpleNames_EqualContractEnum()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(Path.Combine(TestData.Root, "src", "Contracts", "scenario.schema.json")));
        var oneOf = doc.RootElement.GetProperty("$defs").GetProperty("expectSpec").GetProperty("oneOf");
        var str = oneOf.EnumerateArray().Single(o => o.TryGetProperty("type", out var t) && t.GetString() == "string");
        var names = str.GetProperty("enum").EnumerateArray().Select(x => x.GetString()!).ToArray();
        Assert.Equal(names, ExpectSpec.SimpleNames);
        // ActionKinds 的每個動作名稱都在清單內(acknowledge 是事件路徑,另列)
        foreach (var kind in typeof(ActionKinds).GetFields().Select(f => (string)f.GetValue(null)!))
            Assert.Contains(kind, ExpectSpec.SimpleNames);
    }
}

/// <summary>
/// <see cref="Units.HeadingChangeDeg"/>(第三十七輪審查 R37-REV-1):自動舵設定航向的改變量(度)。整數航向的每一組 ±1°、±5° 改變都要是精確的 1 / 5
/// (修改前的算法 |RadToDeg(WrapRadPi(new − old))| 有 386 / 492 組算成 0.99999… / 4.99999…);0.5° 仍是 0.5;跨 0° 取較短方向。
/// </summary>
public class HeadingChangeDegTests
{
    private static double Rad(double deg) => Units.DegToRad(Units.NormalizeHeadingDeg(deg));

    [Theory]
    [InlineData(1.0)]
    [InlineData(-1.0)]
    [InlineData(5.0)]
    [InlineData(-5.0)]
    public void EveryIntegerHeading_IntegerChangeIsExact(double delta)
    {
        var inexact = new List<string>();
        for (var h = 0; h < 360; h++)
        {
            var d = Units.HeadingChangeDeg(Rad(h), Rad(h + delta));
            if (d != Math.Abs(delta)) inexact.Add($"{h}→{Units.NormalizeHeadingDeg(h + delta)}: {d:R}");
        }
        Assert.True(inexact.Count == 0, string.Join(", ", inexact.Take(10)) + $"(共 {inexact.Count} 組)");
    }

    [Theory]
    [InlineData(20.0, 20.5, 0.5)]
    [InlineData(359.5, 0.0, 0.5)]
    [InlineData(350.0, 20.0, 30.0)]
    [InlineData(10.0, 190.0, 180.0)]
    [InlineData(0.0, 0.0, 0.0)]
    public void ShorterDirectionAbsoluteValue(double fromDeg, double toDeg, double expected)
        => Assert.Equal(expected, Units.HeadingChangeDeg(Rad(fromDeg), Rad(toDeg)), 9);
}
