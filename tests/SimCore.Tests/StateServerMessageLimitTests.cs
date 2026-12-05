using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Host;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 第三十七輪 S1:狀態 WebSocket(<see cref="WebSocketStateServer"/>)的單則訊息上限 <see cref="WebSocketStateServer.MaxMessageBytes"/>(1 MiB)。
/// 修改前接收迴圈把分段訊息累積在沒有上限的 MemoryStream(實測:256 MiB 不結束的分段,主控程序 RSS 82 → 587 MiB、連線不關)。
/// 超過時以 MessageTooBig(1009)關閉,關閉握手照雷達伺服器的寫法延後到送出迴圈結束才送(本伺服器持續送狀態幀;Windows 的 WebSocket 不允許關閉與送出並行 ——
/// 這一點只在 Windows CI 上測得到)。超量訊息在解析前丟掉:不進引擎、不寫紀錄。以程序內的伺服器 + ClientWebSocket(loopback)驗證。
/// </summary>
// 量牆上時間上限(取消權杖 30 s、輪詢 10 s;一個案例對程序內伺服端連續送數十個分段):不與其他測試類別平行(WallClockBoundCollection)
[Collection(WallClockBoundCollection.Name)]
public class StateServerMessageLimitTests
{
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(10);

    private static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var port = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return port;
    }

    private static async Task WaitForAsync(Func<bool> condition, string what)
    {
        var deadline = DateTime.UtcNow + Limit;
        while (!condition())
        {
            if (DateTime.UtcNow > deadline) throw new TimeoutException($"等待逾時:{what}");
            await Task.Delay(10);
        }
    }

    private sealed class Fixture : IAsyncDisposable
    {
        public readonly Engine.SimulationEngine Engine = TestData.Engine();
        public readonly WebSocketStateServer Server;
        public readonly List<string> Log = new();
        private readonly CancellationTokenSource _publish = new();
        private readonly Task _publisher;

        public Fixture()
        {
            Server = new WebSocketStateServer(Engine, FreePort());
            Server.Log += msg => { lock (Log) Log.Add(msg); };
            Server.Start();
            // 與主控程序相同:持續送狀態幀(這裡每 5 ms 一幀,比 40 ms 密),使關閉時送出迴圈正在送
            var frame = Encoding.UTF8.GetBytes("{\"tick\":1,\"t\":0.02,\"padding\":\"" + new string('s', 2000) + "\"}");
            _publisher = Task.Run(async () =>
            {
                while (!_publish.IsCancellationRequested)
                {
                    Server.Publish(frame);
                    try { await Task.Delay(5, _publish.Token); } catch (OperationCanceledException) { }
                }
            });
        }

        public async Task<ClientWebSocket> ConnectAsync(CancellationToken token)
        {
            var c = new ClientWebSocket();
            c.Options.Proxy = null;
            var before = Server.ClientCount;
            await c.ConnectAsync(new Uri($"ws://127.0.0.1:{Server.Port}/"), token);
            await WaitForAsync(() => Server.ClientCount > before, "伺服端登記新連線");
            return c;
        }

        public async ValueTask DisposeAsync()
        {
            _publish.Cancel();
            await _publisher;
            await Server.DisposeAsync();
            _publish.Dispose();
        }
    }

    /// <summary>讀到關閉框為止(略過狀態幀);回傳關閉狀態。</summary>
    private static async Task<WebSocketCloseStatus?> ReceiveUntilCloseAsync(ClientWebSocket c, CancellationToken token)
    {
        var buffer = new byte[64 * 1024];
        while (true)
        {
            var r = await c.ReceiveAsync(buffer, token);
            if (r.MessageType == WebSocketMessageType.Close) return r.CloseStatus;
        }
    }

    /// <summary>收到 n 個完整的狀態幀(連線中的其他站不受影響)。</summary>
    private static async Task ReceiveFramesAsync(ClientWebSocket c, int n, CancellationToken token)
    {
        var buffer = new byte[64 * 1024];
        for (var i = 0; i < n;)
        {
            var r = await c.ReceiveAsync(buffer, token);
            Assert.NotEqual(WebSocketMessageType.Close, r.MessageType);
            if (r.EndOfMessage) i++;
        }
    }

    /// <summary>剛好 <paramref name="totalBytes"/> 位元組的合法 loadScenario 內嵌情境指令(以 ASCII 補長 description;中文字的字數與位元組數不同)。</summary>
    private static string Head(string id) => "{\"type\":\"loadScenario\",\"args\":{\"id\":\"" + id + "\",\"scenario\":{\"id\":\"" + id + "\",\"description\":\"";
    private const string Tail = "\"}}}";
    private static int PadLength(int totalBytes, string id) => totalBytes - Encoding.UTF8.GetByteCount(Head(id)) - Encoding.UTF8.GetByteCount(Tail);

    private static byte[] InlineLoadScenario(int totalBytes, string id)
    {
        var bytes = Encoding.UTF8.GetBytes(Head(id) + new string('x', PadLength(totalBytes, id)) + Tail);
        Assert.Equal(totalBytes, bytes.Length);
        return bytes;
    }

    [Theory]
    [InlineData(WebSocketMessageType.Text)]
    [InlineData(WebSocketMessageType.Binary)]
    public async Task FragmentedMessageOverLimit_ClosesWithMessageTooBig_OthersUnaffected_NewConnectionWorks(WebSocketMessageType type)
    {
        await using var f = new Fixture();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        using var bystander = await f.ConnectAsync(cts.Token);   // 另一個連線中的站(駕駛台 / 教官站)
        using var flood = await f.ConnectAsync(cts.Token);
        var fragment = new byte[64 * 1024];
        Array.Fill(fragment, (byte)'a');
        // 一直不結束的分段訊息(32 × 64 KiB = 2 MiB):超過 1 MiB 時伺服端以 1009 關閉
        var sending = Task.Run(async () =>
        {
            try { for (var i = 0; i < 32; i++) await flood.SendAsync(fragment, type, endOfMessage: false, cts.Token); }
            catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or IOException) { }
        });
        var status = await ReceiveUntilCloseAsync(flood, cts.Token);
        Assert.Equal(WebSocketCloseStatus.MessageTooBig, status);
        Assert.Equal("message too big", flood.CloseStatusDescription);
        await sending.WaitAsync(Limit);
        Assert.Equal(1, Interlocked.Read(ref f.Server.MessagesTooBig));
        Assert.Equal(0, Interlocked.Read(ref f.Server.CommandsReceived));
        Assert.Equal(0, f.Engine.PendingCommandCount);
        lock (f.Log) Assert.Contains(f.Log, m => m.Contains("訊息超過 1048576 bytes"));
        // 其他連線中的站照常收狀態幀
        await ReceiveFramesAsync(bystander, 5, cts.Token);
        Assert.Equal(WebSocketState.Open, bystander.State);
        // 正常大小的指令照常進引擎(新連線)
        using var ok = await f.ConnectAsync(cts.Token);
        await ok.SendAsync(ContractJson.SerializeToUtf8Bytes(SimCommand.Rudder(10)), WebSocketMessageType.Text, true, cts.Token);
        await WaitForAsync(() => f.Engine.PendingCommandCount == 1, "正常指令進引擎佇列");
        await ok.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", cts.Token);
        await bystander.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", cts.Token);
    }

    [Fact]
    public async Task ExactlyOneMiB_IsAccepted_OneMiBPlusOne_IsClosed()
    {
        await using var f = new Fixture();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        using var c = await f.ConnectAsync(cts.Token);
        JsonElement? received = null;
        f.Engine.InlineScenarioLoadRequested += (_, sc, _) => received = sc.Clone();
        // 剛好 1 MiB:收下並進引擎佇列,連線不關
        await c.SendAsync(InlineLoadScenario(WebSocketStateServer.MaxMessageBytes, "exact"), WebSocketMessageType.Text, true, cts.Token);
        await WaitForAsync(() => f.Engine.PendingCommandCount == 1, "1 MiB 指令進引擎佇列");
        Assert.Equal(WebSocketState.Open, c.State);
        f.Engine.ProcessPendingCommands();   // 內嵌情境完整送達(處理者收到的 description 長度與送出的相同)
        Assert.Equal("exact", received!.Value.GetProperty("id").GetString());
        Assert.Equal(PadLength(WebSocketStateServer.MaxMessageBytes, "exact"), received.Value.GetProperty("description").GetString()!.Length);
        // 1 MiB + 1:關閉(1009),不進引擎
        await c.SendAsync(InlineLoadScenario(WebSocketStateServer.MaxMessageBytes + 1, "over"), WebSocketMessageType.Text, true, cts.Token);
        Assert.Equal(WebSocketCloseStatus.MessageTooBig, await ReceiveUntilCloseAsync(c, cts.Token));
        Assert.Equal(0, f.Engine.PendingCommandCount);
        Assert.Equal(1, Interlocked.Read(ref f.Server.CommandsReceived));
    }

    [Fact]
    public async Task InlineLoadScenarioNearTheLimit_IsReceivedIntact()
    {
        // 接近上限的合法內嵌 loadScenario(約 900 KB;目前最大的內建情境 F01_FSB1_ballast 的 loadScenario 指令約 40 KB)收得下,連續兩則也照收(上一則的緩衝已清空)
        await using var f = new Fixture();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        using var c = await f.ConnectAsync(cts.Token);
        var ids = new List<string>();
        f.Engine.InlineScenarioLoadRequested += (_, sc, _) => ids.Add(sc.GetProperty("id").GetString()!);
        foreach (var id in new[] { "big1", "big2" })
            await c.SendAsync(InlineLoadScenario(900 * 1024, id), WebSocketMessageType.Text, true, cts.Token);
        await WaitForAsync(() => f.Engine.PendingCommandCount == 2, "兩則 900 KB 指令進引擎佇列");
        f.Engine.ProcessPendingCommands();
        Assert.Equal(new[] { "big1", "big2" }, ids);
        Assert.Equal(WebSocketState.Open, c.State);
        Assert.Equal(0, Interlocked.Read(ref f.Server.MessagesTooBig));
        await c.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", cts.Token);
    }
}
