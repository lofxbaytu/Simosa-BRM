using System.Diagnostics;
using System.Globalization;
using SimosaBRM.SimCore.Platform;
using SimosaBRM.SimCore.Ship;

namespace SimosaBRM.SimCore.Host;

/// <summary>
/// <c>SimCore.Host --self-check [--out &lt;路徑&gt;]</c>(第四十輪;docs/ops/確定性自我檢查.md):在船上筆電與教官筆電各跑一次,比對確定性代碼就知道
/// 兩台重新模擬同一份紀錄會不會得到相同的狀態雜湊。不開任何埠、不連網路(在 Program.cs 建立任何伺服器之前執行並結束)。
/// 結束碼:0 = 完成(缺少情境檔時代碼標「不完整」,仍為 0);2 = 其他錯誤(--out 被本機資料守則拒絕、船舶資料或係數檔缺少、情境檔存在但內容有誤、報告檔寫不出來)。
/// 主控台輸出最後兩行固定為 <c>DETERMINISM-CODE XXXX-XXXX-XXXX</c> 與 <c>REPORT &lt;路徑&gt;</c>(ASCII;啟動腳本 self-check.ps1 / .sh 以此取值)。
/// </summary>
public static class SelfCheckCommand
{
    public static int Run(HostOptions options, string root, TextWriter output, TextWriter error, LocalDataEnvironment env, DateTime? utcNow = null)
    {
        var started = Stopwatch.StartNew();
        var now = utcNow ?? DateTime.UtcNow;
        string outPath;
        try { outPath = options.ResolveSelfCheckOutPath(root, env, now, msg => output.WriteLine(msg)); }
        catch (LocalDataRejectedException ex)
        {
            error.WriteLine(ex.Message);
            return 2;
        }

        output.WriteLine("確定性自我檢查(不開任何埠、不連網路;約數秒)…");
        PlatformSelfCheckResult r;
        try { r = PlatformSelfCheck.Run(root); }
        catch (Exception ex) when (ex is IOException or InvalidDataException or UnauthorizedAccessException or System.Text.Json.JsonException or ArgumentException)
        {
            error.WriteLine($"自我檢查失敗({ex.GetType().Name}):{ex.Message}");
            return 2;
        }

        var envMap = r.Environment.ToDictionary(e => e.Key, e => e.Value);
        output.WriteLine($"  環境:{envMap["OSDescription"]}、{envMap["ProcessArchitecture"]}、{envMap["FrameworkDescription"]}、處理器 {envMap["ProcessorCount"]} 個、"
            + $"FMA {YesNo(envMap["X86.Fma.IsSupported"])}、AVX2 {YesNo(envMap["X86.Avx2.IsSupported"])}、文化 {envMap["CurrentCulture"]}");
        output.WriteLine($"  數學函式指紋:{r.Fingerprint.Short}(完整 {r.Fingerprint.Full};{r.Fingerprint.FunctionCount} 個函式、{r.Fingerprint.CaseCount:N0} 個引數,"
            + $"固定表 {r.Fingerprint.FixedLines.Count} 行見報告檔;計算 {r.Fingerprint.ElapsedMs.ToString("F1", CultureInfo.InvariantCulture)} ms)");
        foreach (var probe in PlatformSelfCheck.Probes)
        {
            var last = r.Checkpoints.LastOrDefault(c => c.Id == probe.Id);
            var what = $"{probe.Id}({(probe.Mmg ? "MMG" : "暫代模型")},{probe.Ticks:N0} 步)";
            output.WriteLine(last is null
                ? $"  引擎探針 {what}:缺少情境檔 data/scenarios/{probe.ScenarioFile}"
                : $"  引擎探針 {what}:{r.Checkpoints.Count(c => c.Id == probe.Id)} 個檢查點,tick {last.Tick} 狀態雜湊 {last.Hash[..16]}…");
        }
        output.WriteLine($"  引擎探針耗時 {r.EngineMs.ToString("F0", CultureInfo.InvariantCulture)} ms");

        var elapsedMs = started.Elapsed.TotalMilliseconds;
        var report = PlatformSelfCheck.FormatReport(r, now, elapsedMs, System.Environment.MachineName, PlatformSelfCheck.AppVersion(root));
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(outPath))!);
            File.WriteAllText(outPath, report, new System.Text.UTF8Encoding(false));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            error.WriteLine($"報告檔寫不出來:{outPath}({ex.GetType().Name}:{ex.Message})");
            output.WriteLine($"確定性代碼:{r.DeterminismCode}{(r.Complete ? "" : "(不完整)")}(報告檔沒有寫出)");
            return 2;
        }

        output.WriteLine();
        output.WriteLine($"確定性代碼:{r.DeterminismCode}{(r.Complete ? "" : "(不完整)")}");
        if (!r.Complete)
            output.WriteLine($"  缺少情境檔 {string.Join("、", r.Missing.Select(m => m.File))}:代碼只能與同樣缺少這些情境的電腦比對");
        output.WriteLine($"結論:{PlatformSelfCheck.Conclusion}");
        output.WriteLine($"報告檔:{outPath}");
        output.WriteLine($"耗時 {elapsedMs.ToString("F0", CultureInfo.InvariantCulture)} ms");
        // 給啟動腳本取值的兩行(ASCII;Windows PowerShell 5.1 以主控台字碼頁解讀子程序輸出,中文字可能變亂碼)
        output.WriteLine($"DETERMINISM-CODE {r.DeterminismCode}{(r.Complete ? "" : " INCOMPLETE")}");
        output.WriteLine($"REPORT {outPath}");
        return 0;
    }

    private static string YesNo(string b) => b == bool.TrueString ? "有" : "無";
}
