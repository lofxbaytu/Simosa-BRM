using System.Collections.Concurrent;
using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Text;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using SimosaBRM.SimCore.Host;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 關機時仍有 WebSocket 客戶端連著(瀏覽器分頁、教官筆電、視景都可能如此):伺服端的 DisposeAsync 必須在短時間內返回,
/// 主控程序才來得及寫紀錄 footer(stop-all 等 10 秒後會強制結束核心)。
/// 2026-11-22 Windows CI 實測:Windows(http.sys)的 HttpListener.Stop() 在仍有連線時不返回 — Edge 分頁連著時核心 10 秒內關不掉,
/// 紀錄沒有 footer。Linux 的受控實作沒有這個行為,所以這些測試要在 Windows CI 的 dotnet test 才有鑑別力。
/// <para>
/// <b>診斷(2026-12-05 加入)</b>:該日 Windows CI 的 <see cref="VhfServerDisposesPromptlyWithConnectedIdleClients"/> 失敗(5 s 內未返回),
/// 但 VhfRelayServer.DisposeAsync 的每個等待都有 1.5 s 上限、照設計最壞約 3 s。之後的 Windows 取樣:Abort()/Cancel() 本身 0–1 ms(http.sys 沒有卡住),
/// 慢的是工作「排進集區到開始執行」(735 ms)與計時器回呼(晚 2252 ms)—— 伺服端就在測試程序裡,同時在跑的其他測試類別(吃滿 CPU 的同步測試各佔一條
/// 集區執行緒;集區預設下限 = 核心數,用完之後約每 0.5 s 才多一條 —— 程序剛啟動時最嚴重,但不限於剛啟動)把集區佔住;
/// Linux 重現最壞排程時 VHF 的 DisposeAsync 由平常 1–2 ms 變成 0.6–1.1 s。推定的根因在測試程序,不是產品(Windows 上沒有重現到失敗)。
/// 之後 d713dbe 又有第三個測試逾時(<see cref="AcceptLoopResilienceTests"/>)。兩道防線(都不保證不再發生):測試組件提高集區下限(<see cref="TestThreadPoolFloor"/>;
/// Linux 最壞排程下 VHF DisposeAsync 最長 18 ms —— 下限 16 時測得;現在的下限是 32)與本類別所在的不平行 <see cref="WallClockBoundCollection"/>。判定(5 s)不變,診斷保留,怎麼讀:
/// (1)「Task.Run 排入 → 開始」很久 = 集區已飢餓(這個 Task.Run 從測試的集區執行緒丟出,多半進該執行緒的區域佇列,所以數字小**不能**排除飢餓);
/// (2) 伺服端 Log 的「關機診斷(…)」行(HttpListenerStarter)指出哪個背景工作(取消權杖、某個客戶端的 Abort()、監聽的 Abort()/Close())慢或沒返回、
/// 哪個等待(接受迴圈 / 看門狗 / 閒置檢查)等了多久,以及逾時的計時器回呼「比上限晚 N ms」(幾百 ms 以上 = 計時器回呼在集區排隊,即「有上限的等待等得比上限久」);
/// (3)「集區探針」(失敗當下與通過時各一次)同時量三種排隊:**計時器晚了多久**是主要指標,幾百 ms 以上就是集區飢餓(或 CPU 不夠);
/// 「全域佇列」與「本執行緒區域佇列」數字大才是證據,數字小**不能**排除飢餓(審查 F1 與修正後的 Linux 模擬:區域佇列 0–4 ms、全域佇列 1–42 ms 的同時,
/// 計時器晚了 467–898 ms,另一次全域佇列等了約 4 s);
/// (4)「再多等 15 s」看 DisposeAsync 最後有沒有返回、總共多久(有返回 = 只是慢,沒返回 = 真的卡住);
/// (5) 執行緒集區狀態(呼叫前與失敗當下):PendingWorkItemCount 持續偏高也是飢餓的徵兆;(6) 伺服端 Log 每行的 [+N ms] 可對出各步之間的空檔。
/// 每個案例(不論成敗)也把同樣的數字附加到 build/test-records/shutdown-diagnostics-ServerShutdownTests.log(<see cref="ShutdownDiagnosticsLog"/>),
/// CI 在 dotnet test 之後印出這個檔,通過的案例也看得到離上限多近。
/// </para>
/// </summary>
// 量牆上時間上限(DisposeAsync < 5 s):不與其他測試類別平行(WallClockBoundCollection;2026-12-05 Windows CI)
[Collection(WallClockBoundCollection.Name)]
public class ServerShutdownTests
{
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(5);

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return port;
    }

    private static async Task<List<ClientWebSocket>> ConnectIdleClientsAsync(string url, int count)
    {
        var clients = new List<ClientWebSocket>();
        for (var i = 0; i < count; i++)
        {
            var c = new ClientWebSocket();
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            await c.ConnectAsync(new Uri(url), cts.Token);
            clients.Add(c);   // 連上後什麼都不做:不讀、不關(模擬被節流的背景分頁)
        }
        return clients;
    }

    /// <summary>伺服端 Log 事件收到的訊息(含 HttpListenerStarter 的「關機診斷」行),每則帶收到時距建立的毫秒數。</summary>
    private sealed class ServerLog
    {
        private readonly Stopwatch _clock = Stopwatch.StartNew();
        private readonly ConcurrentQueue<string> _lines = new();
        public void Add(string message) => _lines.Enqueue($"[+{_clock.ElapsedMilliseconds} ms] {message}");
        public string Describe() => _lines.IsEmpty ? "(沒有訊息)" : string.Join("\n", _lines.Select(l => "  " + l));
    }

    private static long Ms(long from, long to) => (long)Stopwatch.GetElapsedTime(from, to).TotalMilliseconds;

    private static async Task AssertDisposesPromptlyAsync(IAsyncDisposable server, string name, ServerLog log, [CallerMemberName] string caseName = "")
    {
        var diag = new StringBuilder();
        var poolBefore = ShutdownDiagnosticsLog.PoolState();
        var sw = Stopwatch.StartNew();
        var passed = false;
        try
        {
            // 經 Task.Run 呼叫:DisposeAsync 的同步段若阻塞(Windows 上 Cancel()/Abort() 曾卡住),本測試要「失敗」而不是「卡住不返回」
            // stamps[0] = 排入集區、[1] = 委派開始執行、[2] = DisposeAsync 返回(Stopwatch ticks;0 = 尚未發生)
            var stamps = new long[3];
            stamps[0] = Stopwatch.GetTimestamp();
            var dispose = Task.Run(async () =>
            {
                Volatile.Write(ref stamps[1], Stopwatch.GetTimestamp());
                try { await server.DisposeAsync(); }
                finally { Volatile.Write(ref stamps[2], Stopwatch.GetTimestamp()); }
            });
            var first = await Task.WhenAny(dispose, Task.Delay(Limit));
            var started = Volatile.Read(ref stamps[1]);
            var queueText = started == 0 ? $"排入後 {Ms(stamps[0], Stopwatch.GetTimestamp())} ms 仍未開始" : $"{Ms(stamps[0], started)} ms";
            diag.Append($"Task.Run 排入 → 開始執行(從測試的集區執行緒丟出,多半走區域佇列):{queueText}\n");
            diag.Append($"執行緒集區(呼叫前):{poolBefore}\n");
            // 失敗當下的執行緒集區狀態與集區探針(全域佇列、計時器、區域佇列各丟一個空工作,量多久才被執行;合計最多等 5 s,不讓測試卡住)
            async Task AppendFailureProbeAsync()
            {
                diag.Append($"執行緒集區(失敗當下,{sw.ElapsedMilliseconds} ms):{ShutdownDiagnosticsLog.PoolState()}\n");
                diag.Append($"{await ShutdownDiagnosticsLog.ProbePoolAsync()}\n");
            }
            if (!ReferenceEquals(first, dispose))
            {
                await AppendFailureProbeAsync();
                // 再多等最多 15 s:DisposeAsync 最後有沒有返回、總共多久(有返回 = 只是慢;沒返回 = 真的卡住)
                try
                {
                    await dispose.WaitAsync(TimeSpan.FromSeconds(15));
                    diag.Append($"再多等:DisposeAsync 最後返回了,自呼叫起共 {Ms(stamps[0], Volatile.Read(ref stamps[2]))} ms\n");
                }
                catch (TimeoutException) { diag.Append($"再多等:再等 15 s 仍未返回(自呼叫起已 {sw.ElapsedMilliseconds} ms)\n"); }
                catch (Exception ex) { diag.Append($"再多等:DisposeAsync 丟出 {ex.GetType().Name}:{ex.Message}\n"); }
                diag.Append($"伺服端 Log:\n{log.Describe()}\n");
                Assert.Fail($"{name}:仍有客戶端連線時 DisposeAsync 未在 {Limit.TotalSeconds:0} s 內返回(核心會被 stop-all 強制結束,紀錄沒有 footer)\n{diag}");
            }
            await dispose;
            var elapsed = sw.Elapsed;
            // 「DisposeAsync 返回」是委派內記下的時間;「測試醒來」比它晚很多 = 計時器或 await 的接續在集區裡排隊(集區飢餓的徵兆)
            diag.Append($"DisposeAsync 返回:自呼叫起 {Ms(stamps[0], Volatile.Read(ref stamps[2]))} ms;測試醒來:{elapsed.TotalMilliseconds:F0} ms(上限 {Limit.TotalMilliseconds:0} ms)\n");
            if (elapsed >= Limit) await AppendFailureProbeAsync();
            else
            {
                // 通過時也量一次(判定已在上面的 elapsed 決定,這裡只多花約 0.1 s):接近上限的通過案例也看得出當時集區有沒有在排隊
                diag.Append($"執行緒集區(返回後):{ShutdownDiagnosticsLog.PoolState()}\n");
                diag.Append($"{await ShutdownDiagnosticsLog.ProbePoolAsync()}(返回後)\n");
            }
            diag.Append($"伺服端 Log:\n{log.Describe()}\n");
            Assert.True(elapsed < Limit, $"{name}:DisposeAsync 耗時 {elapsed.TotalSeconds:0.0} s\n{diag}");
            passed = true;
        }
        finally
        {
            ShutdownDiagnosticsLog.Append(nameof(ServerShutdownTests), caseName, $"{name}:{(passed ? "通過" : "失敗")},自呼叫起 {sw.ElapsedMilliseconds} ms\n{diag}");
        }
    }

    [Fact]
    public async Task StateServerDisposesPromptlyWithConnectedIdleClients()
    {
        var server = new WebSocketStateServer(TestData.Engine(), FreePort());
        var log = new ServerLog();
        server.Log += log.Add;
        server.Start();
        var clients = await ConnectIdleClientsAsync($"ws://127.0.0.1:{server.Port}/", 3);
        for (var i = 0; i < 300 && server.ClientCount < 3; i++) await Task.Delay(10);
        Assert.Equal(3, server.ClientCount);
        try { await AssertDisposesPromptlyAsync(server, "狀態 WebSocket", log); }
        finally { foreach (var c in clients) c.Dispose(); }
        // 可重複呼叫
        await server.DisposeAsync();
    }

    /// <summary>
    /// 最壞情況:引擎仍在步進(伺服端不斷送狀態幀)、客戶端完全不讀(送出卡在 TCP 背壓上)時關閉。
    /// Windows 的 HttpListener WebSocket 在這種情況下 Abort()/取消回呼可能同步阻塞;DisposeAsync 仍須在時限內返回(關機流程之後還要寫紀錄 footer)。
    /// </summary>
    [Fact]
    public async Task StateServerDisposesPromptlyWhileSendingToClientsThatNeverRead()
    {
        var engine = TestData.Engine();
        var server = new WebSocketStateServer(engine, FreePort());
        var log = new ServerLog();
        server.Log += log.Add;
        server.Start();
        var clients = await ConnectIdleClientsAsync($"ws://127.0.0.1:{server.Port}/", 3);
        for (var i = 0; i < 300 && server.ClientCount < 3; i++) await Task.Delay(10);
        Assert.Equal(3, server.ClientCount);
        using var stop = new CancellationTokenSource();
        // 盡快步進約 1.5 s:每個客戶端的送出迴圈持續送幀直到 TCP 緩衝區塞滿(客戶端不讀)
        var stepping = Task.Run(() => { while (!stop.IsCancellationRequested) engine.Step(); });
        try
        {
            await Task.Delay(1500);
            await AssertDisposesPromptlyAsync(server, "狀態 WebSocket(送出中、客戶端不讀)", log);
        }
        finally
        {
            stop.Cancel();
            await stepping.WaitAsync(TimeSpan.FromSeconds(10));
            foreach (var c in clients) c.Dispose();
        }
    }

    [Fact]
    public async Task VhfServerDisposesPromptlyWithConnectedIdleClients()
    {
        var server = new VhfRelayServer(FreePort());
        var log = new ServerLog();
        server.Log += log.Add;
        server.Start();
        var clients = await ConnectIdleClientsAsync($"ws://127.0.0.1:{server.Port}/", 2);
        await Task.Delay(200);
        try { await AssertDisposesPromptlyAsync(server, "VHF 頻道", log); }
        finally { foreach (var c in clients) c.Dispose(); }
        await server.DisposeAsync();
    }

    [Fact]
    public async Task MediaServerDisposesPromptlyWithAnOpenConnection()
    {
        var root = Path.Combine(TestData.TestRecordsDirectory, $"shutdown-media-{Guid.NewGuid():N}");
        Directory.CreateDirectory(root);
        var server = new MediaUploadServer(Path.Combine(root, "media"), FreePort()) { ProjectRoot = root, MinFreeBytes = 0 };
        var log = new ServerLog();
        server.Log += log.Add;
        Assert.True(server.TryStart(out var error), error);
        // 一條已連線但不送出請求的 TCP 連線(keep-alive 連線、送到一半的上傳)
        using var tcp = new TcpClient();
        await tcp.ConnectAsync(IPAddress.Loopback, server.Port);
        await Task.Delay(100);
        await AssertDisposesPromptlyAsync(server, "錄影上傳端", log);
        await server.DisposeAsync();
    }
}
