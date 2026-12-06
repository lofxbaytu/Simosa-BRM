using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using SimosaBRM.SimCore.Physics;
using SimosaBRM.SimCore.Physics.Mmg;
using SimosaBRM.SimCore.Platform;
using SimosaBRM.SimCore.Recording;
using SimosaBRM.SimCore.Ship;
using SimosaBRM.SimCore.Contracts;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 跨作業系統的重播實際資料(第四十輪 F5;只收集 + 只斷言與作業系統無關的事):對每一份核心紀錄夾具
/// (<c>src/Instruments.Web/tests/fixtures/record-*-core.jsonl</c>;Linux 開發容器錄的,標頭帶 Linux 的數學函式指紋)呼叫 <see cref="Replayer.Replay"/>,
/// 每一份寫一行到 <c>build/test-records/platform-diagnostics-replay.log</c>(ASCII、LF、不含每次不同的內容;CI 的「.NET 核心(Windows)」工作
/// 以 <c>platform-diagnostics*.log</c> 的樣式一起印出來):指紋相同與否、狀態雜湊、事件序列、評估摘要(指紋不同時以容差比)、判定與第一個不一致處。
/// <para>
/// 夾具是縮短過的(state / snapshot 只留部分),footer.sha256 是完整紀錄的檔案雜湊,所以夾具本身的完整性一定不一致
/// (第四十輪之前 <c>--replay</c> 夾具的結果都是「狀態雜湊一致,但完整性或事件序列不一致」)。本測試把每一份複製到測試資料夾、
/// 只重算 footer.sha256(其餘位元組不動)再重播,這樣「完整性」只反映複本本身,判定就和使用者拿一份完整紀錄重播時相同。
/// </para>
/// 斷言:複本的完整性一致;指紋相同 ⇒ 狀態雜湊與事件序列一致、判定結束碼 0。指紋不同時(Windows CI)只記錄、不斷言 ——
/// 主控程序看過 CI 的輸出後再決定要不要把「事件序列一致」改成斷言。不是量牆上時間的測試(不進 <see cref="WallClockBoundCollection"/>);
/// 耗時寫在診斷檔最後一行以外的地方(測試輸出),Linux 開發容器約 5–8 s。
/// </summary>
public class CrossPlatformReplayDiagnosticsTests
{
    public const string FileName = "platform-diagnostics-replay.log";

    private static string FixtureDir => Path.Combine(TestData.Root, "src", "Instruments.Web", "tests", "fixtures");

    [Fact]
    public void WritesReplayDiagnostics_ForEveryCoreFixture()
    {
        var fixtures = Directory.GetFiles(FixtureDir, "record-*-core.jsonl").OrderBy(f => f, StringComparer.Ordinal).ToList();
        Assert.True(fixtures.Count >= 30, $"只找到 {fixtures.Count} 份核心紀錄夾具");
        var work = Path.Combine(TestData.TestRecordsDirectory, $"replay-diag-{Guid.NewGuid():N}");
        Directory.CreateDirectory(work);
        var local = MathFingerprint.Short;
        var lines = new List<string>
        {
            "# platform-diagnostics-replay v1 (one line per core fixture; see CrossPlatformReplayDiagnosticsTests)",
            $"local-fingerprint {local}",
        };
        var failures = new List<string>();
        var sw = Stopwatch.StartNew();
        foreach (var fixture in fixtures)
        {
            var name = Path.GetFileName(fixture);
            var copy = Path.Combine(work, name);
            Reseal(fixture, copy);
            var header = RecordReader.ReadHeader(copy);
            Func<ShipParticulars, LoadingCondition, IShipDynamics> dyn = header.Dynamics.StartsWith("mmg", StringComparison.OrdinalIgnoreCase)
                ? (s, l) => MmgDynamics.Load(TestData.Root, s, l)
                : (s, l) => new PlaceholderDynamics(s, l);
            var r = Replayer.Replay(copy, TestData.Ship, dyn);
            var fp = r.MathFingerprintComparison switch
            {
                MathFingerprintComparison.Same => "same",
                MathFingerprintComparison.Different => "diff",
                MathFingerprintComparison.Absent => "none",
                MathFingerprintComparison.VersionDiffers => "version",
                _ => "malformed",
            };
            var summary = r.SummaryMatches switch { true => "match", false => "differ", null => "none" } + (r.SummaryComparedWithTolerance ? "(tol)" : "");
            var line = new StringBuilder();
            line.Append(CultureInfo.InvariantCulture, $"replay {name} recorded={r.MathFingerprintRecorded ?? "none"} fp={fp} integrity={(r.IntegrityOk ? "ok" : "bad")} ");
            line.Append(CultureInfo.InvariantCulture, $"hash={(r.HashMatches ? "match" : "differ")} events={(r.EventSequenceMatches ? "match" : "differ")}({r.EventsRecorded}/{r.EventsReplayed}) ");
            line.Append(CultureInfo.InvariantCulture, $"summary={summary} verdict={r.Verdict.Kind} exit={r.Verdict.ExitCode} finalTick={r.FinalTick}");
            if (r.FirstEventMismatchDetail is { } m)
                line.Append(CultureInfo.InvariantCulture, $" first-mismatch=#{m.Index} recorded={m.RecordedKind ?? "-"}@{(m.RecordedTick?.ToString(CultureInfo.InvariantCulture) ?? "-")}({m.RecordedItem ?? "-"}) replayed={m.ReplayedKind ?? "-"}@{(m.ReplayedTick?.ToString(CultureInfo.InvariantCulture) ?? "-")}({m.ReplayedItem ?? "-"})");
            lines.Add(PlatformSelfCheck.Ascii(line.ToString()));

            if (!r.IntegrityOk) failures.Add($"{name}:重算 footer.sha256 之後完整性應該一致");
            if (r.MathFingerprintMatches == true && !(r.HashMatches && r.EventSequenceMatches && r.Verdict.ExitCode == 0))
                failures.Add($"{name}:指紋相同,狀態雜湊與事件序列應該一致({r.Verdict.Kind};{r.FirstEventMismatch})");
        }
        var elapsed = sw.Elapsed;

        var text = string.Join("\n", lines) + "\n";
        var dir = Path.GetDirectoryName(TestData.TestRecordsDirectory) ?? TestData.TestRecordsDirectory;
        var path = Path.Combine(dir, FileName);
        File.WriteAllText(path, text, new UTF8Encoding(false));
        Console.WriteLine($"CrossPlatformReplayDiagnosticsTests:{fixtures.Count} 份夾具,重播耗時 {elapsed.TotalSeconds:F1} s;{path}");
        try { Directory.Delete(work, recursive: true); } catch (IOException) { } catch (UnauthorizedAccessException) { }

        Assert.All(lines, l => Assert.True(l.All(c => c is >= ' ' and <= '~'), $"非 ASCII:{l}"));
        Assert.Equal(fixtures.Count + 2, lines.Count);
        Assert.True(failures.Count == 0, string.Join("\n", failures));
    }

    /// <summary>複製夾具並只重算 footer.sha256(footer 之前所有行含 LF;大寫十六進位,與 RecordWriter 相同);其餘位元組不動。</summary>
    internal static void Reseal(string source, string destination)
    {
        var bytes = File.ReadAllBytes(source);
        var text = Encoding.UTF8.GetString(bytes);
        var body = text.TrimEnd('\n');
        var lastNl = body.LastIndexOf('\n');
        Assert.True(lastNl > 0, $"{source} 只有一行");
        var before = body[..(lastNl + 1)];
        var footer = JsonNode.Parse(body[(lastNl + 1)..])!.AsObject();
        Assert.Equal("footer", (string?)footer["kind"]);
        footer["sha256"] = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(before)));
        File.WriteAllText(destination, before + footer.ToJsonString() + "\n", new UTF8Encoding(false));
    }
}
