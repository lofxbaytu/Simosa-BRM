using System.Text.RegularExpressions;
using SimosaBRM.SimCore.Platform;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 數學函式指紋(第四十輪;<see cref="MathFingerprint"/>)。指紋本身的值因作業系統而不同,<b>不寫成字面值</b>(docs/design/testing.md 2.1);
/// 只釘住與平台無關的引數表摘要(<see cref="MathFingerprintResult.ArgumentDigest"/>:引數位元的 SHA-256 —— 釘住的是「引數表沒有被改動」),
/// 並以假實作(某個函式的結果差 1 ulp)確認每一個函式、固定表與擬亂數引數都真的進了指紋。
/// </summary>
public class MathFingerprintTests
{
    /// <summary>
    /// m1 引數表的摘要(與平台無關:引數只由整數運算與位元組合產生)。這個值改變 = 引數表或函式清單被改了:
    /// 那是刻意的改動時,把 <see cref="MathFingerprint.TableVersion"/> 升成 m2(VersionByte 一起改)再更新這裡。
    /// </summary>
    private const string M1ArgumentDigest = "a25f78d42a07b8133a134a9fd31b7460d0e46cb624bd3eb6f82727fab7b9edd8";

    [Fact]
    public void ArgumentTable_IsPinned_PlatformIndependent()
    {
        var r = MathFingerprint.Compute();
        Assert.Equal("m1", MathFingerprint.TableVersion);
        Assert.Equal(1, MathFingerprint.VersionByte);
        Assert.Equal(M1ArgumentDigest, r.ArgumentDigest);
        Assert.Equal(16, r.FunctionCount);
        // 固定表 249 筆(原探針 217 筆 + Tan 11、Acos 11、Log10F 10)+ 16 × 2048 擬亂數
        Assert.Equal(249, r.FixedLines.Count);
        Assert.Equal(249 + 16 * MathFingerprint.RandomArgsPerFunction, r.CaseCount);
        Assert.True(MathFingerprint.RandomArgsPerFunction >= 2048);
    }

    [Fact]
    public void SameProcess_ComputesSameFingerprintTwice_AndCurrentIsCached()
    {
        var a = MathFingerprint.Compute();
        var b = MathFingerprint.Compute();
        Assert.Equal(a.Full, b.Full);
        Assert.Equal(a.Short, b.Short);
        Assert.Equal(a.FixedLines, b.FixedLines);
        Assert.Equal(a.Full, MathFingerprint.Current.Full);
        Assert.Same(MathFingerprint.Current, MathFingerprint.Current);
        // 延遲初始化、執行緒安全:多執行緒同時取,拿到同一個物件
        var seen = new System.Collections.Concurrent.ConcurrentBag<MathFingerprintResult>();
        Parallel.For(0, 16, _ => seen.Add(MathFingerprint.Current));
        Assert.All(seen, s => Assert.Same(MathFingerprint.Current, s));
        Assert.Equal(MathFingerprint.Current.Short, MathFingerprint.Short);
    }

    [Fact]
    public void Format_ShortIsVersionPlus16LowerHex_FullIs64LowerHex()
    {
        var r = MathFingerprint.Current;
        Assert.Matches("^m1-[0-9a-f]{16}$", r.Short);
        Assert.Matches("^[0-9a-f]{64}$", r.Full);
        Assert.Equal("m1-" + r.Full[..16], r.Short);
        Assert.Matches("^[0-9a-f]{64}$", r.ArgumentDigest);
        Assert.True(MathFingerprint.IsWellFormed(r.Short));
        Assert.True(MathFingerprint.IsWellFormed("m1-0123456789abcdef"));
        Assert.True(MathFingerprint.IsWellFormed("m12-0123456789abcdef"));
        foreach (var bad in new[] { null, "", "m1-", "m1-0123456789ABCDEF", "m1-0123456789abcde", "m1-0123456789abcdef0", "x1-0123456789abcdef", "m-0123456789abcdef", "mx-0123456789abcdef" })
            Assert.False(MathFingerprint.IsWellFormed(bad), bad ?? "(null)");
    }

    /// <summary>每一個函式換成「結果差 1 ulp」的假實作,指紋都要變、引數表摘要不變(= 每個函式都進了指紋;引數與實作無關)。</summary>
    /// <summary>
    /// 紀錄的指紋對本機的比較(審查後修正 F-B):只有格式正確、版本字首相同時才分得出相同 / 不同;
    /// 空字串、亂寫 → 格式不正確;m2 對 m1(引數表升版後,同一台電腦也會不同)→ 版本不同。
    /// </summary>
    [Fact]
    public void Compare_OnlySameVersionWellFormedValuesAreComparable()
    {
        const string local = "m1-0123456789abcdef";
        Assert.Equal(MathFingerprintComparison.Absent, MathFingerprint.Compare(null, local));
        Assert.Equal(MathFingerprintComparison.Same, MathFingerprint.Compare(local, local));
        Assert.Equal(MathFingerprintComparison.Different, MathFingerprint.Compare("m1-fedcba9876543210", local));
        Assert.Equal(MathFingerprintComparison.VersionDiffers, MathFingerprint.Compare("m2-0123456789abcdef", local));
        Assert.Equal(MathFingerprintComparison.VersionDiffers, MathFingerprint.Compare("m12-0123456789abcdef", local));
        Assert.Equal(MathFingerprintComparison.VersionDiffers, MathFingerprint.Compare(local, "m2-0123456789abcdef"));
        foreach (var bad in new[] { "", "whatever", "m1-0123456789ABCDEF", "m1-0123456789abcde", "m1_0123456789abcdef", " m1-0123456789abcdef" })
            Assert.Equal(MathFingerprintComparison.Malformed, MathFingerprint.Compare(bad, local));
        Assert.Equal(MathFingerprintComparison.Same, MathFingerprint.Compare(MathFingerprint.Short, MathFingerprint.Short));
    }

    [Fact]
    public void EveryFunction_OneUlpDifference_ChangesFingerprint_NotArguments()
    {
        var baseline = MathFingerprint.Compute();
        var seen = new HashSet<string> { baseline.Full };
        for (var i = 0; i < MathFingerprint.Functions.Count; i++)
        {
            var fns = MathFingerprint.Functions.ToArray();
            var real = fns[i];
            fns[i] = real with { Evaluate = (a, b) => Math.BitIncrement(real.Evaluate(a, b)) };
            var r = MathFingerprint.Compute(fns);
            Assert.True(seen.Add(r.Full), $"{real.Name} 差 1 ulp 時指紋應該改變(且與其他函式的突變不同)");
            Assert.Equal(baseline.ArgumentDigest, r.ArgumentDigest);
        }
    }

    /// <summary>只有一個擬亂數引數(固定表以外)的結果差 1 ulp,指紋也要變:擬亂數引數真的進了指紋。</summary>
    [Fact]
    public void SingleRandomCase_OneUlpDifference_ChangesFingerprint()
    {
        var baseline = MathFingerprint.Compute();
        var sinIndex = MathFingerprint.Functions.ToList().FindIndex(f => f.Name == "Sin");
        var target = MathFingerprint.Cases("Sin", sinIndex).Last();
        Assert.False(target.Fixed);
        var fns = MathFingerprint.Functions.ToArray();
        var real = fns[sinIndex];
        fns[sinIndex] = real with { Evaluate = (a, b) => a.Equals(target.A) ? Math.BitIncrement(real.Evaluate(a, b)) : real.Evaluate(a, b) };
        Assert.NotEqual(baseline.Full, MathFingerprint.Compute(fns).Full);
    }

    /// <summary>擬亂數引數的範圍與 <see cref="MathFingerprint.RandomCases"/> 的註解一致(讀程式定出的範圍)。</summary>
    [Fact]
    public void RandomArguments_StayWithinDocumentedRanges()
    {
        var idx = MathFingerprint.Functions.Select((f, i) => (f.Name, i)).ToDictionary(x => x.Name, x => x.i);
        List<MathCase> R(string name) => MathFingerprint.RandomCases(name, idx[name]).ToList();
        const double fourPi = 4.0 * Math.PI;

        foreach (var name in new[] { "Sin", "Cos", "Tan" })
        {
            var cs = R(name);
            Assert.Equal(MathFingerprint.RandomArgsPerFunction, cs.Count);
            var large = cs.Where((_, i) => i % 8 == 7).ToList();
            Assert.All(cs.Where((_, i) => i % 8 != 7), c => Assert.InRange(Math.Abs(c.A), 0.0, fourPi));
            Assert.All(large, c => Assert.InRange(Math.Abs(c.A), 4.0, 1048576.0));
            Assert.Contains(large, c => c.A < 0);
            Assert.Contains(large, c => c.A > 0);
        }
        foreach (var name in new[] { "Asin", "Acos" }) Assert.All(R(name), c => Assert.InRange(c.A, -1.0, 1.0));
        foreach (var name in new[] { "Sinh", "Cosh", "Tanh" }) Assert.All(R(name), c => Assert.InRange(c.A, -20.0, 20.0));
        Assert.All(R("Exp"), c => Assert.InRange(c.A, -50.0, 50.0));
        foreach (var name in new[] { "Log", "Log10", "Sqrt" }) Assert.All(R(name), c => Assert.InRange(c.A, Math.ScaleB(1.0, -40), Math.ScaleB(1.0, 40)));
        Assert.All(R("Log10F"), c => { Assert.InRange(c.A, Math.ScaleB(1.0, -20), Math.ScaleB(1.0, 20)); Assert.Equal(c.A, (double)(float)c.A); });
        var atan2 = R("Atan2");
        foreach (var (sy, sx) in new[] { (1, 1), (1, -1), (-1, 1), (-1, -1) })
            Assert.True(atan2.Count(c => Math.Sign(c.A) == sy && Math.Sign(c.B) == sx) > 300, $"Atan2 的象限 ({sy},{sx}) 取樣太少");
        var pow = R("Pow");
        Assert.All(pow, c => Assert.True(c.A > 0, "Pow 的底數都為正"));
        Assert.All(pow.Where((_, i) => i % 4 == 1), c => { Assert.Equal(10.0, c.A); Assert.InRange(c.B, -15.0, 15.0); });
        Assert.All(pow.Where((_, i) => i % 4 == 2), c => { Assert.Equal(3.3, c.A); Assert.True(c.B > 0 && c.B <= 1.0); });
        Assert.All(pow.Where((_, i) => i % 4 == 3), c => Assert.True(c.A > 0 && c.A <= 2.0));
        Assert.Contains(pow, c => c.B == 7.171633540303094);  // FSB1 full 的 froudeExponent
        Assert.Contains(pow, c => c.B == -1.5);
        // 引數全部是有限值,而且彼此不全相同
        foreach (var f in MathFingerprint.Functions)
        {
            var cs = MathFingerprint.RandomCases(f.Name, idx[f.Name]).ToList();
            Assert.All(cs, c => Assert.True(double.IsFinite(c.A) && double.IsFinite(c.B)));
            Assert.True(cs.Select(c => (c.A, c.B)).Distinct().Count() > MathFingerprint.RandomArgsPerFunction * 9 / 10, $"{f.Name} 的引數重複太多");
        }
    }

    /// <summary>產生引數的程式不呼叫任何平台的數學函式(讀原始碼:擬亂數產生器與引數表的區段裡沒有 Math.&lt;超越函數&gt;)。</summary>
    [Fact]
    public void ArgumentGenerator_DoesNotCallPlatformMath()
    {
        var src = File.ReadAllText(Path.Combine(TestData.Root, "src", "SimCore", "Platform", "MathFingerprint.cs"));
        var start = src.IndexOf("// ------------------------------------------------------------------ (a) 固定表", StringComparison.Ordinal);
        Assert.True(start > 0);
        // 去掉註解(註解裡會提到 Math.Pow 等字樣)
        var generator = string.Join("\n", src[start..].Split('\n').Select(l => l.IndexOf("//", StringComparison.Ordinal) is var k and >= 0 ? l[..k] : l));
        // 函式清單(Functions)在這之前;之後只允許 Math.PI、Math.E(常數)與 BitConverter 的位元組合
        var calls = Regex.Matches(generator, @"\bMathF?\.([A-Z][A-Za-z0-9]*)\b").Select(m => m.Groups[1].Value).Distinct().ToList();
        Assert.All(calls, c => Assert.Contains(c, new[] { "PI", "E" }));
    }
}
