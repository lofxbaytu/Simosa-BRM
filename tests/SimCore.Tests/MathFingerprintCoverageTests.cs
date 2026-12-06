using System.Text.RegularExpressions;
using SimosaBRM.SimCore.Platform;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 指紋涵蓋的一致性(第四十輪):掃 <c>src/</c> 之下全部 C# 原始碼(SimCore、SimCore.Host、Sensors.*、Gateway.*、Visual.*、Shell.*、Tools.*、Console.*)
/// 的 <c>Math.&lt;名稱&gt;(</c> 與 <c>MathF.&lt;名稱&gt;(</c>:每一個名稱必須在指紋清單(<see cref="MathFingerprint.Functions"/>)或純算術的白名單裡。
/// 以後有人用了新的超越函數(例如 Math.Cbrt、Math.Log2)而沒有加進指紋,這項測試會失敗 —— 加進指紋並把引數表升版(m2)。
/// 另擋 <c>using static System.Math</c>(呼叫時不寫 Math.,掃不到)與 <c>double.Sin(</c> 之類的泛型數學寫法。
/// </summary>
public class MathFingerprintCoverageTests
{
    /// <summary>
    /// 純算術(IEEE 754 規定結果、或只是比較 / 取捨 / 位元操作,任何平台逐位元相同),不進指紋。
    /// 不放超越函數;FusedMultiplyAdd、IEEERemainder、ReciprocalEstimate 之類有平台差異疑慮的也不放(用到時再評估)。
    /// </summary>
    private static readonly HashSet<string> ArithmeticWhitelist = new(StringComparer.Ordinal)
    {
        "Abs", "Max", "Min", "Clamp", "Round", "Sign", "Floor", "Ceiling", "Truncate", "CopySign", "BitIncrement", "BitDecrement",
        "MaxMagnitude", "MinMagnitude", "BigMul", "DivRem",
    };

    private static readonly Regex Call = new(@"\b(MathF?)\.([A-Z][A-Za-z0-9]*)\s*\(", RegexOptions.CultureInvariant);
    private static readonly Regex GenericMath = new(@"\b(double|float|Double|Single)\.(Sin|Cos|Tan|Asin|Acos|Atan|Atan2|Sinh|Cosh|Tanh|Asinh|Acosh|Atanh|Exp|Exp2|Exp10|Log|Log2|Log10|Pow|Cbrt|Hypot|RootN|SinCos|SinPi|CosPi|TanPi|AsinPi|AcosPi|AtanPi|Atan2Pi|ExpM1|LogP1)\s*\(", RegexOptions.CultureInvariant);

    private static IEnumerable<string> SourceFiles()
    {
        var src = Path.Combine(TestData.Root, "src");
        return Directory.EnumerateFiles(src, "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar).Any(seg => seg is "bin" or "obj" or ".godot" or "node_modules"));
    }

    [Fact]
    public void EveryMathCallInSrc_IsFingerprintedOrArithmetic()
    {
        var fingerprinted = MathFingerprint.Functions.Select(f => f.SourceName).ToHashSet(StringComparer.Ordinal);
        var unknown = new List<string>();
        var used = new HashSet<string>(StringComparer.Ordinal);
        var files = 0;
        foreach (var file in SourceFiles())
        {
            files++;
            var rel = Path.GetRelativePath(TestData.Root, file).Replace('\\', '/');
            var lines = File.ReadAllLines(file);
            for (var i = 0; i < lines.Length; i++)
            {
                foreach (Match m in Call.Matches(lines[i]))
                {
                    var name = $"{m.Groups[1].Value}.{m.Groups[2].Value}";
                    used.Add(name);
                    if (!fingerprinted.Contains(name) && !(m.Groups[1].Value == "Math" && ArithmeticWhitelist.Contains(m.Groups[2].Value)))
                        unknown.Add($"{rel}:{i + 1}: {name}");
                }
                if (GenericMath.Match(lines[i]) is { Success: true } g) unknown.Add($"{rel}:{i + 1}: {g.Value.TrimEnd('(', ' ')}(泛型數學寫法,改寫成 Math.* 並加進指紋)");
                if (lines[i].Contains("using static System.Math", StringComparison.Ordinal))
                    unknown.Add($"{rel}:{i + 1}: using static System.Math(呼叫時不寫 Math.,一致性測試掃不到)");
            }
        }
        Assert.True(files > 100, $"只掃到 {files} 個 .cs 檔(src 的位置不對?)");
        Assert.True(unknown.Count == 0,
            "原始碼用到指紋清單以外的數學函式(加進 MathFingerprint.Functions 並升版,或確認是純算術後加進白名單):\n" + string.Join("\n", unknown));
        // 目前用到的超越函數都在清單裡(與第四十輪調查的結果相同);清單裡的函式至少用到一次(Sqrt 是對照組,也用到)
        foreach (var fn in MathFingerprint.Functions) Assert.Contains(fn.SourceName, used);
    }

    /// <summary>掃描本身會抓到新函式:把一行假的原始碼丟進同一組規則。</summary>
    [Fact]
    public void Scanner_FlagsUnknownFunctions()
    {
        Assert.Equal("Math.Cbrt", Call.Match("var a = Math.Cbrt(x);") is var m ? $"{m.Groups[1].Value}.{m.Groups[2].Value}" : "");
        Assert.Equal("MathF.Sin", Call.Match("var a = MathF.Sin (x);") is var m2 ? $"{m2.Groups[1].Value}.{m2.Groups[2].Value}" : "");
        Assert.Matches(Call, "System.Math.Exp(1)");
        Assert.DoesNotMatch(Call, "MathFingerprint.Compute()");
        Assert.DoesNotMatch(Call, "var pi = Math.PI;");
        Assert.Matches(GenericMath, "double.Sin(x)");
        Assert.DoesNotContain("Math.Cbrt", MathFingerprint.Functions.Select(f => f.SourceName));
        Assert.DoesNotContain("Cbrt", ArithmeticWhitelist);
    }
}
