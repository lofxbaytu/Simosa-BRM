using System.Globalization;
using System.Runtime.InteropServices;
using System.Runtime.Intrinsics;
using System.Text;
using System.Text.RegularExpressions;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Physics.Mmg;
using SimosaBRM.SimCore.Scenario;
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
/// 不含時間、pid、路徑等每次不同的內容 —— 同一台機器連跑兩次逐位元相同。三段:
/// <list type="number">
/// <item><c>env</c>:作業系統、架構、執行階段、Vector256 / FMA 硬體加速、目前文化。</item>
/// <item><c>math</c>:核心用到的每個數學函式(加 Math.Sqrt 當對照)各一組固定引數,一行一筆「函式 引數(R) 結果的 64 位元十六進位 (結果 R)」。</item>
/// <item><c>engine</c>:E06(MMG,到 tick 21000)、暫代模型的最小情境(3000 tick)、E01(MMG,3000 tick)在固定 tick 的
/// 狀態雜湊與 u v r x y psi rpm rudder(十六進位 / R)。</item>
/// </list>
/// </para>
/// <para>
/// 怎麼讀:拿 CI 的 Windows 輸出(該步驟的 log)與開發容器(Linux)的輸出 <c>diff</c>。
/// math 段哪幾行不同 = 哪些函式在兩個作業系統最後位元不同;engine 段第一個不同的 tick 就是開始分岔的地方。
/// 若某個 tick 的 u v r x y psi rpm rudder 逐位元相同、雜湊卻不同,原因在運動狀態以外(事件順序、評估、時間表等),不是數學函式庫。
/// </para>
/// 只斷言與作業系統無關的事(檔案寫出來了、行數與格式對),不比任何字面值。不是量牆上時間的測試(不進 <see cref="WallClockBoundCollection"/>);
/// 平常約 1 s 內跑完。調查結束後由主控程序決定改成正式測試或移除。
/// </summary>
public class CrossPlatformDeterminismProbeTests
{
    public const string FileName = "platform-diagnostics-determinism.log";

    private static readonly long[] Checkpoints = { 0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 3000, 5000, 10000, 17650, 21000 };

    private const double HalfPi = Math.PI / 2.0;

    // 三角函式:小角度、接近 π/2 與 π 的倍數、典型航向、負值、大引數(1e3、1e6 弧度)
    private static readonly double[] TrigArgs =
    {
        0.0, 1e-8, 0.001, 0.1, 0.5, 1.0, HalfPi, HalfPi - 1e-9, HalfPi + 1e-7, Math.PI, Math.PI - 1e-9,
        3.0 * HalfPi, 2.0 * Math.PI, 2.0245819323134224, -0.7, -2.5, 10.0, 1000.0, 1e6, 123456.789,
    };

    private static readonly double[] ExpArgs = { -700.0, -50.0, -20.0, -5.0, -1.0, -0.5, -1e-3, 0.0, 1e-8, 0.001, 0.5, 1.0, 2.302585092994046, 5.0, 10.0, 20.0, 50.0, 700.0 };

    private static readonly double[] LogArgs = { 1e-300, 1e-10, 1e-3, 0.1, 0.5, 0.9999999, 1.0, 1.0000001, 2.0, Math.E, 10.0, 100.0, 1234.5678, 1e6, 1e10, 3.5e7, 8.9e8 };

    // Log10:MMG 的 ITTC 摩擦係數用 log10(Re),Re 約 1e7–1e9
    private static readonly double[] Log10Args = { 1e-10, 0.001, 0.5, 1.0, 2.0, 3.0, 7.0, 10.0, 100.0, 1234.5678, 1e6, 1.5e7, 4.2e8, 8.9e8, 3.3e9, 1e20 };

    private static readonly double[] AtanArgs = { 0.0, 1e-8, 0.001, 0.1, 0.5, 1.0, 1.5, 2.0, 10.0, 100.0, 1e6, -0.3, -1.0, -50.0, 0.7071067811865476 };

    private static readonly double[] HyperArgs = { 0.0, 1e-8, 1e-3, 0.1, 0.5, 1.0, 2.0, 3.5, 5.0, 10.0, 20.0, -0.25, -1.0, -7.0, 0.881373587019543, 40.0 };

    // Asin:錨鏈懸垂線(Catenary)的觸底角 asin(min(1, h / length)),引數在 [0, 1];另取幾個負值
    private static readonly double[] AsinArgs = { 0.0, 1e-8, 0.001, 0.1, 0.25, 0.5, 0.7071067811865476, 0.9, 0.97, 0.999999, 1.0, -0.3, -0.9, -1.0 };

    private static readonly double[] SqrtArgs = { 0.0, 1e-10, 0.001, 0.1, 0.5, 1.0, 2.0, 3.0, 7.0, 10.0, 100.0, 12345.678, 1e10 };

    // Pow:核心實際用到的指數(grep Math.Pow src/SimCore)—— 整數 2 / 3 / 4 / 5、淺水係數 n 1.0 / 1.2、±1.5(船間干擾、地球曲率半徑)、
    // 繫纜的 1 / Exponent(預設 Exponent 1.5,即 1/1.5)、JONSWAP 的 γ^exp(…)(γ = 3.3,指數在 (0, 1]),
    // 以及 MmgDynamics.R0Prime 的興波阻力 (Fn / Fn_ref)^q,q 取自 data/ships/*/coefficients.*.json 的 froudeExponent:
    //   FSB1 ballast 1.000305706069001(E01 引擎探針用到)、FSB1 full 7.171633540303094(E06 引擎探針用到)、
    //   FSB2 ballast 1.0000000000000002、FSB2 full 2.119860120479073(這兩個沒有引擎探針用到)。底數取 Fn / Fn_ref 的典型範圍。
    private static readonly (double X, double Y)[] PowArgs =
    {
        (0.55, 1.000305706069001), (12.3, 4.0), (0.33, 5.0), (5.1, 5.0), (1.5, 2.0), (3.4, 2.0), (0.42, 1.0), (0.42, 1.2),
        (0.123, 7.171633540303094), (0.123, 2.119860120479073), (0.2, 1.0000000000000002), (1234.5, -1.5), (0.987, 1.5),
        (0.6, 3.0), (3.3, 0.5), (3.3, 0.012345), (3.3, 0.9993), (0.25, 0.7), (0.8, 1.0 / 1.5), (1e-5, -1.5),
    };

    private static readonly (double Y, double X)[] Atan2Args =
    {
        (0.0, 1.0), (1.0, 0.0), (1.0, 1.0), (-1.0, 1.0), (1.0, -1.0), (-1.0, -1.0), (1e-9, 1.0), (1.0, 1e-9),
        (0.0, -1.0), (-0.0, -1.0), (3.0, 4.0), (-1234.5, 678.9), (0.001, -1000.0), (1e6, 1e-3), (-5.5, -0.01), (2.2, 3.3),
    };

    private static readonly (string Name, Func<double, double> F, double[] Args)[] Unary =
    {
        ("Sin", Math.Sin, TrigArgs), ("Cos", Math.Cos, TrigArgs), ("Exp", Math.Exp, ExpArgs), ("Log", Math.Log, LogArgs),
        ("Log10", Math.Log10, Log10Args), ("Atan", Math.Atan, AtanArgs), ("Sinh", Math.Sinh, HyperArgs), ("Cosh", Math.Cosh, HyperArgs),
        ("Tanh", Math.Tanh, HyperArgs), ("Asin", Math.Asin, AsinArgs), ("Sqrt", Math.Sqrt, SqrtArgs),
    };

    private sealed record EngineProbe(string Id, long Ticks, Func<SimulationEngine> Create);

    private static Func<SimulationEngine> Mmg(string scenarioFile) => () =>
    {
        var sc = ScenarioLoader.Load(Path.Combine(TestData.Root, "data", "scenarios", scenarioFile));
        return new SimulationEngine(TestData.Ship(sc.Ship.Id), sc, (s, l) => MmgDynamics.Load(TestData.Root, s, l));
    };

    private static readonly EngineProbe[] Engines =
    {
        new("E06", 21000, Mmg("E06_taichung_channel_ebb.yaml")),   // 與 RouteTrackerTests 的 E06 案例同樣的建法
        new("MIN", 3000, () => TestData.MinimalEngine()),           // 暫代模型、沒有航線
        new("E01", 3000, Mmg("E01_baseline.yaml")),
    };

    private const int EnvLines = 7;

    [Fact]
    public void WritesPlatformDeterminismDiagnostics()
    {
        var lines = new List<string> { "# platform-diagnostics-determinism v1 (diff this file between OSes; see CrossPlatformDeterminismProbeTests)" };

        // 1. 環境
        lines.Add("env OSDescription " + RuntimeInformation.OSDescription);
        lines.Add("env OSArchitecture " + RuntimeInformation.OSArchitecture);
        lines.Add("env ProcessArchitecture " + RuntimeInformation.ProcessArchitecture);
        lines.Add("env FrameworkDescription " + RuntimeInformation.FrameworkDescription);
        lines.Add("env Vector256.IsHardwareAccelerated " + Vector256.IsHardwareAccelerated);
        lines.Add("env X86.Fma.IsSupported " + System.Runtime.Intrinsics.X86.Fma.IsSupported);
        var culture = CultureInfo.CurrentCulture.Name;
        lines.Add("env CurrentCulture " + (culture.Length == 0 ? "(invariant)" : culture));

        // 2. 數學函式
        foreach (var (name, f, args) in Unary)
            foreach (var a in args)
                lines.Add($"math {name} {R(a)} {Hex(f(a))} ({R(f(a))})");
        foreach (var (x, y) in PowArgs)
            lines.Add($"math Pow {R(x)},{R(y)} {Hex(Math.Pow(x, y))} ({R(Math.Pow(x, y))})");
        foreach (var (y, x) in Atan2Args)
            lines.Add($"math Atan2 {R(y)},{R(x)} {Hex(Math.Atan2(y, x))} ({R(Math.Atan2(y, x))})");

        // 3. 引擎
        foreach (var probe in Engines)
        {
            var e = probe.Create();
            if (Array.IndexOf(Checkpoints, 0L) >= 0) lines.Add(EngineLine(probe.Id, e));
            while (e.Tick < probe.Ticks)
            {
                e.Step();
                if (Array.IndexOf(Checkpoints, e.Tick) >= 0) lines.Add(EngineLine(probe.Id, e));
            }
        }

        var text = string.Join("\n", lines.Select(Ascii)) + "\n";
        var root = Path.GetDirectoryName(TestData.TestRecordsDirectory) ?? TestData.TestRecordsDirectory;
        var path = Path.Combine(root, FileName);
        try { File.WriteAllText(path, text, new UTF8Encoding(false)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // 比照 ShutdownDiagnosticsLog 不拋出寫檔例外;但這個測試的用途就是寫出這個檔,所以寫不出來就讓測試失敗並帶出原因
            Assert.Fail($"寫不出探針輸出 {path}:{ex.GetType().Name}:{ex.Message}");
        }

        // 只斷言與作業系統無關的事:檔案在、行數對、每行格式對
        var expectedMath = Unary.Sum(u => u.Args.Length) + PowArgs.Length + Atan2Args.Length;
        var expectedEngine = Engines.Sum(p => Checkpoints.Count(t => t <= p.Ticks));
        var written = File.ReadAllText(path).Split('\n');
        Assert.Equal(string.Empty, written[^1]); // 最後一行以 LF 結尾
        var body = written[..^1];
        Assert.Equal(1 + EnvLines + expectedMath + expectedEngine, body.Length);
        Assert.Equal(EnvLines, body.Count(l => l.StartsWith("env ", StringComparison.Ordinal)));
        Assert.Equal(expectedMath, body.Count(l => MathLine.IsMatch(l)));
        Assert.Equal(expectedEngine, body.Count(l => EngineLineFormat.IsMatch(l)));
        Assert.All(body, l => Assert.True(l.All(c => c is >= ' ' and <= '~'), $"非 ASCII 或控制字元:{l}"));
    }

    private static readonly Regex MathLine = new(@"^math [A-Za-z0-9]+ \S+ [0-9A-F]{16} \(\S+\)$", RegexOptions.CultureInvariant);

    private static readonly Regex EngineLineFormat = new(
        @"^engine (E06|MIN|E01) tick=\d+ hash=[0-9A-F]{64}( (u|v|r|x|y|psi|rpm|rudder)=[0-9A-F]{16}\(\S+\)){8}$", RegexOptions.CultureInvariant);

    /// <summary>引擎代號 tick 雜湊 u v r x y psi rpm rudder(各 double:十六進位(R))。</summary>
    private static string EngineLine(string id, SimulationEngine e)
    {
        var m = e.Motion;
        var a = e.Actuators;
        var sb = new StringBuilder();
        sb.Append(CultureInfo.InvariantCulture, $"engine {id} tick={e.Tick} hash={e.StateHash}");
        foreach (var (k, v) in new[] { ("u", m.U), ("v", m.V), ("r", m.R), ("x", m.X), ("y", m.Y), ("psi", m.Psi), ("rpm", a.Rpm), ("rudder", a.RudderDeg) })
            sb.Append(' ').Append(k).Append('=').Append(Hex(v)).Append('(').Append(R(v)).Append(')');
        return sb.ToString();
    }

    private static string Hex(double v) => BitConverter.DoubleToInt64Bits(v).ToString("X16", CultureInfo.InvariantCulture);

    private static string R(double v) => v.ToString("R", CultureInfo.InvariantCulture);

    /// <summary>非 ASCII 字元換成 '?'(作業系統描述等外來字串;檔案要能直接 diff,CI 的 run: 也只處理 ASCII)。</summary>
    private static string Ascii(string s) => new(s.Select(c => c is >= ' ' and <= '~' ? c : '?').ToArray());
}
