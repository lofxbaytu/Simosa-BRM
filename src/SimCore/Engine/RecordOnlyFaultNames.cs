namespace SimosaBRM.SimCore.Engine;

/// <summary>
/// 只記錄、但會觸發 BAM 警報的故障名稱(fault-catalogue.json 的 modelled = false、有 alert;第三十三輪)。
/// 核心不改變任何物理或感測器行為,只把名稱放進 faults[];警報目錄(<see cref="Alerts.AlertCatalogue"/>)以故障名稱當警報 id,
/// 所以注入時 <c>AlertManager</c> 依 faults[] 成立警報、清除時解除。
/// 不放在 <see cref="FaultNames"/>:那個檔案只列引擎會改變行為的故障(教官站以 ?raw 讀它,檔內每個常數都會被標成 modelled)。
/// </summary>
public static class RecordOnlyFaultNames
{
    /// <summary>機艙火警(E19):火警偵測系統的煙感警報;BAM alarm、Category B、source fire(不可轉移給機控室)</summary>
    public const string FireAlarmEngineRoom = "fireAlarmEngineRoom";
    /// <summary>貨物加熱系統故障(E21):熱油鍋爐跳脫;BAM warning、Category B、source cargo(不可轉移給機控室;未確認逾時升級成 alarm)</summary>
    public const string CargoHeatingFailure = "cargoHeatingFailure";
}
