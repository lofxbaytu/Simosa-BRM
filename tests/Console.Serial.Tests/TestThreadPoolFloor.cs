using System.Runtime.CompilerServices;

namespace SimosaBRM.ConsoleSerial.Tests;

/// <summary>
/// 測試程序的執行緒集區下限(<see cref="Minimum"/> 條;工作執行緒與 I/O 完成執行緒都設,只往上調)。<b>只影響這個測試程序</b>:
/// 由測試組件的 [ModuleInitializer] 設定:執行環境保證模組初始化程式在本組件任何程式碼(含測試類別的建構子與測試本體)執行之前跑完,所以一定早於任何測試本體
/// (SimCore.Tests 實測:xUnit 探索測試、在 XunitWorkerThread 上第一次呼叫 MemberData 時就已執行,約在第一個測試開始前 0.5–0.7 s);
/// 各專案的守門測試 <see cref="TestThreadPoolFloorTests"/> 確認它確實生效。dotnet test 在 Windows 與 Linux 都經由同一種 vstest testhost 載入測試組件,
/// 模組初始化是執行環境本身的規則 —— 但 Windows 上沒有實測。
/// 由測試啟動的子程序(主控程序、雷達服務、封裝工具等)是另外的程序,不繼承這個設定(這是 API 呼叫,不是環境變數;測試也沒有設定任何 DOTNET_ThreadPool_* 環境變數)。
/// <para>
/// 為什麼(2026-12-05 Windows CI,4 核心的 runner,三次失敗、三個不同的測試:46da87a 的 <c>HostGracefulStopTests</c> ack → 結束 1624 ms(上限 1.5 s)、
/// 46da87a 重跑的 <c>ServerShutdownTests</c> VHF DisposeAsync 超過 5 s、d713dbe 的 <c>AcceptLoopResilienceTests</c> 健康檢查 GET 超過 HttpClient 的 10 s):
/// xUnit 2.9 把同步的測試本體跑在執行緒集區上,同時最多 4 個類別;吃 CPU 的同步測試各佔住一條集區執行緒,
/// 而集區預設下限 = 核心數(4),用完之後約每 0.5 s 才多開一條 —— 同一程序裡的伺服端接續、計時器回呼、HttpClient 的連線建立都排不到執行緒。
/// 測試程序剛啟動時最嚴重:xUnit 一開始為每個可平行的 collection 各排一個工作(失敗當時 SimCore.Tests 有 95 個測試類別,各自一個 collection;
/// Windows 取樣 sample-3 在 +1 s 看到 ThreadCount 4、PendingWorkItemCount 91,約等於 95 減去同時在跑的 4 個 —— 這是推論,只有一個取樣點),
/// 但不限於剛啟動(sample-1 在 +105 s、ThreadCount 8 時,一次排入仍等了 735 ms)。
/// 下限不會讓一開始排入的數量變少,而是讓排隊很快被消化:Linux 整套 SimCore、每 2 ms 取樣一次,PendingWorkItemCount 峰值 有下限 79 / 預設下限 85,
/// 但 ≥ 10 的時間 有下限不到 10 ms / 預設下限約 0.9 s(+0.16 s 到 +1.06 s,ThreadCount 4–5)。
/// Linux(4 核心)最壞排程的量測(3 個吃 CPU 的案例全程同時跑):VHF DisposeAsync 中位數 724 ms / 最大 1139 ms → 下限 16 時最大 18 ms(第二步);
/// AcceptLoopResilienceTests 的錄影上傳端案例(各 10 次)中位數 810 ms / 最大 1492 ms → 下限 32 時 284 / 347 ms
/// (另一組獨立量測、同樣 3 個重疊時:最大 1252 → 236 ms,中位數則沒有一致的改善 —— 兩組量測一致改善的是尾端延遲)。
/// </para>
/// <para>
/// 這是第一道防線(測試程序裡的集區飢餓);第二道是不平行的 collection <c>WallClockBound</c>(量牆上時間上限的類別不和其他類別同時跑,
/// 也處理「主控程序是另一個程序、要的是 CPU」那一半)。兩道都只改「測試在什麼條件下跑」,不放寬任何上限、不改產品行為。
/// </para>
/// <para>
/// 產品(船上的主控程序)不設下限:引擎跑在專用執行緒(Program.cs 的 "SimCore" 執行緒),三個網路端(狀態 WebSocket、VHF、錄影上傳端)在集區上
/// 沒有同步吃 CPU 的工作(只有錄影上傳端寫片段與定稿時短暫的同步檔案 I/O);主控程序是另一個程序,不受測試程序的設定影響。
/// 雷達服務(Sensors.Radar.Host,也是另一個程序)在 WebSocket 接收的接續裡同步做掃描計算(RadarService.OnState 的 Parallel.For)—— 那是產品端另外的事,這裡不改。
/// </para>
/// 六個測試專案(SimCore、Sensors.Radar、Console.Serial、Tools.Packaging、Visual.Shared、Shell.Core)各有一份相同的檔案;
/// 守門測試 <see cref="TestThreadPoolFloorTests"/> 確認它生效(拿掉 [ModuleInitializer] 會失敗)。
/// </summary>
internal static class TestThreadPoolFloor
{
    /// <summary>
    /// 下限。依據(Linux 4 核心,第三步):最壞排程下 16 / 32 / 64 的延遲沒有明顯差別(錄影上傳端案例最大 255 / 347 / 252 ms,真的那一個 GET 最大 76 / 103 / 69 ms;
    /// 預設下限時 1492 / 150 ms),執行緒數峰值 17 / 27 / 34;SimCore 整套測試 2 分 44–50 秒(預設下限 2 分 44 秒–3 分 06 秒),沒有變慢。
    /// 32 不是量出來的最佳值,而是在說明建議的起點上、為 Windows 多留的餘裕(失敗當時 SimCore 有 95 個可平行的測試類別,CI 取樣在 +1 s 看到 91 個排隊的工作)。
    /// </summary>
    public const int Minimum = 32;

    /// <summary>設定前的下限(診斷用)</summary>
    internal static int WorkersBefore, IoBefore;

    /// <summary>SetMinThreads 的回傳值;沒有執行(拿掉 [ModuleInitializer])時為 false</summary>
    internal static bool Applied;

#pragma warning disable CA2255 // 測試組件不是給別人引用的程式庫:這裡就是要在任何測試之前、對整個測試程序生效
    [ModuleInitializer]
#pragma warning restore CA2255
    internal static void Raise()
    {
        ThreadPool.GetMinThreads(out WorkersBefore, out IoBefore);
        Applied = ThreadPool.SetMinThreads(Math.Max(WorkersBefore, Minimum), Math.Max(IoBefore, Minimum));
    }
}
