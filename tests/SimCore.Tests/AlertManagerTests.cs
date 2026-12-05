using SimosaBRM.SimCore.Alerts;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 警報管理(BAM,MSC.302(87);sensors-alerts.md 第 3 節):狀態機(成立 → 靜音 → 重響 → 確認 → 解除)、rectifiedUnacknowledged、
/// warning 升級、未知 id、門檻類警報(淺水、偏航、航向監視)、評估摘要的確認時間與故障應變的警報確認、快照。
/// </summary>
public class AlertManagerTests
{
    private static void Do(SimulationEngine e, SimCommand cmd)
    {
        e.Enqueue(cmd);
        e.ProcessPendingCommands();
    }

    private static void RunS(SimulationEngine e, double seconds) => TestData.RunTo(e, e.Time + seconds);

    private static AlertStatus Alert(SimulationEngine e, string id) => e.BuildState().Alerts!.Single(a => a.Id == id);

    [Fact]
    public void AlarmLifecycleSilenceReannunciateAcknowledgeRectify()
    {
        var e = TestData.MinimalEngine();
        var events = TestData.Capture(e);
        RunS(e, 10);
        Do(e, SimCommand.InjectFault("mainEngine"));
        e.Step();
        var raised = events.Single(x => x.Kind == SimEventKinds.AlertRaised);
        Assert.Equal("mainEngine", raised.ItemId);
        Assert.Equal(SimEventSources.Engine, raised.Source);
        Assert.True(raised.Visible);
        Assert.Equal("alarm", raised.DataString("priority"));
        Assert.Equal("B", raised.DataString("category"));
        Assert.Equal("activeUnacknowledged", raised.DataString("state"));
        var a = Alert(e, "mainEngine");
        Assert.Equal(AlertState.ActiveUnacknowledged, a.State);
        Assert.True(a.Audible);
        Assert.Equal(9, a.Number);
        Assert.Equal("主機停車", a.Text);

        // 靜音 30 s(MSC.302)→ 期滿未確認則重響
        RunS(e, 5);
        Do(e, SimCommand.AlertSilence());
        a = Alert(e, "mainEngine");
        Assert.Equal(AlertState.ActiveSilenced, a.State);
        Assert.False(a.Audible);
        Assert.Equal(e.Time + 30.0, a.SilencedUntilS!.Value, 9);
        RunS(e, 29);
        Assert.Equal(AlertState.ActiveSilenced, Alert(e, "mainEngine").State);
        RunS(e, 1.5);
        Assert.Equal(AlertState.ActiveUnacknowledged, Alert(e, "mainEngine").State);
        Assert.Single(events, x => x.Kind == SimEventKinds.AlertReannunciated);

        // 確認:ackTime_s = 確認 − 成立
        Do(e, SimCommand.AlertAcknowledge("mainEngine"));
        var ack = events.Single(x => x.Kind == SimEventKinds.AlertAcknowledged);
        Assert.Equal(e.Time - raised.T, ack.DataNumber("ackTime_s")!.Value, 9);
        a = Alert(e, "mainEngine");
        Assert.Equal(AlertState.ActiveAcknowledged, a.State);
        Assert.Equal(e.Time, a.AcknowledgedAtS!.Value, 9);

        // 條件解除:已確認 → normal(自清單移除)
        Do(e, SimCommand.ClearFault("mainEngine"));
        e.Step();
        var rect = events.Single(x => x.Kind == SimEventKinds.AlertRectified);
        Assert.Equal("normal", rect.DataString("state"));
        Assert.Null(e.BuildState().Alerts);
        Assert.True(e.Alerts.State.IsEmpty);

        // 評估摘要
        var summary = e.Assessment!.BuildSummary(e.Tick, final: false);
        Assert.Equal(1, summary.Alerts.Raised);
        Assert.Equal(1, summary.Alerts.Acknowledged);
        Assert.Equal(1, summary.Alerts.Silences);
        Assert.Equal(ack.DataNumber("ackTime_s")!.Value, summary.Alerts.MeanAckTimeS!.Value, 9);
        var rec = Assert.Single(summary.Alerts.Records);
        Assert.Equal(1, rec.Silences);
        Assert.NotNull(rec.RectifiedAtS);
        // 故障應變:警報 id = 故障名稱 → 記錄警報確認時間(第 8.3 節第 5 類)
        var fr = Assert.Single(summary.FaultResponses);
        Assert.Equal(ack.T, fr.AlertAckAtS!.Value, 9);
        Assert.Equal(ack.T - 10.0, fr.AlertAckDtS!.Value, 9);
    }

    [Fact]
    public void RectifiedUnacknowledgedNeedsAcknowledgeAndCanReRaise()
    {
        var e = TestData.MinimalEngine();
        var events = TestData.Capture(e);
        Do(e, SimCommand.InjectFault("steeringGear"));
        e.Step();
        Do(e, SimCommand.ClearFault("steeringGear"));
        e.Step();
        Assert.Equal(AlertState.RectifiedUnacknowledged, Alert(e, "steeringGear").State);
        Assert.False(Alert(e, "steeringGear").Audible); // 已解除:只剩閃爍
        // 再成立:同一筆紀錄回到 activeUnacknowledged、count 2、repeat = true
        Do(e, SimCommand.InjectFault("steeringGear"));
        e.Step();
        var a = Alert(e, "steeringGear");
        Assert.Equal(AlertState.ActiveUnacknowledged, a.State);
        Assert.Equal(2, a.Count);
        Assert.Equal(true, events.Last(x => x.Kind == SimEventKinds.AlertRaised).DataBool("repeat"));
        Do(e, SimCommand.ClearFault("steeringGear"));
        e.Step();
        Do(e, SimCommand.AlertAcknowledge()); // 全部
        Assert.Null(e.BuildState().Alerts);
        Assert.Equal("normal", events.Last(x => x.Kind == SimEventKinds.AlertAcknowledged).DataString("state"));
        var summary = e.Assessment!.BuildSummary(e.Tick, final: false);
        Assert.Equal(2, summary.Alerts.Raised);
        Assert.Equal(1, summary.Alerts.Acknowledged);
        Assert.Equal(1, summary.Alerts.Unacknowledged);
    }

    [Fact]
    public void WarningEscalatesToAlarmWhenUnacknowledged()
    {
        var e = TestData.MinimalEngine("alerts: { escalate_s: 120 }");
        var events = TestData.Capture(e);
        Do(e, SimCommand.InjectFault("bowThruster"));
        e.Step();
        Assert.Equal(AlertPriority.Warning, Alert(e, "bowThruster").Priority);
        RunS(e, 60);
        Do(e, SimCommand.AlertSilence("bowThruster")); // 靜音不算確認,升級計時繼續
        RunS(e, 61);
        var esc = events.Single(x => x.Kind == SimEventKinds.AlertEscalated);
        Assert.Equal(("warning", "alarm", "unacknowledged"), (esc.DataString("from"), esc.DataString("to"), esc.DataString("reason")));
        Assert.Equal(120.0, esc.DataNumber("after_s")!.Value, 9);
        var a = Alert(e, "bowThruster");
        Assert.Equal(AlertPriority.Alarm, a.Priority);
        Assert.True(a.Escalated);
        Assert.Equal(AlertState.ActiveUnacknowledged, a.State);
        Assert.True(a.Audible);
        Assert.Equal(1, e.Assessment!.BuildSummary(e.Tick, false).Alerts.Escalations);
    }

    [Fact]
    public void UnknownAlertIdIsRejected()
    {
        var e = TestData.MinimalEngine();
        var events = TestData.Capture(e);
        Do(e, SimCommand.AlertAcknowledge("noSuchAlert"));
        Do(e, SimCommand.AlertSilence("noSuchAlert"));
        Assert.Equal(2, events.Count(x => x.Kind == SimEventKinds.CommandRejected && x.DataString("reason") == CommandRejectReasons.UnknownAlert));
        Do(e, SimCommand.AlertAcknowledge()); // 無警報時全部確認:無事件、不拒絕
        Assert.Equal(2, events.Count);
    }

    [Fact]
    public void ShallowWaterAlarmUsesIndicatedDepthWithHysteresis()
    {
        var e = TestData.MinimalEngine("alerts: { shallowWater_m: 10 }", waterDepth: 30);
        var events = TestData.Capture(e);
        RunS(e, 5);
        Assert.Null(e.BuildState().Alerts);
        Do(e, SimCommand.SetEnvironment(waterDepth: 12));
        e.Step();
        Assert.True(e.BuildState().DepthBelowKeel < 10);
        var a = Alert(e, "shallowWater");
        Assert.Equal(AlertCategory.A, a.Category);
        Assert.Equal(AlertPriority.Alarm, a.Priority);
        // 測深儀失效:指示水深無效 → 淺水條件不成立(解除),改由 echoSounderFailure 警報
        Do(e, SimCommand.InjectFault("echoSounderFailure"));
        e.Step();
        Assert.Equal(AlertState.RectifiedUnacknowledged, Alert(e, "shallowWater").State);
        Assert.Equal(AlertState.ActiveUnacknowledged, Alert(e, "echoSounderFailure").State);
        Assert.Contains(events, x => x.Kind == SimEventKinds.AlertRectified && x.ItemId == "shallowWater");
    }

    [Fact]
    public void OffHeadingAlarmNeedsPersistenceAndHeadingMonitorDetectsDrift()
    {
        var e = TestData.MinimalEngine("alerts: { offHeading_deg: 10, offHeadingDelay_s: 10, headingMonitor_deg: 5 }");
        var events = TestData.Capture(e);
        Do(e, SimCommand.Autopilot(true, heading: 0));
        RunS(e, 20);
        Do(e, SimCommand.Autopilot(true, heading: 60)); // 改向 60°:誤差 > 10° 持續 10 s 才發偏航警報
        RunS(e, 9.9);
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == "offHeading");
        RunS(e, 0.2);
        var off = events.Single(x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == "offHeading");
        Assert.Equal("A", off.DataString("category"));
        RunS(e, 300);
        Assert.Contains(events, x => x.Kind == SimEventKinds.AlertRectified && x.ItemId == "offHeading");

        // 航向監視:電羅經漂移 2°/分 → 約 2.5 分後與磁羅經差 > 5°(warning);自動舵跟隨漂移,偏航警報不會成立
        var n = events.Count(x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == "offHeading");
        var t0 = e.Time;
        Do(e, SimCommand.InjectFault("gyroDrift", new { rate_degPerMin = 2.0 }));
        RunS(e, 200);
        var hm = events.Single(x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == "headingMonitor");
        Assert.Equal("warning", hm.DataString("priority"));
        Assert.InRange(hm.T - t0, 150.0, 151.0);
        Assert.Equal(n, events.Count(x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == "offHeading"));
    }

    [Fact]
    public void AlertStateIsSnapshottedAndRestored()
    {
        SimulationEngine Make()
        {
            var e = TestData.MinimalEngine("alerts: { escalate_s: 60 }");
            e.Enqueue(SimCommand.InjectFault("bowThruster"));
            e.Enqueue(SimCommand.InjectFault("mainEngine"));
            return e;
        }
        var script = new (long, SimCommand)[] { (50 * 20, SimCommand.AlertSilence()), (50 * 70, SimCommand.AlertAcknowledge("mainEngine")) };
        var reference = Make();
        EngineDeterminismTests.RunScript(reference, 50 * 120, script);

        var a = Make();
        EngineDeterminismTests.RunScript(a, 50 * 35, script);
        var snap = EngineSnapshot.FromJson(a.CreateSnapshot().ToJson());
        Assert.Equal(2, snap.Alerts!.Alerts.Count);
        Assert.Equal(AlertState.ActiveSilenced, snap.Alerts.Alerts[0].State);
        var b = TestData.MinimalEngine("alerts: { escalate_s: 60 }");
        b.Restore(snap);
        EngineDeterminismTests.RunScript(b, 50 * 85, script.Select(x => (x.Item1, x.Item2)).Where(x => x.Item1 >= 50 * 35));
        Assert.Equal(reference.Tick, b.Tick);
        Assert.Equal(reference.StateHash, b.StateHash);
        Assert.Equal(ContractJson.Serialize(reference.BuildState().Alerts), ContractJson.Serialize(b.BuildState().Alerts));
    }

    // ------------------------------------------------------------------ 第三十三輪:只記錄的故障也有警報(機艙火警、貨物加熱系統故障)

    [Fact]
    public void FireAlarmEngineRoomRaisesAlarmAcknowledgesAndRectifiesOnClear()
    {
        var e = TestData.MinimalEngine();
        var events = TestData.Capture(e);
        RunS(e, 10);
        Do(e, SimCommand.InjectFault(RecordOnlyFaultNames.FireAlarmEngineRoom));
        e.Step();
        Assert.Contains(RecordOnlyFaultNames.FireAlarmEngineRoom, e.BuildState().Faults!);
        var raised = events.Single(x => x.Kind == SimEventKinds.AlertRaised);
        Assert.Equal("fireAlarmEngineRoom", raised.ItemId);
        Assert.Equal(("alarm", "B", "fire", "activeUnacknowledged"), (raised.DataString("priority"), raised.DataString("category"), raised.DataString("source"), raised.DataString("state")));
        var a = Alert(e, "fireAlarmEngineRoom");
        Assert.Equal((15, "機艙火警", AlertPriority.Alarm, AlertCategory.B, "fire"), (a.Number, a.Text, a.Priority, a.Category, a.Source));
        Assert.True(a.Audible);

        // 轉移:不能轉給機控室(火警留在駕駛台),駕駛台各站之間可以
        Do(e, SimCommand.AlertTransfer("fireAlarmEngineRoom", AlertStations.Ecr));
        Assert.Equal(CommandRejectReasons.AlertNotTransferable, events.Last(x => x.Kind == SimEventKinds.CommandRejected).DataString("reason"));
        Assert.Null(Alert(e, "fireAlarmEngineRoom").TransferredTo);
        Do(e, SimCommand.AlertTransfer("fireAlarmEngineRoom", AlertStations.PortWing));
        Assert.Equal(AlertStations.PortWing, Alert(e, "fireAlarmEngineRoom").TransferredTo);
        Do(e, SimCommand.AlertTransfer("fireAlarmEngineRoom", AlertStations.Bridge));
        Assert.Null(Alert(e, "fireAlarmEngineRoom").TransferredTo);

        // alarm 不升級:未確認 400 s 仍是 alarm、沒有 alertEscalated
        RunS(e, 400);
        Assert.Equal(AlertPriority.Alarm, Alert(e, "fireAlarmEngineRoom").Priority);
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.AlertEscalated);

        // 確認 → activeAcknowledged;故障應變記下警報確認時間(警報 id = 故障名稱)
        Do(e, SimCommand.AlertAcknowledge("fireAlarmEngineRoom"));
        var ack = events.Single(x => x.Kind == SimEventKinds.AlertAcknowledged);
        Assert.Equal(AlertState.ActiveAcknowledged, Alert(e, "fireAlarmEngineRoom").State);
        Assert.False(Alert(e, "fireAlarmEngineRoom").Audible);
        var fr = Assert.Single(e.Assessment!.BuildSummary(e.Tick, final: false).FaultResponses);
        Assert.Equal("fireAlarmEngineRoom", fr.Fault);
        Assert.Equal(ack.T, fr.AlertAckAtS!.Value, 9);
        Assert.Equal(ack.T - 10.0, fr.AlertAckDtS!.Value, 9);

        // 清除故障 → 警報解除(已確認 → normal,自清單移除)
        Do(e, SimCommand.ClearFault("fireAlarmEngineRoom"));
        e.Step();
        Assert.Equal("normal", events.Single(x => x.Kind == SimEventKinds.AlertRectified).DataString("state"));
        Assert.Null(e.BuildState().Alerts);
        Assert.Empty(e.BuildState().Faults!);
    }

    [Fact]
    public void FireAlarmClearedBeforeAcknowledgeStaysRectifiedUnacknowledged()
    {
        var e = TestData.MinimalEngine();
        Do(e, SimCommand.InjectFault(RecordOnlyFaultNames.FireAlarmEngineRoom));
        e.Step();
        Do(e, SimCommand.ClearFault(RecordOnlyFaultNames.FireAlarmEngineRoom));
        e.Step();
        var a = Alert(e, "fireAlarmEngineRoom");
        Assert.Equal(AlertState.RectifiedUnacknowledged, a.State);
        Assert.False(a.Audible);
        Do(e, SimCommand.AlertAcknowledge("fireAlarmEngineRoom"));
        Assert.Null(e.BuildState().Alerts);
    }

    [Fact]
    public void CargoHeatingFailureWarningEscalatesAfterDefaultTimeAndStaysAcknowledged()
    {
        // 預設 alerts.escalate_s = 300 s(情境沒有設定 alerts 區段時;E21 只設 shallowWater_m)
        var e = TestData.MinimalEngine();
        var events = TestData.Capture(e);
        Do(e, SimCommand.InjectFault(RecordOnlyFaultNames.CargoHeatingFailure));
        e.Step();
        var raised = events.Single(x => x.Kind == SimEventKinds.AlertRaised);
        Assert.Equal(("cargoHeatingFailure", "warning", "B", "cargo"), (raised.ItemId, raised.DataString("priority"), raised.DataString("category"), raised.DataString("source")));
        var a = Alert(e, "cargoHeatingFailure");
        Assert.Equal((16, "貨物加熱系統故障", AlertPriority.Warning), (a.Number, a.Text, a.Priority));
        Assert.True(a.Audible); // warning 有聲響

        Do(e, SimCommand.AlertTransfer("cargoHeatingFailure", AlertStations.Ecr));
        Assert.Equal(CommandRejectReasons.AlertNotTransferable, events.Last(x => x.Kind == SimEventKinds.CommandRejected).DataString("reason"));
        Do(e, SimCommand.AlertTransfer("cargoHeatingFailure", AlertStations.StbdWing));
        Assert.Equal(AlertStations.StbdWing, Alert(e, "cargoHeatingFailure").TransferredTo);
        Do(e, SimCommand.AlertTransfer("cargoHeatingFailure", AlertStations.Bridge));

        // 未確認 300 s → 升級成 alarm(既有 BAM 行為)
        RunS(e, 298);
        Assert.Equal(AlertPriority.Warning, Alert(e, "cargoHeatingFailure").Priority);
        RunS(e, 3);
        var esc = events.Single(x => x.Kind == SimEventKinds.AlertEscalated);
        Assert.Equal(("cargoHeatingFailure", "warning", "alarm", "unacknowledged"), (esc.ItemId, esc.DataString("from"), esc.DataString("to"), esc.DataString("reason")));
        Assert.Equal(300.0, esc.DataNumber("after_s")!.Value, 9);
        Assert.Equal(AlertPriority.Alarm, Alert(e, "cargoHeatingFailure").Priority);

        // 確認後故障不清除:整場以「已確認」留在清單,不再發聲、不再升級
        Do(e, SimCommand.AlertAcknowledge("cargoHeatingFailure"));
        RunS(e, 600);
        a = Alert(e, "cargoHeatingFailure");
        Assert.Equal(AlertState.ActiveAcknowledged, a.State);
        Assert.False(a.Audible);
        Assert.Single(events, x => x.Kind == SimEventKinds.AlertRaised);
        Assert.Single(events, x => x.Kind == SimEventKinds.AlertEscalated);
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.AlertRectified);
        var fr = Assert.Single(e.Assessment!.BuildSummary(e.Tick, final: false).FaultResponses);
        Assert.Equal("cargoHeatingFailure", fr.Fault);
        Assert.NotNull(fr.AlertAckAtS);
    }

    [Fact]
    public void RecordOnlyFaultAlertsSurviveSnapshotRestore()
    {
        SimulationEngine Make()
        {
            var e = TestData.MinimalEngine("alerts: { escalate_s: 60 }");
            e.Enqueue(SimCommand.InjectFault(RecordOnlyFaultNames.FireAlarmEngineRoom));
            e.Enqueue(SimCommand.InjectFault(RecordOnlyFaultNames.CargoHeatingFailure));
            return e;
        }
        var script = new (long, SimCommand)[]
        {
            (50 * 20, SimCommand.AlertTransfer(RecordOnlyFaultNames.FireAlarmEngineRoom, AlertStations.PortWing)),
            (50 * 70, SimCommand.AlertAcknowledge(RecordOnlyFaultNames.CargoHeatingFailure)),
            (50 * 90, SimCommand.ClearFault(RecordOnlyFaultNames.FireAlarmEngineRoom)),
        };
        var reference = Make();
        EngineDeterminismTests.RunScript(reference, 50 * 120, script);
        var a = Make();
        EngineDeterminismTests.RunScript(a, 50 * 35, script);
        var snap = EngineSnapshot.FromJson(a.CreateSnapshot().ToJson());
        Assert.Equal(new[] { "fireAlarmEngineRoom", "cargoHeatingFailure" }, snap.Alerts!.Alerts.Select(x => x.Id));
        var b = TestData.MinimalEngine("alerts: { escalate_s: 60 }");
        b.Restore(snap);
        EngineDeterminismTests.RunScript(b, 50 * 85, script.Where(x => x.Item1 >= 50 * 35));
        Assert.Equal(reference.StateHash, b.StateHash);
        Assert.Equal(ContractJson.Serialize(reference.BuildState().Alerts), ContractJson.Serialize(b.BuildState().Alerts));
        // 120 s 時:火警已清除但確認前就解除 → rectifiedUnacknowledged;貨物加熱已確認、仍成立
        var alerts = reference.BuildState().Alerts!;
        Assert.Equal(AlertState.RectifiedUnacknowledged, alerts.Single(x => x.Id == "fireAlarmEngineRoom").State);
        Assert.Equal(AlertState.ActiveAcknowledged, alerts.Single(x => x.Id == "cargoHeatingFailure").State);
    }
}
