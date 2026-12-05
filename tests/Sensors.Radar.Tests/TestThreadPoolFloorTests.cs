using Xunit;

namespace SimosaBRM.Sensors.Radar.Tests;

/// <summary>
/// 把關:<see cref="TestThreadPoolFloor"/> 的 [ModuleInitializer] 確實在測試之前執行、集區下限(工作執行緒與 I/O 完成執行緒)至少 <see cref="TestThreadPoolFloor.Minimum"/>。
/// 拿掉初始化程式(或它沒有被執行)時,下限是預設的核心數 / 1,這個測試會失敗。原因見 <see cref="TestThreadPoolFloor"/>。
/// </summary>
public class TestThreadPoolFloorTests
{
    [Fact]
    public void ModuleInitializer_RaisedTheThreadPoolMinimum()
    {
        ThreadPool.GetMinThreads(out var workers, out var io);
        Assert.True(TestThreadPoolFloor.Applied,
            $"測試組件的 [ModuleInitializer] TestThreadPoolFloor.Raise 沒有執行或 SetMinThreads 失敗(目前下限 工作 {workers} / I/O {io})");
        Assert.True(workers >= TestThreadPoolFloor.Minimum && io >= TestThreadPoolFloor.Minimum,
            $"執行緒集區下限應 ≥ {TestThreadPoolFloor.Minimum}(目前 工作 {workers} / I/O {io};設定前 {TestThreadPoolFloor.WorkersBefore} / {TestThreadPoolFloor.IoBefore})");
    }
}
