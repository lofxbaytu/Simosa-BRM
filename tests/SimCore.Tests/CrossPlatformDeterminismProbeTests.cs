using System.Text;
using System.Text.RegularExpressions;
using SimosaBRM.SimCore.Platform;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 跨作業系統的確定性探針(只收集、不判定)。
/// <para>
/// 目的:回答「同一份輸入在 Windows 與 Linux 的狀態雜湊為什麼不同、從哪一個 tick 開始不同」。
/// 起因:2026-12-05 ca3b417 的 Windows CI,<see cref="RouteTrackerTests"/> 的 E06 案例拿 Linux 算的狀態雜湊去比 Windows 的結果而失敗
/// (換段 tick、航線欄位都相同,只有雜湊不同)。推定原因是核心用到的 Math.Sin / Cos / Exp / Pow / Atan2 / Log / Sinh / Cosh / Tanh / Atan / Log10 / Asin
/// 在兩個作業系統呼叫不同的 C 數學函式庫(Windows UCRT、Linux glibc),最後位元不同、逐 tick 累積 —— 還沒有證據,這個探針就是去收證據。
/// </para>
/// <para>
/// 輸出:<c>build/test-records/platform-diagnostics-determinism.log</c>(與 <see cref="ShutdownDiagnosticsLog"/> 同一個資料夾,CI 的
/// 「.NET 核心(Windows)」工作在 dotnet test 之後把它印出來);每次執行覆寫成這一次的內容。全部 ASCII、行尾 LF、數字用 InvariantCulture,
/// 不含時間、pid、路徑等每次不同的內容 —— 同一台機器連跑兩次逐位元相同。五段:
/// <list type="number">
/// <item><c>env</c>:作業系統、架構、執行階段、處理器數、Vector256 / FMA / AVX2 硬體加速、目前文化。</item>
/// <item><c>fingerprint</c>:數學函式指紋(短 / 完整 / 引數表摘要;第四十輪 <see cref="MathFingerprint"/>)。</item>
/// <item><c>math</c>:指紋固定表的每一筆(核心用到的每個數學函式加 Math.Sqrt 當對照),一行一筆「函式 引數(R) 結果的 64 位元十六進位 (結果 R)」。</item>
/// <item><c>engine</c>:E06(MMG,到 tick 21000)、暫代模型的最小情境(3000 tick)、E01(MMG,3000 tick)在固定 tick 的
/// 狀態雜湊與 u v r x y psi rpm rudder(十六進位 / R)。</item>
/// <item><c>determinism-code</c>:確定性代碼(與 <c>SimCore.Host --self-check</c> 相同的算法)。</item>
/// </list>
/// 第四十輪起表與計算都在產品程式 <see cref="PlatformSelfCheck"/>(<c>--self-check</c> 共用,不留兩份表);本測試只把結果寫成診斷檔。
/// 檔案格式 v2 = v1 的每一行(不變)加上 env 兩行、指紋三行、Tan / Acos / Log10F 的固定表與確定性代碼。
/// </para>
/// <para>
/// 怎麼讀:拿 CI 的 Windows 輸出(該步驟的 log)與開發容器(Linux)的輸出 <c>diff</c>。
/// math 段哪幾行不同 = 哪些函式在兩個作業系統最後位元不同;engine 段第一個不同的 tick 就是開始分岔的地方。
/// 若某個 tick 的 u v r x y psi rpm rudder 逐位元相同、雜湊卻不同,原因在運動狀態以外(事件順序、評估、時間表等),不是數學函式庫。
/// </para>
/// 只斷言與作業系統無關的事(檔案寫出來了、行數與格式對),不比任何字面值。不是量牆上時間的測試(不進 <see cref="WallClockBoundCollection"/>);
/// 平常約 1.5 s 跑完。
/// </summary>
public class CrossPlatformDeterminismProbeTests
{
    public const string FileName = "platform-diagnostics-determinism.log";

    [Fact]
    public void WritesPlatformDeterminismDiagnostics()
    {
        var result = PlatformSelfCheck.Run(TestData.Root);
        Assert.True(result.Complete, "儲存庫內的情境檔應該都在:" + string.Join(",", result.Missing.Select(m => m.File)));
        var lines = new List<string> { "# platform-diagnostics-determinism v2 (diff this file between OSes; see CrossPlatformDeterminismProbeTests / PlatformSelfCheck)" };
        lines.AddRange(PlatformSelfCheck.DiagnosticLines(result));

        var text = string.Join("\n", lines) + "\n";
        // TestRecordsDirectory 第一次存取時清掉上層資料夾的舊檔:先觸發它,再寫到上層(與 ShutdownDiagnosticsLog 同一個資料夾)
        var root = Path.GetDirectoryName(TestData.TestRecordsDirectory) ?? TestData.TestRecordsDirectory;
        var path = Path.Combine(root, FileName);
        try { File.WriteAllText(path, text, new UTF8Encoding(false)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // 比照 ShutdownDiagnosticsLog 不拋出寫檔例外;但這個測試的用途就是寫出這個檔,所以寫不出來就讓測試失敗並帶出原因
            Assert.Fail($"寫不出探針輸出 {path}:{ex.GetType().Name}:{ex.Message}");
        }

        // 只斷言與作業系統無關的事:檔案在、行數對、每行格式對
        var expectedEnv = result.Environment.Count;
        var expectedMath = result.Fingerprint.FixedLines.Count;
        var expectedEngine = PlatformSelfCheck.Probes.Sum(p => PlatformSelfCheck.Checkpoints.Count(t => t <= p.Ticks));
        var written = File.ReadAllText(path).Split('\n');
        Assert.Equal(string.Empty, written[^1]); // 最後一行以 LF 結尾
        var body = written[..^1];
        Assert.Equal(1 + expectedEnv + 3 + expectedMath + expectedEngine + 1, body.Length);
        Assert.Equal(9, expectedEnv);
        Assert.Equal(expectedEnv, body.Count(l => l.StartsWith("env ", StringComparison.Ordinal)));
        Assert.Equal(expectedMath, body.Count(l => MathLine.IsMatch(l)));
        Assert.Equal(expectedEngine, body.Count(l => EngineLineFormat.IsMatch(l)));
        Assert.Single(body, l => Regex.IsMatch(l, "^fingerprint m1-[0-9a-f]{16}$"));
        Assert.Single(body, l => Regex.IsMatch(l, "^fingerprint-full [0-9a-f]{64}$"));
        Assert.Single(body, l => Regex.IsMatch(l, "^fingerprint-args [0-9a-f]{64} functions=16 cases=[0-9]+$"));
        Assert.Equal($"determinism-code {result.DeterminismCode}", body[^1]);
        Assert.Matches("^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$", result.DeterminismCode);
        // 原探針 v1 的固定表(217 筆)都還在:十一個一元函式的表、Pow 20 筆、Atan2 16 筆
        foreach (var (name, n) in new[] { ("Sin", 20), ("Cos", 20), ("Exp", 18), ("Log", 17), ("Log10", 16), ("Atan", 15), ("Sinh", 16), ("Cosh", 16), ("Tanh", 16), ("Asin", 14), ("Sqrt", 13), ("Pow", 20), ("Atan2", 16) })
            Assert.Equal(n, body.Count(l => l.StartsWith($"math {name} ", StringComparison.Ordinal)));
        Assert.All(body, l => Assert.True(l.All(c => c is >= ' ' and <= '~'), $"非 ASCII 或控制字元:{l}"));
    }

    private static readonly Regex MathLine = new(@"^math [A-Za-z0-9]+ \S+ [0-9A-F]{16} \(\S+\)$", RegexOptions.CultureInvariant);

    private static readonly Regex EngineLineFormat = new(
        @"^engine (E06|MIN|E01) tick=\d+ hash=[0-9A-F]{64}( (u|v|r|x|y|psi|rpm|rudder)=[0-9A-F]{16}\(\S+\)){8}$", RegexOptions.CultureInvariant);
}
