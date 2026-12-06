using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Runtime.Intrinsics;
using System.Security.Cryptography;
using System.Text;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Physics.Mmg;
using SimosaBRM.SimCore.Scenario;
using SimosaBRM.SimCore.Ship;

namespace SimosaBRM.SimCore.Platform;

/// <summary>引擎探針在一個檢查點的結果(狀態雜湊與 u v r x y psi rpm rudder)。</summary>
public sealed record EngineCheckpoint(string Id, long Tick, string Hash, double U, double V, double R, double X, double Y, double Psi, double Rpm, double Rudder);

/// <summary><see cref="PlatformSelfCheck.Run"/> 的結果。</summary>
public sealed record PlatformSelfCheckResult
{
    /// <summary>環境(<c>env 名稱 值</c>,ASCII;不進確定性代碼)</summary>
    public required IReadOnlyList<(string Key, string Value)> Environment { get; init; }
    public required MathFingerprintResult Fingerprint { get; init; }
    /// <summary>各引擎探針的檢查點(依 <see cref="PlatformSelfCheck.Probes"/> 的順序;缺少情境的探針沒有檢查點)</summary>
    public required IReadOnlyList<EngineCheckpoint> Checkpoints { get; init; }
    /// <summary>缺少的情境檔(探針代號 → 檔名);空 = 完整</summary>
    public required IReadOnlyList<(string Id, string File)> Missing { get; init; }
    /// <summary>確定性代碼 <c>XXXX-XXXX-XXXX</c>(SHA-256(完整指紋 ‖ 各檢查點雜湊) 的前 12 個十六進位字元,大寫)</summary>
    public required string DeterminismCode { get; init; }
    public bool Complete => Missing.Count == 0;
    /// <summary>引擎探針的耗時(毫秒;不進代碼)</summary>
    public required double EngineMs { get; init; }
}

/// <summary>
/// 確定性自我檢查(第四十輪;<c>SimCore.Host --self-check</c> 與跨平台探針測試 CrossPlatformDeterminismProbeTests 共用,不留兩份表):
/// 環境、數學函式指紋(<see cref="MathFingerprint"/>)與三個引擎探針在固定檢查點的狀態雜湊,合成一個<b>確定性代碼</b>。
/// 兩台電腦的代碼相同 ⇒ 同一份紀錄在兩台上重新模擬,狀態雜湊相同(在這項檢查涵蓋的範圍內:取樣的數學函式引數與三個情境);
/// 代碼不同 ⇒ <c>--replay</c> 的雜湊比對會註明「預期不同」,紀錄檔與重播檢視不受影響。
/// 不開任何埠、不連網路;只讀安裝位置的 data/(船舶、係數、情境)。
/// </summary>
public static class PlatformSelfCheck
{
    /// <summary>檢查點(tick;原探針的表)</summary>
    public static readonly long[] Checkpoints = { 0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 3000, 5000, 10000, 17650, 21000 };

    /// <summary>引擎探針:代號、情境檔(null = 內建最小情境)、步數、動力學(mmg / placeholder)。</summary>
    public sealed record Probe(string Id, string? ScenarioFile, long Ticks, bool Mmg);

    public static readonly IReadOnlyList<Probe> Probes = new Probe[]
    {
        new("E06", "E06_taichung_channel_ebb.yaml", 21000, true),  // 與 RouteTrackerTests 的 E06 案例同樣的建法
        new("MIN", null, 3000, false),                               // 暫代模型、沒有航線(= 測試的 TestData.MinimalEngine())
        new("E01", "E01_baseline.yaml", 3000, true),
    };

    /// <summary>
    /// 內建最小情境(與 tests/SimCore.Tests/TestData.Minimal() 的預設參數相同:種子 7、FSB1 ballast、8 kn、航向 0、水深 30 m;
    /// 測試 PlatformSelfCheckTests 在同一個程序內比對兩者的雜湊)。
    /// </summary>
    public static Scenario.Scenario MinimalScenario() => ScenarioLoader.FromYaml("""
        id: T_min
        seed: 7
        ship: { id: FSB1, loading: ballast }
        origin: { lat: 23.80, lon: 120.05 }
        initial: { position: { x: 0, y: 0 }, heading: 0, speed: 8, telegraph: HAH }
        environment: { wind: { trueSpeed: 0, trueDir: 0, gustiness: 0 }, current: { set: 0, drift: 0 }, waterDepth: 30 }
        """).Validate();

    /// <summary>
    /// 執行自我檢查。<paramref name="root"/> = 專案或安裝根目錄(讀 data/ships 與 data/scenarios)。
    /// 情境檔不存在時該探針列入 <see cref="PlatformSelfCheckResult.Missing"/>(其餘照跑);情境檔存在但內容有誤(YAML 語法、欄位)時丟出 InvalidDataException(訊息寫明檔名);其他錯誤(船舶資料、係數檔缺少等)照常丟出例外。
    /// </summary>
    public static PlatformSelfCheckResult Run(string root, IReadOnlyList<Probe>? probes = null)
    {
        probes ??= Probes;
        var env = Environment();
        var fp = MathFingerprint.Current;
        var sw = Stopwatch.StartNew();
        var checkpoints = new List<EngineCheckpoint>();
        var missing = new List<(string, string)>();
        foreach (var probe in probes)
        {
            Scenario.Scenario sc;
            if (probe.ScenarioFile is { } file)
            {
                var path = Path.Combine(root, "data", "scenarios", file);
                if (!File.Exists(path)) { missing.Add((probe.Id, file)); continue; }
                // 情境檔存在但讀不進來(YAML 語法錯誤丟的是 YamlDotNet 的 YamlException、型別不符是 JsonException、缺欄位是 InvalidDataException…):
                // 一律包成 InvalidDataException 並寫明是哪一個檔案,--self-check 以結束碼 2 結束(審查後修正 F-A;原本 YamlException 沒有被接住,程式崩潰)
                try { sc = ScenarioLoader.Load(path); }
                catch (Exception ex) when (ex is not OutOfMemoryException)
                {
                    throw new InvalidDataException($"情境檔 data/scenarios/{file} 讀不進來({ex.GetType().Name}):{ex.Message}", ex);
                }
            }
            else sc = MinimalScenario();
            var ship = ShipParticulars.LoadFromDataRoot(root, sc.Ship.Id);
            var engine = probe.Mmg
                ? new SimulationEngine(ship, sc, (s, l) => MmgDynamics.Load(root, s, l))
                : new SimulationEngine(ship, sc);
            if (Array.IndexOf(Checkpoints, 0L) >= 0) checkpoints.Add(Capture(probe.Id, engine));
            while (engine.Tick < probe.Ticks)
            {
                engine.Step();
                if (Array.IndexOf(Checkpoints, engine.Tick) >= 0) checkpoints.Add(Capture(probe.Id, engine));
            }
        }
        return new PlatformSelfCheckResult
        {
            Environment = env,
            Fingerprint = fp,
            Checkpoints = checkpoints,
            Missing = missing,
            DeterminismCode = Code(fp.Full, checkpoints),
            EngineMs = sw.Elapsed.TotalMilliseconds,
        };
    }

    /// <summary>確定性代碼:SHA-256(ASCII「完整指紋 \n」‖ 各檢查點「代號 tick 雜湊 \n」),取前 12 個十六進位字元,大寫,四個一組。</summary>
    public static string Code(string fullFingerprint, IEnumerable<EngineCheckpoint> checkpoints)
    {
        var sb = new StringBuilder();
        sb.Append(fullFingerprint).Append('\n');
        foreach (var c in checkpoints) sb.Append(CultureInfo.InvariantCulture, $"{c.Id} {c.Tick} {c.Hash}\n");
        var hex = Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(sb.ToString())));
        return $"{hex[..4]}-{hex[4..8]}-{hex[8..12]}";
    }

    private static EngineCheckpoint Capture(string id, SimulationEngine e)
    {
        var m = e.Motion;
        var a = e.Actuators;
        return new EngineCheckpoint(id, e.Tick, e.StateHash, m.U, m.V, m.R, m.X, m.Y, m.Psi, a.Rpm, a.RudderDeg);
    }

    /// <summary>環境:作業系統、架構、執行階段、處理器數、Vector256 / FMA / AVX2 是否可用、目前文化(全部轉成 ASCII)。</summary>
    public static IReadOnlyList<(string Key, string Value)> Environment()
    {
        var culture = CultureInfo.CurrentCulture.Name;
        return new (string, string)[]
        {
            ("OSDescription", Ascii(RuntimeInformation.OSDescription)),
            ("OSArchitecture", RuntimeInformation.OSArchitecture.ToString()),
            ("ProcessArchitecture", RuntimeInformation.ProcessArchitecture.ToString()),
            ("FrameworkDescription", Ascii(RuntimeInformation.FrameworkDescription)),
            ("ProcessorCount", System.Environment.ProcessorCount.ToString(CultureInfo.InvariantCulture)),
            ("Vector256.IsHardwareAccelerated", Vector256.IsHardwareAccelerated.ToString()),
            ("X86.Fma.IsSupported", System.Runtime.Intrinsics.X86.Fma.IsSupported.ToString()),
            ("X86.Avx2.IsSupported", System.Runtime.Intrinsics.X86.Avx2.IsSupported.ToString()),
            ("CurrentCulture", culture.Length == 0 ? "(invariant)" : Ascii(culture)),
        };
    }

    /// <summary>
    /// 診斷檔格式(ASCII、LF;沿用原探針 <c>build/test-records/platform-diagnostics-determinism.log</c> 的行格式,多了指紋與確定性代碼):
    /// 不含時間、電腦名稱、路徑等每次不同的內容 —— 同一台機器連跑兩次逐位元相同。
    /// </summary>
    public static IReadOnlyList<string> DiagnosticLines(PlatformSelfCheckResult r)
    {
        var lines = new List<string>();
        foreach (var (k, v) in r.Environment) lines.Add($"env {k} {v}");
        lines.Add($"fingerprint {r.Fingerprint.Short}");
        lines.Add($"fingerprint-full {r.Fingerprint.Full}");
        lines.Add($"fingerprint-args {r.Fingerprint.ArgumentDigest} functions={r.Fingerprint.FunctionCount} cases={r.Fingerprint.CaseCount}");
        lines.AddRange(r.Fingerprint.FixedLines);
        foreach (var c in r.Checkpoints) lines.Add(EngineLine(c));
        foreach (var (id, file) in r.Missing) lines.Add($"missing {id} {Ascii(file)}");
        lines.Add($"determinism-code {r.DeterminismCode}{(r.Complete ? "" : " incomplete")}");
        return lines.Select(Ascii).ToList();
    }

    /// <summary>引擎代號 tick 雜湊 u v r x y psi rpm rudder(各 double:十六進位(R))。</summary>
    public static string EngineLine(EngineCheckpoint c)
    {
        var sb = new StringBuilder();
        sb.Append(CultureInfo.InvariantCulture, $"engine {c.Id} tick={c.Tick} hash={c.Hash}");
        foreach (var (k, v) in new[] { ("u", c.U), ("v", c.V), ("r", c.R), ("x", c.X), ("y", c.Y), ("psi", c.Psi), ("rpm", c.Rpm), ("rudder", c.Rudder) })
            sb.Append(' ').Append(k).Append('=').Append(Hex(v)).Append('(').Append(R(v)).Append(')');
        return sb.ToString();
    }

    /// <summary>白話結論(主控台與報告檔共用;不讓人誤以為「代碼不同 = 模擬器壞了」或「代碼相同 = 絕對保證」)。</summary>
    public const string Conclusion =
        "兩台電腦的確定性代碼相同,代表同一份紀錄在兩台上重新模擬會得到相同的狀態雜湊(在這項檢查涵蓋的範圍內)。"
        + "不同也不影響使用:紀錄檔與重播檢視不受影響,只有 --replay 的雜湊比對會註明「預期不同」。";

    /// <summary>
    /// 報告檔內容(UTF-8、LF):前幾行是給人看的摘要(時間、電腦名稱、版本、確定性代碼、結論),其後是 <see cref="DiagnosticLines"/>(兩台的報告可直接 diff)。
    /// 每次不同的只有 <c>generatedUtc</c> 與 <c>elapsedMs</c> 兩行;電腦名稱不進確定性代碼。不寫使用者名稱與路徑。
    /// </summary>
    public static string FormatReport(PlatformSelfCheckResult r, DateTime generatedUtc, double elapsedMs, string machineName, string? appVersion)
    {
        var sb = new StringBuilder();
        sb.Append("# Simosa BRM 確定性自我檢查報告(SimCore.Host --self-check;docs/ops/確定性自我檢查.md)\n");
        sb.Append("# 兩台電腦各執行一次,比對 determinism-code;其餘各行給開發者用 diff 比對兩份報告。\n");
        sb.Append(CultureInfo.InvariantCulture, $"generatedUtc {generatedUtc.ToUniversalTime():yyyy-MM-ddTHH:mm:ssZ}\n");
        sb.Append(CultureInfo.InvariantCulture, $"elapsedMs {elapsedMs:F0}\n");
        sb.Append("machine ").Append(Ascii(machineName)).Append('\n');
        sb.Append("version ").Append(Ascii(appVersion ?? "unknown")).Append('\n');
        sb.Append("conclusion ").Append(Conclusion).Append('\n');
        if (!r.Complete)
            sb.Append("note 缺少情境檔 ").Append(string.Join("、", r.Missing.Select(m => m.File))).Append(":代碼不完整,只能與同樣缺少這些情境的電腦比對。\n");
        foreach (var line in DiagnosticLines(r)) sb.Append(line).Append('\n');
        return sb.ToString();
    }

    /// <summary>版本:根目錄的 VERSION 檔(開發)或 manifest.json 的 version(發行版);都沒有時 null。</summary>
    public static string? AppVersion(string root)
    {
        try
        {
            var v = Path.Combine(root, "VERSION");
            if (File.Exists(v)) return File.ReadAllText(v).Trim();
            var m = Path.Combine(root, "manifest.json");
            if (File.Exists(m))
            {
                using var doc = System.Text.Json.JsonDocument.Parse(File.ReadAllBytes(m));
                if (doc.RootElement.ValueKind == System.Text.Json.JsonValueKind.Object && doc.RootElement.TryGetProperty("version", out var ver)
                    && ver.ValueKind == System.Text.Json.JsonValueKind.String)
                    return ver.GetString();
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Text.Json.JsonException) { }
        return null;
    }

    private static string Hex(double v) => BitConverter.DoubleToInt64Bits(v).ToString("X16", CultureInfo.InvariantCulture);

    private static string R(double v) => v.ToString("R", CultureInfo.InvariantCulture);

    /// <summary>非 ASCII 字元換成 '?'(作業系統描述等外來字串;診斷檔要能直接 diff)。</summary>
    public static string Ascii(string s) => new(s.Select(c => c is >= ' ' and <= '~' ? c : '?').ToArray());
}
