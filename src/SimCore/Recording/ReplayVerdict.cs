using System.Text.Json;

namespace SimosaBRM.SimCore.Recording;

/// <summary><see cref="ReplayVerdicts.Decide"/> 的結果種類(ASCII 名稱;跨平台診斷檔 platform-diagnostics-replay.log 直接寫這個名稱)。</summary>
public enum ReplayVerdictKind
{
    /// <summary>指紋相同或紀錄沒有;雜湊、完整性、事件序列都一致(結束碼 0)</summary>
    Consistent,
    /// <summary>指紋不同,但雜湊、完整性、事件序列都一致(結束碼 0)</summary>
    ConsistentFingerprintDiffers,
    /// <summary>指紋相同,雜湊不一致(結束碼 1)</summary>
    HashMismatchSameFingerprint,
    /// <summary>紀錄沒有指紋,雜湊不一致(結束碼 1)</summary>
    HashMismatchNoFingerprint,
    /// <summary>紀錄的指紋無法與本機比較(格式不正確或引數表版本不同),雜湊不一致(結束碼 1;判讀同「紀錄沒有」那一列,提示不同;審查後修正 F-B)</summary>
    HashMismatchFingerprintIncomparable,
    /// <summary>指紋相同或紀錄沒有,雜湊一致,但完整性或事件序列不一致(結束碼 1;與第四十輪之前相同)</summary>
    IntegrityOrEventsMismatch,
    /// <summary>指紋不同,完整性與事件序列一致、雜湊不同 —— 預期(結束碼 0)</summary>
    ExpectedHashDifference,
    /// <summary>指紋不同,完整性或事件序列不一致(結束碼 1)</summary>
    MismatchFingerprintDiffers,
}

/// <summary>重播判讀:結束碼、結果行(主控台的「結果:…」一行)與其後的提示行。</summary>
public sealed record ReplayVerdict(ReplayVerdictKind Kind, int ExitCode, string ResultLine, IReadOnlyList<string> Hints);

/// <summary>
/// <c>--replay</c> 的判定(第四十輪;docs/design/testing.md 2.1 的判定表)。純函式:輸入完整性、狀態雜湊、事件序列與數學函式指紋的比對結果,
/// 輸出結束碼與結果行。指紋不同(錄製的電腦與本機的數學函式不同)時,狀態雜湊不同是預期的:完整性與事件序列一致就以結束碼 0 結束,
/// 結果行寫明「預期」。<c>tools/fixtures/rerecord-core-fixtures.py</c> 只接受 <see cref="AllConsistent"/> 這一行(逐字相同)。
/// </summary>
public static class ReplayVerdicts
{
    /// <summary>第一列(同一台機器或同一套數學函式;舊紀錄沒有指紋時也是這一行):與第四十輪之前相同</summary>
    public const string AllConsistent = "結果:狀態雜湊、完整性與事件序列一致";
    /// <summary>指紋不同而雜湊仍一致(結果行與 <see cref="AllConsistent"/> 不同字,夾具工具不接受)</summary>
    public const string AllConsistentFingerprintDiffers = "結果:狀態雜湊、完整性與事件序列一致(數學函式指紋與錄製的電腦不同,雜湊仍一致)";
    /// <summary>雜湊一致,完整性或事件序列不一致(與第四十輪之前相同)</summary>
    public const string HashOkButIntegrityOrEvents = "結果:狀態雜湊一致,但完整性或事件序列不一致";
    /// <summary>雜湊不一致(與第四十輪之前相同)</summary>
    public const string HashMismatch = "結果:狀態雜湊不一致";
    /// <summary>指紋不同、完整性與事件序列一致、雜湊不同(結束碼 0)</summary>
    public const string ExpectedHashDifference = "結果:完整性與事件序列一致;狀態雜湊不同 —— 預期(錄製的電腦與本機的數學函式不同)";
    /// <summary>指紋不同、雜湊一致,完整性或事件序列不一致</summary>
    public const string FingerprintDiffersHashOkButIntegrityOrEvents = "結果:狀態雜湊一致,但完整性或事件序列不一致(數學函式指紋不同;可能是數學函式的差異造成,也可能不是)";
    /// <summary>指紋不同、雜湊不同,完整性或事件序列也不一致</summary>
    public const string FingerprintDiffersAllMismatch = "結果:完整性或事件序列不一致,狀態雜湊也不同(數學函式指紋不同;可能是數學函式的差異造成,也可能不是)";

    public const string HintSameFingerprint = "提示:指紋相同而雜湊不同:不是已知的數學函式差異(也可能是取樣範圍外的差異;在兩台電腦各執行 --self-check 比對確定性代碼)";
    public const string HintNoFingerprint = "提示:這份紀錄沒有數學函式指紋;錄製的電腦若與本機的作業系統不同,雜湊不同是預期的(docs/design/testing.md 2.1)";
    public const string HintIncomparableFingerprint = "提示:紀錄的數學函式指紋無法與本機比較(引數表版本不同或格式不正確),無法判斷雜湊不同是不是數學函式的差異造成(在兩台電腦各執行 --self-check 比對確定性代碼;docs/design/testing.md 2.1.2)";

    /// <param name="fingerprintMatches">紀錄標頭的指紋與本機相同 true、不同 false、紀錄沒有或無法比較 null</param>
    /// <param name="fingerprintIncomparable">紀錄有指紋但無法與本機比較(<see cref="Platform.MathFingerprintComparison.Malformed"/>、
    /// <see cref="Platform.MathFingerprintComparison.VersionDiffers"/>;此時 <paramref name="fingerprintMatches"/> 為 null):判讀同「紀錄沒有」,
    /// 只有雜湊不一致時的提示不同(審查後修正 F-B:不可以把雜湊不同判成「預期」)</param>
    public static ReplayVerdict Decide(bool integrityOk, bool hashMatches, bool eventsMatch, bool? fingerprintMatches, bool fingerprintIncomparable = false)
    {
        var integrityAndEvents = integrityOk && eventsMatch;
        if (fingerprintMatches == false)
        {
            if (!integrityAndEvents)
                return hashMatches
                    ? new(ReplayVerdictKind.MismatchFingerprintDiffers, 1, FingerprintDiffersHashOkButIntegrityOrEvents, Array.Empty<string>())
                    : new(ReplayVerdictKind.MismatchFingerprintDiffers, 1, FingerprintDiffersAllMismatch, Array.Empty<string>());
            return hashMatches
                ? new(ReplayVerdictKind.ConsistentFingerprintDiffers, 0, AllConsistentFingerprintDiffers, Array.Empty<string>())
                : new(ReplayVerdictKind.ExpectedHashDifference, 0, ExpectedHashDifference, Array.Empty<string>());
        }
        if (!hashMatches)
            return fingerprintMatches == true
                ? new(ReplayVerdictKind.HashMismatchSameFingerprint, 1, HashMismatch, new[] { HintSameFingerprint })
                : fingerprintIncomparable
                    ? new(ReplayVerdictKind.HashMismatchFingerprintIncomparable, 1, HashMismatch, new[] { HintIncomparableFingerprint })
                    : new(ReplayVerdictKind.HashMismatchNoFingerprint, 1, HashMismatch, new[] { HintNoFingerprint });
        return integrityAndEvents
            ? new(ReplayVerdictKind.Consistent, 0, AllConsistent, Array.Empty<string>())
            : new(ReplayVerdictKind.IntegrityOrEventsMismatch, 1, HashOkButIntegrityOrEvents, Array.Empty<string>());
    }
}

/// <summary>評估摘要 JSON 的比對(指紋不同時數值以相對容差比:最後位元的差異不該被報成不一致)。</summary>
public static class SummaryComparison
{
    /// <summary>指紋不同時使用的相對容差</summary>
    public const double RelativeTolerance = 1e-9;

    /// <summary>
    /// 兩份 JSON 結構相同(物件的鍵與順序、陣列長度、字串、布林、null 逐一相同),數值 a、b 滿足 a == b 或 |a − b| ≤ <paramref name="relativeTolerance"/> · max(|a|, |b|)。
    /// </summary>
    public static bool EqualWithin(string a, string b, double relativeTolerance)
    {
        using var da = JsonDocument.Parse(a);
        using var db = JsonDocument.Parse(b);
        return Equal(da.RootElement, db.RootElement, relativeTolerance);
    }

    private static bool Equal(JsonElement a, JsonElement b, double tol)
    {
        if (a.ValueKind != b.ValueKind) return false;
        switch (a.ValueKind)
        {
            case JsonValueKind.Object:
            {
                var pa = a.EnumerateObject().ToList();
                var pb = b.EnumerateObject().ToList();
                if (pa.Count != pb.Count) return false;
                for (var i = 0; i < pa.Count; i++)
                    if (pa[i].Name != pb[i].Name || !Equal(pa[i].Value, pb[i].Value, tol)) return false;
                return true;
            }
            case JsonValueKind.Array:
            {
                if (a.GetArrayLength() != b.GetArrayLength()) return false;
                using var ea = a.EnumerateArray();
                using var eb = b.EnumerateArray();
                while (ea.MoveNext() && eb.MoveNext())
                    if (!Equal(ea.Current, eb.Current, tol)) return false;
                return true;
            }
            case JsonValueKind.Number:
            {
                if (a.GetRawText() == b.GetRawText()) return true;
                var x = a.GetDouble();
                var y = b.GetDouble();
                return x == y || Math.Abs(x - y) <= tol * Math.Max(Math.Abs(x), Math.Abs(y));
            }
            case JsonValueKind.String:
                return a.GetString() == b.GetString();
            default:
                return true; // True / False / Null:ValueKind 相同即相同
        }
    }
}
