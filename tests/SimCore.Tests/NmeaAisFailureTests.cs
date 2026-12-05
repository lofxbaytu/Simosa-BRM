using SimosaBRM.Gateway.Nmea;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// NMEA 閘道與自船 AIS 失效(只記錄故障 aisFailure;第三十四輪,docs/design/sensors-alerts.md 第 6 節):
/// 故障期間停送他船 !AIVDM 與自船 !AIVDO,其他句子(TTM、HDT、GGA、ALR…)與沒有故障時逐句相同;清除後依原排程恢復;設定清空即關閉。
/// </summary>
public class NmeaAisFailureTests
{
    /// <summary>每一批(每個引擎步)的句子與當時的模擬秒。</summary>
    private sealed class BatchSink : INmeaSink
    {
        private readonly SimulationEngine _e;
        public BatchSink(SimulationEngine e) => _e = e;
        public List<(double T, string S)> Lines { get; } = new();
        public void Send(IReadOnlyList<string> sentences)
        {
            foreach (var s in sentences) Lines.Add((Math.Round(_e.Time, 2), s));
        }
        public void Dispose() { }
    }

    private static bool IsAis(string s) => s.StartsWith("!AIVDM", StringComparison.Ordinal) || s.StartsWith("!AIVDO", StringComparison.Ordinal);

    /// <summary>E01(T1 AIS 開)+ 自船 MMSI;inject/clear 為注入與清除的整秒(null = 不注入)。</summary>
    private static List<(double T, string S)> Run(int? inject, int? clear, IReadOnlyCollection<string>? faults = null, int seconds = 400)
    {
        var sc = TestData.Baseline();
        sc.Ship.Mmsi = 416100001;
        var e = new SimulationEngine(TestData.Fsb1(), sc);
        var sink = new BatchSink(e);
        using var gw = faults is null
            ? new NmeaGateway(e, sink, new DateTime(2026, 1, 1, 2, 0, 0, DateTimeKind.Utc))
            : new NmeaGateway(e, sink, new DateTime(2026, 1, 1, 2, 0, 0, DateTimeKind.Utc)) { AisFailureFaults = faults };
        for (var sec = 0; sec < seconds; sec++)
        {
            if (sec == inject) e.Enqueue(SimCommand.InjectFault("aisFailure"));
            if (sec == clear) e.Enqueue(SimCommand.ClearFault("aisFailure"));
            e.Run(50);
        }
        return sink.Lines;
    }

    [Fact]
    public void AisFailureStopsVdmAndVdoOnlyAndRecoversWhenCleared()
    {
        var reference = Run(null, null);
        var faulted = Run(30, 90);
        // 參考:兩種 AIS 句子都有
        Assert.Contains(reference, x => x.S.StartsWith("!AIVDM", StringComparison.Ordinal));
        Assert.Contains(reference, x => x.S.StartsWith("!AIVDO", StringComparison.Ordinal));
        // 其他句子逐句相同(含時刻)
        Assert.Equal(reference.Where(x => !IsAis(x.S)), faulted.Where(x => !IsAis(x.S)));
        // 故障期間(注入那一步起,到清除那一步前)沒有任何 VDM / VDO
        Assert.DoesNotContain(faulted, x => IsAis(x.S) && x.T > 30.0 && x.T <= 90.0);
        Assert.Contains(reference, x => x.S.StartsWith("!AIVDM", StringComparison.Ordinal) && x.T > 30.0 && x.T <= 90.0);
        Assert.Contains(reference, x => x.S.StartsWith("!AIVDO", StringComparison.Ordinal) && x.T > 30.0 && x.T <= 90.0);
        // 故障前與清除後與參考相同(同一排程;類型 5 靜態資料在下一個 6 分鐘排程點 362 s 才再送)
        Assert.Equal(reference.Where(x => IsAis(x.S) && (x.T <= 30.0 || x.T >= 91.0)), faulted.Where(x => IsAis(x.S) && (x.T <= 30.0 || x.T >= 91.0)));
        Assert.Contains(faulted, x => x.S.StartsWith("!AIVDO,1,", StringComparison.Ordinal) && x.T >= 91.0 && x.T <= 100.0);
        Assert.Contains(faulted, x => x.S.StartsWith("!AIVDM,2,", StringComparison.Ordinal) && x.T >= 91.0);
    }

    [Fact]
    public void EmptyAisFailureFaultsDisablesTheBehaviour()
    {
        var reference = Run(null, null, seconds: 60);
        var faulted = Run(10, null, faults: Array.Empty<string>(), seconds: 60);
        Assert.Equal(reference, faulted);
        using var gw = new NmeaGateway(TestData.Engine(), new CollectingNmeaSink());
        Assert.Equal(new[] { "aisFailure" }, gw.AisFailureFaults);
    }
}
