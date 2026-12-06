using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using SimosaBRM.SimCore.Host;
using SimosaBRM.SimCore.Platform;
using SimosaBRM.SimCore.Ship;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 確定性自我檢查(第四十輪;<see cref="PlatformSelfCheck"/> 與 <c>SimCore.Host --self-check</c>):代碼格式、與測試的最小情境相同、
/// 報告檔的位置與內容、連跑兩次相同、缺少情境檔、輸出位置不可寫、不開埠。代碼的值因作業系統而不同,不寫成字面值。
/// </summary>
public class PlatformSelfCheckTests
{
    private static readonly Regex CodeLine = new(@"^DETERMINISM-CODE ([0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4})( INCOMPLETE)?$", RegexOptions.CultureInvariant);

    [Fact]
    public void MinimalScenario_MatchesTestDataMinimal_SameHashes()
    {
        var a = new SimosaBRM.SimCore.Engine.SimulationEngine(TestData.Fsb1(), PlatformSelfCheck.MinimalScenario());
        var b = TestData.MinimalEngine();
        Assert.Equal(b.StateHash, a.StateHash);
        for (var i = 0; i < 500; i++) { a.Step(); b.Step(); }
        Assert.Equal(b.StateHash, a.StateHash);
    }

    [Fact]
    public void Code_FormatAndDependsOnFingerprintAndCheckpoints()
    {
        var cps = new[] { new EngineCheckpoint("X", 1, new string('A', 64), 0, 0, 0, 0, 0, 0, 0, 0) };
        var c1 = PlatformSelfCheck.Code(new string('a', 64), cps);
        Assert.Matches("^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$", c1);
        Assert.Equal(c1, PlatformSelfCheck.Code(new string('a', 64), cps));
        Assert.NotEqual(c1, PlatformSelfCheck.Code(new string('b', 64), cps));
        Assert.NotEqual(c1, PlatformSelfCheck.Code(new string('a', 64), new[] { cps[0] with { Hash = new string('B', 64) } }));
        Assert.NotEqual(c1, PlatformSelfCheck.Code(new string('a', 64), Array.Empty<EngineCheckpoint>()));
        // u v r 等不進代碼(雜湊已涵蓋)
        Assert.Equal(c1, PlatformSelfCheck.Code(new string('a', 64), new[] { cps[0] with { U = 1.0 } }));
    }

    [Fact]
    public void Run_InProcess_TwiceSame_Complete()
    {
        var a = PlatformSelfCheck.Run(TestData.Root);
        var b = PlatformSelfCheck.Run(TestData.Root);
        Assert.True(a.Complete);
        Assert.Equal(a.DeterminismCode, b.DeterminismCode);
        Assert.Equal(PlatformSelfCheck.DiagnosticLines(a), PlatformSelfCheck.DiagnosticLines(b));
        Assert.Equal(MathFingerprint.Current.Full, a.Fingerprint.Full);
        Assert.Equal(PlatformSelfCheck.Probes.Sum(p => PlatformSelfCheck.Checkpoints.Count(t => t <= p.Ticks)), a.Checkpoints.Count);
    }

    [Fact]
    public void Options_OutRequiresSelfCheck_DefaultPathUnderRecords_SystemDriveRejected()
    {
        Assert.Throws<ArgumentException>(() => HostOptions.Parse(new[] { "--out", "x.txt" }));
        var o = HostOptions.Parse(new[] { "--self-check" });
        Assert.True(o.SelfCheck);
        var now = new DateTime(2026, 12, 6, 1, 2, 3, DateTimeKind.Utc);
        var env = new LocalDataEnvironment(true, "C:", false);
        Assert.Equal(Path.Combine(@"D:\Simosa BRM", "build", "records", "self-check", "self-check-20261206-010203Z.txt"), o.ResolveSelfCheckOutPath(@"D:\Simosa BRM", env, now));
        var withOut = HostOptions.Parse(new[] { "--self-check", "--out", @"C:\Users\trainee\sc.txt" });
        Assert.Throws<LocalDataRejectedException>(() => withOut.ResolveSelfCheckOutPath(@"D:\Simosa BRM", env, now));
        Assert.Equal(@"D:\Simosa BRM\build\x.txt", HostOptions.Parse(new[] { "--self-check", "--out", "build/x.txt" }).ResolveSelfCheckOutPath(@"D:\Simosa BRM", env, now));
    }

    /// <summary>
    /// 子程序:結束碼 0、代碼格式、報告檔寫到 --out、與同一個程序內算的代碼相同、連跑兩次報告除了時間兩行以外逐位元相同、
    /// 不含使用者名稱與報告路徑;--port 指到一個已被佔用的埠也照常完成(不開任何埠)。
    /// </summary>
    [Fact]
    public void Host_SelfCheck_TwiceIdentical_ReportAtOut_NoPorts()
    {
        var dir = TestData.TestRecordsDirectory;
        var outA = Path.Combine(dir, $"self-check-a-{Guid.NewGuid():N}.txt");
        var outB = Path.Combine(dir, $"self-check-b-{Guid.NewGuid():N}.txt");
        using var busy = new TcpListener(IPAddress.Loopback, 0);
        busy.Start();
        var port = ((IPEndPoint)busy.LocalEndpoint).Port;

        var a = HostSubprocess.Run(new[] { "--self-check", "--out", outA, "--port", port.ToString(System.Globalization.CultureInfo.InvariantCulture) });
        var b = HostSubprocess.Run(new[] { "--self-check", "--out", outB });
        Assert.True(a.ExitCode == 0, a.ToString());
        Assert.True(b.ExitCode == 0, b.ToString());
        var codeA = a.Lines.Select(l => CodeLine.Match(l)).Single(m => m.Success);
        var codeB = b.Lines.Select(l => CodeLine.Match(l)).Single(m => m.Success);
        Assert.False(codeA.Groups[2].Success, "完整的儲存庫不應該標 INCOMPLETE");
        Assert.Equal(codeA.Groups[1].Value, codeB.Groups[1].Value);
        Assert.Equal(PlatformSelfCheck.Run(TestData.Root).DeterminismCode, codeA.Groups[1].Value);
        Assert.Contains($"確定性代碼:{codeA.Groups[1].Value}", a.Lines);
        Assert.Contains($"REPORT {outA}", a.Lines);
        Assert.Contains(a.Lines, l => l.StartsWith("結論:兩台電腦的確定性代碼相同", StringComparison.Ordinal));

        Assert.True(File.Exists(outA) && File.Exists(outB));
        static string[] Stable(string p) => File.ReadAllText(p).Split('\n').Where(l => !l.StartsWith("generatedUtc ", StringComparison.Ordinal) && !l.StartsWith("elapsedMs ", StringComparison.Ordinal)).ToArray();
        Assert.Equal(Stable(outA), Stable(outB));
        var text = File.ReadAllText(outA);
        Assert.DoesNotContain("\r", text);
        Assert.Contains($"determinism-code {codeA.Groups[1].Value}\n", text);
        Assert.Contains($"machine {PlatformSelfCheck.Ascii(System.Environment.MachineName)}\n", text);
        Assert.DoesNotContain(outA, text);
        Assert.DoesNotContain(TestData.Root, text);
        var user = System.Environment.UserName;
        if (user.Length >= 4) Assert.DoesNotContain(user, text);
        Assert.Single(text.Split('\n'), l => l.StartsWith("generatedUtc ", StringComparison.Ordinal));
        Assert.Single(text.Split('\n'), l => l.StartsWith("elapsedMs ", StringComparison.Ordinal));
    }

    /// <summary>
    /// 安裝位置沒有 data/scenarios:照實寫「缺少」、其餘照跑,結束碼 0、代碼標「不完整」。做法:以 SIMOSA_BRM_ROOT 指到只有 data/ships/FSB1 的暫存根目錄。
    /// 另:輸出位置不可寫(--out 的上層是檔案)→ 結束碼 2。
    /// </summary>
    [Fact]
    public void Host_SelfCheck_MissingScenarios_Incomplete_Exit0_UnwritableOut_Exit2()
    {
        var root = Path.Combine(TestData.TestRecordsDirectory, $"sc-root-{Guid.NewGuid():N}");
        var ship = Path.Combine(root, "data", "ships", "FSB1");
        Directory.CreateDirectory(ship);
        foreach (var f in Directory.GetFiles(Path.Combine(TestData.Root, "data", "ships", "FSB1"))) File.Copy(f, Path.Combine(ship, Path.GetFileName(f)));
        var outPath = Path.Combine(root, "report.txt");
        var env = new Dictionary<string, string?> { ["SIMOSA_BRM_ROOT"] = root };
        var r = HostSubprocess.Run(new[] { "--self-check", "--out", outPath }, env);
        Assert.True(r.ExitCode == 0, r.ToString());
        var m = r.Lines.Select(l => CodeLine.Match(l)).Single(x => x.Success);
        Assert.True(m.Groups[2].Success, "缺少情境時應標 INCOMPLETE:" + r);
        Assert.Contains($"確定性代碼:{m.Groups[1].Value}(不完整)", r.Lines);
        Assert.Contains(r.Lines, l => l.Contains("缺少情境檔 data/scenarios/E06_taichung_channel_ebb.yaml", StringComparison.Ordinal));
        var text = File.ReadAllText(outPath);
        Assert.Contains("missing E06 E06_taichung_channel_ebb.yaml\n", text);
        Assert.Contains("missing E01 E01_baseline.yaml\n", text);
        Assert.Contains($"determinism-code {m.Groups[1].Value} incomplete\n", text);
        Assert.Contains("engine MIN tick=3000 ", text);
        // 完整的代碼與缺少情境時不同
        Assert.NotEqual(PlatformSelfCheck.Run(TestData.Root).DeterminismCode, m.Groups[1].Value);

        var blocker = Path.Combine(root, "a-file");
        File.WriteAllText(blocker, "x");
        var bad = HostSubprocess.Run(new[] { "--self-check", "--out", Path.Combine(blocker, "sub", "r.txt") }, env);
        Assert.True(bad.ExitCode == 2, bad.ToString());
        Assert.Contains("報告檔寫不出來", bad.Stderr);
    }

    /// <summary>
    /// 審查後修正 F-A:情境檔存在但內容有誤 —— YAML 語法錯誤(YamlDotNet 丟 YamlException,原本沒有被接住:程式崩潰、結束碼 134、沒有報告)
    /// 與型別不符(JsonException)—— 都是結束碼 2,stderr 一行「自我檢查失敗(…)」寫明檔名,沒有 .NET 的未處理例外堆疊。
    /// </summary>
    [Theory]
    [InlineData("id: [broken\n")]
    [InlineData("id: E01_baseline\nseed: abc\n")]
    public void Host_SelfCheck_BrokenScenarioFile_Exit2_NoCrash(string yaml)
    {
        var root = Path.Combine(TestData.TestRecordsDirectory, $"sc-broken-{Guid.NewGuid():N}");
        var ship = Path.Combine(root, "data", "ships", "FSB1");
        Directory.CreateDirectory(ship);
        foreach (var f in Directory.GetFiles(Path.Combine(TestData.Root, "data", "ships", "FSB1"))) File.Copy(f, Path.Combine(ship, Path.GetFileName(f)));
        var scenarios = Path.Combine(root, "data", "scenarios");
        Directory.CreateDirectory(scenarios);
        File.WriteAllText(Path.Combine(scenarios, "E01_baseline.yaml"), yaml);
        var outPath = Path.Combine(root, "report.txt");
        var r = HostSubprocess.Run(new[] { "--self-check", "--out", outPath }, new Dictionary<string, string?> { ["SIMOSA_BRM_ROOT"] = root });
        Assert.True(r.ExitCode == 2, r.ToString());
        Assert.Contains("自我檢查失敗(InvalidDataException):情境檔 data/scenarios/E01_baseline.yaml 讀不進來", r.Stderr);
        Assert.DoesNotContain("Unhandled exception", r.Stdout + r.Stderr);
        Assert.DoesNotContain(r.Lines, l => l.StartsWith("DETERMINISM-CODE ", StringComparison.Ordinal));
        Assert.False(File.Exists(outPath));
    }
}
