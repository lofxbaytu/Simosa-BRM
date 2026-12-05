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
