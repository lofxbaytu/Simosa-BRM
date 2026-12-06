using System.Buffers.Binary;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace SimosaBRM.SimCore.Platform;

/// <summary>指紋涵蓋的一個數學函式:<see cref="Name"/> 為報告與探針用的短名(Sin、Atan2、Log10F…),<see cref="SourceName"/> 為原始碼寫法(Math.Sin、MathF.Log10)。</summary>
/// <param name="Evaluate">(a, b) → 結果;一元函式忽略 b。Atan2 為 Atan2(a, b)(a = y、b = x);Pow 為 Pow(a, b);單精度函式 a 是可精確表示成 float 的值,結果放大成 double(無損)</param>
public sealed record MathFunction(string Name, string SourceName, bool Binary, Func<double, double, double> Evaluate);

/// <summary>一個引數(一元函式 B = 0)。<see cref="Fixed"/> = 來自固定表(報告逐行列出),否則為擬亂數引數。</summary>
public readonly record struct MathCase(double A, double B, bool Fixed);

/// <summary><see cref="MathFingerprint.Compare"/> 的結果(紀錄標頭的指紋對本機的指紋)。</summary>
public enum MathFingerprintComparison
{
    /// <summary>紀錄沒有指紋(2026.12.40 之前錄的)</summary>
    Absent,
    /// <summary>版本相同、值相同</summary>
    Same,
    /// <summary>版本相同、值不同(錄製的電腦與本機的數學函式不同)</summary>
    Different,
    /// <summary>紀錄(或本機)的值格式不正確:無法比較</summary>
    Malformed,
    /// <summary>引數表的版本不同(例如紀錄 m1、本機 m2):無法比較</summary>
    VersionDiffers,
}

/// <summary><see cref="MathFingerprint.Compute"/> 的結果。</summary>
public sealed record MathFingerprintResult
{
    /// <summary>對外的短格式 <c>m1-&lt;SHA-256 前 16 個十六進位字元,小寫&gt;</c>(紀錄標頭 mathFingerprint)</summary>
    public required string Short { get; init; }
    /// <summary>完整的 SHA-256(64 個十六進位字元,小寫;自我檢查報告)</summary>
    public required string Full { get; init; }
    /// <summary>引數表的 SHA-256(只看引數位元,與平台無關;測試釘住它 = 引數表沒有被改動)</summary>
    public required string ArgumentDigest { get; init; }
    /// <summary>引數總數(各函式固定表 + 擬亂數)</summary>
    public required int CaseCount { get; init; }
    /// <summary>函式數</summary>
    public required int FunctionCount { get; init; }
    /// <summary>固定表每一筆的結果(探針格式:<c>math 函式 引數(R) 結果的 64 位元十六進位 (結果 R)</c>;二元函式引數寫成 <c>a,b</c>)</summary>
    public required IReadOnlyList<string> FixedLines { get; init; }
    /// <summary>這一次計算的耗時(毫秒;不進指紋)</summary>
    public required double ElapsedMs { get; init; }
}

/// <summary>
/// 數學函式指紋(第四十輪;docs/design/testing.md 2.1):.NET 的 <c>Math.Sin</c> 等超越函數呼叫作業系統的 C 數學函式庫(Windows UCRT、Linux glibc),
/// 少數引數的最後一個位元因平台而不同,MMG 的狀態雜湊因此跨作業系統不同。指紋 = 這台機器對一組固定引數算出的結果位元的 SHA-256:
/// 兩台機器指紋相同 ⇒ 在取樣範圍內數學函式的結果逐位元相同;不同 ⇒ 同一份紀錄重新模擬,狀態雜湊預期不同。
/// <para>
/// 涵蓋:<c>src/</c> 之下 C# 原始碼用到的每一個超越函數(Sin、Cos、Tan、Asin、Acos、Atan、Atan2、Sinh、Cosh、Tanh、Exp、Log、Log10、Pow;
/// 雷達影像的 MathF.Log10),加上 IEEE 規定正確捨入的 Sqrt 當對照。原始碼出現清單以外的函式時,一致性測試(MathFingerprintCoverageTests)失敗 —— 新增函式時一併加進
/// <see cref="Functions"/>,並把 <see cref="TableVersion"/> 升版。
/// </para>
/// <para>
/// 引數:(a) 跨平台探針原本的固定表(含 FSB1/FSB2 係數檔的 froudeExponent、繫纜指數等實際用到的值),Tan、Acos、Log10F 另補幾筆;
/// (b) 每個函式另加 <see cref="RandomArgsPerFunction"/> 個擬亂數引數,範圍照核心實際的用法(見 <see cref="RandomCases"/> 的註解)。
/// <b>產生引數不用任何平台的數學函式</b>:只用整數運算的 SplitMix64、整數轉 double(小於 2^53,精確)、乘以 2 的冪(精確),
/// 以及直接組合 IEEE 754 位元(<see cref="BitConverter.Int64BitsToDouble"/>)—— 同一份程式在任何機器產生逐位元相同的引數(<see cref="MathFingerprintResult.ArgumentDigest"/>)。
/// </para>
/// <para>
/// 指紋 = SHA-256(版本位元組 ‖ 各函式依 <see cref="Functions"/> 的順序、各引數依表的順序,結果的 64 位元表示,小端)。
/// <b>版本</b>:<see cref="TableVersion"/> 是引數表(與函式清單)的版本;表或清單有任何改動(增刪函式、改範圍、改種子、改固定表)都要升成 m2、m3…,
/// 版本位元組 <see cref="VersionByte"/> 一起改 —— 否則新舊版程式在同一台機器算出不同的指紋卻掛著同一個版本字首。
/// 升版之後,舊版(m1)錄的紀錄與本機(m2)的指紋<b>無法比較</b>(<see cref="Compare"/> 回 <see cref="MathFingerprintComparison.VersionDiffers"/>):
/// <c>--replay</c> 把它當成「紀錄沒有指紋」那一列判讀(雜湊不同 → 結束碼 1 加提示,評估摘要照舊逐字比),不會把雜湊不同判成「預期」
/// (同一台電腦上真正的程式回歸才不會被蓋掉;審查後修正 F-B,docs/design/testing.md 2.1.2)。
/// </para>
/// 每個程序只算一次(<see cref="Current"/>,延遲初始化、執行緒安全);容器實測約數毫秒(數字見交接紀錄第四十輪)。
/// </summary>
public static class MathFingerprint
{
    /// <summary>引數表的版本(對外字串的字首);表一改就升版(見類別說明)</summary>
    public const string TableVersion = "m1";
    /// <summary>與 <see cref="TableVersion"/> 同步的版本位元組(雜湊的第一個位元組)</summary>
    public const byte VersionByte = 1;
    /// <summary>每個函式的擬亂數引數數</summary>
    public const int RandomArgsPerFunction = 2048;

    /// <summary>
    /// 指紋涵蓋的函式(順序即雜湊順序;改動要升版)。原始碼寫法在 <see cref="MathFunction.SourceName"/>,一致性測試以它對照原始碼掃描的結果。
    /// </summary>
    public static readonly IReadOnlyList<MathFunction> Functions = new MathFunction[]
    {
        new("Sin", "Math.Sin", false, (a, _) => Math.Sin(a)),
        new("Cos", "Math.Cos", false, (a, _) => Math.Cos(a)),
        new("Tan", "Math.Tan", false, (a, _) => Math.Tan(a)),
        new("Asin", "Math.Asin", false, (a, _) => Math.Asin(a)),
        new("Acos", "Math.Acos", false, (a, _) => Math.Acos(a)),
        new("Atan", "Math.Atan", false, (a, _) => Math.Atan(a)),
        new("Atan2", "Math.Atan2", true, (y, x) => Math.Atan2(y, x)),
        new("Sinh", "Math.Sinh", false, (a, _) => Math.Sinh(a)),
        new("Cosh", "Math.Cosh", false, (a, _) => Math.Cosh(a)),
        new("Tanh", "Math.Tanh", false, (a, _) => Math.Tanh(a)),
        new("Exp", "Math.Exp", false, (a, _) => Math.Exp(a)),
        new("Log", "Math.Log", false, (a, _) => Math.Log(a)),
        new("Log10", "Math.Log10", false, (a, _) => Math.Log10(a)),
        new("Pow", "Math.Pow", true, (x, y) => Math.Pow(x, y)),
        new("Sqrt", "Math.Sqrt", false, (a, _) => Math.Sqrt(a)),
        // 雷達影像 SpokeRenderer 的回波強度 dB(單精度;影響雷達畫面,不影響狀態雜湊)
        new("Log10F", "MathF.Log10", false, (a, _) => MathF.Log10((float)a)),
    };

    private static readonly Lazy<MathFingerprintResult> Lazy = new(() => Compute(), LazyThreadSafetyMode.ExecutionAndPublication);

    /// <summary>本程序的指紋(第一次存取時計算,之後沿用)</summary>
    public static MathFingerprintResult Current => Lazy.Value;

    /// <summary>本程序的短指紋 <c>m1-xxxxxxxxxxxxxxxx</c>(紀錄標頭 mathFingerprint)</summary>
    public static string Short => Current.Short;

    /// <summary>短指紋的格式(<c>m&lt;版本&gt;-&lt;16 個小寫十六進位字元&gt;</c>)</summary>
    public static bool IsWellFormed(string? s)
        => s is { Length: > 3 } && s[0] == 'm' && s.IndexOf('-') is var dash && dash > 1 && s[1..dash].All(char.IsAsciiDigit)
           && s.Length == dash + 17 && s[(dash + 1)..].All(c => c is (>= '0' and <= '9') or (>= 'a' and <= 'f'));

    /// <summary>
    /// 紀錄標頭的指紋與本機的指紋比較。只有兩邊格式正確(<see cref="IsWellFormed"/>)而且版本字首相同(例如都是 <c>m1</c>)時才比得出「相同 / 不同」;
    /// 紀錄沒有 → <see cref="MathFingerprintComparison.Absent"/>;格式不正確(空字串、亂寫)→ <see cref="MathFingerprintComparison.Malformed"/>;
    /// 引數表版本不同(<c>m2-…</c> 對 <c>m1-…</c>,同一台電腦也會不同)→ <see cref="MathFingerprintComparison.VersionDiffers"/>。
    /// 後兩種都不能當成「數學函式不同」的證據(審查後修正 F-B)。
    /// </summary>
    public static MathFingerprintComparison Compare(string? recorded, string local)
    {
        if (recorded is null) return MathFingerprintComparison.Absent;
        if (!IsWellFormed(recorded) || !IsWellFormed(local)) return MathFingerprintComparison.Malformed;
        if (!string.Equals(recorded[..recorded.IndexOf('-')], local[..local.IndexOf('-')], StringComparison.Ordinal))
            return MathFingerprintComparison.VersionDiffers;
        return string.Equals(recorded, local, StringComparison.Ordinal) ? MathFingerprintComparison.Same : MathFingerprintComparison.Different;
    }

    /// <summary>
    /// 計算指紋。<paramref name="functions"/> 預設為 <see cref="Functions"/>;測試以它換掉某個函式(例如結果差 1 ulp 的假實作)確認指紋會變。
    /// 引數表只依函式在清單中的位置與 <see cref="MathFunction.Name"/> 決定(<see cref="Cases"/>),與實作無關。
    /// </summary>
    public static MathFingerprintResult Compute(IReadOnlyList<MathFunction>? functions = null)
    {
        functions ??= Functions;
        var sw = Stopwatch.StartNew();
        using var results = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        using var args = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        results.AppendData(new[] { VersionByte });
        args.AppendData(new[] { VersionByte });
        Span<byte> buf = stackalloc byte[8];
        var fixedLines = new List<string>();
        var count = 0;
        for (var i = 0; i < functions.Count; i++)
        {
            var fn = functions[i];
            args.AppendData(Encoding.ASCII.GetBytes(fn.Name));
            args.AppendData(new byte[] { 0 });
            foreach (var c in Cases(fn.Name, i))
            {
                var r = fn.Evaluate(c.A, c.B);
                BinaryPrimitives.WriteInt64LittleEndian(buf, BitConverter.DoubleToInt64Bits(r));
                results.AppendData(buf);
                BinaryPrimitives.WriteInt64LittleEndian(buf, BitConverter.DoubleToInt64Bits(c.A));
                args.AppendData(buf);
                BinaryPrimitives.WriteInt64LittleEndian(buf, BitConverter.DoubleToInt64Bits(c.B));
                args.AppendData(buf);
                count++;
                if (c.Fixed)
                    fixedLines.Add(fn.Binary ? $"math {fn.Name} {R(c.A)},{R(c.B)} {Hex(r)} ({R(r)})" : $"math {fn.Name} {R(c.A)} {Hex(r)} ({R(r)})");
            }
        }
        var full = Convert.ToHexString(results.GetHashAndReset()).ToLowerInvariant();
        var digest = Convert.ToHexString(args.GetHashAndReset()).ToLowerInvariant();
        return new MathFingerprintResult
        {
            Short = $"{TableVersion}-{full[..16]}",
            Full = full,
            ArgumentDigest = digest,
            CaseCount = count,
            FunctionCount = functions.Count,
            FixedLines = fixedLines,
            ElapsedMs = sw.Elapsed.TotalMilliseconds,
        };
    }

    /// <summary>函式 <paramref name="name"/>(清單中第 <paramref name="index"/> 個)的全部引數:先固定表,再 <see cref="RandomArgsPerFunction"/> 個擬亂數。</summary>
    public static IEnumerable<MathCase> Cases(string name, int index)
    {
        foreach (var c in FixedCases(name)) yield return c;
        foreach (var c in RandomCases(name, index)) yield return c;
    }

    // ------------------------------------------------------------------ (a) 固定表(原 CrossPlatformDeterminismProbeTests 的表;Tan、Acos、Log10F 為第四十輪補)

    private const double HalfPi = Math.PI / 2.0;

    // 三角函式:小角度、接近 π/2 與 π 的倍數、典型航向、負值、大引數(1e3、1e6 弧度)
    private static readonly double[] TrigArgs =
    {
        0.0, 1e-8, 0.001, 0.1, 0.5, 1.0, HalfPi, HalfPi - 1e-9, HalfPi + 1e-7, Math.PI, Math.PI - 1e-9,
        3.0 * HalfPi, 2.0 * Math.PI, 2.0245819323134224, -0.7, -2.5, 10.0, 1000.0, 1e6, 123456.789,
    };

    // Tan:視景的太陽位置 tan(赤緯)(|赤緯| ≤ 0.41 rad);另取接近 ±π/2 與大引數
    private static readonly double[] TanArgs = { 0.0, 1e-8, 0.1, 0.4091, -0.4091, 0.7853981633974483, 1.0, HalfPi - 1e-6, -1.2, 3.0, 1000.0 };

    private static readonly double[] ExpArgs = { -700.0, -50.0, -20.0, -5.0, -1.0, -0.5, -1e-3, 0.0, 1e-8, 0.001, 0.5, 1.0, 2.302585092994046, 5.0, 10.0, 20.0, 50.0, 700.0 };

    private static readonly double[] LogArgs = { 1e-300, 1e-10, 1e-3, 0.1, 0.5, 0.9999999, 1.0, 1.0000001, 2.0, Math.E, 10.0, 100.0, 1234.5678, 1e6, 1e10, 3.5e7, 8.9e8 };

    // Log10:MMG 的 ITTC 摩擦係數用 log10(Re),Re 約 1e7–1e9
    private static readonly double[] Log10Args = { 1e-10, 0.001, 0.5, 1.0, 2.0, 3.0, 7.0, 10.0, 100.0, 1234.5678, 1e6, 1.5e7, 4.2e8, 8.9e8, 3.3e9, 1e20 };

    // Log10F:雷達回波強度(單精度,線性功率 → dB);引數都是可精確表示的 float
    private static readonly double[] Log10FArgs = { 1e-12f, 3.5e-7f, 0.001f, 0.25f, 1.0f, 2.0f, 10.0f, 123.456f, 65504.0f, 1e9f };

    private static readonly double[] AtanArgs = { 0.0, 1e-8, 0.001, 0.1, 0.5, 1.0, 1.5, 2.0, 10.0, 100.0, 1e6, -0.3, -1.0, -50.0, 0.7071067811865476 };

    private static readonly double[] HyperArgs = { 0.0, 1e-8, 1e-3, 0.1, 0.5, 1.0, 2.0, 3.5, 5.0, 10.0, 20.0, -0.25, -1.0, -7.0, 0.881373587019543, 40.0 };

    // Asin:錨鏈懸垂線(Catenary)的觸底角 asin(min(1, h / length)),引數在 [0, 1];另取幾個負值
    private static readonly double[] AsinArgs = { 0.0, 1e-8, 0.001, 0.1, 0.25, 0.5, 0.7071067811865476, 0.9, 0.97, 0.999999, 1.0, -0.3, -0.9, -1.0 };

    // Acos:視景的月相(月球離角、相位角),引數在 [−1, 1]
    private static readonly double[] AcosArgs = { 1.0, 0.999999, 0.9, 0.5, 0.1, 1e-8, 0.0, -0.3, -0.7071067811865476, -0.97, -1.0 };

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

    private static IEnumerable<MathCase> FixedCases(string name) => name switch
    {
        "Sin" or "Cos" => Unary(TrigArgs),
        "Tan" => Unary(TanArgs),
        "Asin" => Unary(AsinArgs),
        "Acos" => Unary(AcosArgs),
        "Atan" => Unary(AtanArgs),
        "Atan2" => Atan2Args.Select(p => new MathCase(p.Y, p.X, true)),
        "Sinh" or "Cosh" or "Tanh" => Unary(HyperArgs),
        "Exp" => Unary(ExpArgs),
        "Log" => Unary(LogArgs),
        "Log10" => Unary(Log10Args),
        "Pow" => PowArgs.Select(p => new MathCase(p.X, p.Y, true)),
        "Sqrt" => Unary(SqrtArgs),
        "Log10F" => Unary(Log10FArgs),
        _ => Array.Empty<MathCase>(),
    };

    private static IEnumerable<MathCase> Unary(double[] args) => args.Select(a => new MathCase(a, 0.0, true));

    // ------------------------------------------------------------------ (b) 擬亂數引數

    /// <summary>
    /// Pow 的指數清單(核心與感測器實際用到的值;見上方 PowArgs 的註解):整數 2–5、±1.5、0.5(繫纜 Exponent − 1)、1/1.5、淺水 n 1.0 / 1.2、
    /// 雷達降雨 1.6、四個 froudeExponent。
    /// </summary>
    private static readonly double[] PowExponents =
    {
        2.0, 3.0, 4.0, 5.0, 1.5, -1.5, 0.5, 1.0 / 1.5, 1.0, 1.2, 1.6,
        1.000305706069001, 7.171633540303094, 1.0000000000000002, 2.119860120479073,
    };

    /// <summary>4π 的 2^48 倍(取整數部分);只用乘以 2 的冪(精確)與截斷</summary>
    private const double FourPi = 4.0 * Math.PI;

    /// <summary>
    /// 每個函式 <see cref="RandomArgsPerFunction"/> 個擬亂數引數(種子 = 函式在清單中的位置;範圍依核心實際的用法,讀程式定出):
    /// <list type="bullet">
    /// <item>Sin / Cos / Tan:7/8 在 ±4π 均勻(航向、相對方位、波浪相位);1/8 為大引數,絕對值 2^2–2^20(約 4–1e6;長時間的波浪相位 ωt),正負各半。</item>
    /// <item>Asin / Acos:[−1, 1] 均勻(含兩端;懸垂線觸底角、月相)。</item>
    /// <item>Atan:一半 ±4 均勻(橫傾 atan(vc·r/g) 等小量),一半絕對值 2^-30–2^30 對數均勻(atan(sinh(…)) 等大量),正負各半。</item>
    /// <item>Atan2:y、x 各自絕對值 2^-20–2^20 對數均勻、正負各半(四個象限)。</item>
    /// <item>Sinh / Cosh / Tanh:±20 均勻(懸垂線、波浪 kh、碰墊摩擦的 tanh)。</item>
    /// <item>Exp:±50 均勻(JONSWAP 譜、尾流衰減、一階濾波、Bessel 近似)。</item>
    /// <item>Log / Log10 / Sqrt:2^-40–2^40(約 1e-12–1e12)對數均勻(懸垂線二分法、ITTC 的 Re、雷達量程)。</item>
    /// <item>Pow:四種輪替 —— (0) 底數 2^-10–2^10 對數均勻、指數取 <see cref="PowExponents"/>;(1) 10^x,x 在 ±15 均勻(雷達 dB → 線性);
    /// (2) 3.3^x,x 在 (0, 1](JONSWAP 的 γ^exp(…));(3) 底數 (0, 2] 均勻、指數取 <see cref="PowExponents"/>(Fn / Fn_ref、比值)。</item>
    /// <item>Log10F:單精度 2^-20–2^20 對數均勻(雷達功率)。</item>
    /// </list>
    /// </summary>
    public static IEnumerable<MathCase> RandomCases(string name, int index)
    {
        var rng = new SplitMix64(0x5349_4D4F_5341_0000UL + (ulong)index);
        for (var i = 0; i < RandomArgsPerFunction; i++)
        {
            switch (name)
            {
                case "Sin" or "Cos" or "Tan":
                    yield return new MathCase(i % 8 == 7 ? rng.LogUniform(2, 19, signed: true) : rng.UniformSymmetric(FourPi, 48), 0.0, false);
                    break;
                case "Asin" or "Acos":
                    yield return new MathCase(rng.UniformSymmetric(1.0, 52), 0.0, false);
                    break;
                case "Atan":
                    yield return new MathCase(i % 2 == 0 ? rng.UniformSymmetric(4.0, 50) : rng.LogUniform(-30, 29, signed: true), 0.0, false);
                    break;
                case "Atan2":
                {
                    var y = rng.LogUniform(-20, 19, signed: true);
                    var x = rng.LogUniform(-20, 19, signed: true);
                    yield return new MathCase(y, x, false);
                    break;
                }
                case "Sinh" or "Cosh" or "Tanh":
                    yield return new MathCase(rng.UniformSymmetric(20.0, 48), 0.0, false);
                    break;
                case "Exp":
                    yield return new MathCase(rng.UniformSymmetric(50.0, 46), 0.0, false);
                    break;
                case "Log" or "Log10" or "Sqrt":
                    yield return new MathCase(rng.LogUniform(-40, 39, signed: false), 0.0, false);
                    break;
                case "Pow":
                {
                    double x, y;
                    switch (i % 4)
                    {
                        case 0: x = rng.LogUniform(-10, 9, signed: false); y = PowExponents[rng.Below(PowExponents.Length)]; break;
                        case 1: x = 10.0; y = rng.UniformSymmetric(15.0, 48); break;
                        case 2: x = 3.3; y = 1.0 - rng.Unit(); break;           // (0, 1]
                        default: x = 2.0 * (1.0 - rng.Unit()); y = PowExponents[rng.Below(PowExponents.Length)]; break; // (0, 2]
                    }
                    yield return new MathCase(x, y, false);
                    break;
                }
                case "Log10F":
                    yield return new MathCase(rng.LogUniformSingle(-20, 19), 0.0, false);
                    break;
                default:
                    throw new ArgumentException($"沒有 {name} 的引數表(新增函式時一併在 MathFingerprint.RandomCases 定出範圍並升版)", nameof(name));
            }
        }
    }

    private static string Hex(double v) => BitConverter.DoubleToInt64Bits(v).ToString("X16", CultureInfo.InvariantCulture);

    private static string R(double v) => v.ToString("R", CultureInfo.InvariantCulture);

    /// <summary>
    /// SplitMix64(只用 64 位元整數的加、乘、位移、互斥或);轉成 double 只用整數轉換(小於 2^53)、乘以 2 的冪與直接組合位元,任何平台逐位元相同。
    /// </summary>
    private struct SplitMix64
    {
        private ulong _s;

        public SplitMix64(ulong seed) => _s = seed;

        public ulong Next()
        {
            var z = _s += 0x9E3779B97F4A7C15UL;
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
            return z ^ (z >> 31);
        }

        /// <summary>[0, n) 的整數</summary>
        public int Below(int n) => (int)(Next() % (ulong)n);

        /// <summary>[0, 1) 均勻:53 位元整數 × 2^-53(都精確)</summary>
        public double Unit() => (Next() >> 11) * (1.0 / 9007199254740992.0);

        /// <summary>
        /// [−halfRange, +halfRange] 均勻,解析度 2^-<paramref name="shift"/>:n = ⌊halfRange·2^shift⌋(乘以 2 的冪、截斷,精確;須小於 2^53),
        /// 取 [−n, n] 的整數 k,回傳 k·2^-shift(精確)。
        /// </summary>
        public double UniformSymmetric(double halfRange, int shift)
        {
            var scale = (double)(1L << shift);
            var n = (long)(halfRange * scale);
            if (n <= 0 || n >= 1L << 53) throw new ArgumentOutOfRangeException(nameof(shift));
            var k = (long)(Next() % (ulong)(2 * n + 1)) - n;
            return k / scale;
        }

        /// <summary>絕對值在 [2^minExp, 2^(maxExp+1)) 對數均勻:指數與 52 位元尾數直接組成 IEEE 754 位元;<paramref name="signed"/> 時正負各半。</summary>
        public double LogUniform(int minExp, int maxExp, bool signed)
        {
            var e = minExp + Below(maxExp - minExp + 1);
            var bits = ((ulong)(e + 1023) << 52) | (Next() & 0x000F_FFFF_FFFF_FFFFUL);
            if (signed && (Next() & 1UL) != 0) bits |= 1UL << 63;
            return BitConverter.Int64BitsToDouble((long)bits);
        }

        /// <summary>單精度版:[2^minExp, 2^(maxExp+1)),指數與 23 位元尾數組成 float 位元,再放大成 double(精確)。</summary>
        public double LogUniformSingle(int minExp, int maxExp)
        {
            var e = minExp + Below(maxExp - minExp + 1);
            var bits = ((uint)(e + 127) << 23) | (uint)(Next() & 0x007F_FFFFUL);
            return BitConverter.Int32BitsToSingle((int)bits);
        }
    }
}
