using SimosaBRM.SimCore.Alerts;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Physics;
using SimosaBRM.SimCore.Recording;
using SimosaBRM.SimCore.Ship;
using Xunit;
using static SimosaBRM.SimCore.Tests.MmgTestSupport;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 主機起動空氣(第三十八輪;規劃書第 6.2 節「啟動空氣次數上限」;使用者 2026-12-05 決定「擋下 + 自動補氣 + 警報」):
/// 剩 0 時需要起動的車令照收、主機不點火(MMG 與暫代模型)、engineStartNoAir 事件、state.engine.state = failed;
/// 車令回 STOP 再下令、有補回時才點火;空壓機整數補氣(0 → 滿 3600 s,ASSUMED);FSB2 上限 ASSUMED 19;
/// 起動空氣低壓警報(剩 ≤ ceil(上限 / 3));快照 / 還原(含累加器)、重設、紀錄重播一致。
/// </summary>
public class StartingAirTests
{
    private const double StartDelay = 5.0; // data/ships/FSB1/coefficients.full.json engine.startDelay_s
    private const int Fsb1Capacity = 19;   // data/ships/FSB1/particulars.json engine.maxConsecutiveStarts
    private const long RefillFull = 3600L * 50; // 累加器滿值 = 3600 s × 50 Hz

    private static SimulationEngine Mmg(ShipParticulars? ship = null) => MmgEngine(MmgScenario(0.0, telegraph: "STOP"), ship: ship);

    private static SimulationEngine Placeholder(double speedKn = 0.0, string telegraph = "STOP")
    {
        var sc = TestData.Minimal(speedKn: speedKn);
        sc.Initial.Telegraph = telegraph;
        return new SimulationEngine(TestData.Fsb1(), sc);
    }

    private static SimulationEngine Make(bool mmg) => mmg ? Mmg() : Placeholder();

    private static void Apply(SimulationEngine e, SimCommand c)
    {
        e.Enqueue(c);
        e.ProcessPendingCommands();
    }

    private static int Starts(SimulationEngine e) => e.BuildState().Engine!.StartsRemaining!.Value;

    /// <summary>同一 tick 內 DSAH / STOP 交替 <paramref name="count"/> 次(每次 DSAH 由停俥起動,依下令扣 1 次;不推進時間,主機不會點火),最後停在 STOP。</summary>
    private static void SpendStarts(SimulationEngine e, int count)
    {
        for (var i = 0; i < count; i++)
        {
            Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
            Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
        }
    }

    /// <summary>主機起動結果事件(engineStartFailed / engineStartBlocked / engineStarted / engineStartNoAir),依發生順序;不含同為 source engine 的警報事件。</summary>
    private static SimEvent[] StartEvents(IEnumerable<SimEvent> events)
        => events.Where(x => x.Kind is SimEventKinds.EngineStartFailed or SimEventKinds.EngineStartBlocked or SimEventKinds.EngineStarted or SimEventKinds.EngineStartNoAir).ToArray();

    private static long Accumulator(SimulationEngine e) => e.CreateSnapshot().StartAirAccumulator;

    private static AlertStatus? Alert(SimulationEngine e, string id) => e.BuildState().Alerts?.FirstOrDefault(a => a.Id == id);

    // ------------------------------------------------------------------ 用完時擋下

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void EmptyAirBlocksStartUntilStopAndRefill(bool mmg)
    {
        var e = Make(mmg);
        var events = TestData.Capture(e);
        Assert.Equal(Fsb1Capacity, Starts(e));
        SpendStarts(e, Fsb1Capacity);
        Assert.Equal(0, Starts(e));
        TestData.RunTo(e, 1);
        var t0 = e.Time;
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        var st = e.BuildState();
        Assert.Equal(TelegraphOrder.DSAH, st.Telegraph);                   // 車令照收
        Assert.True(st.RpmOrder > 0);
        TestData.RunTo(e, t0 + StartDelay + 30);
        Assert.Equal(0.0, e.Actuators.Rpm, 9);                             // 不點火
        Assert.True(e.Actuators.StartAirBlocked);
        st = e.BuildState();
        Assert.Equal(EngineRunState.Failed, st.Engine!.State);             // 主機方塊的指示與 engineStartFailure 封鎖時相同
        Assert.Equal(TelegraphOrder.DSAH, st.Telegraph);
        var noAir = Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.Equal(SimEventSources.Engine, noAir.Source);
        Assert.True(noAir.Visible);
        Assert.Null(noAir.ItemId);
        Assert.Equal(0.0, noAir.DataNumber("startsRemaining"));
        Assert.Equal((double)Fsb1Capacity, noAir.DataNumber("capacity"));
        Assert.Equal("DSAH", noAir.DataString("telegraph"));
        // MMG:到達起動時間(5 s)那一步才被點火閘拒絕;暫代模型沒有起動時間,下令後第一步(事件時刻 = 該步起點)
        Assert.Equal(mmg ? t0 + StartDelay : t0, noAir.T, 6);
        Assert.DoesNotContain(events, x => x.Kind is SimEventKinds.EngineStartBlocked or SimEventKinds.EngineStartFailed or SimEventKinds.EngineStarted);

        // 補回 1 次後仍不自動點火(須回 STOP 再下令)
        TestData.RunTo(e, 200);
        Assert.Equal(1, Starts(e));
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);

        // 回 STOP 解除封鎖;再下令時有補回的次數 → 消耗 1 次並點火
        Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
        Assert.False(e.Actuators.StartAirBlocked);
        TestData.RunTo(e, 201);
        Assert.NotEqual(EngineRunState.Failed, e.BuildState().Engine!.State);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.SAH));
        Assert.Equal(0, Starts(e));
        TestData.RunTo(e, 201 + StartDelay + 30);
        Assert.True(e.Actuators.Rpm > 30, $"補回後起動(rpm {e.Actuators.Rpm})");
        Assert.Equal(EngineRunState.Running, e.BuildState().Engine!.State);
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void StillEmptyAfterStopKeepsBlocking(bool mmg)
    {
        var e = Make(mmg);
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 20);
        Assert.True(e.Actuators.StartAirBlocked);
        // 沒有補回(剩 0)就回 STOP 再下令:仍不點火、再發一次事件
        Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
        TestData.RunTo(e, 25);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.HAH));
        TestData.RunTo(e, 60);
        Assert.Equal(0, Starts(e));
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        Assert.Equal(2, events.Count(x => x.Kind == SimEventKinds.EngineStartNoAir));
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
    }

    // ------------------------------------------------------------------ 下令到點火閘之間有補回(審查 REV38-1)

    /// <summary>
    /// engineStartNoAir 的 data.startsRemaining 是「下令時」的剩餘次數(一律 0):下令後、到點火閘之前空壓機補回 1 次時,
    /// 這次車令照樣被擋(依下令判斷;補回不會自己點火),事件資料仍是 0,不是點火閘那一刻的 1(修改前讀當下的剩餘而送 1)。
    /// MMG 由停俥起動:補回前 3 s 下令,點火閘在起動時間(5 s)後 → 補回落在中間。
    /// </summary>
    [Fact]
    public void NoAirEventDataIsZeroWhenRefillLandsBeforeGateMmgStart()
    {
        var e = Mmg();
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity);                                      // tick 0:剩 0;第一次補回在 tick 9474(189.48 s)
        TestData.RunTo(e, 186.5);
        Assert.Equal(0, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));               // 下令時剩 0
        TestData.RunTo(e, 186.5 + StartDelay + 2);
        var noAir = Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.True(noAir.T > 9474 * 0.02, $"點火閘在補回之後(事件 t = {noAir.T})");
        Assert.Equal(1, Starts(e));                                        // 已補回 1 次
        Assert.Equal(0.0, noAir.DataNumber("startsRemaining"));            // 事件資料仍是下令時的 0
        Assert.True(e.Actuators.StartAirBlocked);
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
    }

    /// <summary>MMG 換向(進車中下 DSAS):換向要等軸停住、約 110 s 才到點火閘,期間補回 1 次;事件資料仍是 0,主機仍被擋。</summary>
    [Fact]
    public void NoAirEventDataIsZeroWhenRefillLandsDuringMmgReversal()
    {
        var e = MmgEngine(MmgScenario(10.0, telegraph: "HAH"));
        var events = TestData.Capture(e);
        TestData.RunTo(e, 60);
        SpendStarts(e, Fsb1Capacity + 1);                                  // 進車中第一次 DSAH 不扣:20 組才用到 0;最後停在 STOP,軸還在進車方向轉
        Assert.Equal(0, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.HAH));                // 同一 tick 再進車:軸同向轉,不經點火閘照常運轉(剩 0)
        TestData.RunTo(e, 200);
        Assert.Equal(0, Starts(e));
        Assert.True(e.Actuators.Rpm > 30, $"仍在進車運轉(rpm {e.Actuators.Rpm})");
        var refillAt = 60 + 9474 * 0.02;                                   // 用完的那一 tick 起算,第一次補回約 249.5 s
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAS));               // 換向,下令時剩 0
        TestData.RunTo(e, 600);
        var noAir = Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.True(noAir.T > refillAt, $"點火閘在補回之後(事件 t = {noAir.T},補回 t ≈ {refillAt})");
        Assert.Equal(0.0, noAir.DataNumber("startsRemaining"));
        Assert.True(Starts(e) >= 1);
        Assert.True(e.Actuators.StartAirBlocked);
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
    }

    /// <summary>暫代模型:補氣在致動器之前(同一步),所以在「下一步就補回」的那一 tick 下令時,點火閘那一步剩餘已是 1;事件資料仍是 0。</summary>
    [Fact]
    public void NoAirEventDataIsZeroWhenRefillLandsInGateStepPlaceholder()
    {
        var e = Placeholder();
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity);
        var guard = 0;
        while (Accumulator(e) + Fsb1Capacity < RefillFull && guard++ < 20_000) e.Step();
        Assert.Equal(0, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        e.Step();
        Assert.Equal(1, Starts(e));
        var noAir = Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.Equal(0.0, noAir.DataNumber("startsRemaining"));
        Assert.True(e.Actuators.StartAirBlocked);
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
    }

    [Fact]
    public void ReversalOrDirectionChangeWhileBlockedNeitherChargesNorUnblocks()
    {
        var e = Mmg();
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 200);                                            // 封鎖中補回 1 次
        Assert.Equal(1, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.SAS));                // 換向:不扣、不解除(須回 STOP)
        Apply(e, SimCommand.Telegraph(TelegraphOrder.HAS));                // 同向改段:不扣
        TestData.RunTo(e, 300);
        Assert.Equal(1, Starts(e));
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        Assert.True(e.Actuators.StartAirBlocked);
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
    }

    [Fact]
    public void SameDirectionChangesDoNotCharge()
    {
        var e = Mmg();
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        Assert.Equal(Fsb1Capacity - 1, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.SAH));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.HAH));
        Apply(e, SimCommand.Rpm(90));
        Assert.Equal(Fsb1Capacity - 1, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
        Assert.Equal(Fsb1Capacity - 1, Starts(e));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAS));               // 由停俥起動(倒車)
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));               // 換向
        Assert.Equal(Fsb1Capacity - 3, Starts(e));
    }

    /// <summary>
    /// 暫代模型:情境開始即進車(狀態機初值 Run),停俥到軸靜止(暫代模型在點火閘未啟用時不更新 EngineMode)、用完空氣後再進車:
    /// 不得沿用陳舊的「運轉中」而跳過點火閘。
    /// </summary>
    [Fact]
    public void PlaceholderStaleRunStateDoesNotBypassEmptyAir()
    {
        var e = Placeholder(speedKn: 8.0, telegraph: "HAH");
        var events = TestData.Capture(e);
        Assert.Equal(EngineMode.Run, e.Actuators.EngineMode);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
        TestData.RunTo(e, 120);
        Assert.True(Math.Abs(e.Actuators.Rpm) < e.Actuators.Parameters.ShaftStillRpm);
        Assert.Equal(EngineMode.Run, e.Actuators.EngineMode);              // 陳舊狀態(前提)
        SpendStarts(e, Fsb1Capacity);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.HAH));
        TestData.RunTo(e, 160);
        Assert.True(Math.Abs(e.Actuators.Rpm) < e.Actuators.Parameters.ShaftStillRpm, $"不得點火(rpm {e.Actuators.Rpm})");
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
    }

    /// <summary>
    /// 停俥後軸仍同向轉動(|rpm| ≥ ShaftStillRpm,約最高轉速的 2 %)時再進車,主機不經點火閘直接回到運轉(不需起動空氣):
    /// 剩 0 也照常運轉、不發事件(已知行為,文件寫明;MMG 與暫代模型都一樣,審查 REV38-4)。
    /// </summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void ShaftStillTurningAheadResumesWithoutAir(bool mmg)
    {
        var e = mmg ? MmgEngine(MmgScenario(10.0, telegraph: "HAH")) : Placeholder(10.0, "HAH");
        var events = TestData.Capture(e);
        TestData.RunTo(e, 60);
        // 進車中第一次 DSAH 同向、不扣;之後每組 STOP → DSAH 扣 1:19 + 1 組才用到 0(最後停在 STOP)
        SpendStarts(e, Fsb1Capacity + 1);
        Assert.Equal(0, Starts(e));
        TestData.RunTo(e, 62);
        Assert.True(e.Actuators.Rpm > 10);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.HAH));                // 剩 0:記下「沒有空氣」,但軸同向轉 → 不經點火閘
        Assert.True(e.Actuators.StartAirUnpaid);
        TestData.RunTo(e, 120);
        Assert.Equal(0, Starts(e));
        Assert.True(e.Actuators.Rpm > 50);
        Assert.False(e.Actuators.HasStartAirState);
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.Equal(EngineRunState.Running, e.BuildState().Engine!.State);
    }

    [Fact]
    public void TimelineOrdersAreBlockedToo()
    {
        var sc = TestData.Minimal("""
            timeline:
              - id: go
                when: { type: time, atLeast: 10 }
                actions: [ { ownShip: { telegraph: DSAH } } ]
            """, speedKn: 0.0);
        sc.Initial.Telegraph = "STOP";
        var e = new SimulationEngine(TestData.Fsb1(), sc);
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity);
        TestData.RunTo(e, 30);
        Assert.Equal(TelegraphOrder.DSAH, e.BuildState().Telegraph);
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.Contains(events, x => x.Kind == SimEventKinds.OwnShipOverride);
    }

    // ------------------------------------------------------------------ engineStartFailure 同時成立

    [Fact]
    public void StartFailureRetriesRunOutOfAir()
    {
        var e = Mmg();
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity - 2);                                  // 剩 2
        Apply(e, SimCommand.InjectFault(FaultNames.EngineStartFailure));   // 每次失敗
        TestData.RunTo(e, 1);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));               // 下令 −1 → 1
        Assert.Equal(1, Starts(e));
        TestData.RunTo(e, 1 + StartDelay + 0.5);                           // 第 1 次失敗 −1 → 0(第 2 次的空氣)
        Assert.Equal(0, Starts(e));
        TestData.RunTo(e, 1 + 2 * StartDelay + 0.5);                       // 第 2 次失敗:沒有空氣可再試
        Assert.Equal(2, events.Count(x => x.Kind == SimEventKinds.EngineStartFailed));
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        TestData.RunTo(e, 60);
        var noAir = Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        Assert.Equal(1 + 3 * StartDelay, noAir.T, 6);                      // 第 3 次嘗試的時刻被點火閘拒絕
        Assert.Equal(2, events.Count(x => x.Kind == SimEventKinds.EngineStartFailed));
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.EngineStartBlocked);
        // 依序:failed(再試扣到 0)、failed(沒有空氣:標記,不扣)、noAir(第 3 次嘗試被點火閘擋下;不會走到起動失敗的封鎖)
        var engineEvents = StartEvents(events);
        Assert.Equal(new[] { SimEventKinds.EngineStartFailed, SimEventKinds.EngineStartFailed, SimEventKinds.EngineStartNoAir },
            engineEvents.Select(x => x.Kind).ToArray());
        Assert.Equal(new double?[] { 0.0, 0.0, 0.0 }, engineEvents.Select(x => x.DataNumber("startsRemaining")).ToArray());
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        Assert.Equal(EngineRunState.Failed, e.BuildState().Engine!.State);
        Assert.Equal(0, Starts(e));
    }

    [Fact]
    public void StartFailureWithAirStillConsumesThreeAsBefore()
    {
        // E14 開場:attempts 2 → 下令 1 次 + 自動再試 2 次(EngineStartFailureTests 的既有斷言;起動空氣足夠時行為不變)
        var e = Mmg();
        var events = TestData.Capture(e);
        Apply(e, SimCommand.InjectFault(FaultNames.EngineStartFailure, new { attempts = 2 }));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 3 * StartDelay + 2);
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStarted);
        Assert.Equal(Fsb1Capacity - 3, Starts(e));
        Assert.DoesNotContain(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
    }

    /// <summary>
    /// engineStartFailure 不帶 args(每次都失敗):下令 1 次(第 1 次嘗試)+ 兩次自動再試各 1 次 = 19 → 16;第 3 次失敗造成封鎖、不再試,不扣
    /// (第三十八輪驗收裁決,審查 REV38-6;修改前 ca3b417 與修正階段是 19 → 15,多算封鎖那一次)。
    /// </summary>
    [Fact]
    public void StartFailureBlockingAttemptDoesNotCharge()
    {
        var e = Mmg();
        var events = TestData.Capture(e);
        TestData.RunTo(e, 1);
        Apply(e, SimCommand.InjectFault(FaultNames.EngineStartFailure));
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 1 + 4 * StartDelay + 5);
        var engineEvents = StartEvents(events);
        Assert.Equal(new[] { SimEventKinds.EngineStartFailed, SimEventKinds.EngineStartFailed, SimEventKinds.EngineStartBlocked },
            engineEvents.Select(x => x.Kind).ToArray());
        Assert.Equal(new double?[] { 17.0, 16.0, 16.0 }, engineEvents.Select(x => x.DataNumber("startsRemaining")).ToArray());
        Assert.Equal(Fsb1Capacity - 3, Starts(e));
    }

    /// <summary>
    /// 邊界:下令前剩 3 次 = 剛好夠 3 次嘗試(下令 1 + 再試 2)→ 第 3 次照常嘗試、失敗而封鎖(不是 engineStartNoAir),剩 0;
    /// 下令前剩 4 次 → 封鎖後剩 1(封鎖那一次不扣;修改前會扣到 0)。
    /// </summary>
    [Theory]
    [InlineData(3, 0)]
    [InlineData(4, 1)]
    public void StartFailureThreeAttemptsUseThreeStarts(int before, int after)
    {
        var e = Mmg();
        var events = TestData.Capture(e);
        SpendStarts(e, Fsb1Capacity - before);
        Assert.Equal(before, Starts(e));
        Apply(e, SimCommand.InjectFault(FaultNames.EngineStartFailure));
        TestData.RunTo(e, 1);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 1 + 4 * StartDelay + 5);
        var engineEvents = StartEvents(events);
        Assert.Equal(new[] { SimEventKinds.EngineStartFailed, SimEventKinds.EngineStartFailed, SimEventKinds.EngineStartBlocked },
            engineEvents.Select(x => x.Kind).ToArray());
        Assert.Equal(after, (int)engineEvents[^1].DataNumber("startsRemaining")!.Value);
        Assert.Equal(after, Starts(e));
        Assert.True(e.Actuators.StartBlocked);
        Assert.False(e.Actuators.HasStartAirState);
    }

    // ------------------------------------------------------------------ 補氣

    [Fact]
    public void RefillFunctionIsIntegerAndStopsWhenFull()
    {
        // FSB1:每 tick 加 19,累加器 ≥ 180000 時補 1 次(每 9473.68… tick),補滿歸零
        var (n, acc) = (0, 0L);
        var ticksAt = new List<long>();
        for (long t = 1; t <= RefillFull + 10; t++)
        {
            var before = n;
            (n, acc) = StartingAir.Refill(n, acc, Fsb1Capacity, 50);
            if (n != before) ticksAt.Add(t);
            Assert.InRange(acc, 0, RefillFull - 1);
        }
        Assert.Equal(Enumerable.Range(1, Fsb1Capacity).Select(k => (long)Math.Ceiling(k * (double)RefillFull / Fsb1Capacity)), ticksAt);
        Assert.Equal(9474L, ticksAt[0]);
        Assert.Equal(RefillFull, ticksAt[^1]);                             // 0 → 19 剛好 3600 s
        Assert.Equal((Fsb1Capacity, 0L), (n, acc));
        Assert.Equal((Fsb1Capacity, 0L), StartingAir.Refill(Fsb1Capacity, 0, Fsb1Capacity, 50));
        // 上限 1:3600 s 補 1 次;上限很大(超過累加器滿值):每 tick 最多補 1 次
        Assert.Equal((1, 0L), Enumerable.Range(0, (int)RefillFull).Aggregate((0, 0L), (s, _) => StartingAir.Refill(s.Item1, s.Item2, 1, 50)));
        Assert.Equal((0, RefillFull - 1), Enumerable.Range(0, (int)RefillFull - 1).Aggregate((0, 0L), (s, _) => StartingAir.Refill(s.Item1, s.Item2, 1, 50)));
        Assert.Equal((1, 200_000L - RefillFull), StartingAir.Refill(0, 0, 200_000, 50));
        // 門檻 ceil(上限 / 3)
        Assert.Equal(7, StartingAir.LowThreshold(19));
        Assert.Equal(1, StartingAir.LowThreshold(1));
        Assert.Equal(1, StartingAir.LowThreshold(3));
        Assert.Equal(2, StartingAir.LowThreshold(4));
    }

    [Fact]
    public void EngineRefillCadenceMatchesIntegerTicksAndStopsWhenFull()
    {
        var e = Mmg();
        SpendStarts(e, Fsb1Capacity);                                      // tick 0:剩 0、累加器 0
        Assert.Equal(0L, e.Tick);
        Assert.Equal((0, 0L), (Starts(e), Accumulator(e)));
        var seen = new List<long>();
        var last = 0;
        while (e.Tick < RefillFull + 100)
        {
            e.Step();
            var n = Starts(e);
            if (n != last) { Assert.Equal(last + 1, n); seen.Add(e.Tick); last = n; }
            if (e.Tick == 9473) Assert.Equal(9473L * 19, Accumulator(e));
        }
        // 第 k 次補回在 tick ceil(k × 180000 / 19)(逐次核對到整數 tick)
        Assert.Equal(Enumerable.Range(1, Fsb1Capacity).Select(k => (k * RefillFull + Fsb1Capacity - 1) / Fsb1Capacity), seen);
        Assert.Equal(Fsb1Capacity, Starts(e));
        Assert.Equal(0L, Accumulator(e));                                  // 補滿即停、累加器歸零
    }

    [Fact]
    public void FrozenEngineDoesNotRefill()
    {
        var e = Mmg();
        SpendStarts(e, 3);
        Apply(e, SimCommand.Freeze());
        for (var i = 0; i < 20_000; i++) e.Step();
        Assert.Equal(0L, e.Tick);
        Assert.Equal(Fsb1Capacity - 3, Starts(e));
    }

    // ------------------------------------------------------------------ 上限

    [Fact]
    public void Fsb2UsesAssumedNineteen()
    {
        Assert.Null(TestData.Fsb2().Engine.MaxConsecutiveStarts);           // 交船文件沒有(不寫回 particulars)
        Assert.True(StartingAir.CapacityAssumed(TestData.Fsb2()));
        Assert.False(StartingAir.CapacityAssumed(TestData.Fsb1()));
        Assert.Equal(19, StartingAir.AssumedMaxConsecutiveStarts);
        Assert.Equal(19, StartingAir.Capacity(TestData.Fsb2()));
        var sc = MmgScenario(0.0, telegraph: "STOP");
        sc.Ship.Id = "FSB2";
        var e = new SimulationEngine(TestData.Fsb2(), sc);
        var events = TestData.Capture(e);
        Assert.Equal(19, Starts(e));
        Assert.Contains("\"startsRemaining\":19", ContractJson.Serialize(e.BuildState().Engine));
        SpendStarts(e, 19);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 30);
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        Assert.Single(events, x => x.Kind == SimEventKinds.EngineStartNoAir);
        TestData.RunTo(e, 3600);
        Assert.Equal(19, Starts(e));
    }

    [Fact]
    public void CapacityOneRaisesLowAlertWhenFull()
    {
        var ship = TestData.Fsb1();
        ship.Engine.MaxConsecutiveStarts = 1;
        var e = Mmg(ship);
        e.Step();
        Assert.Equal(1, Starts(e));
        Assert.NotNull(Alert(e, AlertIds.StartAirLow));                    // 門檻 ceil(1/3) = 1:滿的時候也成立(依定案的規則)
        SpendStarts(e, 1);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 20);
        Assert.Equal(0.0, e.Actuators.Rpm, 9);
        TestData.RunTo(e, 3601);
        Assert.Equal(1, Starts(e));
    }

    [Fact]
    public void LargeCapacityRefillsEveryFewTicks()
    {
        var ship = TestData.Fsb1();
        ship.Engine.MaxConsecutiveStarts = 1000;
        var e = Mmg(ship);
        SpendStarts(e, 5);
        Assert.Equal(995, Starts(e));
        while (e.Tick < 180) e.Step();
        Assert.Equal(996, Starts(e));                                      // 180000 / 1000 = 180 tick 補 1 次
        Assert.Null(Alert(e, AlertIds.StartAirLow));
    }

    // ------------------------------------------------------------------ 警報

    [Fact]
    public void LowAirAlertRaisesClearsAndTransfersToEcr()
    {
        var e = Mmg();
        var events = TestData.Capture(e);
        var threshold = StartingAir.LowThreshold(Fsb1Capacity);
        Assert.Equal(7, threshold);
        SpendStarts(e, Fsb1Capacity - threshold - 1);                      // 剩 8:未成立
        e.Step();
        Assert.Null(Alert(e, AlertIds.StartAirLow));
        SpendStarts(e, 1);                                                 // 剩 7:成立
        e.Step();
        var a = Alert(e, AlertIds.StartAirLow);
        Assert.NotNull(a);
        Assert.Equal(AlertPriority.Warning, a!.Priority);
        Assert.Equal(AlertState.ActiveUnacknowledged, a.State);
        var raised = Assert.Single(events, x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == AlertIds.StartAirLow);
        Assert.Equal(SimEventSources.Engine, raised.Source);
        var def = AlertCatalogue.Find(AlertIds.StartAirLow)!;
        Assert.Equal((17, AlertPriority.Warning, AlertCategory.B, "engine", "起動空氣低壓", "START AIR PRESSURE LOW"),
            (def.Number, def.Priority, def.Category, def.Source, def.Text, def.NmeaText));
        // 轉給機控室,在機控室確認
        Apply(e, SimCommand.AlertTransfer(AlertIds.StartAirLow, AlertStations.Ecr));
        Assert.Equal(AlertStations.Ecr, Alert(e, AlertIds.StartAirLow)!.TransferredTo);
        Apply(e, SimCommand.AlertAcknowledge(AlertIds.StartAirLow, AlertStations.Ecr));
        Assert.Equal(AlertState.ActiveAcknowledged, Alert(e, AlertIds.StartAirLow)!.State);
        // 補回到 8(高於門檻)→ 解除(已確認 → normal,從清單移除)
        var ticksToRefill = (RefillFull + Fsb1Capacity - 1) / Fsb1Capacity;
        while (Starts(e) <= threshold && e.Tick <= ticksToRefill) e.Step();   // 有上限:補氣壞掉時失敗而不是卡住
        Assert.Equal(ticksToRefill, e.Tick);
        Assert.Null(Alert(e, AlertIds.StartAirLow));
        Assert.Contains(events, x => x.Kind == SimEventKinds.AlertRectified && x.ItemId == AlertIds.StartAirLow);
        // 再扣到門檻 → 再成立(新的未確認)
        SpendStarts(e, 1);
        e.Step();
        Assert.Equal(AlertState.ActiveUnacknowledged, Alert(e, AlertIds.StartAirLow)!.State);
        Assert.Equal(2, events.Count(x => x.Kind == SimEventKinds.AlertRaised && x.ItemId == AlertIds.StartAirLow));
    }

    // ------------------------------------------------------------------ 確定性

    /// <summary>
    /// 雜湊(第三十八輪 A6):起動空氣只在剩 0(或擋下)時才進狀態雜湊。同一 tick 內扣次數(不推進時間,物理相同)再跑 100 步:
    /// 剩 2 與剩 1 的雜湊相同(兩者低壓警報都在同一 tick 成立,警報狀態一樣),剩 0 的不同(STARTAIR 區塊附加)。
    /// </summary>
    [Fact]
    public void StateHashCarriesStartAirOnlyWhenEmpty()
    {
        SimulationEngine Run(int spent)
        {
            var e = Mmg();
            SpendStarts(e, spent);
            e.Run(100);
            return e;
        }
        var two = Run(Fsb1Capacity - 2);
        var one = Run(Fsb1Capacity - 1);
        var zero = Run(Fsb1Capacity);
        Assert.Equal((2, 1, 0), (Starts(two), Starts(one), Starts(zero)));
        Assert.NotNull(Alert(two, AlertIds.StartAirLow));
        Assert.Equal(two.StateHash, one.StateHash);
        Assert.NotEqual(one.StateHash, zero.StateHash);
        Assert.NotEqual(two.StateHash, zero.StateHash);
    }

    [Theory]
    [InlineData(true, 30.0)]    // 剛用完、補氣累加中
    [InlineData(true, 12.0)]    // 封鎖中
    [InlineData(true, 1.0)]     // 下令後、尚未到達點火閘(沒有空氣、未封鎖)
    [InlineData(false, 12.0)]
    [InlineData(false, 1.0)]
    public void SnapshotRestoreContinuesBitIdentical(bool mmg, double snapAt)
    {
        var a = Make(mmg);
        SpendStarts(a, Fsb1Capacity);
        TestData.RunTo(a, 0.5);
        Apply(a, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(a, snapAt);
        var snap = EngineSnapshot.FromJson(a.CreateSnapshot().ToJson());
        Assert.True(snap.StartAirAccumulator > 0);
        Assert.Equal(0, snap.StartsRemaining);
        Assert.True(snap.Actuators.StartAirUnpaid);
        var b = Make(mmg);
        b.Restore(snap);
        Assert.Equal(a.StateHash, b.StateHash);
        foreach (var e in new[] { a, b })
        {
            TestData.RunTo(e, 250);
            Apply(e, SimCommand.Telegraph(TelegraphOrder.STOP));
            TestData.RunTo(e, 260);
            Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
            TestData.RunTo(e, 300);
        }
        Assert.Equal(a.StateHash, b.StateHash);
        Assert.Equal(Starts(a), Starts(b));
        Assert.Equal(Accumulator(a), Accumulator(b));
        Assert.True(a.Actuators.Rpm > 10);
    }

    [Fact]
    public void ResetRestoresFullAirAndClearsBlock()
    {
        var e = Mmg();
        SpendStarts(e, Fsb1Capacity);
        Apply(e, SimCommand.Telegraph(TelegraphOrder.DSAH));
        TestData.RunTo(e, 20);
        Assert.True(e.Actuators.StartAirBlocked);
        Apply(e, SimCommand.Reset());
        Assert.Equal(Fsb1Capacity, Starts(e));
        Assert.Equal(0L, Accumulator(e));
        Assert.False(e.Actuators.HasStartAirState);
        Assert.NotEqual(EngineRunState.Failed, e.BuildState().Engine!.State);
    }

    [Fact]
    public void OldSnapshotWithoutAccumulatorAndNullStartsRestoresFull()
    {
        // 第三十八輪以前的快照:沒有累加器、上限缺值的船(FSB2)剩餘次數為 null → 視為滿
        var sc = MmgScenario(0.0, telegraph: "STOP");
        sc.Ship.Id = "FSB2";
        var e = new SimulationEngine(TestData.Fsb2(), sc);
        TestData.RunTo(e, 1);
        var json = e.CreateSnapshot().ToJson();
        Assert.DoesNotContain("startAir", json, StringComparison.OrdinalIgnoreCase);   // 預設值不寫出(既有快照位元不變)
        var old = EngineSnapshot.FromJson(json) with { StartsRemaining = null };
        SpendStarts(e, 5);
        e.Restore(old);
        Assert.Equal(19, Starts(e));
        Assert.Equal(0L, Accumulator(e));
    }

    [Fact]
    public void RecordWithDrainAndRefillReplaysTwiceWithSameHash()
    {
        var path = Path.Combine(TestData.TestRecordsDirectory, $"startair-{Guid.NewGuid():N}.jsonl");
        var a = Mmg();
        using (var w = new RecordWriter(path, a))
        {
            for (var i = 0; i < Fsb1Capacity; i++)
            {
                Apply(a, SimCommand.Telegraph(TelegraphOrder.DSAH));
                TestData.RunTo(a, a.Time + 1);
                Apply(a, SimCommand.Telegraph(TelegraphOrder.STOP));
                TestData.RunTo(a, a.Time + 1);
            }
            Apply(a, SimCommand.Telegraph(TelegraphOrder.DSAH));
            TestData.RunTo(a, 250);                                       // 封鎖、補回 1 次
            Apply(a, SimCommand.Telegraph(TelegraphOrder.STOP));
            TestData.RunTo(a, 255);
            Apply(a, SimCommand.Telegraph(TelegraphOrder.DSAH));
            TestData.RunTo(a, 300);
            w.Close();
        }
        Assert.True(a.Actuators.Rpm > 10);
        Assert.Contains("engineStartNoAir", File.ReadAllText(path));
        Assert.Contains("startAirLow", File.ReadAllText(path));
        var r1 = Replayer.Replay(path, TestData.Ship, (s, l) => new Physics.Mmg.MmgDynamics(s, l, Fsb1Full));
        var r2 = Replayer.Replay(path, TestData.Ship, (s, l) => new Physics.Mmg.MmgDynamics(s, l, Fsb1Full));
        Assert.True(r1.HashMatches);
        Assert.True(r1.EventSequenceMatches, r1.FirstEventMismatch);
        Assert.True(r2.HashMatches);
        Assert.Equal(r1.ActualHash, r2.ActualHash);
    }

    [Fact]
    public void UnusedStartAirKeepsSnapshotJsonLayout()
    {
        // 起動空氣未用到 0:快照 JSON 不含新欄位(累加器 0 時不寫出;未滿時寫出但雜湊不含)
        var e = Mmg();
        TestData.RunTo(e, 10);
        var json = e.CreateSnapshot().ToJson();
        Assert.DoesNotContain("startAir", json, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("\"startsRemaining\":19", json);
    }
}
