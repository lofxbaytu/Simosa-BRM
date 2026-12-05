using System.Reflection;
using Xunit;

namespace SimosaBRM.Sensors.Radar.Tests;

/// <summary>
/// 「量牆上時間上限」的測試類別放在這個不平行的 collection。規則(2026-12-05 第三步):符合任一項就放進來 ——
/// (a) 以牆上時間當失敗判定(對耗時斷言上限、子程序限時、Task.Delay / WaitAsync / Join / 輪詢迴圈 / HttpClient.Timeout / 取消權杖逾時),而上限 ≤ 10 s;
/// (b) 上限不到平常耗時的 20 倍;
/// (c) 一個案例裡對程序內的伺服端 / 佇列連續做很多次往返(每次都要排到執行緒集區),整段只有一個上限(往返越多,碰上集區飢餓的機會越多;CI 上 AcceptLoop 的那一次實際卡在連線建立,這一條是預防性的);
/// 以及把受測程式的逾時設得很短(≤ 1 s)、卻期待正常路徑不被它打斷的。純 CPU、沒有牆上時間上限的類別不要放(會把整套測試拖慢)。
/// 有 CI 失敗證據的類別一律放。
/// <para>
/// 原因(2026-12-05 Windows CI,4 核心的 runner,三次失敗、三個不同的測試,都在 tests/SimCore.Tests):46da87a 的 HostGracefulStopTests ack → 結束 1624 ms(上限 1.5 s)、
/// 46da87a 重跑的 ServerShutdownTests VHF DisposeAsync 超過 5 s、d713dbe 的 AcceptLoopResilienceTests 健康檢查 GET 超過 HttpClient 的 10 s;同一份程式重跑都通過。
/// 推定(Windows 上沒有重現):xUnit 2.9 把同步的測試本體跑在執行緒集區上,和其他類別平行時,集區被吃 CPU 的測試佔住(預設下限 = 核心數,之後約每 0.5 s 才多一條),
/// 同程序的伺服端接續、計時器、HttpClient 都排不到執行緒;子程序(主控程序)也分不到 CPU —— 量到的是鄰居,不是受測程式。
/// 兩道防線:第一道是測試組件提高集區下限(<see cref="TestThreadPoolFloor"/>,處理同程序的集區飢餓);第二道是這個 collection(也處理「子程序要的是 CPU」那一半)。
/// 兩道都不保證不再發生(機器本身慢、其他程序搶 CPU 仍可能);上限與測試條件都沒有改,只改「在什麼條件下、什麼時候跑」。
/// </para>
/// <c>DisableParallelization = true</c>:可平行的類別全部跑完後,這裡的類別才一個接一個執行。新增同類測試時加上 <c>[Collection(WallClockBoundCollection.Name)]</c>
/// 並**手動**加進 <see cref="WallClockBoundCollectionTests.Members"/>(該測試只檢查清單上的類別;沒有加進清單的新類別它看不到)。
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
        typeof(ServerShutdownTests),             // RadarWebSocketServer.DisposeAsync < 5 s
        typeof(MultiClientRangeTests),           // 三量程每圈處理(牆上時間)< 掃描週期;SpinUntil 5 s
        typeof(WebSocketConnectionReleaseTests), // 關閉握手後 5 s 的輪詢等待
        typeof(RadarServerBoundsTests),          // WaitAsync / 輪詢 / HttpClient 10 s((a))
        typeof(WebSocketEndToEndTests),          // 一個案例對程序內的雷達伺服端連續收送很多幀,整段一個 60 s / 20 s 上限((c))
        typeof(AisOnlyAndReplayTests),           // 同上:重播端與顯示端連續往返,整段一個 60 s 上限((c))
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

    private static string? CollectionName(Type type)
        => type.GetCustomAttributesData()
            .FirstOrDefault(a => a.AttributeType == typeof(CollectionAttribute))?
            .ConstructorArguments.FirstOrDefault().Value as string;

    private static Type? FindDefinition(Assembly assembly, string name)
        => assembly.GetTypes().FirstOrDefault(t => t.GetCustomAttributesData().Any(a =>
            a.AttributeType == typeof(CollectionDefinitionAttribute) && a.ConstructorArguments.FirstOrDefault().Value as string == name));

    private static bool DisablesParallelization(Type definition)
        => definition.GetCustomAttributesData()
            .Where(a => a.AttributeType == typeof(CollectionDefinitionAttribute))
            .SelectMany(a => a.NamedArguments)
            .Any(n => n.MemberName == nameof(CollectionDefinitionAttribute.DisableParallelization) && n.TypedValue.Value is true);
}
