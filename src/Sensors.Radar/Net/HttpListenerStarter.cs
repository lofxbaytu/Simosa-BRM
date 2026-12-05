using System.Diagnostics;
using System.Net;
using System.Net.Sockets;

namespace SimosaBRM.Sensors.Radar.Net;

/// <summary>
/// HttpListener 的啟動與丟棄(與 src/SimCore.Host/HttpListenerStarter.cs 相同作法;雷達服務不引用 SimCore.Host,故各自一份)。
/// System.Net.HttpListener 的 <c>Start()</c> 失敗後該物件已不可再用:Linux 的受控實作在失敗時把自己標成已釋放
/// (之後讀 <c>Prefixes</c> 會拋 ObjectDisposedException),而 <c>Close()</c> 又會為沒綁成功的前綴再 bind 一次 →
/// 再拋 HttpListenerException(98)。所以每次嘗試都用新的 HttpListener,失敗的那個只以 <see cref="Discard"/> 關閉並吞掉例外。
/// </summary>
internal static class HttpListenerStarter
{
    /// <summary>以新的 HttpListener 監聽一組前綴;成功回傳已 Start 的 listener,失敗回傳 null 並給出原因(該 listener 已丟棄)。</summary>
    public static HttpListener? TryListen(IReadOnlyList<string> prefixes, out string? error)
    {
        var listener = new HttpListener();
        try
        {
            foreach (var p in prefixes) listener.Prefixes.Add(p);
            listener.Start();
            error = null;
            return listener;
        }
        catch (Exception ex) when (ex is HttpListenerException or ObjectDisposedException or InvalidOperationException or SocketException or ArgumentException)
        {
            Discard(listener);
            error = ex is HttpListenerException hle ? $"{hle.Message}(錯誤碼 {hle.ErrorCode})" : ex.Message;
            return null;
        }
    }

    /// <summary>
    /// 先嘗試所有介面(<c>http://*:port/path</c>),Windows 無 URL ACL 時以新的 HttpListener 退回 localhost + 127.0.0.1;
    /// <paramref name="allInterfaces"/> 為 false 時只試 localhost + 127.0.0.1。兩者皆失敗(典型為埠被占用)回 null 並給出原因。
    /// </summary>
    public static HttpListener? StartWithFallback(int port, string path, bool allInterfaces, Action<string>? log, out string prefix, out string? error)
    {
        var wildcard = $"http://*:{port}/{path}";
        var local = $"http://localhost:{port}/{path}";
        var loopback = $"http://127.0.0.1:{port}/{path}"; // HttpListener 以 Host 標頭比對前綴:ws://127.0.0.1 的客戶端需要這一條
        string? wildcardError = null;
        if (allInterfaces)
        {
            if (TryListen(new[] { wildcard }, out wildcardError) is { } all)
            {
                prefix = wildcard;
                error = null;
                return all;
            }
        }
        if (TryListen(new[] { local, loopback }, out var localError) is { } loop)
        {
            prefix = local;
            error = null;
            if (allInterfaces)
                log?.Invoke($"無法監聽 {wildcard}({wildcardError});改為只監聽 {local}。遠端站別需設定 URL ACL:netsh http add urlacl url={wildcard} user=Everyone");
            return loop;
        }
        prefix = allInterfaces ? wildcard : local;
        error = allInterfaces
            ? $"{wildcard} → {wildcardError};{local} → {localError}"
            : $"{local} → {localError}";
        return null;
    }

    /// <summary>關閉 listener 並吞掉所有例外(Start 失敗後的物件、或已釋放的物件都可安全呼叫;可重複呼叫)。</summary>
    public static void Discard(HttpListener? listener)
    {
        if (listener is null) return;
        try { listener.Close(); }
        catch (Exception) { /* HttpListenerException(98)/ObjectDisposedException:見類別註解 */ }
    }

    /// <summary>
    /// 關機時立即停止監聽。<b>不要用 <c>Stop()</c></b>:Windows(http.sys)上仍有連線(尚未關閉的 WebSocket 客戶端,例如瀏覽器分頁、
    /// 教官筆電、視景)時,Stop() 會等那些連線結束才返回 — 核心卡在關機流程,被 stop-all 逾時強制結束,紀錄沒有 footer
    /// (2026-11-22 Windows CI 實測:Edge 分頁連著時 10 秒內關不掉;Linux 的受控實作沒有這個行為,所以容器內測不到)。
    /// Abort() 立即丟棄佇列中的請求並關閉;呼叫前先 Abort 各客戶端的 WebSocket。可重複呼叫,不拋例外。
    /// </summary>
    public static void AbortNow(HttpListener? listener)
    {
        if (listener is null) return;
        try { listener.Abort(); }
        catch (Exception) { /* 已釋放或 Start 失敗的 listener */ }
    }

    /// <summary>
    /// WebSocket 連線結束後釋放 HttpListener 的連線(在 <c>WebSocket.Dispose()</c> 之後呼叫;與 src/SimCore.Host/HttpListenerStarter.cs 相同,說明見該處):
    /// Linux / macOS 的受控 HttpListener 只 Dispose WebSocket 不會關 socket,連線一直留在 listener 的連線表(每條 1 個 fd);Windows 未驗證,不呼叫。不拋例外。
    /// </summary>
    public static void ReleaseWebSocketConnection(HttpListenerContext ctx)
    {
        if (OperatingSystem.IsWindows()) return;
        try { ctx.Response.Abort(); }
        catch (Exception) { /* 已關閉 */ }
    }

    /// <summary>
    /// 接受迴圈(與 src/SimCore.Host/HttpListenerStarter.cs 的 AcceptLoopAsync 相同,說明見該處;第三十輪 2 小時搜尋 host-accept-loop-death):
    /// 只有權杖取消或 listener 已關閉才結束;<paramref name="dispatch"/> 必須同步返回(單一請求的 I/O 一律在背景),
    /// 其他例外記 log(有次數限制)後繼續接受,dispatch 失敗的那個請求以 Abort 收尾。
    /// </summary>
    public static async Task AcceptLoopAsync(HttpListener listener, CancellationToken ct, Action<HttpListenerContext> dispatch, Action<string>? log, string name)
    {
        long errors = 0;
        while (!ct.IsCancellationRequested)
        {
            HttpListenerContext ctx;
            try { ctx = await listener.GetContextAsync().ConfigureAwait(false); }
            catch (Exception) when (ct.IsCancellationRequested || !listener.IsListening) { break; }
            catch (ObjectDisposedException) { break; }
            catch (HttpListenerException ex)
            {
                LogLimited(log, ++errors, $"{name} 接受連線失敗(HttpListenerException {ex.ErrorCode}:{ex.Message}),繼續接受");
                continue;
            }
            catch (Exception ex)
            {
                LogLimited(log, ++errors, $"{name} 接受連線失敗({ex.GetType().Name}:{ex.Message}),繼續接受");
                try { await Task.Delay(50, ct).ConfigureAwait(false); }
                catch (OperationCanceledException) { break; }
                continue;
            }
            try { dispatch(ctx); }
            catch (Exception ex)
            {
                LogLimited(log, ++errors, $"{name} 處理請求失敗({ex.GetType().Name}:{ex.Message}),中止該連線後繼續接受");
                AbortResponse(ctx.Response);
            }
        }
    }

    /// <summary>前 10 次與之後每 1000 次記一行。</summary>
    private static void LogLimited(Action<string>? log, long count, string message)
    {
        if (count <= 10 || count % 1000 == 0) log?.Invoke(count > 10 ? $"{message}(累計 {count} 次)" : message);
    }

    /// <summary>回一段純文字並關閉;寫出失敗時 Abort,不拋例外(在背景執行,不在接受迴圈裡 await)。</summary>
    public static async Task RespondTextAsync(HttpListenerContext ctx, int status, string text)
    {
        var res = ctx.Response;
        try
        {
            var body = System.Text.Encoding.UTF8.GetBytes(text);
            res.StatusCode = status;
            res.ContentType = "text/plain; charset=utf-8";
            res.ContentLength64 = body.Length;
            await res.OutputStream.WriteAsync(body).ConfigureAwait(false);
            res.Close();
        }
        catch (Exception) { AbortResponse(res); }
    }

    /// <summary>只回狀態碼並關閉(握手失敗);失敗時 Abort。不拋例外。</summary>
    public static void CloseResponse(HttpListenerResponse res, int status)
    {
        try
        {
            res.StatusCode = status;
            res.Close();
        }
        catch (Exception) { AbortResponse(res); }
    }

    /// <summary>中止回應並關閉連線;已關閉時無作用。不拋例外。</summary>
    public static void AbortResponse(HttpListenerResponse res)
    {
        try { res.Abort(); }
        catch (Exception) { /* 已關閉或已釋放 */ }
    }

    /// <summary>等背景迴圈結束,但不超過 <paramref name="timeout"/>(關機流程不可被卡住:之後還要寫紀錄 footer);逾時回傳 false。</summary>
    public static async Task<bool> WaitBoundedAsync(Task? task, TimeSpan timeout)
    {
        if (task is null) return true;
        try { await task.WaitAsync(timeout).ConfigureAwait(false); return true; }
        catch (TimeoutException) { return false; }
        catch (Exception) { return true; }
    }

    /// <summary>
    /// 與 <see cref="WaitBoundedAsync(Task?, TimeSpan)"/> 完全相同的等待(回傳的就是那個工作,等待時間與順序不變),另外在等待結束時回報耗時:
    /// 逾時、或等了 ≥ 200 ms 才結束時以 <paramref name="log"/> 印一行「關機診斷(等待<paramref name="what"/>:…)」,逾時後該背景迴圈真的結束時再補一行。
    /// 2026-12-05 加入(關機診斷;審查 F2:集區飢餓的模擬裡時間花在等接受迴圈 / 看門狗,<see cref="StopClientsAsync"/> 與 <see cref="ShutdownAsync"/> 的回報看不到)。
    /// 全部 &lt; 200 ms 時不輸出。
    /// </summary>
    public static Task<bool> WaitBoundedAsync(Task? task, TimeSpan timeout, string what, Action<string>? log)
    {
        var begin = Stopwatch.GetTimestamp();
        var wait = WaitBoundedAsync(task, timeout);
        if (task is not null) ReportWaitWhenDone(wait, task, what, begin, timeout, log);
        return wait;
    }

    /// <summary>
    /// 在背景中止並關閉 listener,最多等 <paramref name="timeout"/>;逾時回傳 false(該背景工作不阻止程序結束)。
    /// 連 Abort() / Close() 本身也放在背景:關機流程的任何一步都不可無限期阻塞(之後還要寫紀錄 footer)。
    /// <paramref name="log"/> 給了時回報 Abort() 與 Close() 各自的耗時(只在有一步 ≥ 200 ms 或逾時時回報,見 <see cref="ReportWhenDone"/>)。
    /// </summary>
    public static Task<bool> ShutdownAsync(HttpListener? listener, TimeSpan timeout, Action<string>? log = null)
    {
        if (listener is null) return Task.FromResult(true);
        var begin = Stopwatch.GetTimestamp();
        var abort = new TimedStep("監聽 HttpListener.Abort()", begin);
        var close = new TimedStep("監聽 HttpListener.Close()", 0) { AfterPreviousStep = true };
        // 與修改前相同:同一個背景工作裡依序 Abort() 再 Close();只在前後各讀一次時間
        var work = Task.Run(() =>
        {
            Volatile.Write(ref abort.Started, Stopwatch.GetTimestamp());
            AbortNow(listener);
            var t = Stopwatch.GetTimestamp();
            Volatile.Write(ref abort.Ended, t);
            Volatile.Write(ref close.Started, t);
            Discard(listener);
            Volatile.Write(ref close.Ended, Stopwatch.GetTimestamp());
        });
        var wait = WaitBoundedAsync(work, timeout);
        ReportWhenDone(wait, "關閉監聽", begin, timeout, new[] { (abort, work), (close, work) }, log);
        return wait;
    }

    /// <summary>
    /// 關機的第一步:取消伺服器的權杖並中止各客戶端的 WebSocket — <b>全部放到執行緒集區並設等待上限</b>,呼叫端的同步段不做任何可能阻塞的事。
    /// Windows(http.sys)的 HttpListener WebSocket 上,<c>WebSocket.Abort()</c> 會取得內部鎖並同步清理送出佇列,對端不讀取或正在
    /// 握手/傳送時可能卡住;而 <c>CancellationTokenSource.Cancel()</c> 會在呼叫端執行緒上同步執行各個取消回呼 —— 傳給
    /// ReceiveAsync/SendAsync 的權杖其回呼就是 Abort()。兩者若直接在 DisposeAsync 的同步段呼叫,卡住時連外層的等待上限都還沒開始計時:
    /// 核心停在關機流程、被 stop-all 逾時強制結束、紀錄沒有 footer(2026-11-22 Windows CI:教官筆電剛開好分頁就停止時發生;
    /// 同一天 Windows 的單元測試也曾卡住不返回)。每個客戶端各自一個工作,一個卡住不影響其他;逾時回傳 false(留在背景,不阻止程序結束)。
    /// <paramref name="log"/> 給了時回報各背景工作的耗時與排入集區的延遲(只在有一步 ≥ 200 ms 或逾時時回報,見 <see cref="ReportWhenDone"/>)。
    /// </summary>
    public static Task<bool> StopClientsAsync(CancellationTokenSource? cts, IEnumerable<System.Net.WebSockets.WebSocket> sockets, TimeSpan timeout, Action<string>? log = null)
    {
        var begin = Stopwatch.GetTimestamp();
        var work = new List<Task>();
        var steps = new List<(TimedStep Step, Task Task)>();
        if (cts is not null)
        {
            var step = new TimedStep("取消權杖 Cancel()", Stopwatch.GetTimestamp());
            var task = Task.Run(() => RunTimed(step, () => { try { cts.Cancel(); } catch (Exception) { /* 已釋放 */ } }));
            work.Add(task);
            steps.Add((step, task));
        }
        var index = 0;
        foreach (var socket in sockets.ToList())
        {
            var step = new TimedStep($"客戶端 {++index} WebSocket.Abort()", Stopwatch.GetTimestamp());
            var task = Task.Run(() => RunTimed(step, () => { try { socket.Abort(); } catch (Exception) { /* 已關閉或已釋放 */ } }));
            work.Add(task);
            steps.Add((step, task));
        }
        var wait = WaitBoundedAsync(Task.WhenAll(work), timeout);
        ReportWhenDone(wait, "中止客戶端", begin, timeout, steps, log);
        return wait;
    }

    // ---- 關機診斷(2026-12-05 Windows CI 的關機時間測試連兩次失敗;診斷保留:平常安靜,再慢時直接印出是哪一步慢)----
    // 現況(2026-12-05 第二、三步):Windows CI 取樣顯示 Abort()/Cancel() 本身 0–1 ms(http.sys 沒有卡住),慢的是「排進集區到開始執行」(735 ms)
    // 與計時器回呼(晚 2252 ms)—— 推定是測試程序的執行緒集區被同程序裡吃 CPU 的同步測試本體佔住(不只程序剛啟動;Windows 上沒有重現),不是產品。
    // 之後 d713dbe 又有第三個測試逾時(AcceptLoopResilienceTests 的健康檢查 GET 超過 10 s)。測試端兩道防線(都不保證不再發生):測試組件提高集區下限
    // (tests/*/TestThreadPoolFloor.cs)、量牆上時間的測試類別不平行執行(tests/*/WallClockBoundCollection.cs)。原本的候選根因與讀法:
    // (a) Windows(http.sys)上 Abort()/Cancel() 卡住、各佔一條集區執行緒,累積後集區飢餓,連計時器與 WaitAsync 的逾時都被延後,
    // 「有上限的等待」實際等得比上限久;(b) 單純 CPU 競爭(含同程序其他工作佔住集區)。怎麼讀:
    // - 某一步本身「耗時 N ms」或「已執行 N ms 仍未返回」很久 → (a) 的前半(那個呼叫卡住)。
    // - 「逾時(比上限晚 N ms)」= 逾時的計時器回呼晚了多久才執行:幾百 ms 以上 = 計時器回呼在集區排隊(集區飢餓)或 CPU 不夠;
    //   這是 (a) 後半「有上限的等待等得比上限久」的直接量測(Windows 計時器解析度約 15.6 ms,幾十 ms 以內是雜訊)。
    // - 「排入集區到開始執行」:這些 Task.Run 多半是從集區執行緒丟出的,進的是該執行緒的區域佇列(後進先出、先於全域佇列執行),
    //   所以這個數字小**不能**排除集區飢餓(審查 F1 與修正後的 Linux 模擬:區域佇列 0–4 ms 的同時,計時器回呼晚了 467–898 ms、全域佇列有時要等 1–3 s);數字大才是飢餓的證據。
    // - 「等待接受迴圈 / 看門狗…」(WaitBoundedAsync 的多載):各步都快但整體仍慢時,時間通常花在這裡(迴圈結束的接續或逾時的計時器在排隊)。
    // 診斷不改變任何等待的時間與順序:只在原本的背景工作前後讀時間戳,回報掛在等待結束之後;不拋例外。
    // 回報以同步接續執行(見 ReportWhenDone):只在有東西要報(≥ 200 ms 或逾時)時多花一次格式化與一行 log,換來集區飢餓時回報不會排在集區裡等到程序結束都沒印出;
    // 代價是這一行 log 在呼叫端的 await 繼續之前執行(審查 F3,評估後保留)。

    /// <summary>回報門檻:某一步耗時或排入延遲 ≥ 此值才回報;全部低於門檻時不輸出任何東西(船上平常的日誌不變)。</summary>
    private const double DiagnosticThresholdMs = 200;

    /// <summary>一個背景工作的時間戳(Stopwatch ticks;0 = 尚未發生)。</summary>
    private sealed class TimedStep
    {
        public TimedStep(string name, long queued) { Name = name; Queued = queued; }
        public string Name { get; }
        /// <summary>排入集區(Task.Run 之前)的時間</summary>
        public readonly long Queued;
        public long Started;
        public long Ended;
        /// <summary>同一個背景工作裡接在前一步之後(沒有自己的排入時間)</summary>
        public bool AfterPreviousStep { get; init; }
    }

    private static void RunTimed(TimedStep step, Action action)
    {
        Volatile.Write(ref step.Started, Stopwatch.GetTimestamp());
        try { action(); }
        finally { Volatile.Write(ref step.Ended, Stopwatch.GetTimestamp()); }
    }

    private static long Ms(long from, long to) => (long)Stopwatch.GetElapsedTime(from, to).TotalMilliseconds;

    private static void Emit(Action<string> log, string message)
    {
        try { log(message); }
        catch (Exception) { /* 記錄回呼丟例外不可影響關機 */ }
    }

    /// <summary>
    /// 等待結束(完成或逾時)時回報:逾時仍未返回的工作(已執行多久,或排入後一直沒開始)、已完成但 ≥ 200 ms 的工作、
    /// 排入集區到開始執行 ≥ 200 ms 的延遲;逾時時仍未返回的工作之後真的返回時再補一行。全部 &lt; 200 ms 時不輸出。
    /// 回報以同步接續掛在 <paramref name="wait"/> 上(不另排進集區:集區飢餓時排進去的回報可能等不到程序結束),回傳給呼叫端的仍是原本的工作。
    /// </summary>
    private static void ReportWhenDone(Task<bool> wait, string what, long begin, TimeSpan timeout, IReadOnlyList<(TimedStep Step, Task Task)> steps, Action<string>? log)
    {
        if (log is null || steps.Count == 0) return;
        try
        {
            wait.ContinueWith(t =>
            {
                try
                {
                    var now = Stopwatch.GetTimestamp();
                    var items = new List<string>();
                    var pending = new List<(TimedStep Step, Task Task)>();
                    foreach (var (s, task) in steps)
                    {
                        var started = Volatile.Read(ref s.Started);
                        var ended = Volatile.Read(ref s.Ended);
                        if (started == 0)
                        {
                            items.Add(s.AfterPreviousStep ? $"{s.Name} 尚未開始(前一步未返回)" : $"{s.Name} 排入集區 {Ms(s.Queued, now)} ms 仍未開始執行");
                            pending.Add((s, task));
                            continue;
                        }
                        var queueMs = s.AfterPreviousStep ? 0 : Ms(s.Queued, started);
                        var queue = queueMs >= DiagnosticThresholdMs ? $"排入集區到開始執行 {queueMs} ms、" : "";
                        if (ended == 0)
                        {
                            items.Add($"{s.Name} {queue}已執行 {Ms(started, now)} ms 仍未返回");
                            pending.Add((s, task));
                        }
                        else if (queue.Length > 0 || Ms(started, ended) >= DiagnosticThresholdMs)
                            items.Add($"{s.Name} {queue}耗時 {Ms(started, ended)} ms");
                    }
                    if (items.Count == 0) return;
                    var outcome = t.IsCompletedSuccessfully && t.Result ? "全部完成" : TimeoutOutcome(begin, now, timeout);
                    Emit(log, $"關機診斷({what}:等待上限 {timeout.TotalMilliseconds:0} ms,{outcome},自開始 {Ms(begin, now)} ms):{string.Join(";", items)}");
                    foreach (var (s, task) in pending)
                    {
                        task.ContinueWith(_ =>
                        {
                            try
                            {
                                var end = Volatile.Read(ref s.Ended);
                                var started = Volatile.Read(ref s.Started);
                                var at = end != 0 ? end : Stopwatch.GetTimestamp();
                                var run = started != 0 ? $"執行 {Ms(started, at)} ms" : "未執行";
                                Emit(log, $"關機診斷({what}):{s.Name} 後來返回了({run},自開始 {Ms(begin, at)} ms)");
                            }
                            catch (Exception) { }
                        }, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
                    }
                }
                catch (Exception) { /* 診斷不可影響關機 */ }
            }, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        }
        catch (Exception) { /* 診斷不可影響關機 */ }
    }

    /// <summary>
    /// 逾時的說明,含「逾時的計時器回呼比上限晚了多久才執行」(自 <paramref name="begin"/> 起算;begin 在等待開始前一點點,誤差在 1 ms 以內)。
    /// 幾百 ms 以上 = 計時器回呼在集區排隊(集區飢餓)或 CPU 不夠 —— 直接檢驗「有上限的等待等得比上限久」。
    /// </summary>
    private static string TimeoutOutcome(long begin, long now, TimeSpan timeout)
        => $"逾時(比上限晚 {Math.Max(0, Ms(begin, now) - (long)timeout.TotalMilliseconds)} ms)";

    /// <summary>
    /// <see cref="WaitBoundedAsync(Task?, TimeSpan, string, Action{string}?)"/> 的回報:等待結束(完成或逾時)時,逾時或耗時 ≥ 200 ms 才印一行;
    /// 逾時後該工作真的結束時再補一行。同步接續,理由同 <see cref="ReportWhenDone"/>。不拋例外。
    /// </summary>
    private static void ReportWaitWhenDone(Task<bool> wait, Task task, string what, long begin, TimeSpan timeout, Action<string>? log)
    {
        if (log is null) return;
        try
        {
            wait.ContinueWith(t =>
            {
                try
                {
                    var now = Stopwatch.GetTimestamp();
                    var completed = t.IsCompletedSuccessfully && t.Result;
                    var elapsed = Ms(begin, now);
                    if (completed && elapsed < DiagnosticThresholdMs) return;
                    Emit(log, $"關機診斷(等待{what}:等待上限 {timeout.TotalMilliseconds:0} ms,{(completed ? "迴圈已結束" : TimeoutOutcome(begin, now, timeout))},自開始 {elapsed} ms)");
                    if (completed) return;
                    task.ContinueWith(_ =>
                    {
                        try { Emit(log, $"關機診斷(等待{what}):逾時後迴圈才結束(自開始 {Ms(begin, Stopwatch.GetTimestamp())} ms)"); }
                        catch (Exception) { }
                    }, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
                }
                catch (Exception) { /* 診斷不可影響關機 */ }
            }, CancellationToken.None, TaskContinuationOptions.ExecuteSynchronously, TaskScheduler.Default);
        }
        catch (Exception) { /* 診斷不可影響關機 */ }
    }
}
