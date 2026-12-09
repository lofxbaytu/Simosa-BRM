using SimosaBRM.SimCore.Contracts;
using SimosaBRM.SimCore.Ship;

namespace SimosaBRM.SimCore.Host;

/// <summary>指令列參數。</summary>
public sealed class HostOptions
{
    public string? Ship { get; set; }
    public LoadingCondition? Loading { get; set; }
    public string Scenario { get; set; } = "data/scenarios/E01_baseline.yaml";
    public bool Record { get; set; }
    public string? Replay { get; set; }
    public int Port { get; set; } = 8765;
    public bool EnableWebSocket { get; set; } = true;
    public bool EnableUdpBus { get; set; } = true;
    public bool EnableNmea { get; set; } = true;
    public string MulticastGroup { get; set; } = "239.255.70.1";
    public int MulticastPort { get; set; } = 7001;
    public int NmeaPort { get; set; } = 10110;
    public string NmeaMulticastGroup { get; set; } = "239.192.0.1";
    public int NmeaMulticastPort { get; set; } = 60001;
    /// <summary>額外的 NMEA 單播端點(--nmea-target ip:port,可重複;例如教官筆電 192.168.77.21:10110 的 OpenCPN;config/opencpn/README.md)</summary>
    public List<System.Net.IPEndPoint> NmeaTargets { get; } = new();
    /// <summary>NMEA 送出 socket 綁定的本機位址(--nmea-bind;多播由該介面送出,直連介面 192.168.77.11);null = 依路由表</summary>
    public System.Net.IPAddress? NmeaBind { get; set; }
    /// <summary>同時把送出的 NMEA 句型寫到檔案(--nmea-file;須在專案資料夾內;驗收 nmea_check 與 OpenCPN 離線重播);null = 不寫</summary>
    public string? NmeaFile { get; set; }
    /// <summary>內建 VHF 角色扮演頻道(VhfRelayServer;ws://0.0.0.0:8767/;--no-vhf 關閉;docs/design/vhf-roleplay.md)</summary>
    public bool EnableVhf { get; set; } = true;
    public int VhfPort { get; set; } = 8767;
    public double? TimeScale { get; set; }
    /// <summary>模擬秒數到達後自動結束(0 = 不限)</summary>
    public double Duration { get; set; }
    /// <summary>擱淺 / 碰撞自動凍結(預設開;--no-auto-freeze 關;寫進紀錄標頭 autoFreeze;第四十四輪,EngineOptions.AutoFreeze)</summary>
    public bool AutoFreeze { get; set; } = true;
    /// <summary>動力學模型:mmg(預設,讀 data/ships/&lt;ID&gt;/coefficients.&lt;loading&gt;.json)或 placeholder(Nomoto 暫代)</summary>
    public string Dynamics { get; set; } = "mmg";
    /// <summary>公司程序參數集(預設 data/parameters/company-procedures.yaml;情境 assessment.parameterSet 可指定)</summary>
    public string? Parameters { get; set; }
    /// <summary>只做情境靜態檢查(規劃書第 9.1 節自動檢查)後結束</summary>
    public bool Validate { get; set; }
    /// <summary>重播時以目前的試俥目標檔與 --parameters 的參數集(可省略)重新評分(物理/交通/時間表仍依紀錄原情境重播,雜湊與事件序列不變;只有評估模組以新門檻重算 summary)</summary>
    public bool Rescore { get; set; }
    /// <summary>紀錄檔路徑(--record 可帶路徑;未給時 build/records/&lt;yyyyMMdd-HHmmss&gt;-&lt;scenario&gt;.jsonl)</summary>
    public string? RecordPath { get; set; }
    /// <summary>重播時把紀錄的 radarControl 行重放到雷達服務的重播接收端(根 URL;null = 不嘗試;預設 ws://127.0.0.1:8766/)</summary>
    public string? RadarReplayUrl { get; set; } = "ws://localhost:8766/";
    /// <summary>停止檔路徑(--stop-file;null = 預設 build/run/simcore.stop;必須在專案資料夾內);存在即如同 Ctrl+C 正常結束並刪除</summary>
    public string? StopFile { get; set; }
    /// <summary>--no-stop-file:不輪詢停止檔</summary>
    public bool EnableStopFile { get; set; } = true;
    /// <summary>練習錄影上傳端(MediaUploadServer;http://0.0.0.0:8768/;--no-media 關閉;docs/design/screen-recording.md)</summary>
    public bool EnableMedia { get; set; } = true;
    public int MediaPort { get; set; } = MediaUploadServer.DefaultPort;
    /// <summary>錄影檔目錄(--media-dir;null = 預設 build/records/media;必須在專案資料夾內)</summary>
    public string? MediaDir { get; set; }
    /// <summary>每段錄影的上傳上限(MB;--media-max-mb,預設 2048);超過即回 413 停止接收並在旁檔標 truncated</summary>
    public long MediaMaxMb { get; set; } = MediaUploadServer.DefaultMaxMb;
    public bool Help { get; set; }
    /// <summary>
    /// --self-check:確定性自我檢查(環境、數學函式指紋、三個引擎探針、確定性代碼;不開任何埠、不連網路)後結束;
    /// 報告檔預設 build/records/self-check/self-check-&lt;UTC&gt;.txt(docs/ops/確定性自我檢查.md)
    /// </summary>
    public bool SelfCheck { get; set; }
    /// <summary>--out &lt;路徑&gt;:--self-check 的報告檔路徑(相對路徑以專案根目錄為準;本機資料守則同 --record)</summary>
    public string? OutPath { get; set; }

    public const string Usage = """
        用法:SimosaBRM.SimCore.Host [選項]
          --ship FSB1|FSB2            覆寫情境的自船
          --loading full|ballast|intermediate
          --scenario <path.yaml>      情境檔(預設 data/scenarios/E01_baseline.yaml)
          --record [<file.jsonl>]     紀錄到 build/records/<yyyyMMdd-HHmmss>-<scenario>.jsonl(或指定路徑;loadScenario 切換情境時另開新檔)
                                      (相對路徑以專案根目錄為準;在根目錄外而且位於 Windows 系統磁碟 C: 時拒絕(結束碼 2),
                                      經同意後設環境變數 SIMOSA_ALLOW_SYSTEM_DRIVE=1 才照做)
          --replay <file.jsonl>       離線重播紀錄並比對狀態雜湊、事件序列與 summary(不啟動網路)
          --parameters <path.yaml>    公司程序參數集(預設 data/parameters/company-procedures.yaml 或情境 assessment.parameterSet)
          --validate                  只做情境靜態檢查(列出 error/warning)後結束
          --rescore                   與 --replay 併用:以目前的試俥目標檔與 --parameters 的參數集(未給則沿用紀錄標頭參數值)重新評分
                                      (雜湊與事件序列不變,只重算 summary;未加 --rescore 時優先使用紀錄標頭的目標值)
          --radar ws://localhost:8766/ 與 --replay 併用:雷達服務已連線時依紀錄 radarControl 行的時刻把學員雷達操作重放到雷達服務
                                      (ws://…/radar/replay;同時以 --port 推送狀態、依 --timescale 即時步調讓雷達畫面重現;無連線則略過並記 note)
          --no-radar                  重播時不嘗試連線雷達服務
          --port 8765                 WebSocket 埠(ws://0.0.0.0:8765)
          --timescale 1               初始時間倍率(0.1–10)
          --duration <秒>             模擬時間到達後自動結束(煙霧測試用;擱淺 / 碰撞自動凍結或練習結束後模擬時間不再前進,要停用 Ctrl+C 或停止檔)
          --no-auto-freeze            不做擱淺 / 碰撞自動凍結(預設開:擱淺、與目標船碰撞、碰觸碼頭時模擬自動凍結,教官站按恢復繼續;
                                      紀錄標頭寫 autoFreeze,--replay 依標頭,舊紀錄 = 關)
          --stop-file <路徑>          停止檔(預設 build/run/simcore.stop;須在專案資料夾內):每秒檢查,存在即刪除並如同 Ctrl+C 正常結束
                                      (寫完紀錄 footer);tools/launch/stop-all.* 以此在 Windows 上優雅停止。--no-stop-file 關閉
          --dynamics mmg|placeholder  動力學模型(預設 mmg:MMG 完整模型,係數 data/ships/<ID>/coefficients.<loading>.json)
          --no-ws | --no-udp | --no-nmea
          --vhf-port 8767             內建 VHF 角色扮演頻道的 WebSocket 埠(ws://0.0.0.0:8767;學員站/教官站 PTT 語音、文字、DSC 轉送;
                                      通話/文字/DSC 寫紀錄 vhf 行、不進雜湊);--no-vhf 關閉
          --media-port 8768           練習錄影上傳端(http://0.0.0.0:8768/media/…;教官站 getDisplayMedia + MediaRecorder 的片段即時上傳,
                                      寫成 build/records/media/<mediaId>.webm 與 .json 旁檔;只接受本機/直連網段);--no-media 關閉
          --media-dir <目錄>          錄影檔目錄(預設 build/records/media;須在專案資料夾內)
          --media-max-mb 2048         每段錄影的上傳上限(MB);超過即回 413 停止接收、旁檔標 truncated
          --multicast 239.255.70.1:7001     狀態匯流排多播群組
          --nmea-port 10110                 NMEA 單播埠(127.0.0.1,OpenCPN 預設)
          --nmea-multicast 239.192.0.1:60001
          --nmea-target <ip:port>           額外的 NMEA 單播端點(可重複;教官筆電 OpenCPN 192.168.77.21:10110;config/opencpn/README.md)
          --nmea-bind <ip>                  NMEA 送出 socket 綁定的本機位址,多播由該介面送出(船上直連介面 192.168.77.11)
          --nmea-file <路徑>                同時把送出的 NMEA 句型寫檔(每句 CR LF;須在專案資料夾內,例如 build/nmea/E05.nmea;
                                            供 uv run python -m simosa_brm.nmea_check --file 檢驗與 OpenCPN VDR 外掛離線重播;--no-nmea 時只寫檔)
          --self-check [--out <路徑>] 確定性自我檢查後結束(不開任何埠、不連網路):印出環境、數學函式指紋、引擎探針與確定性代碼,
                                      報告檔寫到 build/records/self-check/self-check-<UTC>.txt(或 --out 指定;規則同 --record)。
                                      兩台電腦各跑一次比對確定性代碼(docs/ops/確定性自我檢查.md);結束碼 0(缺少情境檔時代碼標「不完整」),其他錯誤 2
          -h | --help
        """;

    public static HostOptions Parse(string[] args)
    {
        var o = new HostOptions();
        for (var i = 0; i < args.Length; i++)
        {
            var a = args[i];
            string Next() => i + 1 < args.Length ? args[++i] : throw new ArgumentException($"{a} 需要參數值");
            switch (a)
            {
                case "--ship": o.Ship = Next(); break;
                case "--loading": o.Loading = Enum.Parse<LoadingCondition>(Next(), ignoreCase: true); break;
                case "--scenario": o.Scenario = Next(); break;
                case "--record":
                    o.Record = true;
                    if (i + 1 < args.Length && !args[i + 1].StartsWith("--", StringComparison.Ordinal)) o.RecordPath = args[++i];
                    break;
                case "--parameters": o.Parameters = Next(); break;
                case "--validate": o.Validate = true; break;
                case "--rescore": o.Rescore = true; break;
                case "--replay": o.Replay = Next(); break;
                case "--radar": o.RadarReplayUrl = Next(); break;
                case "--no-radar": o.RadarReplayUrl = null; break;
                case "--port": o.Port = int.Parse(Next()); break;
                case "--timescale": o.TimeScale = double.Parse(Next(), System.Globalization.CultureInfo.InvariantCulture); break;
                case "--duration": o.Duration = double.Parse(Next(), System.Globalization.CultureInfo.InvariantCulture); break;
                case "--no-auto-freeze": o.AutoFreeze = false; break;
                case "--stop-file": o.StopFile = Next(); break;
                case "--no-stop-file": o.EnableStopFile = false; break;
                case "--media-port": o.MediaPort = int.Parse(Next()); break;
                case "--no-media": o.EnableMedia = false; break;
                case "--media-dir": o.MediaDir = Next(); break;
                case "--media-max-mb":
                    o.MediaMaxMb = long.Parse(Next(), System.Globalization.CultureInfo.InvariantCulture);
                    if (o.MediaMaxMb <= 0) throw new ArgumentException($"--media-max-mb 須大於 0:{o.MediaMaxMb}");
                    break;
                case "--dynamics":
                    o.Dynamics = Next().ToLowerInvariant();
                    if (o.Dynamics is not ("mmg" or "placeholder")) throw new ArgumentException($"--dynamics 須為 mmg 或 placeholder:{o.Dynamics}");
                    break;
                case "--no-ws": o.EnableWebSocket = false; break;
                case "--no-udp": o.EnableUdpBus = false; break;
                case "--no-nmea": o.EnableNmea = false; break;
                case "--vhf-port": o.VhfPort = int.Parse(Next()); break;
                case "--no-vhf": o.EnableVhf = false; break;
                case "--multicast": (o.MulticastGroup, o.MulticastPort) = SplitEndpoint(Next(), o.MulticastPort); break;
                case "--nmea-port": o.NmeaPort = int.Parse(Next()); break;
                case "--nmea-multicast": (o.NmeaMulticastGroup, o.NmeaMulticastPort) = SplitEndpoint(Next(), o.NmeaMulticastPort); break;
                case "--nmea-target":
                {
                    var (host, port) = SplitEndpoint(Next(), o.NmeaPort);
                    if (!System.Net.IPAddress.TryParse(host, out var ip)) throw new ArgumentException($"--nmea-target 需要 ip:port(IPv4 位址,不解析主機名稱):{host}");
                    o.NmeaTargets.Add(new System.Net.IPEndPoint(ip, port));
                    break;
                }
                case "--nmea-bind":
                {
                    var v = Next();
                    if (!System.Net.IPAddress.TryParse(v, out var ip)) throw new ArgumentException($"--nmea-bind 需要本機 IP 位址:{v}");
                    o.NmeaBind = ip;
                    break;
                }
                case "--nmea-file": o.NmeaFile = Next(); break;
                case "--self-check": o.SelfCheck = true; break;
                case "--out": o.OutPath = Next(); break;
                case "-h": case "--help": o.Help = true; break;
                default: throw new ArgumentException($"未知參數:{a}\n{Usage}");
            }
        }
        if (o.OutPath is not null && !o.SelfCheck) throw new ArgumentException("--out 只能與 --self-check 併用");
        return o;
    }

    /// <summary>
    /// --self-check 報告檔的完整路徑:--out 給了就依 --record 的規則(相對路徑以 <paramref name="root"/> 為準;在根目錄外而且位於 Windows 系統磁碟時
    /// 丟 <see cref="LocalDataRejectedException"/>);沒給則為 <c>&lt;root&gt;/build/records/self-check/self-check-&lt;yyyyMMdd-HHmmss&gt;Z.txt</c>(安裝版在安裝資料夾內)。
    /// </summary>
    public string ResolveSelfCheckOutPath(string root, LocalDataEnvironment env, DateTime utcNow, Action<string>? notice = null)
        => OutPath is { } op
            ? LocalDataGuard.Require("--out", op, root, new[] { root }, env, notice)
            : Path.Combine(RepositoryPaths.RecordsDirectory(root), "self-check", $"self-check-{utcNow.ToUniversalTime().ToString("yyyyMMdd-HHmmss", System.Globalization.CultureInfo.InvariantCulture)}Z.txt");

    /// <summary>
    /// --record 的完整路徑(null = 未指定路徑,用預設 build/records/…,在根目錄內):相對路徑以 <paramref name="root"/>(專案根目錄)為準;
    /// 在根目錄外而且位於 Windows 系統磁碟時丟 <see cref="LocalDataRejectedException"/>(本機資料守則;docs/ops/本機資料位置.md 第 4 節),
    /// 設了 SIMOSA_ALLOW_SYSTEM_DRIVE=1 則照做並以 <paramref name="notice"/> 提醒。
    /// </summary>
    public string? ResolveRecordPath(string root, LocalDataEnvironment env, Action<string>? notice = null)
        => RecordPath is { } rp ? LocalDataGuard.Require("--record", rp, root, new[] { root }, env, notice) : null;

    private static (string, int) SplitEndpoint(string s, int defaultPort)
    {
        var idx = s.LastIndexOf(':');
        return idx < 0 ? (s, defaultPort) : (s[..idx], int.Parse(s[(idx + 1)..]));
    }
}
