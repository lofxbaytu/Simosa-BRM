using System.Reflection;
using Xunit;

namespace SimosaBRM.SimCore.Tests;

/// <summary>
/// 「量牆上時間上限」的測試類別放在這個不平行的 collection。規則(2026-12-05 第三步):符合任一項就放進來 ——
/// (a) 以牆上時間當失敗判定(對耗時斷言上限、子程序限時、Task.Delay / WaitAsync / Join / 輪詢迴圈 / HttpClient.Timeout / 取消權杖逾時),而上限 ≤ 10 s;
/// (b) 上限不到平常耗時的 20 倍;
/// (c) 一個案例裡對程序內的伺服端 / 佇列連續做很多次往返(每次都要排到執行緒集區),整段只有一個上限(往返越多,碰上集區飢餓的機會越多;CI 上 AcceptLoop 的那一次實際卡在連線建立,這一條是預防性的);
/// 以及把受測程式的逾時設得很短(≤ 1 s)、卻期待正常路徑不被它打斷的。純 CPU、沒有牆上時間上限的類別不要放(會把整套測試拖慢)。
/// 有 CI 失敗證據的類別一律放。
/// <para>
/// 原因(2026-12-05 Windows CI,4 核心的 runner,三次失敗、三個不同的測試;同一份程式重跑都通過):
/// 46da87a 的 <see cref="HostGracefulStopTests"/> ack → 程序結束 1624 ms(上限 1.5 s);46da87a 重跑的 <see cref="ServerShutdownTests"/> VHF DisposeAsync 超過 5 s;
/// d713dbe 的 <see cref="AcceptLoopResilienceTests"/> 錄影上傳端健康檢查 GET 超過 HttpClient 的 10 s(測試程序啟動後約 2.85 s 開始;堆疊停在 HttpClient 等新的連線建立)。
/// 推定(Windows 上沒有重現):xUnit 2.9 把同步的測試本體跑在執行緒集區上、同時最多 4 個類別;ScenarioLibrary* 等吃滿 CPU 的同步測試各佔住一條集區執行緒,
/// 集區預設下限 = 核心數(4),用完之後約每 0.5 s 才多一條 —— 同程序裡伺服端的接受迴圈、計時器回呼、Task.Run、HttpClient 的連線建立都排不到執行緒;
/// 子程序(主控程序)也分不到 CPU。Windows 取樣:排進集區到開始執行等了 735 ms(+105 s、ThreadCount 8 時,不只程序剛啟動)、計時器晚 2252 ms,
/// 而 Abort()/Cancel() 本身 0–1 ms;Linux 最壞排程:VHF DisposeAsync 由平常 1–2 ms 變成 0.6–1.1 s、AcceptLoop 錄影上傳端案例最長 1.5 s(都沒有到上限)。
/// </para>
/// <para>
/// 兩道防線:第一道是測試組件提高集區下限(<see cref="TestThreadPoolFloor"/>,處理同程序的集區飢餓;Linux 最壞排程下 VHF DisposeAsync 最長 18 ms(下限 16)、AcceptLoop 錄影上傳端案例最長 347 ms、其中真的那一個 GET 最長 103 ms(下限 32));
/// 第二道是這個 collection(量牆上時間的類別不和其他類別同時跑,也處理「主控程序是另一個程序、要的是 CPU」那一半)。
/// 兩道都不保證不再發生(機器本身慢、其他程序搶 CPU 仍可能);上限與測試條件都沒有改,只改「在什麼條件下、什麼時候跑」。產品(船上的主控程序)沒有這種同程序的鄰居。
/// </para>
/// <para>
/// <c>DisableParallelization = true</c>:xUnit 2.9 先跑完所有可平行的 collection,再一個接一個跑這種 collection;同一個 collection 裡的類別依序執行,
/// 所以這些測試彼此不重疊、也不和其他類別重疊(多數佔用固定埠 8767 / 8768 的主控程序測試也因此不會同時跑)。
/// 新增這類測試時把類別加上 <c>[Collection(WallClockBoundCollection.Name)]</c>,
/// 並**手動**加進 <see cref="WallClockBoundCollectionTests.Members"/>(該測試只檢查清單上的類別;沒有加進清單的新類別它看不到)。
/// </para>
/// </summary>
[CollectionDefinition(Name, DisableParallelization = true)]
public sealed class WallClockBoundCollection
{
    public const string Name = "WallClockBound";
}

/// <summary>
/// 把關(範圍有限):確認 <see cref="Members"/> 清單上的類別仍標著 <see cref="WallClockBoundCollection"/>、名稱能在同一組件找回定義,
/// 而且該定義仍是 DisableParallelization = true(名稱打錯時 xUnit 不報錯,只會默默建一個可平行的同名 collection)。
/// 擋得住「清單上的類別被拿掉 [Collection]、名稱打錯、旗標被改」;**擋不住「新的量牆上時間類別沒有加進清單」** —— 那要靠撰寫與審查時照上面的規則手動加入。
/// </summary>
public class WallClockBoundCollectionTests
{
    /// <summary>量牆上時間上限、必須不平行執行的類別(清查表見 2026-12-05 第二、三步的修正;新增同類測試時加在這裡)。</summary>
    public static readonly Type[] Members =
    {
        typeof(HostGracefulStopTests),        // 主控程序:shutdown ack → 程序結束 ≤ 1.5 s
        typeof(ServerShutdownTests),          // 三個伺服端 DisposeAsync < 5 s
        typeof(VhfRelayTests),                // 2–3 s 的輪詢等待(StationCount、通話紀錄)
        typeof(WebSocketAckTests),            // 2 s / 5 s 的輪詢等待(連線數、停止請求;ReplyGrace 0.3 s 的案例 5 s)
        typeof(SessionInfoRecordTests),       // 停止檔監看:WaitAsync 5 s
        typeof(WebSocketConnectionReleaseTests), // 關閉握手後 5 s 的輪詢等待(Linux)
        typeof(MediaUploadTests),             // 產品逾時設得很短而期待正常路徑不觸發:BodyIdleTimeout 300 ms 後的正常片段應回 200、SessionIdleTimeout 200 ms
        typeof(AcceptLoopResilienceTests),    // CI 失敗(d713dbe);HttpClient / 連線 10 s,一個案例 30 次 GET + RST 再一次 GET((a)(c))
        typeof(ChannelWaitSetTests),          // WaitAsync / 輪詢 10 s((a))
        typeof(HostRecorderSwapTests),        // 送 sessionInfo 的專用執行緒 Join 10 s((a))
        typeof(StateServerMessageLimitTests), // 狀態 WebSocket 1 MiB 上限:取消權杖 30 s、輪詢 10 s,一個案例連續送數十個分段((a)(c);第三十七輪)
    };

    [Fact]
    public void WallClockBoundClasses_AreInTheNonParallelCollection()
    {
        var definition = FindDefinition(typeof(WallClockBoundCollection).Assembly, WallClockBoundCollection.Name);
        Assert.True(definition is not null, $"找不到 [CollectionDefinition(\"{WallClockBoundCollection.Name}\")]");
        Assert.True(DisablesParallelization(definition!), $"{definition!.Name} 應為 DisableParallelization = true");
        foreach (var type in Members)
        {
            var name = CollectionName(type);
            Assert.True(name == WallClockBoundCollection.Name,
                $"{type.Name} 量牆上時間上限,應標 [Collection(WallClockBoundCollection.Name)](目前:{name ?? "沒有 [Collection],自成一個可平行的 collection"})");
            var resolved = FindDefinition(type.Assembly, name!);
            Assert.True(resolved is not null && DisablesParallelization(resolved), $"{type.Name} 的 collection「{name}」在 {type.Assembly.GetName().Name} 裡沒有不平行的定義");
        }
    }

    /// <summary>類別上的 [Collection("…")] 名稱(沒有就回 null)。用 CustomAttributeData 讀建構子參數,不依賴 xUnit 屬性類別的公開成員。</summary>
    internal static string? CollectionName(Type type)
        => type.GetCustomAttributesData()
            .FirstOrDefault(a => a.AttributeType == typeof(CollectionAttribute))?
            .ConstructorArguments.FirstOrDefault().Value as string;

    /// <summary>組件內名稱完全相同的 [CollectionDefinition] 類別(xUnit 也只在同一個組件裡找)。</summary>
    internal static Type? FindDefinition(Assembly assembly, string name)
        => assembly.GetTypes().FirstOrDefault(t => t.GetCustomAttributesData().Any(a =>
            a.AttributeType == typeof(CollectionDefinitionAttribute) && a.ConstructorArguments.FirstOrDefault().Value as string == name));

    internal static bool DisablesParallelization(Type definition)
        => definition.GetCustomAttributesData()
            .Where(a => a.AttributeType == typeof(CollectionDefinitionAttribute))
            .SelectMany(a => a.NamedArguments)
            .Any(n => n.MemberName == nameof(CollectionDefinitionAttribute.DisableParallelization) && n.TypedValue.Value is true);
}
