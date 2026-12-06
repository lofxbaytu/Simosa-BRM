using SimosaBRM.SimCore.Ship;

namespace SimosaBRM.SimCore.Physics;

/// <summary>
/// 主機起動空氣(規劃書第 6.2 節「主機/推進控制:啟動空氣次數上限」;第三十八輪,使用者 2026-12-05 決定「擋下 + 自動補氣 + 警報」)。
/// 剩餘次數以「次」計(沒有模擬空氣瓶壓力 bar):上限 = particulars <c>engine.maxConsecutiveStarts</c>(No.1 交船文件 19 次),
/// 缺值時用 <see cref="AssumedMaxConsecutiveStarts"/>(No.2 海報欄位空白;ASSUMED,不寫回 particulars)。
/// 消耗依下令計算(由停俥起動或換向各 1 次,engineStartFailure 的每次起動失敗各 1 次 —— 含造成封鎖的第 3 次失敗,照修改前的算法);剩 0 時需要起動的車令照收、主機不點火(點火閘;
/// <see cref="ActuatorModel.StartAirUnpaid"/>);空壓機以整數累加器連續補回,從 0 補滿 <see cref="RefillSeconds"/> 秒;
/// 剩餘 ≤ <see cref="LowThreshold"/> 時中央警報面板 <c>startAirLow</c>。C#、Python 參考實作與網頁的上限常數須一致(Python 不模擬消耗與補氣)。
/// </summary>
public static class StartingAir
{
    /// <summary>
    /// particulars 沒有 <c>maxConsecutiveStarts</c> 時的上限(ASSUMED:沿用 No.1 交船文件的 19 次;No.2 主機規格書與海報的連續起動次數欄位空白,
    /// 未經船上確認)。Python <c>mmg.ASSUMED_MAX_CONSECUTIVE_STARTS</c> 與網頁 <c>ship-config.ts</c> 的同名常數須相同。
    /// </summary>
    public const int AssumedMaxConsecutiveStarts = 19;

    /// <summary>
    /// 空壓機由 0 補滿起動空氣所需秒數(ASSUMED 3600 s:船級規範要求空壓機能在 1 小時內把空氣瓶由大氣壓充滿;未經船上確認)。
    /// 每 3600 / 上限 秒補回 1 次(FSB1 19 次約 189.5 s);不新增船舶資料或契約欄位。
    /// </summary>
    public const int RefillSeconds = 3600;

    /// <summary>上限:particulars <c>engine.maxConsecutiveStarts</c>(&gt; 0);缺值或不合理(≤ 0)時 <see cref="AssumedMaxConsecutiveStarts"/>。</summary>
    public static int Capacity(ShipParticulars ship) => ship.Engine.MaxConsecutiveStarts is { } n && n > 0 ? n : AssumedMaxConsecutiveStarts;

    /// <summary>上限是否為假設值(particulars 缺值)。</summary>
    public static bool CapacityAssumed(ShipParticulars ship) => ship.Engine.MaxConsecutiveStarts is not > 0;

    /// <summary>低壓警報門檻:剩餘 ≤ ceil(上限 / 3) 時成立(ASSUMED 1/3;FSB1、FSB2 都是 7)。上限 1 時門檻 1(滿的時候也成立)。</summary>
    public static int LowThreshold(int capacity) => (capacity + 2) / 3;

    /// <summary>
    /// 補氣一步(每 tick 一次,整數運算、無浮點):剩餘低於上限時累加器加上限,累加器 ≥ <see cref="RefillSeconds"/> × 每秒步數時減去該值、剩餘加 1;
    /// 補滿時累加器歸零。回傳新的 (剩餘, 累加器)。
    /// </summary>
    public static (int Remaining, long Accumulator) Refill(int remaining, long accumulator, int capacity, int stepsPerSecond)
    {
        if (remaining >= capacity) return (remaining, 0);
        accumulator += capacity;
        var full = (long)RefillSeconds * stepsPerSecond;
        if (accumulator >= full)
        {
            accumulator -= full;
            remaining++;
            if (remaining >= capacity) accumulator = 0;
        }
        return (remaining, accumulator);
    }
}
