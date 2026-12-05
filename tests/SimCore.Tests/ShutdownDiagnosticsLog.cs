using System.Diagnostics;
using System.Text;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 關機時間測試的診斷紀錄(2026-12-05 Windows CI:<see cref="HostGracefulStopTests"/> 與 <see cref="ServerShutdownTests"/> 連兩次失敗;之後 d713dbe 的 <see cref="AcceptLoopResilienceTests"/> 也逾時。推定原因在測試程序:吃 CPU 的同步測試佔住執行緒集區與 CPU。兩道防線 —— 集區下限 <see cref="TestThreadPoolFloor"/> 與不平行的 <see cref="WallClockBoundCollection"/>;都不保證不再發生,所以診斷保留)。
/// 每個關機案例結束時(不論成敗)附加一段到 <c>build/test-records/shutdown-diagnostics-&lt;測試類別&gt;.log</c>,
/// CI 的「.NET 核心(Windows)」工作在 dotnet test 之後把這些檔印出來 —— 通過的案例也留下數字,才看得出離上限多近、慢在哪一步。
/// <para>
/// 檔案放在 <see cref="TestData.TestRecordsDirectory"/> 的上一層(build/test-records),不放在 run-&lt;pid&gt; 目錄裡:
/// run-&lt;pid&gt; 目錄在測試程序結束時就被刪除(除非 SIMOSA_KEEP_TEST_RECORDS=1),CI 之後的步驟讀不到;
/// 上一層的散檔只在下一次 SimCore 測試程序初始化 TestRecordsDirectory 時清除(寫檔前一定已初始化,所以同一次執行寫的不會被清掉)。
/// </para>
/// 兩個關機類別都在不平行的 <see cref="WallClockBoundCollection"/>(彼此依序執行,也不和其他類別同時跑);仍各寫各的檔、寫檔再加一把鎖,
/// 以免日後有平行執行的類別也寫診斷;寫檔失敗不讓測試失敗。
/// </summary>
internal static class ShutdownDiagnosticsLog
{
    private static readonly object Sync = new();

    /// <summary>執行緒集區的狀態(一行):ThreadCount、PendingWorkItemCount、可用 / 下限 / 上限(工作執行緒與 IOCP)、ProcessorCount。</summary>
    public static string PoolState()
    {
        ThreadPool.GetAvailableThreads(out var availableWorkers, out var availableIo);
        ThreadPool.GetMinThreads(out var minWorkers, out var minIo);
        ThreadPool.GetMaxThreads(out var maxWorkers, out var maxIo);
        return $"ThreadCount {ThreadPool.ThreadCount}、PendingWorkItemCount {ThreadPool.PendingWorkItemCount}、"
            + $"工作執行緒 可用 {availableWorkers} / 下限 {minWorkers} / 上限 {maxWorkers}、IOCP 可用 {availableIo} / 下限 {minIo} / 上限 {maxIo}、"
            + $"ProcessorCount {System.Environment.ProcessorCount}";
    }

    /// <summary>
    /// 集區探針(一行):同時丟三個空工作,量各自從排入到真正執行的時間,合計最多等 5 s(不讓測試卡住)。
    /// <list type="bullet">
    /// <item>計時器(**主要的飢餓指標**):到期 100 ms 的 <see cref="Timer"/>,回報比到期晚了多久 —— 直接檢驗「WaitAsync / Task.Delay 的逾時被延後」
    /// (Windows 計時器解析度約 15.6 ms,幾十 ms 以內是雜訊;幾百 ms 以上 = 集區飢餓或 CPU 不夠)。</item>
    /// <item>全域佇列:<c>ThreadPool.UnsafeQueueUserWorkItem(…, preferLocal: false)</c>。數字大是飢餓的證據,但數字小**不能**排除飢餓:
    /// 修正審查發現後在 Linux 模擬飢餓(12 個 4 s 的阻塞工作),同一時刻全域佇列 1–42 ms、計時器卻晚了 467–898 ms(排隊的工作多在各執行緒的區域佇列,
    /// 空出來的執行緒先取全域佇列,所以全域探針常常很快)。</item>
    /// <item>本執行緒區域佇列:<c>Task.Run</c>。測試的接續跑在集區執行緒上(xUnit 2.9 沒有 SynchronizationContext),這樣丟的工作進該執行緒的區域佇列
    /// (後進先出、先於全域佇列),所以這個數字小**不能**排除集區飢餓(審查 F1:模擬飢餓時區域佇列 0–4 ms,同一時間全域佇列等了約 4 s)。</item>
    /// </list>
    /// 不拋例外。
    /// </summary>
    public static async Task<string> ProbePoolAsync()
    {
        try
        {
            const int timerDueMs = 100;
            var queued = Stopwatch.GetTimestamp();
            var global = new TaskCompletionSource<long>();
            ThreadPool.UnsafeQueueUserWorkItem(static s => s.TrySetResult(Stopwatch.GetTimestamp()), global, preferLocal: false);
            var timerFired = new TaskCompletionSource<long>();
            using var timer = new Timer(static s => ((TaskCompletionSource<long>)s!).TrySetResult(Stopwatch.GetTimestamp()), timerFired, timerDueMs, Timeout.Infinite);
            var local = Task.Run(() => Stopwatch.GetTimestamp());
            try { await Task.WhenAll(global.Task, timerFired.Task, local).WaitAsync(TimeSpan.FromSeconds(5)); }
            catch (TimeoutException) { /* 沒執行到的下面印「5 s 內未執行」 */ }
            string Delay(Task<long> t, long offsetMs = 0)
                => t.IsCompletedSuccessfully ? $"{Math.Max(0, (long)Stopwatch.GetElapsedTime(queued, t.Result).TotalMilliseconds - offsetMs)} ms" : "5 s 內未執行";
            return $"集區探針(排入 → 執行):計時器(到期 {timerDueMs} ms)晚 {Delay(timerFired.Task, timerDueMs)}、全域佇列(小不代表沒有飢餓){Delay(global.Task)}、"
                + $"本執行緒區域佇列(Task.Run;小不代表沒有飢餓){Delay(local)}";
        }
        catch (Exception ex) { return $"集區探針失敗:{ex.GetType().Name}:{ex.Message}"; }
    }

    /// <summary>附加一段(案例名稱、時間、內容);任何例外都吞掉。</summary>
    public static void Append(string testClass, string caseName, string body)
    {
        try
        {
            var root = Path.GetDirectoryName(TestData.TestRecordsDirectory) ?? TestData.TestRecordsDirectory;
            var path = Path.Combine(root, $"shutdown-diagnostics-{testClass}.log");
            var text = $"===== {testClass}.{caseName}({DateTime.UtcNow:yyyy-MM-ddTHH:mm:ss.fff}Z,pid {System.Environment.ProcessId})=====\n{body.TrimEnd()}\n\n";
            lock (Sync) File.AppendAllText(path, text, new UTF8Encoding(false));
        }
        catch (Exception) { /* 診斷寫檔失敗不可讓測試失敗 */ }
    }
}
