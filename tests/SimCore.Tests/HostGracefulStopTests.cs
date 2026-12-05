using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Engine;
using SimosaBRM.SimCore.Physics;
using SimosaBRM.SimCore.Recording;
using Xunit;

// xUnit1031(測試方法內不要阻塞等待 Task):這裡讀 stdout/stderr 的 Task.Result 都在子程序已結束(或判定失敗、要附上輸出)之後,
// 讀取管線已到檔尾、不會阻塞;改成 async 只為了消警告而不改變行為,故在本檔關閉此分析器規則。
#pragma warning disable xUnit1031

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 主控程序層級的優雅停止(交接紀錄待辦第 1 項):以本測試所用的 dotnet 啟動建置好的 SimosaBRM.SimCore.Host.dll(不設 --duration),
/// (1) 寫停止檔 → 核心自行結束並寫完紀錄 footer(雜湊鏈完整、可重播);(2) WebSocket 送 sessionInfo 與 shutdown → 收到 ack 後 ≤ 1.5 s 內程序結束,
/// 紀錄含 session 行、exerciseEnded 事件、定稿 summary 與 footer。
/// <para>
/// <b>診斷(2026-12-05 加入)</b>:該日 Windows CI 的 (2) 失敗(ack → 程序結束 1624 ms,上限 1.5 s)。推定原因:本類別與吃滿 CPU 的同步測試類別平行執行,
/// 4 核心被測試程序佔滿、主控程序(另一個程序)分不到 CPU(Windows 上沒有直接證據:同 CI 另四次取樣 ack → 結束 106–165 ms;Linux 在別的負載 load 5.5 時重現過 1802 ms);
/// 所以本類別放進不平行的 <see cref="WallClockBoundCollection"/>(所有可平行的類別跑完後才依序執行;這是第二道防線,第一道是測試組件提高集區下限 <see cref="TestThreadPoolFloor"/>,
/// 兩道都不保證不再發生 —— runner 本身慢或其他程序搶 CPU 時仍可能超過)。上限與條件不變(客戶端收到 ack 後不再讀取),
/// 只讓失敗訊息帶出主控程序的輸出:時間斷言、WaitForExit 與其他斷言失敗時附上 stdout 最後 40 行與 stderr(子程序還在跑時先強制結束再讀,不會卡住)。怎麼讀:
/// 主控程序整個關機流程 ≥ 500 ms 時印「關機各階段耗時(合計 N ms):停止請求 → 主迴圈醒來、引擎執行緒 Join、結束練習、NMEA/UDP、三個網路端關閉、寫紀錄 footer;
/// 執行緒集區 …」一行(src/SimCore.Host/Program.cs);網路端關閉 ≥ 500 ms 時另有「狀態 WebSocket 已關閉(N ms)」等行;
/// 伺服端某個背景工作(取消權杖、客戶端 Abort()、監聽 Abort()/Close())≥ 200 ms、逾時或排進集區後很久才開始時有「[ws] 關機診斷(…)」等行(HttpListenerStarter)。
/// 合計遠小於 ack → 程序結束的耗時 = 慢在 footer 之後(程序結束、ProcessExit)或 ack 之前;這時看「關機時間軸」:stdout 每一行到達測試程序的時間
/// (相對 ack 或寫停止檔),依序是「收到 shutdown 指令 / 收到停止請求」「… 已關閉(N ms)」「關機診斷(…)」「紀錄已關閉」「關機各階段耗時」「評估摘要」
/// 「結束(原因…)」與 WaitForExit 返回,哪兩行之間的空檔大就是慢在哪一段(主控程序整個關機 &lt; 500 ms 時沒有「關機各階段耗時」那一行,時間軸照樣有;
/// 審查 F4)。時間軸是在測試程序裡量的:測試程序自己被延後(例如它的集區也在排隊)時各行也會跟著晚,所以只看相鄰兩行的差。
/// 每個案例(不論成敗)也把耗時與 stdout 從「收到 shutdown 指令 / 收到停止請求」起的行附加到 build/test-records/shutdown-diagnostics-HostGracefulStopTests.log
/// (<see cref="ShutdownDiagnosticsLog"/>),CI 在 dotnet test 之後印出,通過的案例也看得到數字。
/// </para>
/// </summary>
// 量牆上時間上限(shutdown ack → 程序結束 ≤ 1.5 s):不與其他測試類別平行(WallClockBoundCollection;2026-12-05 Windows CI)
[Collection(WallClockBoundCollection.Name)]
public class HostGracefulStopTests
{
    private static string? HostDll()
    {
        var baseDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var config = new DirectoryInfo(baseDir).Parent?.Name ?? "Release";
        var candidates = new[] { config, "Release", "Debug" }
            .Select(c => Path.Combine(TestData.Root, "build", "bin", "SimCore.Host", c, "net8.0", "SimosaBRM.SimCore.Host.dll"));
        return candidates.FirstOrDefault(File.Exists);
    }

    private static string DotnetExe()
    {
        var self = Process.GetCurrentProcess().MainModule?.FileName;
        if (self is not null && Path.GetFileNameWithoutExtension(self).Equals("dotnet", StringComparison.OrdinalIgnoreCase)) return self;
        var root = System.Environment.GetEnvironmentVariable("DOTNET_ROOT");
        if (root is not null && File.Exists(Path.Combine(root, "dotnet"))) return Path.Combine(root, "dotnet");
        return "dotnet";
    }

    /// <summary>
    /// 子程序 stdout 的逐行讀取:除了全文(<see cref="Text"/>,與原本 ReadToEndAsync 的用法相同,斷言照舊用它)之外,記下每一行到達的時間(Stopwatch ticks),
    /// 失敗訊息與診斷紀錄用來排「關機時間軸」(<see cref="DescribeTimeline"/>)。持續讀到檔尾(管線不會因為沒人讀而塞住子程序)。
    /// </summary>
    private sealed class TimedLines
    {
        private readonly List<(long At, string Line)> _lines = new();
        public TimedLines(StreamReader reader) { Text = ReadAllAsync(reader); }
        public Task<string> Text { get; }
        private async Task<string> ReadAllAsync(StreamReader reader)
        {
            var sb = new StringBuilder();
            while (await reader.ReadLineAsync().ConfigureAwait(false) is { } line)
            {
                var at = Stopwatch.GetTimestamp();
                lock (_lines) _lines.Add((at, line));
                sb.Append(line).Append('\n');
            }
            return sb.ToString();
        }
        public List<(long At, string Line)> Snapshot() { lock (_lines) return _lines.ToList(); }
    }

    private static (Process Process, Task<string> Stdout, Task<string> Stderr, TimedLines Lines) StartHost(string hostDll, params string[] args)
    {
        var psi = new ProcessStartInfo(DotnetExe())
        {
            WorkingDirectory = TestData.Root,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = System.Text.Encoding.UTF8, // 主控程序以 UTF-8 輸出(Windows 預設字碼頁會把中文變成「?」)
            StandardErrorEncoding = System.Text.Encoding.UTF8,
            UseShellExecute = false,
        };
        psi.ArgumentList.Add(hostDll);
        foreach (var a in args) psi.ArgumentList.Add(a);
        var p = Process.Start(psi)!;
        var lines = new TimedLines(p.StandardOutput);
        return (p, lines.Text, p.StandardError.ReadToEndAsync(), lines);
    }

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return port;
    }

    private static Func<Ship.ShipParticulars, LoadingCondition, IShipDynamics> Placeholder => (s, l) => new PlaceholderDynamics(s, l);

    private static void Kill(Process p)
    {
        try { if (!p.HasExited) p.Kill(entireProcessTree: true); } catch (Exception) { }
    }

    [Fact]
    public void StopFile_EndsHostAndRecordHasFooterWithIntactHashChain()
    {
        var hostDll = HostDll();
        if (hostDll is null)
        {
            Console.WriteLine("HostGracefulStopTests:找不到 SimosaBRM.SimCore.Host.dll,略過(請先 dotnet build SimosaBRM.sln)");
            return;
        }
        var dir = TestData.TestRecordsDirectory;
        var recordPath = Path.Combine(dir, $"host-stopfile-{Guid.NewGuid():N}.jsonl");
        var stopFile = Path.Combine(dir, $"stop-{Guid.NewGuid():N}", "simcore.stop");
        var (p, stdout, stderr, lines) = StartHost(hostDll, "--scenario", "data/scenarios/E05_pilot_traffic.yaml", "--record", recordPath, "--stop-file", stopFile,
            "--no-ws", "--no-udp", "--no-nmea", "--dynamics", "placeholder");
        string? elapsedText = null;
        long stopWrittenAt = 0, exitedAt = 0;   // 關機時間軸的原點與 WaitForExit 返回的時間(Stopwatch ticks;0 = 尚未發生)
        string Timeline() => stopWrittenAt == 0 ? "" : DescribeTimeline(lines, stopWrittenAt, "寫停止檔", exitedAt);
        try
        {
            // 等紀錄檔出現並錄一些狀態後寫停止檔(不設 --duration:只有停止檔能讓它結束)
            var sw = Stopwatch.StartNew();
            while (!File.Exists(recordPath) && sw.Elapsed < TimeSpan.FromSeconds(60) && !p.HasExited) Thread.Sleep(100);
            if (!File.Exists(recordPath))
                Assert.Fail($"主控程序未開始紀錄\n{KillAndCollectOutput(p, stdout, stderr)}");
            Thread.Sleep(1500);
            if (p.HasExited)
                Assert.Fail($"主控程序不應在寫停止檔前結束(結束碼 {p.ExitCode})\n{KillAndCollectOutput(p, stdout, stderr)}");
            File.WriteAllText(stopFile, "");
            var stopAt = Stopwatch.StartNew();
            stopWrittenAt = Stopwatch.GetTimestamp();
            if (!p.WaitForExit(20_000))
            {
                elapsedText = $"停止檔 → 20 s 內未結束(已強制結束,{stopAt.Elapsed.TotalMilliseconds:F0} ms)";
                Assert.Fail($"寫停止檔後主控程序 20 s 內未結束(已強制結束以取得輸出)\n{KillAndCollectOutput(p, stdout, stderr)}\n{Timeline()}");
            }
            elapsedText = $"停止檔 → 結束耗時 {stopAt.Elapsed.TotalMilliseconds:F0} ms";
            exitedAt = Stopwatch.GetTimestamp();
            var output = stdout.Result; // 子程序已結束,讀取不會阻塞
            Assert.True(p.ExitCode == 0, $"結束碼 {p.ExitCode}\n{DescribeOutput(output, stderr.Result)}\n{Timeline()}");
            Assert.Contains("收到停止請求(stopFile)", output);
            Assert.Contains("紀錄已關閉", output);
            Assert.Contains("結束(原因:stopFile)", output);
            Assert.False(File.Exists(stopFile), "核心應刪除已消化的停止檔");
            Console.WriteLine(elapsedText);

            var rec = RecordReader.Read(recordPath);
            Assert.NotNull(rec.Footer);
            Assert.True(rec.IntegrityOk, "footer sha256 應與內容一致");
            Assert.True(rec.Footer!.FinalTick > 0);
            Assert.NotNull(rec.Footer.ClosedUtc);
            Assert.True(rec.StateLines > 0);
            var replay = Replayer.Replay(recordPath, TestData.Ship, Placeholder);
            Assert.True(replay.IntegrityOk);
            Assert.True(replay.HashMatches, $"{replay.ExpectedHash} vs {replay.ActualHash}");
            Assert.True(replay.EventSequenceMatches, replay.FirstEventMismatch);
            File.Delete(recordPath);
        }
        finally
        {
            Kill(p);
            WriteDiagnostics(p, stdout, stderr, elapsedText, Timeline);
        }
    }

    [Fact]
    public async Task ShutdownCommand_AcksThenExitsWithinOneSecond_RecordHasSessionLineAndFooter()
    {
        var hostDll = HostDll();
        if (hostDll is null)
        {
            Console.WriteLine("HostGracefulStopTests:找不到 SimosaBRM.SimCore.Host.dll,略過(請先 dotnet build SimosaBRM.sln)");
            return;
        }
        var dir = TestData.TestRecordsDirectory;
        var recordPath = Path.Combine(dir, $"host-shutdown-{Guid.NewGuid():N}.jsonl");
        var port = FreePort();
        var (p, stdout, stderr, lines) = StartHost(hostDll, "--scenario", "data/scenarios/E01_baseline.yaml", "--record", recordPath, "--port", port.ToString(),
            "--no-udp", "--no-nmea", "--no-stop-file", "--dynamics", "placeholder");
        string? elapsedText = null;
        long ackAt = 0, exitedAt = 0;   // 關機時間軸的原點(收到 ack)與 WaitForExit 返回的時間(Stopwatch ticks;0 = 尚未發生)
        string Timeline() => ackAt == 0 ? "" : DescribeTimeline(lines, ackAt, "收到 shutdown ack", exitedAt);
        try
        {
            // 等 WebSocket 埠開啟
            var sw = Stopwatch.StartNew();
            var open = false;
            while (!open && sw.Elapsed < TimeSpan.FromSeconds(60) && !p.HasExited)
            {
                try { using var tc = new TcpClient(); await tc.ConnectAsync(IPAddress.Loopback, port); open = tc.Connected; }
                catch (SocketException) { await Task.Delay(200); }
            }
            if (!open)
                Assert.Fail($"主控程序未開啟埠 {port}\n{KillAndCollectOutput(p, stdout, stderr)}");

            using var ws = new ClientWebSocket();
            await ws.ConnectAsync(new Uri($"ws://127.0.0.1:{port}/"), CancellationToken.None);
            var sessionInfo = SimCommand.SessionInfo(new
            {
                participants = new object[] { new { name = "王大副", role = "oow", rank = "大副" }, new { name = "李舵工", role = "helmsman" } },
                restHoursConfirmation = new { confirmedBy = "船長", confirmedAtUtc = "2026-10-08T01:30:00Z", compliant = true },
                course = new { id = "BRM-2026-03" },
            });
            await SendAsync(ws, sessionInfo.ToJson());
            var ack1 = await ReceiveAckAsync(ws, TimeSpan.FromSeconds(15));
            Assert.Equal("sessionInfo", ack1.GetProperty("command").GetString());
            Assert.True(ack1.GetProperty("ok").GetBoolean(), ack1.ToString());
            Assert.Contains("session 行", ack1.GetProperty("detail").GetString());

            await Task.Delay(500); // 再錄一點狀態
            await SendAsync(ws, SimCommand.Shutdown("test").ToJson());
            var ack2 = await ReceiveAckAsync(ws, TimeSpan.FromSeconds(15));
            var acked = Stopwatch.StartNew();
            ackAt = Stopwatch.GetTimestamp();
            Assert.Equal("shutdown", ack2.GetProperty("command").GetString());
            Assert.True(ack2.GetProperty("ok").GetBoolean(), ack2.ToString());
            if (!p.WaitForExit(5000))
            {
                elapsedText = $"shutdown ack → 5 s 內未結束(已強制結束,{acked.Elapsed.TotalMilliseconds:F0} ms)";
                Assert.Fail($"shutdown ack 後主控程序 5 s 內未結束(已強制結束以取得輸出)\n{KillAndCollectOutput(p, stdout, stderr)}\n{Timeline()}");
            }
            var elapsed = acked.Elapsed;
            exitedAt = Stopwatch.GetTimestamp();
            elapsedText = $"shutdown ack → 程序結束耗時 {elapsed.TotalMilliseconds:F0} ms(上限 {ShutdownAckLimit.TotalMilliseconds:F0} ms)";
            Console.WriteLine(elapsedText);
            var output = stdout.Result; // 子程序已結束,讀取不會阻塞
            Assert.True(elapsed <= ShutdownAckLimit,
                $"ack 後應 ≤ {ShutdownAckLimit.TotalSeconds:0.###} s 內結束(實際 {elapsed.TotalMilliseconds:F0} ms)\n{DescribeOutput(output, stderr.Result)}\n{Timeline()}");
            Assert.True(p.ExitCode == 0, $"結束碼 {p.ExitCode}\n{DescribeOutput(output, stderr.Result)}\n{Timeline()}");
            Assert.Contains("收到 shutdown 指令", output);
            Assert.Contains("結束(原因:shutdown)", output);

            var rec = RecordReader.Read(recordPath);
            Assert.True(rec.IntegrityOk);
            Assert.NotNull(rec.Footer?.ClosedUtc);
            Assert.Equal("session", rec.SessionInfoSource);
            Assert.Equal("王大副", rec.SessionInfo!.Participants[0].Name);
            Assert.Contains(rec.Events, e => e.Event.Kind == SimEventKinds.ExerciseEnded);
            Assert.True(rec.Summary?.Summary.Final, "shutdown 應先結束練習並定稿 summary");
            Assert.Contains(rec.Inputs, i => i.Command.Type == SimCommandType.EndExercise);
            Assert.DoesNotContain(rec.Inputs, i => i.Command.Type is SimCommandType.SessionInfo or SimCommandType.Shutdown);
            var replay = Replayer.Replay(recordPath, TestData.Ship, Placeholder);
            Assert.True(replay.HashMatches, $"{replay.ExpectedHash} vs {replay.ActualHash}");
            Assert.True(replay.EventSequenceMatches, replay.FirstEventMismatch);
            File.Delete(recordPath);
        }
        finally
        {
            Kill(p);
            WriteDiagnostics(p, stdout, stderr, elapsedText, Timeline);
        }
    }

    /// <summary>shutdown ack → 程序結束的上限(2026-12-05 起訊息與斷言用同一個值)。</summary>
    private static readonly TimeSpan ShutdownAckLimit = TimeSpan.FromSeconds(1.5);

    /// <summary>關機時間軸會列出的行(含這些字的 stdout 行)。</summary>
    private static readonly string[] TimelineMarks =
        { "收到 shutdown 指令", "收到停止請求", "已關閉(", "關閉逾時", "不再等待", "關機診斷", "紀錄已關閉", "關機各階段耗時", "評估摘要", "結束(原因" };

    /// <summary>
    /// 關機時間軸(審查 F4):<see cref="TimelineMarks"/> 的各行到達測試程序的時間,相對 <paramref name="origin"/>(收到 ack / 寫停止檔;負值 = 在那之前),
    /// 最後是 WaitForExit 返回的時間。只讀時間戳,不拋例外。
    /// </summary>
    private static string DescribeTimeline(TimedLines lines, long origin, string originName, long exitedAt)
    {
        try
        {
            static long Ms(long from, long to) => (long)Stopwatch.GetElapsedTime(from, to).TotalMilliseconds;
            var sb = new StringBuilder($"--- 關機時間軸(相對{originName};各行到達測試程序的時間)---\n");
            foreach (var (at, line) in lines.Snapshot())
            {
                if (!TimelineMarks.Any(line.Contains)) continue;
                var text = line.Trim();
                sb.Append($"  {Ms(origin, at),6} ms  {(text.Length > 100 ? text[..100] + "…" : text)}\n");
            }
            sb.Append(exitedAt != 0 ? $"  {Ms(origin, exitedAt),6} ms  (WaitForExit 返回)" : "  (未等到程序自行結束)");
            return sb.ToString();
        }
        catch (Exception ex) { return $"(關機時間軸失敗:{ex.Message})"; }
    }

    /// <summary>失敗訊息用:stdout 最後 40 行與 stderr(有內容時)。</summary>
    private static string DescribeOutput(string stdout, string stderr)
    {
        var lines = stdout.Split('\n').Select(l => l.TrimEnd('\r')).ToList();
        if (lines.Count > 0 && lines[^1].Length == 0) lines.RemoveAt(lines.Count - 1);
        const int tail = 40;
        var shown = lines.Skip(Math.Max(0, lines.Count - tail));
        var sb = new StringBuilder();
        sb.Append($"--- 主控程序 stdout(最後 {Math.Min(tail, lines.Count)} / {lines.Count} 行)---\n");
        sb.Append(string.Join("\n", shown));
        if (!string.IsNullOrWhiteSpace(stderr)) sb.Append($"\n--- 主控程序 stderr ---\n{stderr.TrimEnd()}");
        return sb.ToString();
    }

    /// <summary>子程序未在時限內結束時:先強制結束(之後讀管線才不會阻塞),再在有上限的等待內取得輸出。不拋例外、不會卡住。</summary>
    private static string KillAndCollectOutput(Process p, Task<string> stdout, Task<string> stderr)
    {
        Kill(p);
        try { p.WaitForExit(5000); } catch (Exception) { }
        return DescribeOutput(ReadBounded(stdout, "stdout"), ReadBounded(stderr, "stderr"));
    }

    /// <summary>讀子程序輸出(最多等 5 s;子程序須已結束或已強制結束)。不拋例外。</summary>
    private static string ReadBounded(Task<string> t, string name)
    {
        try { return t.Wait(TimeSpan.FromSeconds(5)) ? t.Result : $"({name} 讀取逾時)"; }
        catch (Exception ex) { return $"({name} 讀取失敗:{ex.GetBaseException().Message})"; }
    }

    /// <summary>
    /// D5 診斷紀錄(每個案例結束時,不論成敗;在 finally 裡 Kill 之後呼叫):耗時與主控程序 stdout 從「收到 shutdown 指令 / 收到停止請求」起到結尾的行
    /// (找不到這兩個標記時取最後 40 行),stderr 有內容時一併附上。不拋例外、不會卡住。
    /// </summary>
    private static void WriteDiagnostics(Process p, Task<string> stdout, Task<string> stderr, string? elapsedText, Func<string> timeline, [CallerMemberName] string caseName = "")
    {
        try
        {
            try { p.WaitForExit(5000); } catch (Exception) { }
            var lines = ReadBounded(stdout, "stdout").Split('\n').Select(l => l.TrimEnd('\r')).ToList();
            var start = lines.FindIndex(l => l.Contains("收到 shutdown 指令") || l.Contains("收到停止請求"));
            var shown = start >= 0 ? lines.Skip(start) : lines.Skip(Math.Max(0, lines.Count - 40));
            var err = ReadBounded(stderr, "stderr");
            var body = $"{elapsedText ?? "耗時:未量到(在量測前就失敗)"}\n"
                + $"--- 主控程序 stdout(自{(start >= 0 ? "「收到 shutdown 指令 / 收到停止請求」" : "最後 40 行")}起)---\n{string.Join("\n", shown).TrimEnd()}"
                + (string.IsNullOrWhiteSpace(err) ? "" : $"\n--- 主控程序 stderr ---\n{err.TrimEnd()}")
                + $"\n{timeline()}";   // stdout 已讀到檔尾(上面的 ReadBounded),時間軸是完整的
            ShutdownDiagnosticsLog.Append(nameof(HostGracefulStopTests), caseName, body);
        }
        catch (Exception) { /* 診斷不可讓測試失敗 */ }
    }

    private static Task SendAsync(ClientWebSocket ws, string json)
        => ws.SendAsync(Encoding.UTF8.GetBytes(json), WebSocketMessageType.Text, true, CancellationToken.None);

    /// <summary>讀框直到 {"type":"ack"}(狀態幀與事件框略過)。</summary>
    private static async Task<JsonElement> ReceiveAckAsync(ClientWebSocket ws, TimeSpan timeout)
    {
        using var cts = new CancellationTokenSource(timeout);
        var buffer = new byte[256 * 1024];
        while (true)
        {
            var ms = new MemoryStream();
            WebSocketReceiveResult r;
            do
            {
                r = await ws.ReceiveAsync(buffer, cts.Token);
                ms.Write(buffer, 0, r.Count);
            } while (!r.EndOfMessage);
            if (r.MessageType != WebSocketMessageType.Text) continue;
            using var doc = JsonDocument.Parse(ms.ToArray());
            if (doc.RootElement.TryGetProperty("type", out var t) && t.GetString() == "ack") return doc.RootElement.Clone();
        }
    }
}
