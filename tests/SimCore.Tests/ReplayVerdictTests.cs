using SimosaBRM.SimCore.Recording;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// <c>--replay</c> 的判定表(第四十輪;<see cref="ReplayVerdicts.Decide"/>,docs/design/testing.md 2.1):六種情形加上
/// 「指紋相同或沒有、雜湊一致、完整性或事件不一致」(第四十輪之前就有的情形,行為不變)。
/// </summary>
public class ReplayVerdictTests
{
    // Decide(integrityOk, hashMatches, eventsMatch, fingerprintMatches)

    [Theory]
    [InlineData(true)]
    [InlineData(null)]
    public void Row1_SameOrNoFingerprint_AllConsistent_Exit0_UnchangedLine(bool? fp)
    {
        var v = ReplayVerdicts.Decide(true, true, true, fp);
        Assert.Equal(ReplayVerdictKind.Consistent, v.Kind);
        Assert.Equal(0, v.ExitCode);
        Assert.Equal("結果:狀態雜湊、完整性與事件序列一致", v.ResultLine); // 與第四十輪之前逐字相同(夾具工具只接受這一行)
        Assert.Empty(v.Hints);
    }

    [Theory]
    [InlineData(true, true)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(false, false)]
    public void Row2_SameFingerprint_HashMismatch_Exit1_WithSelfCheckHint(bool integrity, bool events)
    {
        var v = ReplayVerdicts.Decide(integrity, false, events, true);
        Assert.Equal(ReplayVerdictKind.HashMismatchSameFingerprint, v.Kind);
        Assert.Equal(1, v.ExitCode);
        Assert.Equal("結果:狀態雜湊不一致", v.ResultLine);
        Assert.Contains("--self-check", Assert.Single(v.Hints));
        Assert.Contains("指紋相同而雜湊不同", v.Hints[0]);
    }

    [Theory]
    [InlineData(true, true)]
    [InlineData(false, false)]
    public void Row3_NoFingerprint_HashMismatch_Exit1_WithOsHint(bool integrity, bool events)
    {
        var v = ReplayVerdicts.Decide(integrity, false, events, null);
        Assert.Equal(ReplayVerdictKind.HashMismatchNoFingerprint, v.Kind);
        Assert.Equal(1, v.ExitCode);
        Assert.Equal("結果:狀態雜湊不一致", v.ResultLine);
        Assert.Contains("沒有數學函式指紋", Assert.Single(v.Hints));
        Assert.Contains("docs/design/testing.md 2.1", v.Hints[0]);
    }

    [Fact]
    public void Row4_DifferentFingerprint_AllConsistent_Exit0_NotesFingerprint()
    {
        var v = ReplayVerdicts.Decide(true, true, true, false);
        Assert.Equal(ReplayVerdictKind.ConsistentFingerprintDiffers, v.Kind);
        Assert.Equal(0, v.ExitCode);
        Assert.StartsWith("結果:狀態雜湊、完整性與事件序列一致", v.ResultLine);
        Assert.Contains("指紋與錄製的電腦不同", v.ResultLine);
        Assert.NotEqual(ReplayVerdicts.AllConsistent, v.ResultLine); // 夾具工具不接受
    }

    [Fact]
    public void Row5_DifferentFingerprint_HashDiffers_IntegrityAndEventsOk_Exit0_Expected()
    {
        var v = ReplayVerdicts.Decide(true, false, true, false);
        Assert.Equal(ReplayVerdictKind.ExpectedHashDifference, v.Kind);
        Assert.Equal(0, v.ExitCode);
        Assert.Equal("結果:完整性與事件序列一致;狀態雜湊不同 —— 預期(錄製的電腦與本機的數學函式不同)", v.ResultLine);
        Assert.DoesNotContain("不一致", v.ResultLine);
    }

    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, true, false)]
    [InlineData(false, false, true)]
    [InlineData(true, false, false)]
    [InlineData(false, false, false)]
    public void Row6_DifferentFingerprint_IntegrityOrEventsMismatch_Exit1(bool integrity, bool hash, bool events)
    {
        var v = ReplayVerdicts.Decide(integrity, hash, events, false);
        Assert.Equal(ReplayVerdictKind.MismatchFingerprintDiffers, v.Kind);
        Assert.Equal(1, v.ExitCode);
        Assert.StartsWith("結果:", v.ResultLine);
        Assert.Contains("不一致", v.ResultLine);
        Assert.Contains("指紋不同;可能是數學函式的差異造成,也可能不是", v.ResultLine);
    }

    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, false, true)]
    [InlineData(false, false, null)]
    public void SameOrNoFingerprint_HashOk_IntegrityOrEventsMismatch_Exit1_UnchangedLine(bool integrity, bool events, bool? fp)
    {
        var v = ReplayVerdicts.Decide(integrity, true, events, fp);
        Assert.Equal(ReplayVerdictKind.IntegrityOrEventsMismatch, v.Kind);
        Assert.Equal(1, v.ExitCode);
        Assert.Equal("結果:狀態雜湊一致,但完整性或事件序列不一致", v.ResultLine);
    }

    /// <summary>所有 8 種輸入組合 × 4 種指紋(相同、不同、沒有、無法比較):結束碼 0 只出現在第 1、4、5 列;無法比較的判讀與「沒有」相同。</summary>
    [Fact]
    public void ExitZero_OnlyForRows1_4_5()
    {
        foreach (var (fp, incomparable) in new (bool?, bool)[] { (true, false), (false, false), (null, false), (null, true) })
            for (var bits = 0; bits < 8; bits++)
            {
                bool integrity = (bits & 1) != 0, hash = (bits & 2) != 0, events = (bits & 4) != 0;
                var v = ReplayVerdicts.Decide(integrity, hash, events, fp, incomparable);
                var expectZero = integrity && events && (hash || fp == false);
                Assert.True((v.ExitCode == 0) == expectZero, $"integrity={integrity} hash={hash} events={events} fp={fp} incomparable={incomparable} → {v.Kind} {v.ExitCode}");
                if (incomparable)
                    Assert.Equal(ReplayVerdicts.Decide(integrity, hash, events, null).ResultLine, v.ResultLine);
            }
    }

    /// <summary>
    /// 紀錄有指紋但無法與本機比較(格式不正確、引數表版本不同;審查後修正 F-B):雜湊不同 → 結束碼 1、「狀態雜湊不一致」加「無法比較」的提示
    /// (不是「沒有指紋」的提示,也不是第 5 列的「預期」);雜湊一致 → 第 1 列。
    /// </summary>
    [Theory]
    [InlineData(true, true)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public void IncomparableFingerprint_HashMismatch_Exit1_WithIncomparableHint(bool integrity, bool events)
    {
        var v = ReplayVerdicts.Decide(integrity, false, events, null, fingerprintIncomparable: true);
        Assert.Equal(ReplayVerdictKind.HashMismatchFingerprintIncomparable, v.Kind);
        Assert.Equal(1, v.ExitCode);
        Assert.Equal("結果:狀態雜湊不一致", v.ResultLine);
        Assert.Contains("無法與本機比較", Assert.Single(v.Hints));
        Assert.Contains("--self-check", v.Hints[0]);
        Assert.DoesNotContain("沒有數學函式指紋", v.Hints[0]);

        var ok = ReplayVerdicts.Decide(true, true, true, null, fingerprintIncomparable: true);
        Assert.Equal(ReplayVerdictKind.Consistent, ok.Kind);
        Assert.Equal(0, ok.ExitCode);
    }

    [Fact]
    public void SummaryComparison_RelativeTolerance()
    {
        Assert.True(SummaryComparison.EqualWithin("""{"a":1.0000000000001,"b":[1,2,{"c":"x"}],"d":null,"e":true}""", """{"a":1.0000000000002,"b":[1,2,{"c":"x"}],"d":null,"e":true}""", 1e-9));
        Assert.False(SummaryComparison.EqualWithin("""{"a":1.0}""", """{"a":1.00001}""", 1e-9));
        Assert.True(SummaryComparison.EqualWithin("""{"a":0}""", """{"a":0.0}""", 1e-9));
        Assert.False(SummaryComparison.EqualWithin("""{"a":0}""", """{"a":1e-300}""", 1e-9));
        Assert.False(SummaryComparison.EqualWithin("""{"a":"x"}""", """{"a":"y"}""", 1e-9));
        Assert.False(SummaryComparison.EqualWithin("""{"a":1,"b":2}""", """{"b":2,"a":1}""", 1e-9)); // 鍵的順序也要相同(同一個序列化器)
        Assert.False(SummaryComparison.EqualWithin("""[1,2]""", """[1,2,3]""", 1e-9));
        Assert.False(SummaryComparison.EqualWithin("""{"a":true}""", """{"a":false}""", 1e-9));
        Assert.False(SummaryComparison.EqualWithin("""{"a":1}""", """{"a":"1"}""", 1e-9));
    }
}
