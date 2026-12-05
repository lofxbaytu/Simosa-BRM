using SimosaBRM.SimCore.Contracts;
using Xunit;

namespace SimosaBRM.Sensors.Radar.Tests;

/// <summary>
/// 自船 AIS 失效(只記錄故障 aisFailure;第三十四輪,docs/design/radar-arpa.md 第 3.1 節):雷達服務依 state.faults 與
/// <see cref="RadarConfig.AisFailureFaults"/>(預設含 aisFailure)把 AIS 報告視為空 —— 純 AIS 目標立即消失、已融合的追蹤在
/// AisMisses 個追蹤週期後解除關聯;雷達回波與 ARPA 追蹤與沒有故障時逐位元相同;清除後恢復;設定清空即關閉。
/// </summary>
public class AisFailureTests
{
    private static LinearScene Scene(bool fault)
    {
        var s = new LinearScene { OwnSpeedKn = 8 };
        s.Targets.Add(new LinearTarget("ALFA", 2500, 4000, 250, 10, AisOn: true, Mmsi: 416001001));
        s.Targets.Add(new LinearTarget("BRAVO", -3000, 2000, 90, 12, AisOn: true, Mmsi: 416001002));
        s.Targets.Add(new LinearTarget("NOAIS", 1000, -3000, 0, 6));
        if (fault) s.Faults.Add("aisFailure");
        return s;
    }

    [Fact]
    public void DefaultConfigIncludesAisFailure()
    {
        Assert.Contains("aisFailure", RadarConfig.XBand().AisFailureFaults);
        Assert.Contains("aisFailure", RadarConfig.SBand().AisFailureFaults);
        Assert.Contains("aisFailure", new RadarConfig { Id = "t", Band = RadarBand.X }.AisFailureFaults);
    }

    [Fact]
    public void AisFailureRemovesAisButKeepsEchoAndArpa()
    {
        var withFault = Scene(true);
        var normal = Scene(false);
        var a = RadarFactory.X();
        var b = RadarFactory.X();
        var ra = withFault.Run(a, 0, 3);
        var rb = normal.Run(b, 0, 3);
        // 沒有故障時有純 AIS 目標;故障時沒有
        Assert.Equal(new[] { 416001001, 416001002 }, b.Tracks().AisTargets!.Select(x => x.Mmsi).ToArray());
        Assert.Null(a.Tracks().AisTargets);
        Assert.True(a.AisFailed);
        Assert.False(b.AisFailed);
        // 擷取 ALFA(兩台同一指令),跑到 b 已融合
        var g = normal.Truth("ALFA", 3);
        var cmd = $"{{\"cmd\":\"acquire\",\"bearing\":{Units.RadToDeg(g.BearingRad):F2},\"range\":{g.RangeNm:F3}}}";
        Assert.True(a.Apply(cmd).Ok);
        Assert.True(b.Apply(cmd).Ok);
        ra.AddRange(withFault.Run(a, 3.04, 120));
        rb.AddRange(normal.Run(b, 3.04, 120));
        Assert.True(b.Arpa.Tracks.Single().AisAssociated);
        Assert.False(a.Arpa.Tracks.Single().AisAssociated);
        Assert.Equal(0, a.Arpa.Tracks.Single().AisMmsi);
        Assert.Null(a.Tracks().Targets.Single().Ais);
        Assert.Null(a.Tracks().AisTargets);
        // 回波影像逐位元相同(AIS 不影響回波)
        Assert.Equal(rb.Sum(r => r.Frames.Count), ra.Sum(r => r.Frames.Count));
        Assert.Equal(rb.SelectMany(r => r.Frames), ra.SelectMany(r => r.Frames), new ByteArrayComparer());
        // ARPA 追蹤(位置、速度、CPA)相同:AIS 只做關聯,不進濾波
        var ta = a.Tracks().Targets.Single();
        var tb = b.Tracks().Targets.Single();
        Assert.Equal((tb.RangeNm, tb.BearingDeg, tb.CourseDeg, tb.SpeedKn, tb.CpaNm, tb.TcpaMin), (ta.RangeNm, ta.BearingDeg, ta.CourseDeg, ta.SpeedKn, ta.CpaNm, ta.TcpaMin));
    }

    [Fact]
    public void FusedTrackDropsAisAfterMissesAndRecoversWhenCleared()
    {
        var scene = Scene(false);
        var radar = RadarFactory.X();
        scene.Run(radar, 0, 2);
        var g = scene.Truth("ALFA", 2);
        Assert.True(radar.Apply($"{{\"cmd\":\"acquire\",\"bearing\":{Units.RadToDeg(g.BearingRad):F2},\"range\":{g.RangeNm:F3}}}").Ok);
        scene.Run(radar, 2.04, 120);
        Assert.True(radar.Arpa.Tracks.Single().AisAssociated);
        Assert.Equal(new[] { 416001002 }, radar.Tracks().AisTargets!.Select(x => x.Mmsi).ToArray());

        // 注入:純 AIS 目標在下一個追蹤週期(1 s)消失;融合在 AisMisses(3)個週期內解除
        scene.Faults.Add("aisFailure");
        double? dropped = null;
        scene.Run(radar, 120.04, 130, each: (t, _) => { if (dropped is null && !radar.Arpa.Tracks.Single().AisAssociated) dropped = t; });
        Assert.Null(radar.Tracks().AisTargets);
        Assert.NotNull(dropped);
        Assert.InRange(dropped!.Value - 120.0, 0.0, radar.Config.Arpa.AisMisses * radar.Config.TrackIntervalS + 1.0);
        Assert.Null(radar.Tracks().Targets.Single().Ais);

        // 清除:AIS 報告在下一個追蹤週期回來(ALFA 先以候選列在純 AIS 清單,附追蹤編號);融合依 AisHits 重新建立後只剩 BRAVO
        scene.Faults.Clear();
        scene.Run(radar, 130.04, 132);
        Assert.False(radar.AisFailed);
        var back = radar.Tracks().AisTargets!;
        Assert.Equal(new[] { 416001001, 416001002 }, back.Select(x => x.Mmsi).ToArray());
        Assert.Equal(radar.Arpa.Tracks.Single().Id, back.Single(x => x.Mmsi == 416001001).CandidateTrackId);
        scene.Run(radar, 132.04, 140);
        Assert.True(radar.Arpa.Tracks.Single().AisAssociated);
        Assert.Equal(new[] { 416001002 }, radar.Tracks().AisTargets!.Select(x => x.Mmsi).ToArray());
    }

    [Fact]
    public void EmptyConfigDisablesAisFailure()
    {
        var scene = Scene(true);
        var radar = RadarFactory.X(configure: c => c.AisFailureFaults.Clear());
        scene.Run(radar, 0, 3);
        Assert.False(radar.AisFailed);
        Assert.Equal(new[] { 416001001, 416001002 }, radar.Tracks().AisTargets!.Select(x => x.Mmsi).ToArray());
    }

    /// <summary>同一份狀態序列兩次輸出相同(確定性;含故障注入與清除)。</summary>
    [Fact]
    public void DeterministicWithFaultToggling()
    {
        string Run()
        {
            var scene = Scene(false);
            var radar = RadarFactory.X();
            var sb = new System.Text.StringBuilder();
            scene.Run(radar, 0, 10, each: (t, r) =>
            {
                if (Math.Abs(t - 4) < 1e-9) scene.Faults.Add("aisFailure");
                if (Math.Abs(t - 7) < 1e-9) scene.Faults.Clear();
                if (r.TracksDue) sb.Append(RadarJson.Text(radar.Tracks())).Append('\n');
            });
            return sb.ToString();
        }
        Assert.Equal(Run(), Run());
    }

    private sealed class ByteArrayComparer : IEqualityComparer<byte[]>
    {
        public bool Equals(byte[]? x, byte[]? y) => x is not null && y is not null && x.AsSpan().SequenceEqual(y);
        public int GetHashCode(byte[] obj) => obj.Length;
    }
}
