using System.Collections.Concurrent;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Threading.Channels;

namespace SimosaBRM.Sensors.Radar.Net;

/// <summary>
/// 收到的控制指令(由處理執行緒取出並交給對應的 <see cref="RadarUnit"/>,維持單執行緒確定性)。
/// <paramref name="Disconnected"/> 為客戶端離線通知(同一佇列,處理執行緒據以清理該客戶端的量程設定)。
/// </summary>
/// <para><paramref name="Replayed"/>:主控程序重播紀錄時經 /radar/replay 重放的學員操作(radar-arpa.md 第 5.2 節):套用到雷達但不轉送核心(避免重播中再寫入 input 行),
/// 量程同時套到該雷達所有連線中的顯示客戶端(讓 PPI 跟著學員當時的量程)。</para>
public readonly record struct RadarCommandRequest(string RadarId, Guid ClientId, string Json, bool Disconnected = false, bool Replayed = false);

/// <summary>
/// 雷達 WebSocket 伺服器(System.Net.HttpListener,無額外套件):路徑 /radar/x 與 /radar/s。
/// 送出:二進位影像幀(每客戶端容量 8、慢速客戶端丟最舊幀;依客戶端量程分送,<see cref="SendFrame"/>)與 JSON 文字框(status/tracks/event/ack,容量 256)。
/// 接收:JSON 控制指令(放入 <see cref="Commands"/> 佇列;離線時放入離線通知)。先嘗試所有介面,失敗時退回 localhost(與 SimCore.Host 相同作法)。
/// </summary>
public sealed class RadarWebSocketServer : IAsyncDisposable
{
    private sealed class Client
    {
        public required WebSocket Socket { get; init; }
        public required string RadarId { get; init; }
        public Channel<byte[]> Frames { get; } = Channel.CreateBounded<byte[]>(new BoundedChannelOptions(8) { FullMode = BoundedChannelFullMode.DropOldest });
        public Channel<byte[]> Json { get; } = Channel.CreateBounded<byte[]>(new BoundedChannelOptions(256) { FullMode = BoundedChannelFullMode.DropOldest });
        /// <summary>送出迴圈的等待者集合(SendLoopAsync 開始時建立;診斷用 <see cref="SendWaitsStarted"/>)</summary>
        public ChannelWaitSet<byte[]>? Waits;
        /// <summary>收尾時送的關閉狀態(訊息過大時為 MessageTooBig)</summary>
        public WebSocketCloseStatus CloseStatus = WebSocketCloseStatus.NormalClosure;
    }

    /// <summary>單一 WebSocket 訊息大小上限(與 SimCore.Host 的 VhfRelayServer.MaxMessageBytes 相同);超過即以 MessageTooBig 關閉(雷達頁的指令小於 200 B)。</summary>
    public const int MaxMessageBytes = 1 << 20;

    /// <summary>已啟動的 listener(TryStart 成功後才有;Start 失敗的 listener 不保留,見 HttpListenerStarter)</summary>
    private HttpListener? _listener;
    private int _disposed;
    private readonly ConcurrentDictionary<Guid, Client> _clients = new();
    private readonly CancellationTokenSource _cts = new();
    private readonly HashSet<string> _radars;
    private readonly bool _allInterfaces;
    private Task? _acceptLoop;

    public int Port { get; }
    /// <summary>實際監聽的前綴(所有介面,或僅 localhost);未啟動/啟動失敗為 null</summary>
    public string? Prefix { get; private set; }
    /// <summary>啟動失敗的原因(埠被占用、無 URL ACL…;<see cref="TryStart"/> 回 false 後可讀);成功或尚未啟動為 null</summary>
    public string? StartError { get; private set; }
    /// <summary>已成功啟動(可接受連線)</summary>
    public bool Started => _listener is not null;
    public ConcurrentQueue<RadarCommandRequest> Commands { get; } = new();
    public event Action<string>? Log;
    /// <summary>客戶端連線(radarId, clientId);主控程式據以送出 status。</summary>
    public event Action<string, Guid>? ClientConnected;

    public RadarWebSocketServer(int port, IEnumerable<string> radarIds, bool allInterfaces = true)
    {
        Port = port;
        _radars = new HashSet<string>(radarIds, StringComparer.OrdinalIgnoreCase);
        _allInterfaces = allInterfaces;
    }

    public int ClientCount(string radarId) => _clients.Values.Count(c => string.Equals(c.RadarId, radarId, StringComparison.OrdinalIgnoreCase));

    /// <summary>目前連線中各客戶端送出迴圈已建立的 WaitToReadAsync 總數(診斷/測試用;閒置的通道不應每圈新建,見 <see cref="ChannelWaitSet{T}"/>)</summary>
    internal long SendWaitsStarted => _clients.Values.Sum(c => c.Waits?.WaitsStarted ?? 0);

    /// <summary>重播接收端路徑(/radar/replay;主控程序 --replay 連線後送 {"type":"radarControlReplay", …})</summary>
    public const string ReplayId = "replay";
    /// <summary>經重播接收端收到並排入佇列的指令數</summary>
    public long ReplayedCommands;

    /// <summary>
    /// 重播訊息 → 指令佇列:{"type":"radarControlReplay","radar":"x","client":"<32 hex>","t":123.4,"request":{"cmd":"range","value":3}}。
    /// client 為紀錄的雷達客戶端識別(Guid "N" 格式;無法解析時以字串雜湊產生固定 Guid),request 為原指令物件(radarControl.args.request 加回 cmd)。
    /// 回傳 false = 格式不符(略過)。
    /// </summary>
    public bool EnqueueReplay(string json)
    {
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != System.Text.Json.JsonValueKind.Object) return false;
            if (!root.TryGetProperty("type", out var type) || type.GetString() != "radarControlReplay") return false;
            if (!root.TryGetProperty("radar", out var radarEl) || radarEl.GetString() is not { } radar || !_radars.Contains(radar.ToLowerInvariant())) return false;
            if (!root.TryGetProperty("request", out var req) || req.ValueKind != System.Text.Json.JsonValueKind.Object) return false;
            if (!req.TryGetProperty("cmd", out _)) return false;
            var clientText = root.TryGetProperty("client", out var c) && c.ValueKind == System.Text.Json.JsonValueKind.String ? c.GetString() ?? "" : "";
            Commands.Enqueue(new RadarCommandRequest(radar.ToLowerInvariant(), ReplayClientId(clientText), req.GetRawText(), Replayed: true));
            Interlocked.Increment(ref ReplayedCommands);
            return true;
        }
        catch (System.Text.Json.JsonException) { return false; }
    }

    /// <summary>紀錄的 client 字串 → Guid(radarControl.args.client 為 Guid "N" 格式;其他字串以 FNV-1a 產生固定 Guid)。</summary>
    public static Guid ReplayClientId(string client)
    {
        if (Guid.TryParseExact(client, "N", out var g)) return g;
        var h1 = 14695981039346656037UL;
        var h2 = 1099511628211UL;
        foreach (var ch in client) { h1 ^= ch; h1 *= 1099511628211UL; h2 ^= ch; h2 *= 14695981039346656037UL; }
        var bytes = new byte[16];
        BitConverter.GetBytes(h1).CopyTo(bytes, 0);
        BitConverter.GetBytes(h2).CopyTo(bytes, 8);
        return new Guid(bytes);
    }

    /// <summary>某台雷達目前連線的客戶端(依連線識別排序,順序確定)。</summary>
    public List<Guid> ClientIds(string radarId)
        => _clients.Where(kv => string.Equals(kv.Value.RadarId, radarId, StringComparison.OrdinalIgnoreCase)).Select(kv => kv.Key).OrderBy(g => g).ToList();

    /// <summary>
    /// 先試所有介面(allInterfaces),Windows 無 URL ACL 時以新的 HttpListener 退回 localhost + 127.0.0.1;
    /// 皆失敗(典型為埠被占用)回 false 並設定 <see cref="StartError"/>,不拋例外;物件可直接 <see cref="DisposeAsync"/>。
    /// </summary>
    public bool TryStart(out string? error)
    {
        if (_listener is not null) throw new InvalidOperationException("RadarWebSocketServer 已啟動");
        if (Volatile.Read(ref _disposed) != 0) throw new ObjectDisposedException(nameof(RadarWebSocketServer));
        var listener = HttpListenerStarter.StartWithFallback(Port, "radar/", _allInterfaces, msg => Log?.Invoke(msg), out var prefix, out error);
        if (listener is null)
        {
            StartError = error;
            return false;
        }
        _listener = listener;
        Prefix = prefix;
        StartError = null;
        _acceptLoop = Task.Run(() => AcceptLoopAsync(listener));
        return true;
    }

    /// <summary>同 <see cref="TryStart"/>,失敗時拋 <see cref="HttpListenerException"/>(訊息含埠與原因;物件仍可安全釋放)。</summary>
    public void Start()
    {
        if (!TryStart(out var error)) throw new HttpListenerException(0, $"埠 {Port} 無法監聽:{error}");
    }

    public void PublishFrame(string radarId, byte[] frame)
    {
        foreach (var c in _clients.Values)
            if (string.Equals(c.RadarId, radarId, StringComparison.OrdinalIgnoreCase)) c.Frames.Writer.TryWrite(frame);
    }

    public void PublishJson(string radarId, byte[] json)
    {
        foreach (var c in _clients.Values)
            if (string.Equals(c.RadarId, radarId, StringComparison.OrdinalIgnoreCase)) c.Json.Writer.TryWrite(json);
    }

    public void SendJson(Guid clientId, byte[] json)
    {
        if (_clients.TryGetValue(clientId, out var c)) c.Json.Writer.TryWrite(json);
    }

    /// <summary>送影像幀給單一客戶端(每客戶端量程不同時由主控程式分送)。</summary>
    public void SendFrame(Guid clientId, byte[] frame)
    {
        if (_clients.TryGetValue(clientId, out var c)) c.Frames.Writer.TryWrite(frame);
    }

    /// <summary>
    /// 接受迴圈:說明頁 / 404 的回應與握手都在背景處理,單一請求的錯誤不會讓迴圈結束(HttpListenerStarter.AcceptLoopAsync;
    /// 修正前寫出失敗雖有 try,之後的 <c>Response.Close()</c> 仍在迴圈本體,客戶端 RST 時可能丟例外讓迴圈結束)。
    /// </summary>
    private Task AcceptLoopAsync(HttpListener listener) => HttpListenerStarter.AcceptLoopAsync(listener, _cts.Token, ctx =>
    {
        var path = ctx.Request.Url?.AbsolutePath.TrimEnd('/') ?? "";
        var id = path.StartsWith("/radar/", StringComparison.OrdinalIgnoreCase) ? path["/radar/".Length..].ToLowerInvariant() : "";
        var known = _radars.Contains(id) || id == ReplayId;
        if (!known || !ctx.Request.IsWebSocketRequest)
            _ = HttpListenerStarter.RespondTextAsync(ctx, known ? 200 : 404, $"Simosa BRM radar endpoint. WebSocket paths: {string.Join(", ", _radars.Select(r => "/radar/" + r))}, /radar/{ReplayId}\n");
        else
            _ = Task.Run(() => HandleClientAsync(ctx, id));
    }, msg => Log?.Invoke(msg), "雷達 WebSocket");

    private async Task HandleClientAsync(HttpListenerContext ctx, string radarId)
    {
        WebSocket socket;
        try { socket = (await ctx.AcceptWebSocketAsync(subProtocol: null).ConfigureAwait(false)).WebSocket; }
        catch (Exception ex)
        {
            Log?.Invoke($"WebSocket 握手失敗:{ex.Message}");
            HttpListenerStarter.CloseResponse(ctx.Response, 500);
            return;
        }
        var id = Guid.NewGuid();
        var client = new Client { Socket = socket, RadarId = radarId };
        var replay = radarId == ReplayId;
        _clients[id] = client;
        Log?.Invoke(replay ? $"重播接收端連線 {ctx.Request.RemoteEndPoint}(主控程序 --replay)" : $"雷達 {radarId.ToUpperInvariant()} 客戶端連線 {ctx.Request.RemoteEndPoint}(共 {ClientCount(radarId)})");
        if (!replay) ClientConnected?.Invoke(radarId, id);
        var sender = SendLoopAsync(client);
        var receiver = ReceiveLoopAsync(client, id);
        await Task.WhenAny(sender, receiver).ConfigureAwait(false);
        client.Frames.Writer.TryComplete();
        client.Json.Writer.TryComplete();
        _clients.TryRemove(id, out _);
        if (!replay) Commands.Enqueue(new RadarCommandRequest(radarId, id, "", Disconnected: true));
        // 先等傳送迴圈結束(通道已關閉,送完在途幀即退出):Windows 的原生 HttpListener WebSocket 不允許
        // CloseAsync 與 SendAsync 並行,否則會拋例外並中止連線,客戶端收不到關閉握手(Windows CI 曾因此失敗)。
        try { await sender.WaitAsync(TimeSpan.FromSeconds(2)).ConfigureAwait(false); }
        catch (Exception) { }
        try
        {
            if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
                await socket.CloseAsync(client.CloseStatus, client.CloseStatus == WebSocketCloseStatus.MessageTooBig ? "message too big" : "bye", CancellationToken.None).ConfigureAwait(false);
        }
        catch (Exception) { }
        socket.Dispose();
        HttpListenerStarter.ReleaseWebSocketConnection(ctx);   // Linux 受控 HttpListener 只 Dispose WebSocket 不關 socket(每條連線留 1 個 fd)
        Log?.Invoke(replay ? "重播接收端離線" : $"雷達 {radarId.ToUpperInvariant()} 客戶端離線(共 {ClientCount(radarId)})");
    }

    private async Task SendLoopAsync(Client c)
    {
        // 兩個通道都空時等任一通道;未完成的等待留到下一圈繼續用(每個通道同時最多一個等待者;ChannelWaitSet)。
        // 修正前每圈各新建一個:待機/失效時 Frames 沒有影像幀,每則 Json 喚醒一圈就在 Frames 多排 1 個等待者(第三十輪 2 小時搜尋 radar-R1、R3)
        var waits = c.Waits = new ChannelWaitSet<byte[]>(_cts.Token, c.Json.Reader, c.Frames.Reader);
        try
        {
            while (c.Socket.State == WebSocketState.Open && !_cts.IsCancellationRequested)
            {
                while (c.Json.Reader.TryRead(out var js))
                    await c.Socket.SendAsync(js, WebSocketMessageType.Text, true, _cts.Token).ConfigureAwait(false);
                if (c.Frames.Reader.TryRead(out var frame))
                {
                    await c.Socket.SendAsync(frame, WebSocketMessageType.Binary, true, _cts.Token).ConfigureAwait(false);
                    continue;
                }
                if (!await waits.WaitAnyAsync().ConfigureAwait(false) && c.Frames.Reader.Completion.IsCompleted && c.Json.Reader.Completion.IsCompleted) break;
            }
        }
        catch (Exception) { }
    }

    private async Task ReceiveLoopAsync(Client c, Guid id)
    {
        var buffer = new byte[16 * 1024];
        var message = new MemoryStream();
        try
        {
            while (c.Socket.State == WebSocketState.Open && !_cts.IsCancellationRequested)
            {
                var result = await c.Socket.ReceiveAsync(buffer, _cts.Token).ConfigureAwait(false);
                if (result.MessageType == WebSocketMessageType.Close) break;
                if (message.Length + result.Count > MaxMessageBytes)
                {
                    // 異常客戶端送不結束的分段訊息:修正前 MemoryStream 隨送入量無上限成長並保留到連線結束(第三十輪 radar-R6;比照 VhfRelayServer)
                    // 關閉握手由 HandleClientAsync 在送出迴圈結束後送(Windows 原生 WebSocket 不允許 CloseAsync 與 SendAsync 並行)
                    Log?.Invoke($"雷達 {c.RadarId.ToUpperInvariant()} 客戶端訊息超過 {MaxMessageBytes} bytes,關閉連線");
                    c.CloseStatus = WebSocketCloseStatus.MessageTooBig;
                    break;
                }
                message.Write(buffer, 0, result.Count);
                if (!result.EndOfMessage) continue;
                if (result.MessageType == WebSocketMessageType.Text)
                {
                    var text = Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length);
                    if (c.RadarId == ReplayId)
                    {
                        // 重播接收端:每則訊息回 {"type":"replayAck","ok":…}(主控程序只計數,不等待)
                        var ok = EnqueueReplay(text);
                        c.Json.Writer.TryWrite(Encoding.UTF8.GetBytes(ok ? "{\"type\":\"replayAck\",\"ok\":true}" : "{\"type\":\"replayAck\",\"ok\":false,\"error\":\"格式不符或未知雷達\"}"));
                    }
                    else Commands.Enqueue(new RadarCommandRequest(c.RadarId, id, text));
                }
                message.SetLength(0);
            }
        }
        catch (Exception) { }
    }

    /// <summary>停止監聽並中止所有客戶端;可重複呼叫、啟動失敗後也可呼叫,不拋例外。</summary>
    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0) return;
        var listener = _listener;
        // 取消權杖、中止各客戶端、中止監聽同時在背景進行,各有等待上限(同步段不做可能阻塞的事,見 HttpListenerStarter.StopClientsAsync;
        // 不用 Stop():Windows 上仍有連線時會卡住,見 HttpListenerStarter.AbortNow)
        var wait = TimeSpan.FromSeconds(1.5);
        var clientsStopping = HttpListenerStarter.StopClientsAsync(_cts, _clients.Values.Select(c => c.Socket), wait, msg => Log?.Invoke(msg));
        var listenerStopping = HttpListenerStarter.ShutdownAsync(listener, wait, msg => Log?.Invoke(msg));
        var clientsStopped = await clientsStopping.ConfigureAwait(false);
        await listenerStopping.ConfigureAwait(false);
        await HttpListenerStarter.WaitBoundedAsync(_acceptLoop, wait, "接受迴圈", msg => Log?.Invoke(msg)).ConfigureAwait(false);
        _listener = null;
        if (clientsStopped) _cts.Dispose();   // 取消仍卡在背景時不釋放
    }
}
