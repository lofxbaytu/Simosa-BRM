using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Platform;
using SimosaBRM.SimCore.Recording;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 紀錄標頭的數學函式指紋與 <c>--replay</c> 的判讀(第四十輪):經 <see cref="RecordWriter"/> 寫出的紀錄帶本機指紋;
/// 以測試接縫(RecordWriter 的 mathFingerprint 參數)造出「另一台電腦錄的」紀錄(完整性雜湊照常由 RecordWriter 計算,所以一致),
/// 再改 footer 的狀態雜湊(footer 不在檔案 SHA-256 的範圍內,完整性仍一致)造出雜湊不同,各種組合以 <see cref="Replayer"/> 與主控程序子程序各跑一次:
/// 結束碼、結果行、指紋行。
/// </summary>
public class ReplayFingerprintTests
{
    private const string OtherFingerprint = "m1-0000000000000000";

    private static string NewPath(string tag) => Path.Combine(TestData.TestRecordsDirectory, $"fp-{tag}-{Guid.NewGuid():N}.jsonl");

    /// <summary>E01(暫代模型)跑 6 s 並紀錄;有 summary 與事件行。</summary>
    private static string Record(string tag, string? fingerprint = null)
    {
        var path = NewPath(tag);
        var engine = new SimulationEngine(TestData.Fsb1(), TestData.Baseline());
        using (var writer = new RecordWriter(path, engine, mathFingerprint: fingerprint))
        {
            engine.Enqueue(SimosaBRM.SimCore.Contracts.SimCommand.Rudder(10));
            TestData.RunTo(engine, 6);
            writer.Close();
        }
        return path;
    }

    private static ReplayResult Replay(string path, string? local = null)
        => Replayer.Replay(path, TestData.Ship, localMathFingerprint: local);

    // ---------------------------------------------------------------- 紀錄檔的修改(測試用)

    private static List<string> Lines(string path) => File.ReadAllText(path, Encoding.UTF8).Split('\n').Where(l => l.Length > 0).ToList();

    private static void Write(string path, List<string> lines) => File.WriteAllText(path, string.Join("\n", lines) + "\n", new UTF8Encoding(false));

    /// <summary>重算 footer.sha256(footer 之前所有行含 LF;大寫十六進位,與 RecordWriter 相同)</summary>
    private static void Reseal(List<string> lines)
    {
        using var h = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var l in lines.Take(lines.Count - 1)) { h.AppendData(Encoding.UTF8.GetBytes(l)); h.AppendData("\n"u8); }
        var footer = JsonNode.Parse(lines[^1])!.AsObject();
        footer["sha256"] = Convert.ToHexString(h.GetHashAndReset());
        lines[^1] = footer.ToJsonString();
    }

    private static void SetFooter(List<string> lines, string key, string value)
    {
        var footer = JsonNode.Parse(lines[^1])!.AsObject();
        footer[key] = value;
        lines[^1] = footer.ToJsonString();
    }

    /// <summary>footer 的狀態雜湊改成別的值(完整性雜湊不涵蓋 footer,仍一致)</summary>
    private static void BreakStateHash(string path)
    {
        var lines = Lines(path);
        SetFooter(lines, "stateHash", new string('A', 64));
        Write(path, lines);
    }

    /// <summary>footer 的檔案雜湊改成別的值(完整性不一致)</summary>
    private static void BreakIntegrity(string path)
    {
        var lines = Lines(path);
        SetFooter(lines, "sha256", new string('0', 64));
        Write(path, lines);
    }

    /// <summary>拿掉標頭的 mathFingerprint(= 2026.12.40 之前的舊紀錄)並重算檔案雜湊</summary>
    private static void RemoveFingerprint(string path)
    {
        var lines = Lines(path);
        var header = JsonNode.Parse(lines[0])!.AsObject();
        Assert.True(header.Remove("mathFingerprint"));
        lines[0] = header.ToJsonString();
        Reseal(lines);
        Write(path, lines);
    }

    // ---------------------------------------------------------------- 標頭

    [Fact]
    public void RecordWriter_WritesLocalFingerprint_InHeader_AndOldRecordsReadAsNull()
    {
        var path = Record("hdr");
        var header = JsonNode.Parse(Lines(path)[0])!.AsObject();
        Assert.Equal(2, (int)header["version"]!);
        Assert.Equal(MathFingerprint.Short, (string?)header["mathFingerprint"]);
        var rec = RecordReader.Read(path);
        Assert.True(rec.IntegrityOk);
        Assert.Equal(MathFingerprint.Short, rec.Header.MathFingerprint);
        Assert.Equal(MathFingerprint.Short, RecordReader.ReadHeader(path).MathFingerprint);

        RemoveFingerprint(path);
        var old = RecordReader.Read(path);
        Assert.True(old.IntegrityOk);
        Assert.Null(old.Header.MathFingerprint);
    }

    [Fact]
    public void RecordWriter_TestSeam_WritesGivenFingerprint_IntegrityStillOk()
    {
        var path = Record("seam", OtherFingerprint);
        var rec = RecordReader.Read(path);
        Assert.Equal(OtherFingerprint, rec.Header.MathFingerprint);
        Assert.True(rec.IntegrityOk);
    }

    // ---------------------------------------------------------------- Replayer(同一個程序)

    [Fact]
    public void Replay_SameFingerprint_Row1()
    {
        var r = Replay(Record("r1"));
        Assert.Equal(MathFingerprint.Short, r.MathFingerprintRecorded);
        Assert.Equal(MathFingerprint.Short, r.MathFingerprintLocal);
        Assert.True(r.MathFingerprintMatches);
        Assert.True(r.HashMatches && r.IntegrityOk && r.EventSequenceMatches);
        Assert.True(r.SummaryMatches);
        Assert.False(r.SummaryComparedWithTolerance);
        Assert.Equal(ReplayVerdictKind.Consistent, r.Verdict.Kind);
    }

    [Fact]
    public void Replay_DifferentFingerprint_Rows4_5_6()
    {
        var path = Record("r4", OtherFingerprint);
        var r4 = Replay(path);
        Assert.False(r4.MathFingerprintMatches);
        Assert.Equal(OtherFingerprint, r4.MathFingerprintRecorded);
        Assert.Equal(ReplayVerdictKind.ConsistentFingerprintDiffers, r4.Verdict.Kind);
        Assert.True(r4.SummaryComparedWithTolerance);
        Assert.True(r4.SummaryMatches);

        BreakStateHash(path);
        var r5 = Replay(path);
        Assert.True(r5.IntegrityOk && r5.EventSequenceMatches && !r5.HashMatches);
        Assert.Equal(ReplayVerdictKind.ExpectedHashDifference, r5.Verdict.Kind);
        Assert.Equal(0, r5.Verdict.ExitCode);

        BreakIntegrity(path);
        var r6 = Replay(path);
        Assert.False(r6.IntegrityOk);
        Assert.Equal(ReplayVerdictKind.MismatchFingerprintDiffers, r6.Verdict.Kind);
        Assert.Equal(1, r6.Verdict.ExitCode);
    }

    [Fact]
    public void Replay_SameFingerprint_HashMismatch_Row2_NoFingerprint_Rows3()
    {
        var path = Record("r2");
        BreakStateHash(path);
        Assert.Equal(ReplayVerdictKind.HashMismatchSameFingerprint, Replay(path).Verdict.Kind);

        var old = Record("r3");
        RemoveFingerprint(old);
        var ok = Replay(old);
        Assert.Null(ok.MathFingerprintMatches);
        Assert.Equal(ReplayVerdictKind.Consistent, ok.Verdict.Kind);
        BreakStateHash(old);
        Assert.Equal(ReplayVerdictKind.HashMismatchNoFingerprint, Replay(old).Verdict.Kind);
    }

    /// <summary>本機指紋換成另一個引數表版本(m2,後面 16 個字與本機相同)</summary>
    private static string OtherVersion => "m2-" + MathFingerprint.Short[(MathFingerprint.Short.IndexOf('-') + 1)..];

    /// <summary>把標頭的 mathFingerprint 改成任意值(含空字串)並重算檔案雜湊(完整性仍一致)</summary>
    private static void SetFingerprint(string path, string value)
    {
        var lines = Lines(path);
        var header = JsonNode.Parse(lines[0])!.AsObject();
        header["mathFingerprint"] = value;
        lines[0] = header.ToJsonString();
        Reseal(lines);
        Write(path, lines);
    }

    /// <summary>
    /// 審查後修正 F-B:紀錄的指紋格式不正確(空字串、亂寫)或引數表版本不同(m2 對本機 m1)時「無法比較」——
    /// 雜湊不同不可以判成第 5 列的「預期」(結束碼 0),而是結束碼 1 加提示;評估摘要照舊逐字比(不啟用容差)。
    /// </summary>
    [Theory]
    [InlineData("")]
    [InlineData("garbage")]
    [InlineData("m1-0123456789ABCDEF")]
    [InlineData("m2")]
    public void Replay_IncomparableFingerprint_HashMismatch_Exit1_NoTolerance(string value)
    {
        var fp = value == "m2" ? OtherVersion : value;
        var path = Record("inc");
        SetFingerprint(path, fp);
        var ok = Replay(path);
        Assert.True(ok.IntegrityOk);
        Assert.Equal(fp, ok.MathFingerprintRecorded);
        Assert.Null(ok.MathFingerprintMatches);
        Assert.Equal(value == "m2" ? MathFingerprintComparison.VersionDiffers : MathFingerprintComparison.Malformed, ok.MathFingerprintComparison);
        Assert.Equal(ReplayVerdictKind.Consistent, ok.Verdict.Kind);
        Assert.False(ok.SummaryComparedWithTolerance);

        BreakStateHash(path);
        var r = Replay(path);
        Assert.True(r.IntegrityOk && r.EventSequenceMatches && !r.HashMatches);
        Assert.Equal(ReplayVerdictKind.HashMismatchFingerprintIncomparable, r.Verdict.Kind);
        Assert.Equal(1, r.Verdict.ExitCode);
        Assert.False(r.SummaryComparedWithTolerance);
    }

    /// <summary>無法比較的指紋:評估摘要相對 1e-12 的改動仍報不一致(容差只在「同版本、值不同」時啟用)。</summary>
    [Fact]
    public void SummaryComparison_NoToleranceWhenFingerprintIncomparable()
    {
        var path = Record("sum-inc");
        var lines = Lines(path);
        var header = JsonNode.Parse(lines[0])!.AsObject();
        header["mathFingerprint"] = OtherVersion;
        lines[0] = header.ToJsonString();
        var idx = lines.FindLastIndex(l => l.StartsWith("{\"kind\":\"summary\"", StringComparison.Ordinal));
        var node = JsonNode.Parse(lines[idx])!;
        Assert.True(Perturb(node["summary"]!, 1.0 + 1e-12));
        lines[idx] = node.ToJsonString();
        Reseal(lines);
        Write(path, lines);
        var r = Replay(path);
        Assert.True(r.IntegrityOk);
        Assert.False(r.SummaryMatches);
        Assert.False(r.SummaryComparedWithTolerance);
    }

    /// <summary>
    /// 指紋不同時評估摘要以相對容差 1e-9 比(最後位元的差異不報成不一致);相同時照舊逐字比。
    /// 做法:把紀錄 summary 行裡一個非整數的數值改動相對 1e-12,重算檔案雜湊。
    /// </summary>
    [Fact]
    public void SummaryComparison_ToleranceOnlyWhenFingerprintDiffers()
    {
        var path = Record("sum");
        var lines = Lines(path);
        var idx = lines.FindLastIndex(l => l.StartsWith("{\"kind\":\"summary\"", StringComparison.Ordinal));
        Assert.True(idx > 0);
        var node = JsonNode.Parse(lines[idx])!;
        Assert.True(Perturb(node["summary"]!, 1.0 + 1e-12), "summary 裡找不到可以改的非整數數值");
        lines[idx] = node.ToJsonString();
        Reseal(lines);
        Write(path, lines);

        var same = Replay(path);
        Assert.True(same.IntegrityOk);
        Assert.False(same.SummaryMatches);
        Assert.False(same.SummaryComparedWithTolerance);

        var differ = Replay(path, OtherFingerprint);
        Assert.Equal(false, differ.MathFingerprintMatches);
        Assert.True(differ.SummaryMatches);
        Assert.True(differ.SummaryComparedWithTolerance);

        // 改動超過容差(相對 1e-6)時,指紋不同也報不一致
        var path2 = Record("sum2");
        var lines2 = Lines(path2);
        var idx2 = lines2.FindLastIndex(l => l.StartsWith("{\"kind\":\"summary\"", StringComparison.Ordinal));
        var node2 = JsonNode.Parse(lines2[idx2])!;
        Assert.True(Perturb(node2["summary"]!, 1.0 + 1e-6));
        lines2[idx2] = node2.ToJsonString();
        Reseal(lines2);
        Write(path2, lines2);
        Assert.False(Replay(path2, OtherFingerprint).SummaryMatches);
    }

    private static bool Perturb(JsonNode node, double factor)
    {
        switch (node)
        {
            case JsonObject o:
                foreach (var (k, v) in o.ToList())
                {
                    if (v is JsonValue jv && jv.TryGetValue<double>(out var d) && d != Math.Floor(d) && double.IsFinite(d))
                    {
                        o[k] = d * factor;
                        return true;
                    }
                    if (v is not null && Perturb(v, factor)) return true;
                }
                return false;
            case JsonArray a:
                foreach (var v in a) if (v is not null && Perturb(v, factor)) return true;
                return false;
            default:
                return false;
        }
    }

    // ---------------------------------------------------------------- 主控程序子程序(結束碼、結果行、指紋行)

    private static HostSubprocess.Result HostReplay(string path) => HostSubprocess.Run(new[] { "--replay", path, "--no-radar" });

    [Fact]
    public void Host_Replay_AllCombinations_ExitCodesAndLines()
    {
        // 第 1 列:同一台機器
        var p1 = Record("h1");
        var r1 = HostReplay(p1);
        Assert.True(r1.ExitCode == 0, r1.ToString());
        Assert.Contains(ReplayVerdicts.AllConsistent, r1.Lines);
        Assert.Contains($"  數學函式指紋:紀錄 {MathFingerprint.Short} / 本機 {MathFingerprint.Short},相同", r1.Lines);

        // 第 2 列:指紋相同、雜湊不同 → 1,提示 --self-check
        var p2 = Record("h2");
        BreakStateHash(p2);
        var r2 = HostReplay(p2);
        Assert.True(r2.ExitCode == 1, r2.ToString());
        Assert.Contains(ReplayVerdicts.HashMismatch, r2.Lines);
        Assert.Contains($"  {ReplayVerdicts.HintSameFingerprint}", r2.Lines);

        // 第 3 列:紀錄沒有指紋、雜湊不同 → 1,提示作業系統
        var p3 = Record("h3");
        RemoveFingerprint(p3);
        var r3ok = HostReplay(p3);
        Assert.True(r3ok.ExitCode == 0, r3ok.ToString());
        Assert.Contains($"  數學函式指紋:紀錄沒有(2026.12.40 之前錄的)/ 本機 {MathFingerprint.Short}", r3ok.Lines);
        Assert.Contains(ReplayVerdicts.AllConsistent, r3ok.Lines);
        BreakStateHash(p3);
        var r3 = HostReplay(p3);
        Assert.True(r3.ExitCode == 1, r3.ToString());
        Assert.Contains(ReplayVerdicts.HashMismatch, r3.Lines);
        Assert.Contains($"  {ReplayVerdicts.HintNoFingerprint}", r3.Lines);

        // 第 4 列:指紋不同、全部一致 → 0,結果行註明指紋不同;摘要以容差比
        var p4 = Record("h4", OtherFingerprint);
        var r4 = HostReplay(p4);
        Assert.True(r4.ExitCode == 0, r4.ToString());
        Assert.Contains(ReplayVerdicts.AllConsistentFingerprintDiffers, r4.Lines);
        Assert.DoesNotContain(ReplayVerdicts.AllConsistent, r4.Lines);
        Assert.Contains($"  數學函式指紋:紀錄 {OtherFingerprint} / 本機 {MathFingerprint.Short},不同", r4.Lines);
        Assert.Contains("  評估摘要:與紀錄一致(數學函式指紋不同:數值以相對容差 1e-9 比較)", r4.Lines);

        // 第 5 列:指紋不同、雜湊不同、完整性與事件一致 → 0,「預期」
        BreakStateHash(p4);
        var r5 = HostReplay(p4);
        Assert.True(r5.ExitCode == 0, r5.ToString());
        Assert.Contains(ReplayVerdicts.ExpectedHashDifference, r5.Lines);

        // 第 6 列:指紋不同、完整性不一致 → 1
        BreakIntegrity(p4);
        var r6 = HostReplay(p4);
        Assert.True(r6.ExitCode == 1, r6.ToString());
        Assert.Contains(ReplayVerdicts.FingerprintDiffersAllMismatch, r6.Lines);

        // 指紋相同、雜湊一致、完整性不一致 → 1(第四十輪之前就有的情形,行不變)
        var p7 = Record("h7");
        BreakIntegrity(p7);
        var r7 = HostReplay(p7);
        Assert.True(r7.ExitCode == 1, r7.ToString());
        Assert.Contains(ReplayVerdicts.HashOkButIntegrityOrEvents, r7.Lines);

        // 無法比較的指紋(審查後修正 F-B):引數表版本不同(m2 對本機 m1)、格式不正確(空字串)+ 雜湊不同 → 1,不是「預期」
        var p8 = Record("h8");
        SetFingerprint(p8, OtherVersion);
        BreakStateHash(p8);
        var r8 = HostReplay(p8);
        Assert.True(r8.ExitCode == 1, r8.ToString());
        Assert.Contains($"  數學函式指紋:紀錄 {OtherVersion} / 本機 {MathFingerprint.Short},無法比較(引數表版本不同)", r8.Lines);
        Assert.Contains(ReplayVerdicts.HashMismatch, r8.Lines);
        Assert.Contains($"  {ReplayVerdicts.HintIncomparableFingerprint}", r8.Lines);
        Assert.DoesNotContain(ReplayVerdicts.ExpectedHashDifference, r8.Lines);
        Assert.Contains("  評估摘要:與紀錄一致", r8.Lines); // 沒有「以相對容差比較」
        var p9 = Record("h9");
        SetFingerprint(p9, "");
        BreakStateHash(p9);
        var r9 = HostReplay(p9);
        Assert.True(r9.ExitCode == 1, r9.ToString());
        Assert.Contains($"  數學函式指紋:紀錄 (空字串) / 本機 {MathFingerprint.Short},無法比較(格式不正確)", r9.Lines);
        Assert.Contains($"  {ReplayVerdicts.HintIncomparableFingerprint}", r9.Lines);

        // 每一種情形都只有一行「結果:」
        foreach (var r in new[] { r1, r2, r3ok, r3, r4, r5, r6, r7, r8, r9 })
            Assert.Single(r.Lines, l => l.StartsWith("結果:", StringComparison.Ordinal));
    }
}
