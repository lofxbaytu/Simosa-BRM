using System.Collections;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Reflection;
using System.Text;
using SimosaBRM.SimCore.Host;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 第三十輪 2 小時搜尋 host-accept-loop-death(major):修正前狀態 WebSocket 與 VHF 的接受迴圈在迴圈本體裡 await 健康檢查的回應,
/// 客戶端送出 <c>GET /</c> 後立刻 RST(SO_LINGER 0)時寫出丟例外,接受迴圈結束、沒有 log,之後所有站都連不上
/// (Linux 實測:新程序第 1 次 RST 就死 6/6;死掉後每次重連在受控 HttpListener 內部留下 1 條永遠沒人取走的連線)。
/// 這裡以確定性的外部行為驗證:連續 30 次 GET + RST 之後,WebSocket 仍能連線、健康檢查仍回 200。
/// 錄影上傳端本來就在背景處理每個請求,但寫出失敗時沒有 Abort,連線留在連線表(Linux 以反射數 listener 的連線表)。
/// <para>
/// 不平行(<see cref="WallClockBoundCollection"/>):2026-12-05 d713dbe 的 Windows CI,<see cref="MediaServer_GetThenReset_KeepsAccepting_AndReleasesEveryConnection"/>
/// 在測試程序啟動後約 2.85 s 開始、真的那一個 GET 等滿 HttpClient 的 10 s 逾時(平常 39–88 ms;整個案例 12 s,含前面 30 次 GET + RST)。
/// 堆疊停在 HttpConnectionPool 等新的連線建立(SendWithVersionDetectionAndRetryAsync → WaitWithCancellationAsync),不是等伺服端回應;
/// HttpClient.Timeout 在 30 次 RST 之後才開始計時,所以不是 30 次接續累加超過上限(Linux 實測伺服端處理完 30 個 RST 只要 62–256 ms)。
/// 同一份程式重跑即通過。推定(Windows 上沒有重現):同程序的執行緒集區被吃 CPU 的同步測試本體佔滿,建立連線需要的接續排不到集區執行緒。
/// 兩道防線(都不保證不再發生):測試組件提高集區下限(<see cref="TestThreadPoolFloor"/>)與這個不平行的 collection。上限與條件沒有改。
/// </para>
/// <para>
/// 逾時的診斷(只加訊息,不改判定):<see cref="GetTextAsync"/> 與 <see cref="AssertWebSocketConnectsAsync"/> 失敗時,訊息帶上已等多久(與上限的差)、
/// 開始與失敗當下的執行緒集區狀態(ThreadCount、PendingWorkItemCount、可用 / 下限)、集區探針(<see cref="ShutdownDiagnosticsLog.ProbePoolAsync"/>)與它花了多久、
/// 伺服端的進度(Log 收到的訊息、Linux 上錄影上傳端 listener 的連線表),並保留原本的例外(內層堆疊看得出卡在連線建立還是等回應)。怎麼讀:
/// <list type="bullet">
/// <item>任一份快照的 PendingWorkItemCount 偏高(幾十以上)、計時器晚幾百 ms 以上、探針「5 s 內未執行」= 集區飢餓。</item>
/// <item>「已等」比上限多出很多(例如多出 1 s 以上)= 逾時的計時器回呼或之後的接續本身排不到執行緒,也是集區飢餓 ——
///   即使「失敗當下」的快照與探針看來正常(集區在等待期間約每 0.5 s 多開一條,等到診斷執行時可能已經補足;Linux 上以 48 個阻塞的集區工作人為製造飢餓實測過:上限 2 s、已等 17.3–17.9 s,失敗當下 PendingWorkItemCount 2、計時器只晚 0–3 ms,只有「開始時」的 PendingWorkItemCount 29–41 看得出來)。</item>
/// <item>「已等」約等於上限、兩份快照與探針都正常:光看這則訊息無法判定(CI 那一次就是這樣:整個案例 12 s、等滿 10 s)——
///   看「開始時」的快照、伺服端 Log 有沒有「接受連線失敗」「處理請求失敗」或接受迴圈結束的訊息(有 = 接受迴圈本身的問題,這個測試原本要抓的)、Linux 的連線表是否停在某個數,
///   以及同一時間 CI 輸出裡其他測試的情形。</item>
/// </list>
/// 診斷本身也要排到集區執行緒:探針的等待上限 5 s 不是硬上限,飢餓時整段診斷可能更久(Linux 實測探針最多花了 6.0 s;訊息裡印出實際花的時間);但不會無限期卡住。
/// </para>
/// </summary>
// 量牆上時間上限(CI 失敗(d713dbe:錄影上傳端 GET 超過 HttpClient 的 10 s);上限 10 s,一個案例 30 次 GET + RST 再一次 GET):不與其他測試類別平行(WallClockBoundCollection;2026-12-05 Windows CI 第三步)
[Collection(WallClockBoundCollection.Name)]
public class AcceptLoopResilienceTests
{
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(10);
    private const int Resets = 30;

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return port;
    }

    private static async Task AssertWebSocketConnectsAsync(int port, string what, Func<string>? progress = null)
    {
        using var cts = new CancellationTokenSource(Limit);
        using var ws = new ClientWebSocket();
        ws.Options.Proxy = null;
        var pool = ShutdownDiagnosticsLog.PoolState();
        var started = Stopwatch.GetTimestamp();
        try { await ws.ConnectAsync(new Uri($"ws://127.0.0.1:{port}/"), cts.Token); }
        catch (Exception ex)
        {
            // 保留原例外(內層堆疊看得出 ClientWebSocket 卡在連線建立還是握手)
            throw new Xunit.Sdk.XunitException($"{what}:GET + RST 之後 WebSocket 在 {Limit.TotalSeconds:0} s 上限內連不上({ex.GetType().Name}:{ex.Message});接受迴圈已結束,或集區飢餓使連線在上限內沒有完成"
                + await TimeoutDetailAsync(started, pool, progress), ex);
        }
        Assert.Equal(WebSocketState.Open, ws.State);
        await ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", cts.Token);
    }

    private static async Task<string> GetTextAsync(int port, string path = "", Func<string>? progress = null)
    {
        using var http = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = Limit };
        var pool = ShutdownDiagnosticsLog.PoolState();
        var started = Stopwatch.GetTimestamp();
        try { return await http.GetStringAsync($"http://127.0.0.1:{port}/{path}"); }
        catch (TaskCanceledException ex)
        {
            // HttpClient.Timeout 到期只丟 TaskCanceledException(看不出是連線沒建立、還是伺服端沒回);補上時間與集區狀態再丟
            throw new Xunit.Sdk.XunitException($"GET /{path} 在 HttpClient 的 {Limit.TotalSeconds:0} s 上限內沒有完成({ex.Message})"
                + await TimeoutDetailAsync(started, pool, progress), ex);
        }
    }

    /// <summary>
    /// 逾時訊息的診斷段:已等多久(與上限的差)、開始與失敗當下的集區狀態、集區探針與它花了多久、伺服端進度。不拋例外(探針與進度讀取的錯誤都轉成文字)。
    /// 探針的等待上限是 5 s,但等待的計時器與之後的接續也要排到集區執行緒,飢餓時會更久(不會無限期卡住)。
    /// </summary>
    private static async Task<string> TimeoutDetailAsync(long started, string poolAtStart, Func<string>? progress)
    {
        var waited = Stopwatch.GetElapsedTime(started);
        var poolNow = ShutdownDiagnosticsLog.PoolState();
        var probeStarted = Stopwatch.GetTimestamp();
        var probe = await ShutdownDiagnosticsLog.ProbePoolAsync();
        var probeTook = Stopwatch.GetElapsedTime(probeStarted);
        string server;
        try { server = progress?.Invoke() ?? "(無)"; }
        catch (Exception e) { server = $"(讀取失敗:{e.GetType().Name})"; }
        string uptime;
        try { using var self = Process.GetCurrentProcess(); uptime = $"{(DateTime.Now - self.StartTime).TotalSeconds:F1} s"; }
        catch (Exception e) { uptime = $"(不可得:{e.GetType().Name})"; }
        return $"\n已等 {waited.TotalMilliseconds:F0} ms(上限 {Limit.TotalMilliseconds:F0} ms,多出 {(waited - Limit).TotalMilliseconds:F0} ms;測試程序已執行 {uptime})"
            + $"\n開始時集區:{poolAtStart}\n失敗當下集區:{poolNow}\n{probe}(探針花了 {probeTook.TotalMilliseconds:F0} ms)\n伺服端進度:{server}";
    }

    /// <summary>伺服端 Log 收到的訊息(最多列最後 20 行)與錄影上傳端的連線表(Linux)。</summary>
    private static Func<string> Progress(ConcurrentQueue<string> log, MediaUploadServer? media = null) => () =>
    {
        var lines = log.ToArray();
        var connections = media is null ? "" : $"listener 連線表 {(ListenerConnections.Count(media) is { } n ? n.ToString() : "(不可得:Windows 的 http.sys 實作沒有連線表)")} 條;";
        return $"{connections}Log {lines.Length} 行" + (lines.Length == 0 ? "" : ":\n  " + string.Join("\n  ", lines.TakeLast(20)));
    };

    [Fact]
    public async Task StateServer_GetThenReset_DoesNotStopTheAcceptLoop()
    {
        await using var server = new WebSocketStateServer(TestData.Engine(), FreePort());
        var log = new ConcurrentQueue<string>();
        server.Log += log.Enqueue;
        server.Start();
        for (var i = 0; i < Resets; i++) await RawHttp.SendThenResetAsync(server.Port, RawHttp.Get(server.Port));
        await AssertWebSocketConnectsAsync(server.Port, "狀態 WebSocket", Progress(log));
        Assert.Contains("SimCore WebSocket endpoint", await GetTextAsync(server.Port, progress: Progress(log)));
    }

    [Fact]
    public async Task VhfServer_GetThenReset_DoesNotStopTheAcceptLoop()
    {
        await using var server = new VhfRelayServer(FreePort());
        var log = new ConcurrentQueue<string>();
        server.Log += log.Enqueue;
        server.Start();
        for (var i = 0; i < Resets; i++) await RawHttp.SendThenResetAsync(server.Port, RawHttp.Get(server.Port));
        await AssertWebSocketConnectsAsync(server.Port, "VHF", Progress(log));
        Assert.Contains("VHF relay endpoint", await GetTextAsync(server.Port, progress: Progress(log)));
    }

    [Fact]
    public async Task MediaServer_GetThenReset_KeepsAccepting_AndReleasesEveryConnection()
    {
        var dir = Path.Combine(TestData.Root, "build", "test-tmp", "media-accept", Guid.NewGuid().ToString("N")[..12]);
        try
        {
            await using var server = new MediaUploadServer(dir, FreePort()) { MinFreeBytes = 0 };
            var log = new ConcurrentQueue<string>();
            server.Log += log.Enqueue;
            server.Start();
            var baseline = ListenerConnections.Count(server);
            for (var i = 0; i < Resets; i++) await RawHttp.SendThenResetAsync(server.Port, RawHttp.Get(server.Port));
            Assert.Contains("media upload endpoint", await GetTextAsync(server.Port, progress: Progress(log, server)));
            // Linux:寫出失敗的回應一律 Abort,連線表回到基準(修正前每次寫出失敗留 1 條,probeB 100 次 +7)
            if (baseline is { } b) await ListenerConnections.WaitUntilAtMostAsync(server, b, "GET + RST 後的連線");
        }
        finally { try { Directory.Delete(dir, recursive: true); } catch (IOException) { } }
    }
}

/// <summary>原始 TCP:送出請求後以 RST(SO_LINGER 0)關閉,或送出後保持不送也不關(模擬對端消失)。</summary>
internal static class RawHttp
{
    public static byte[] Get(int port, string path = "/") => Encoding.ASCII.GetBytes($"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n");

    /// <summary>POST 標頭(宣告 <paramref name="contentLength"/>)加 <paramref name="bodyBytes"/> 位元組的 body(不足宣告長度)</summary>
    public static byte[] PartialPost(int port, string path, long contentLength, int bodyBytes, int seq = 0)
    {
        var head = Encoding.ASCII.GetBytes($"POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Seq: {seq}\r\nContent-Type: application/octet-stream\r\nContent-Length: {contentLength}\r\n\r\n");
        var all = new byte[head.Length + bodyBytes];
        head.CopyTo(all, 0);
        return all;
    }

    public static async Task SendThenResetAsync(int port, byte[] request, int delayMs = 0)
    {
        using var s = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        s.LingerState = new LingerOption(true, 0);   // Close 時送 RST 而不是 FIN
        await s.ConnectAsync(IPAddress.Loopback, port);
        await s.SendAsync(request, SocketFlags.None);
        if (delayMs > 0) await Task.Delay(delayMs);
        s.Close();
    }

    /// <summary>送出後不再傳送、不關閉;回傳 socket(呼叫端負責 Dispose)</summary>
    public static async Task<Socket> SendThenHoldAsync(int port, byte[] request)
    {
        var s = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        await s.ConnectAsync(IPAddress.Loopback, port);
        await s.SendAsync(request, SocketFlags.None);
        return s;
    }

    /// <summary>等伺服端關閉這條連線(讀到 EOF 或被重設);逾時回 false</summary>
    public static async Task<bool> ServerClosesAsync(Socket s, TimeSpan limit)
    {
        using var cts = new CancellationTokenSource(limit);
        var buffer = new byte[4096];
        try
        {
            while (true)
            {
                if (await s.ReceiveAsync(buffer, SocketFlags.None, cts.Token) == 0) return true;   // FIN
            }
        }
        catch (SocketException) { return true; }   // RST(伺服端 Abort)
        catch (OperationCanceledException) { return false; }
    }
}

/// <summary>
/// Linux / macOS 受控 HttpListener 內部的連線表(<c>HttpListener._connections</c>,.NET 8;Windows 的 http.sys 實作沒有這個欄位 → null,不檢查)。
/// 修正前寫出失敗而沒有 Close / Abort 的連線一直留在這裡(gcdump 的 HttpConnection 數)。
/// </summary>
internal static class ListenerConnections
{
    public static int? Count(MediaUploadServer server)
    {
        var listener = typeof(MediaUploadServer).GetField("_listener", BindingFlags.NonPublic | BindingFlags.Instance)?.GetValue(server) as HttpListener;
        if (listener is null || OperatingSystem.IsWindows()) return null;
        var table = typeof(HttpListener).GetField("_connections", BindingFlags.NonPublic | BindingFlags.Instance)?.GetValue(listener) as ICollection;
        if (table is null) return null;
        lock (table.SyncRoot) return table.Count;
    }

    public static async Task WaitUntilAtMostAsync(MediaUploadServer server, int max, string what)
    {
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(10);
        while (Count(server) is { } n && n > max)
        {
            if (DateTime.UtcNow > deadline) throw new Xunit.Sdk.XunitException($"{what}:listener 連線表 {n} 條,應回到 ≤ {max}(寫出失敗的回應沒有 Abort)");
            await Task.Delay(20);
        }
    }
}
