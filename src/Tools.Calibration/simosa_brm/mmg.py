"""3 自由度 MMG 船舶運動模型(規劃書 6.2;Yasukawa & Yoshimura 2015 式 (1) 至 (3))。

- 船舯座標,狀態 u(縱向)、v_m(橫向,右正)、r(艏搖,右轉正);內部一律 SI 與弧度。
- 固定步長 RK4(預設 0.02 s = 50 Hz,規劃書 5.3);所有狀態含致動器(舵、軸轉速、側推)一併積分。
- 均勻流以「相對水速」處理:u、v_m 為對水速度,對地位置積分時加上流速向量(均勻定常流時嚴格成立)。
- 確定性:純 Python 浮點運算;唯一的亂數是陣風係數,由情境種子的 ``random.Random(seed)`` 每秒抽一次
  (與 C# SimulationEngine.Advance 相同;gustiness = 0 時係數恆為 1 但仍抽號,使快照的亂數計數一致)。
  相同輸入序列 → 相同狀態雜湊(``state_hash``)。
- 故障(與 src/SimCore/Engine/FaultNames.cs 相同):``steeringGear`` 舵角停在目前位置(emergency 操舵除外)、``mainEngine`` 轉速衰減到 0 且
  engine.state = failed、``bowThruster`` 側推令視為 0、``steeringFuOnly`` 隨動迴路失效(fu / autopilot 動不了舵,nfu / emergency 可動)、
  ``steeringPumpFailure`` 舵機速率減半;其餘名稱只記錄並廣播。
- 操舵模式(規劃書第 7.2 節;情境引擎設計 D32、D35;語意與 C# ``SimulationEngine`` 相同):fu(隨動,預設)/ nfu(推桿 port/starboard/stop,
  舵以舵機速率走向滿舵或停在原處)/ autopilot(⇔ 自動舵啟用)/ emergency(應急操舵:速率降低、舵機故障時仍可動、不可接自動舵);
  舵機泵 "1" / "2" / "both" 依 particulars 單/雙泵轉舵時間換算速率。非預設模式/泵才加入狀態雜湊(舊情境雜湊不變)。
- 對外狀態欄位依 src/Contracts/state.schema.json(度、節、航向 0–360、舵右正、ROT 度/分)。
- 外力(拖船、錨與錨鏈、碰墊/碼頭硬接觸/繫纜、岸壁效應;``external.py``,與 C# ``Physics/External`` 逐式對應):
  RK4 每個階段以該階段狀態重算後加入 X/Y/N(C# ``Rk4Integrator.Step(..., IExternalForceField)``);拖船出力在步首、
  錨/泊位跨步狀態在步末更新。只在情境使用(有拖船/泊位、錨曾被使用、有岸壁)時才走含外力的積分並把外力狀態加入雜湊,
  未使用者狀態與雜湊與舊版逐位元相同。
"""

from __future__ import annotations

import copy
import hashlib
import math
import random
import struct
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from collections import deque

from .coefficients import r0_prime
from .depth import DepthZone, zone_depth
from .tide import TideModel
from .current import CurrentModel
from .external import BankEffectModel, Env, ExternalForceModel, Kin, ShipInteractionModel, WaveDriftModel, normalize_heading_deg
from .particulars import GRAVITY, KN_TO_MPS, ShipParticulars
from .propeller import PropellerModel
from .roll import RollModel
from .seakeeping import SeakeepingModel

TWO_PI = 2.0 * math.pi
DEG = math.pi / 180.0
TELEGRAPH_ORDERS = ("EFAS", "FAS", "HAS", "SAS", "DSAS", "STOP", "DSAH", "SAH", "HAH", "FAH", "NAVF")

# 會改變模型行為的故障名稱(src/SimCore/Engine/FaultNames.cs;規劃書第 7.2 節故障目錄)
FAULT_STEERING_GEAR = "steeringGear"  # 舵機故障:舵角停在目前位置
FAULT_MAIN_ENGINE = "mainEngine"  # 主機故障:轉速衰減至 0,engine.state = failed
FAULT_BOW_THRUSTER = "bowThruster"  # 艏側推不可用
FAULT_STEERING_FU_ONLY = "steeringFuOnly"  # FU 失效只剩 NFU:隨動迴路(fu 與自動舵)動不了舵,nfu 與 emergency 可動
FAULT_STEERING_PUMP = "steeringPumpFailure"  # 舵機泵失效:所有模式舵機速率減半
MODELLED_FAULTS = (FAULT_STEERING_GEAR, FAULT_MAIN_ENGINE, FAULT_BOW_THRUSTER, FAULT_STEERING_FU_ONLY, FAULT_STEERING_PUMP)
# 拖纜斷裂(physics-tugs-anchors-mooring.md 第 2.3 節;外力模組處理,不在 MODELLED_FAULTS 的 ack 說明表內)
FAULT_TUG_LINE_BREAK = "tugLineBreak"

# 操舵模式(state.schema.json steering.mode;順序與 C# SteeringMode 列舉相同,雜湊用索引)與舵機泵(steering.pump)
STEERING_MODES = ("fu", "nfu", "autopilot", "emergency")
STEERING_PUMPS = ("1", "2", "both")
NFU_DIRECTIONS = {"port": -1, "starboard": 1, "stop": 0}
# 主機起動空氣上限缺值時的假設值(ASSUMED:No.2 交船文件與海報沒有連續起動次數,沿用 No.1 的 19 次;第三十八輪)。
# 與 C# StartingAir.AssumedMaxConsecutiveStarts、網頁 ship-config.ts ASSUMED_MAX_CONSECUTIVE_STARTS 相同。
# 參考實作只輸出上限(state.engine.startsRemaining 的初值),不模擬消耗、用完時擋下與空壓機補氣(C# 才有;兩邊軌跡只在 C# 用完空氣之後才分岔)。
ASSUMED_MAX_CONSECUTIVE_STARTS = 19
REJECT_EMERGENCY_STEERING = "emergencySteering"  # C# CommandRejectReasons.EmergencySteering
REJECT_AUTOPILOT_UNAVAILABLE = "autopilotUnavailable"  # C# CommandRejectReasons.AutopilotUnavailable
# 使自動舵不可用的故障(C# SimulationEngine.AutopilotAvailable;sensors-alerts.md 第 2.3 節):行為只限啟用被拒與跳脫,
# 感測器層(電羅經指示值)Python 不模擬
FAULT_AUTOPILOT = "autopilotFailure"
FAULT_GYRO = "gyroFailure"
AUTOPILOT_BLOCKING_FAULTS = (FAULT_AUTOPILOT, FAULT_GYRO)


class CommandRejected(ValueError):
    """指令被拒絕、狀態不變(C# commandRejected 事件;``reason`` 同 C# CommandRejectReasons)。"""

    def __init__(self, reason: str, message: str) -> None:
        super().__init__(message)
        self.reason = reason


def normalize_pump(value: Any) -> str | None:
    """舵機泵正規化(與 C# SteeringPumps.Normalize 相同):數值 1/2、字串 "1"/"2"/"both"/"all"/"1+2";其他 → None(不變)。"""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        f = float(value)
        value = str(int(f)) if f.is_integer() else repr(f)
    if not isinstance(value, str):
        return None
    v = value.strip().lower()
    if v in ("1", "2"):
        return v
    if v in ("both", "all", "1+2"):
        return "both"
    return None

# WGS-84(與 C# Geo/LocalTangentPlane.cs 相同常數)
WGS84_A = 6378137.0
WGS84_F = 1.0 / 298.257223563
WGS84_E2 = WGS84_F * (2.0 - WGS84_F)


class LocalTangentPlane:
    """本地 ENU(x 東、y 北,公尺)與 WGS-84 經緯度的換算,與 C# ``Geo/LocalTangentPlane.cs`` 同式:
    等距圓柱近似,以原點緯度的子午圈/卯酉圈曲率半徑為尺度(港區與沿岸數十公里內誤差小於數公尺)。"""

    def __init__(self, origin_lat: float, origin_lon: float) -> None:
        self.origin_lat = float(origin_lat)
        self.origin_lon = float(origin_lon)
        phi = self.origin_lat * DEG
        s2 = math.sin(phi) * math.sin(phi)
        m = WGS84_A * (1.0 - WGS84_E2) / (1.0 - WGS84_E2 * s2) ** 1.5  # 子午圈曲率半徑
        n = WGS84_A / math.sqrt(1.0 - WGS84_E2 * s2)  # 卯酉圈曲率半徑
        self.m_per_deg_lat = m * DEG
        self.m_per_deg_lon = n * math.cos(phi) * DEG

    def to_geodetic(self, x_east: float, y_north: float) -> tuple[float, float]:
        """(x, y) m → (lat, lon) 度。"""
        return self.origin_lat + y_north / self.m_per_deg_lat, self.origin_lon + x_east / self.m_per_deg_lon

    def to_local(self, lat: float, lon: float) -> tuple[float, float]:
        """(lat, lon) 度 → (x, y) m。"""
        return (lon - self.origin_lon) * self.m_per_deg_lon, (lat - self.origin_lat) * self.m_per_deg_lat


def wrap_pi(a: float) -> float:
    """包到 (−π, π]。"""
    a = math.fmod(a + math.pi, TWO_PI)
    if a < 0:
        a += TWO_PI
    return a - math.pi


def max_consecutive_starts(engine: dict[str, Any]) -> int:
    """起動空氣上限(C# StartingAir.Capacity):particulars engine.maxConsecutiveStarts(> 0),缺值或 ≤ 0 時 ASSUMED 19。"""
    v = engine.get("maxConsecutiveStarts")
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 else ASSUMED_MAX_CONSECUTIVE_STARTS


def deg360(a_rad: float) -> float:
    d = math.degrees(a_rad) % 360.0
    return d if d >= 0 else d + 360.0


def _smoothstep(x: float, a: float, b: float) -> float:
    if x <= a:
        return 0.0
    if x >= b:
        return 1.0
    t = (x - a) / (b - a)
    return t * t * (3.0 - 2.0 * t)


@dataclass
class Environment:
    """環境:風(來向、kn 換成 m/s)、均勻流(去向)、水深(None 或 ≥10 倍吃水視為深水)。"""

    wind_speed: float = 0.0  # m/s(真風,平均值;陣風係數另見 MMGShip.gust_factor)
    wind_dir_from: float = 0.0  # rad,來向(自北順時針)
    gustiness: float = 0.0  # 0–1,每秒以種子亂數在 ±gustiness 內更新風速係數(scenario.schema.json)
    current_speed: float = 0.0  # m/s
    current_set: float = 0.0  # rad,去向
    water_depth: float | None = None  # m
    visibility_nm: float | None = None  # 能見度 (nm):僅記錄(state.schema.json 無此欄位、運動模型不使用;視景/雷達用)

    @property
    def current_en(self) -> tuple[float, float]:
        return self.current_speed * math.sin(self.current_set), self.current_speed * math.cos(self.current_set)


@dataclass
class ShipState:
    """積分狀態(SI、弧度)。"""

    t: float = 0.0
    tick: int = 0
    x: float = 0.0  # 東 (m)
    y: float = 0.0  # 北 (m)
    psi: float = 0.0  # 航向 rad
    u: float = 0.0
    v: float = 0.0
    r: float = 0.0
    delta: float = 0.0  # 實際舵角 rad(右正)
    n: float = 0.0  # 軸轉速 rps(倒車負)
    thr: float = 0.0  # 側推實際(−1..1)
    track: float = 0.0  # 航跡累積距離 (m)

    def as_tuple(self) -> tuple[float, ...]:
        return (self.x, self.y, self.psi, self.u, self.v, self.r, self.delta, self.n, self.thr, self.track)


@dataclass
class Controls:
    rudder_order: float = 0.0  # rad
    telegraph: str = "STOP"
    rpm_order: float = 0.0  # rpm(倒車負)
    thruster_order: float = 0.0
    autopilot: bool = False
    autopilot_heading: float = 0.0  # rad
    autopilot_rot_limit: float = 15.0 * DEG / 60.0  # rad/s
    autopilot_rudder_limit: float = 20.0 * DEG
    frozen: bool = False
    # 操舵模式(D32):autopilot 模式 ⇔ autopilot 為 True;nfu_direction −1 左、0 停、+1 右(非 nfu 為 0)
    steering_mode: str = "fu"
    steering_pump: str = "1"
    nfu_direction: int = 0


@dataclass
class ForceBreakdown:
    hull: tuple[float, float, float] = (0.0, 0.0, 0.0)
    propeller: tuple[float, float, float] = (0.0, 0.0, 0.0)
    rudder: tuple[float, float, float] = (0.0, 0.0, 0.0)
    thruster: tuple[float, float, float] = (0.0, 0.0, 0.0)
    wind: tuple[float, float, float] = (0.0, 0.0, 0.0)
    thrust: float = 0.0
    torque: float = 0.0
    j: float = 0.0
    kt: float = 0.0
    alpha_r: float = 0.0
    u_r: float = 0.0


def parse_utc(iso: str | None) -> datetime | None:
    """ISO 8601 → aware UTC datetime(C# DateTime.TryParse AdjustToUniversal|AssumeUniversal 的對應:無時區視為 UTC;不可解析 → None)。"""
    if not iso or not str(iso).strip():
        return None
    text = str(iso).strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_utc(dt: datetime) -> str:
    """state.utc 格式:yyyy-MM-ddTHH:mm:ss.fffZ(毫秒,四捨五入到最近毫秒以吸收 timedelta 的浮點誤差;與 C# UtcFormat 相同)。"""
    dt = dt.astimezone(timezone.utc)
    micro = dt.microsecond
    ms = int(round(micro / 1000.0))
    base = dt.replace(microsecond=0)
    if ms >= 1000:
        base += timedelta(seconds=1)
        ms -= 1000
    return base.strftime("%Y-%m-%dT%H:%M:%S") + f".{ms:03d}Z"


class MMGShip:
    """一艘自船的 MMG 模型 + 致動器 + 環境。"""

    def __init__(self, sp: ShipParticulars, coeffs: dict[str, Any], dt: float = 0.02,
                 origin_lat: float = 23.80, origin_lon: float = 120.15, seed: int = 1) -> None:
        self.sp = sp
        self.c = coeffs
        self.dt = float(dt)
        self._steps_per_second = max(1, int(round(1.0 / self.dt)))
        self.ltp = LocalTangentPlane(origin_lat, origin_lon)
        self.seed = int(seed)  # 情境種子(scenario.seed;預設 1 與 C# Scenario.Seed 相同)
        self.rng = random.Random(self.seed)
        self.gust_factor = 1.0  # 本秒的風速係數 1 ± gustiness
        self.env = Environment()
        self.state = ShipState()
        self.ctl = Controls()
        self.aground = False
        self.faults: list[str] = []
        # 練習開始的 UTC 時刻(state.utc = start_utc + t;與 C# SimulationEngine.StartUtc 相同:情境 startTimeUtc,未給時由伺服器以實際時鐘代入);
        # None 時 state_json 不輸出 utc(不進雜湊)
        self.start_utc: datetime | None = None
        # 潮高模型(情境 environment.tide;tide.py):有效水深 = env.water_depth(基底)+ 潮高(tick·dt);None = 無潮汐(數值與舊版相同)
        self.tide: TideModel | None = None
        # 區域水深覆寫(情境 zones[].waterDepth_m;depth.py;C# ZoneDepth):自船在多邊形內時基底改取區域值(多區取最淺);
        # 由情境決定、不進快照;空清單 = 無覆寫(數值與舊版相同)
        self.depth_zones: list[DepthZone] = []
        # 時變/空間變化流場(情境 environment.current.table | tidal | field;current.py):每步以 tick·dt 與自船位置的模型值覆寫
        # env.current_set/current_speed;None = 常數流(數值與舊版相同);set_environment 給 current 後 current_overridden = True(停止,直到 apply_scenario)
        self.current_model: CurrentModel | None = None
        self.current_overridden = False
        self._eng_mode = "stopped"  # stopped | run | reversing | starting
        self._eng_timer = 0.0
        self._n_target = 0.0
        self._n_tau = 1.0
        self._prepare()
        # 外力(external.py):情境區段(normalise_sections 的結果)、模組與最近的外力事件(kind、itemId、message、data、tick)
        self.external_sections: dict[str, Any] = {}
        self.external: ExternalForceModel | None = None
        self.bank: BankEffectModel | None = None
        # 平均波浪漂移力(external.WaveDriftModel;情境 environment.waves,經 normalise_sections 進 external_sections["waves"]);None = 無浪
        self.waves: WaveDriftModel | None = None
        # 船間交互作用(external.ShipInteractionModel;情境 environment.shipInteraction.enabled 經 normalise_sections 進 external_sections["shipInteraction"],
        # 含直線等速目標船);None = 未啟用
        self.interaction: ShipInteractionModel | None = None
        self.external_events: deque[dict[str, Any]] = deque(maxlen=1000)
        # 解耦 1 自由度橫搖(roll.py;情境 ship.roll,經 configure_roll);None = 未啟用(state 無 roll、雜湊不追加,數值與舊版相同)
        self.roll_config: dict[str, Any] | None = None
        self.roll: RollModel | None = None
        # 浪一階運動:升沉/縱搖(seakeeping.py;情境 ship.seakeeping,經 configure_seakeeping);None = 未啟用(state 無 waveMotion、雜湊不追加,數值與舊版相同)
        self.seakeeping_config: dict[str, Any] | None = None
        self.seakeeping: SeakeepingModel | None = None
        self._build_external()

    @property
    def origin_lat(self) -> float:
        return self.ltp.origin_lat

    @property
    def origin_lon(self) -> float:
        return self.ltp.origin_lon

    def set_origin(self, lat: float, lon: float) -> None:
        """重設本地 ENU 原點(情境 origin);x、y 不變,只影響經緯度輸出(以經緯度定義的泊位/岸壁需 ``configure_external`` 重建)。"""
        self.ltp = LocalTangentPlane(lat, lon)
        if getattr(self, "external", None) is not None:
            self.external.ltp = self.ltp

    # ------------------------------------------------------------------
    # 常數前處理
    # ------------------------------------------------------------------
    def _prepare(self) -> None:
        c = self.c
        ref = c["reference"]
        self.L = float(ref["length_m"])
        self.d = float(ref["draft_m"])
        self.rho = float(ref["density_kgm3"])
        self.rho_a = float(ref.get("airDensity_kgm3", 1.225))
        self.mass = float(ref["mass_kg"])
        self.xG = float(ref.get("xG_m", 0.0))
        L, d, rho = self.L, self.d, self.rho
        nd_m = 0.5 * rho * L * L * d
        nd_i = 0.5 * rho * L**4 * d
        m = c["mass"]
        self.m = float(m["m"]) * nd_m
        self.mx0 = float(m["mx"]) * nd_m
        self.my0 = float(m["my"]) * nd_m
        self.Izz = float(m["Izz"]) * nd_i
        self.Jzz0 = float(m["Jzz"]) * nd_i
        h = c["hull"]
        self.h = {k: float(h[k]) for k in ("Xvv", "Xvr", "Xrr", "Xvvvv", "Yv", "Yr", "Yvvv", "Yvvr", "Yvrr", "Yrrr",
                                            "Nv", "Nr", "Nvvv", "Nvvr", "Nvrr", "Nrrr")}
        self.resistance = h["resistance"]
        cf = h["crossFlow"]
        self.cf_cd = float(cf["Cd"])
        self.cf_a = float(cf["blendStart_deg"]) * DEG
        self.cf_b = float(cf["blendEnd_deg"]) * DEG
        # 艏搖通道:船艏/艉因 r 產生的局部流向角 atan(½L|r|/|u|) 超過此區間時切換到橫流阻力(零速/低速迴轉的艏搖阻尼);
        # 區間(30–45°,即 r' 約 1.15–2.0)下限高於 35° 定常迴旋的值(r' ≈ 1,約 26–27°),使正常操縱區的多項式不受影響;
        # 上限 45°(½L|r| = |u|,r' = 2)之後多項式完全淡出。舊係數檔無此鍵時用預設值。
        self.cf_ya = float(cf.get("yawBlendStart_deg", 30.0)) * DEG
        self.cf_yb = float(cf.get("yawBlendEnd_deg", 45.0)) * DEG
        self.u_floor = float(cf["uFloor_mps"])
        p = c["propeller"]
        self.prop = PropellerModel(
            diameter=float(p["diameter_m"]), kt=tuple(p["kt"]), kq=tuple(p["kq"]),
            astern_factor=float(p["asternThrustFactor"]), j_clip=float(p["jClip"]),
            locked_cd=float(p["lockedDragCd"]), lock_rps=float(p["lockRps"]), side_force_factor=float(p["sideForceFactor"]),
        )
        self.j_max = float(p.get("jMax", 1.0))
        self.wP0 = float(p["wP0"])
        self.tP = float(p["tP"])
        self.xP = float(p["xP"]) * L
        self.wake_c = float(p["wakeDriftFactor"])
        self.right_handed = str(p.get("rotation", "right")).lower().startswith("r")
        rd = c["rudder"]
        self.A_R = float(rd["area_m2"])
        self.f_alpha = float(rd["fAlpha"])
        sch = rd["schilling"]
        self.sch_enabled = bool(sch["enabled"])
        self.sch_lin = float(sch["linearLimit_deg"]) * DEG
        self.sch_max = float(sch["maxAngle_deg"]) * DEG
        self.sch_slope = float(sch["highLiftSlopeFactor"])
        self.delta_max = float(rd["maxAngle_deg"]) * DEG
        self.delta_rate = float(rd["rate_degps"]) * DEG
        self.delta_neutral = float(rd.get("neutralAngle_deg", 0.0)) * DEG
        self.swirl_angle = float(rd.get("swirlAngle_deg", 0.0)) * DEG
        # 操舵模式的舵機速率(C# SimulationEngine.RudderRateNominal / EmergencyRudderRateDegPerSec,particulars rudder.steeringGear):
        # 泵 both 用雙泵轉舵時間、"1"/"2" 用單泵,相對 hardOverTime35_s(無則雙泵、單泵、28 s)換算;無泵資料時不換算。
        # emergency:emergencyHardOverTime35_s 有值時 35°/t,否則為係數檔速率的一半(不依泵換算)。
        sg = (self.sp.rudder or {}).get("steeringGear") or {}
        def _pos(v: Any) -> float | None:
            return float(v) if v is not None and float(v) > 0 else None
        self._sg_nominal_s = _pos(sg.get("hardOverTime35_s")) or _pos(sg.get("hardOverTime35_twoPumps_s")) \
            or _pos(sg.get("hardOverTime35_onePump_s")) or 28.0
        self._sg_one_pump_s = _pos(sg.get("hardOverTime35_onePump_s"))
        self._sg_two_pumps_s = _pos(sg.get("hardOverTime35_twoPumps_s"))
        t_em = _pos(sg.get("emergencyHardOverTime35_s"))
        self.delta_rate_emergency = 35.0 / t_em * DEG if t_em else 0.5 * self.delta_rate
        self.tR = float(rd["tR"])
        self.aH = float(rd["aH"])
        self.xH = float(rd["xH"]) * L
        self.xR = float(rd["xR"]) * L
        self.gR_minus = float(rd["gammaRMinus"])
        self.gR_plus = float(rd["gammaRPlus"])
        self.lR = float(rd["lR"]) * L
        self.eps = float(rd["epsilon"])
        self.kappa = float(rd["kappa"])
        self.eta = float(rd["eta"])
        e = c["engine"]
        self.eng = e
        self.n_max = float(e["maxRpm"]) / 60.0
        self.n_min = float(e["minRpm"]) / 60.0
        self.n_tau = float(e["rpmTimeConstant_s"])
        self.n_rate = float(e["rpmRateLimit_rpmps"]) / 60.0
        self.n_start_delay = float(e["startDelay_s"])
        self.n_rev_delay = float(e["reversalDelay_s"])
        self.n_stop_tau = float(e["shaftStopTimeConstant_s"])
        self.n_start_threshold = 0.05 * float(e["mcr_rpm"]) / 60.0
        th = c["thruster"]
        self.thr_installed = bool(th.get("installed", True))
        self.thr_x = float(th["x_m"])
        self.thr_T = float(th["nominalThrust_kN"]) * 1e3 * float(th["effectiveness"])
        self.thr_rate = 1.0 / max(float(th["fullThrustDelay_s"]), 1.0)
        self.thr_u_half = float(th["halfThrustSpeed_kn"]) * KN_TO_MPS
        w = c["wind"]
        self.w_AL = float(w["lateralArea_m2"])
        self.w_AT = float(w["frontalArea_m2"])
        self.w_sL = float(w["lateralCentroid_m"])
        self.w_CDt = float(w["CDt"])
        self.w_CDlH = float(w["CDlHead"])
        self.w_CDlT = float(w["CDlTail"])
        self.w_delta = float(w["delta"])
        self.loa = float(self.sp.loa)
        self.sw = c["shallowWater"]
        self.squat_cs = float(c["squat"]["Cs"])
        self.vol = self.mass / rho
        self._update_shallow()

    def _shallow_factor(self, group: str, zones: bool = True) -> float:
        h = self._effective_depth(zones)
        if h is None:
            return 1.0
        ratio = h / self.d
        if ratio < float(self.sw["minDepthRatio"]):
            ratio = float(self.sw["minDepthRatio"])
        x = max(0.0, 1.0 / (ratio - 1.0) - 0.1)  # h/T ≥ 11 時無修正
        g = self.sw[group]
        return 1.0 + float(g["a"]) * x ** float(g["n"])

    def _update_shallow(self, zones: bool = True) -> None:
        """以目前(tick、位置)的有效水深重算淺水修正;``zones=False`` 不含區域覆寫(reset 的直航平衡轉速,C# ResolveInitialPropulsion)。"""
        self.f_lin_sway = self._shallow_factor("linearSway", zones)
        self.f_lin_yaw = self._shallow_factor("linearYaw", zones)
        self.f_nonlin = self._shallow_factor("nonlinear", zones)
        self.f_res = self._shallow_factor("resistance", zones)
        self.mx = self.mx0 * self._shallow_factor("addedMassSurge", zones)
        self.my = self.my0 * self._shallow_factor("addedMassSway", zones)
        self.Jzz = self.Jzz0 * self._shallow_factor("addedInertia", zones)

    # ------------------------------------------------------------------
    # 潮汐(tide.py;C# EnvironmentConditions.TideHeightM / DepthAt)
    # ------------------------------------------------------------------
    def tide_height(self) -> float:
        """目前潮高(m)= tide.height_at(tick·dt)(與 C# RefreshTide(Time = Tick·Dt) 相同:以 tick 計時,不累加浮點 t);無潮汐 0。"""
        if self.tide is None:
            return 0.0
        return self.tide.height_at(self.state.tick * self.dt)

    def _effective_depth(self, zones: bool = True) -> float | None:
        """有效水深 = 區域基底水深(自船位置在 waterDepth_m 區域內取最淺區域值,否則 env.water_depth;C# ZoneDepth.DepthAt)+ 潮高;
        基底 None(深水)時 None。無潮汐時 + 0.0、無區域時基底不經 zone_depth,與舊版位元相同。``zones=False`` 忽略區域覆寫。"""
        h = self.env.water_depth
        if h is None:
            return None
        if zones and self.depth_zones:
            h = zone_depth(h, self.depth_zones, self.state.x, self.state.y)
        return h + self.tide_height()

    def depth_at(self, x_east: float, y_north: float) -> float | None:
        """任意位置的有效水深(目前 tick 的潮高;C# EnvironmentConditions.DepthAt):區域覆寫 + 潮高;基底 None 時 None。"""
        h = self.env.water_depth
        if h is None:
            return None
        if self.depth_zones:
            h = zone_depth(h, self.depth_zones, x_east, y_north)
        return h + self.tide_height()

    def set_depth_zones(self, zones: list[DepthZone] | None) -> None:
        """設定區域水深覆寫(apply_scenario;None/[] 清除)並以目前位置與 tick 的有效水深重算淺水修正。"""
        self.depth_zones = list(zones or [])
        self._update_shallow()

    def set_tide(self, tide: TideModel | None) -> None:
        """設定潮高模型(apply_scenario;None 清除)並以目前 tick 的有效水深重算淺水修正。"""
        self.tide = tide
        self._update_shallow()

    # ------------------------------------------------------------------
    # 時變流場(current.py;C# EnvironmentConditions.CurrentModel / RefreshCurrent)
    # ------------------------------------------------------------------
    @property
    def current_model_active(self) -> bool:
        return self.current_model is not None and not self.current_overridden

    @property
    def current_field_active(self) -> bool:
        """空間變化流場(field)是否正在驅動(C# EnvironmentConditions.CurrentFieldActive):此時 env.current_* 為自船位置的值。"""
        return self.current_model_active and bool(self.current_model.spatially_varying)

    @property
    def current_source(self) -> str | None:
        """state.currentSource("table" | "tidal" | "field" | "field+tidal" | "field+table");常數流(含覆寫後)None → 省略。"""
        return self.current_model.source if self.current_model_active else None

    def current_en_at(self, t: float, x: float, y: float) -> tuple[float, float]:
        """練習時間 t、位置 (x, y) 的流向量(東, 北 m/s;C# EnvironmentConditions.CurrentVectorAt):空間流場啟用時由場取樣
        (set/drift → 分量,與自船 ``_refresh_current`` 同一路徑),否則為目前的均勻流(``env.current_en``,與 t、位置無關)。"""
        if self.current_field_active:
            set_rad, drift = self.current_model.at(t, x, y)
            return drift * math.sin(set_rad), drift * math.cos(set_rad)
        return self.env.current_en

    def set_current_model(self, model: CurrentModel | None) -> None:
        """設定時變流場模型(apply_scenario;None = 常數流)並清除覆寫旗標、以目前 tick 的模型值覆寫流向/流速。"""
        self.current_model = model
        self.current_overridden = False
        self._refresh_current()

    def _refresh_current(self) -> None:
        """以 tick·dt 與自船位置的模型值覆寫 env.current_set/current_speed(C# RefreshCurrent:Initialize、每步 Tick++ 之後與還原後;
        均勻模型忽略位置);常數流或已覆寫時不動。"""
        if not self.current_model_active:
            return
        set_rad, drift = self.current_model.at(self.state.tick * self.dt, self.state.x, self.state.y)
        self.env.current_set = set_rad
        self.env.current_speed = drift

    # ------------------------------------------------------------------
    # 設定與命令
    # ------------------------------------------------------------------
    def set_environment(self, wind_speed_kn: float | None = None, wind_dir_deg: float | None = None,
                        current_set_deg: float | None = None, current_drift_kn: float | None = None,
                        water_depth_m: float | None | str = "keep", gustiness: float | None = None,
                        visibility_nm: float | None | str = "keep", waves: Any = "keep") -> None:
        """部分更新環境(None = 不變;水深與能見度以 ``"keep"`` 表示不變、None 表示深水 / 未指定)。
        風速、流速不為負,角度正規化到 [0, 360),陣風強度夾到 [0, 1](與 C# ApplyEnvironment 相同)。
        ``waves``:``"keep"`` 不變;None 關閉;dict 建立/更新(:meth:`set_waves`;不合法時 ValueError,其他欄位已套用)。"""
        if wind_speed_kn is not None:
            self.env.wind_speed = max(0.0, float(wind_speed_kn)) * KN_TO_MPS
        if wind_dir_deg is not None:
            self.env.wind_dir_from = (float(wind_dir_deg) % 360.0) * DEG
        if gustiness is not None:
            self.env.gustiness = min(1.0, max(0.0, float(gustiness)))
        if current_set_deg is not None:
            self.env.current_set = (float(current_set_deg) % 360.0) * DEG
        if current_drift_kn is not None:
            self.env.current_speed = max(0.0, float(current_drift_kn)) * KN_TO_MPS
        if current_set_deg is not None or current_drift_kn is not None:
            self.current_overridden = True  # 時變流場被常數覆寫:時變停止直到 apply_scenario(C# ApplyEnvironment)
        if water_depth_m != "keep":
            self.env.water_depth = None if water_depth_m is None else float(water_depth_m)
        if visibility_nm != "keep":
            self.env.visibility_nm = None if visibility_nm is None else max(0.0, float(visibility_nm))
        self._update_shallow()
        if not (isinstance(waves, str) and waves == "keep"):
            self.set_waves(waves)

    def set_waves(self, waves: dict[str, Any] | None) -> None:
        """練習中變更浪(setEnvironment args.waves;C# ApplyEnvironment 的 ParseWavesArg / ApplyWaves、設計文件 physics-waves.md「練習中變更」):
        None 或 significantHeight_m = 0 → 關閉(``self.waves = None``:零力、state 不再輸出 waves、雜湊不再追加區塊);dict → 與目前設定合併
        (缺的欄位沿用目前值,來向正規化到 [0, 360);無浪時 peakPeriod_s 與 direction_deg 必填)並檢查(Hs ≥ 0 有限、Tp > 0、來向有限、
        spectrum pm|jonswap、gamma ≥ 1),不合法時 ``ValueError("invalidWaves")`` 且狀態不變(C# 發 commandRejected invalidWaves)。
        立即生效(Python 參考實作無漸變;C# 的 ramp_s 只對 Hs 線性漸變);``reset`` / ``apply_scenario`` 回到情境設定(``_build_external``);
        快照深拷貝模型,還原即回到快照當時的浪。"""
        if waves is None:
            self.waves = None
            self._sync_roll_waves()
            self._sync_seakeeping_waves()
            return
        if not isinstance(waves, dict):
            raise ValueError("invalidWaves")
        cur = self.waves

        def pick(key: str, fallback: float | None) -> float | None:
            if key not in waves:
                return fallback
            v = waves[key]
            if v is None or isinstance(v, bool):
                return math.nan
            try:
                return float(v)
            except (TypeError, ValueError):
                return math.nan

        hs = pick("significantHeight_m", cur.hs if cur is not None else None)
        tp = pick("peakPeriod_s", cur.tp if cur is not None else None)
        direction = pick("direction_deg", cur.direction_deg if cur is not None else None)
        gamma = pick("gamma", cur.gamma if cur is not None else None)
        spectrum: str | None
        if "spectrum" in waves:
            spectrum = waves["spectrum"].strip().lower() if isinstance(waves["spectrum"], str) else None
        else:
            spectrum = cur.spectrum if cur is not None else "pm"
        ok = (hs is not None and math.isfinite(hs) and hs >= 0.0
              and tp is not None and math.isfinite(tp) and tp > 0.0
              and direction is not None and math.isfinite(direction)
              and spectrum in ("pm", "jonswap")
              and (gamma is None or (math.isfinite(gamma) and gamma >= 1.0)))
        if not ok:
            raise ValueError("invalidWaves")
        if hs == 0.0:
            self.waves = None
            self._sync_roll_waves()
            self._sync_seakeeping_waves()
            return
        settings = {"significantHeight_m": hs, "peakPeriod_s": tp, "direction_deg": normalize_heading_deg(direction),  # type: ignore[arg-type]
                    "spectrum": spectrum, "gamma": gamma if gamma is not None else 3.3}
        self.waves = WaveDriftModel(self.sp.raw, self.sp.loading.name, settings)
        self.waves.update_last(self._kin(), self._water_depth_or_inf())
        self._sync_roll_waves()
        self._sync_seakeeping_waves()

    def reset(self, x: float = 0.0, y: float = 0.0, heading_deg: float = 0.0, speed_kn: float = 0.0,
              rpm: float | None = None, telegraph: str | None = None) -> None:
        """重設到直航狀態(tick/時間歸零、亂數依種子重建、故障與自動舵清除);rpm 省略時取該速度的穩態轉速(速度為 0 則主機停俥)。"""
        self.state = ShipState(x=x, y=y, psi=(heading_deg % 360.0) * DEG, u=speed_kn * KN_TO_MPS)
        self.ctl = Controls()
        self.aground = False
        self.faults = []
        self.rng = random.Random(self.seed)
        self.gust_factor = 1.0
        if self.tide is not None or self.depth_zones:
            # 直航平衡轉速以 tick 0 的基底 + 潮高(0)計算,不含區域覆寫(C# ResolveInitialPropulsion 用 environment.waterDepth + 潮高(0));
            # 區域覆寫自第一步步首(step 的 _update_shallow)起生效,與 C# 第一步取樣 ZoneDepth 相同
            self._update_shallow(zones=False)
        self.current_overridden = False  # 回到情境初始:時變流場恢復(C# Initialize)
        self._refresh_current()
        if rpm is None:
            rpm = self.steady_rpm_for_speed(self.state.u) if speed_kn > 0 else 0.0
        self.state.n = rpm / 60.0
        self.state.delta = self.delta_neutral
        self.ctl.rudder_order = 0.0
        if telegraph is not None:
            self.set_telegraph(telegraph)
        else:
            self.ctl.rpm_order = rpm
            self.ctl.telegraph = self._telegraph_for_rpm(rpm)
        self._eng_mode = "run" if abs(self.state.n) > 1e-6 else "stopped"
        self._eng_timer = 0.0
        self._n_target = self.state.n
        self._n_tau = self.n_tau
        # 外力模組回到情境初始(拖船 initial、錨收存或初始已錨泊、繫纜 initial;C# Initialize 的 CreateExternal / CreateBank)
        self._build_external()
        # 橫搖回到初始(φ = 0、相位由種子重抽;C# Initialize 的 RollModel.Create)
        self._build_roll()
        # 浪一階運動依目前種子與浪設定重建並重算步末結果(C# Initialize 的 SeakeepingModel.Create + RefreshSeakeeping)
        self._build_seakeeping()

    # ------------------------------------------------------------------
    # 橫搖(解耦 1 自由度;roll.py)
    # ------------------------------------------------------------------
    def configure_roll(self, cfg: dict[str, Any] | None) -> None:
        """設定情境的 ``ship.roll``(``roll.normalise_roll`` 的結果;None 或 enabled False = 未啟用)並以目前種子重建模型。"""
        self.roll_config = dict(cfg) if isinstance(cfg, dict) else None
        self._build_roll()

    def _build_roll(self) -> None:
        """依 ``roll_config`` 與目前種子建立橫搖模型(C# RollModel.Create + SetWaves(目前浪設定));未啟用為 None。"""
        cfg = self.roll_config
        if cfg and cfg.get("enabled"):
            self.roll = RollModel(self.sp.raw, self.sp.loading.name, cfg, seed=self.seed)
            self.roll.set_waves_from(self.waves)
        else:
            self.roll = None

    def _sync_roll_waves(self) -> None:
        """浪設定改變後同步橫搖的浪激勵成分(C# SetWaves 的 _roll?.SetWaves);Hs 於每步取 ``self.waves.hs``。"""
        if self.roll is not None:
            self.roll.set_waves_from(self.waves)

    # ------------------------------------------------------------------
    # 浪一階運動:升沉 / 縱搖(線性、只輸出;seakeeping.py;docs/design/physics-waves.md 第 11 節)
    # ------------------------------------------------------------------
    def configure_seakeeping(self, cfg: dict[str, Any] | None) -> None:
        """設定情境的 ``ship.seakeeping``(``seakeeping.normalise_seakeeping`` 的結果;None 或 enabled False = 未啟用)並以目前種子重建模型。"""
        self.seakeeping_config = dict(cfg) if isinstance(cfg, dict) else None
        self._build_seakeeping()

    def _build_seakeeping(self) -> None:
        """依 ``seakeeping_config`` 與目前種子建立模型(C# SeakeepingModel.Create + SetWaves(目前浪設定)+ RefreshSeakeeping);未啟用為 None。"""
        cfg = self.seakeeping_config
        if cfg and cfg.get("enabled"):
            self.seakeeping = SeakeepingModel(self.sp.raw, self.sp.loading.name, cfg, seed=self.seed)
            self.seakeeping.set_waves_from(self.waves)
            self._refresh_seakeeping()
        else:
            self.seakeeping = None

    def _sync_seakeeping_waves(self) -> None:
        """浪設定改變後同步浪成分並重算步末結果(C# SetWaves 的 _seakeeping?.SetWaves + RefreshSeakeeping);關閉浪 → 無輸出。"""
        if self.seakeeping is not None:
            self.seakeeping.set_waves_from(self.waves)
            self._refresh_seakeeping()

    def _refresh_seakeeping(self) -> None:
        """浪一階運動的步末結果(雜湊與 state.waveMotion;C# RefreshSeakeeping):以目前狀態、自船位置的流、目前 Hs(無浪 0 → 無輸出)
        與目前時刻 tick·dt 重算(純函數,無跨步狀態)。"""
        sk = self.seakeeping
        if sk is None:
            return
        s = self.state
        t = s.tick * self.dt
        cur_e, cur_n = self.current_en_at(t, s.x, s.y)
        sk.update_last(self._kin(), cur_e, cur_n, self.waves.hs if self.waves is not None else 0.0, t)

    # ------------------------------------------------------------------
    # 外力(拖船 / 錨 / 泊位 / 岸壁;external.py)
    # ------------------------------------------------------------------
    def _water_depth_or_inf(self, zones: bool = True) -> float:
        h = self._effective_depth(zones)
        return h if h is not None else math.inf

    def _kin(self) -> Kin:
        s = self.state
        return Kin(s.x, s.y, s.psi, s.u, s.v, s.r)

    def _env_sample(self) -> Env:
        ce, cn = self.env.current_en
        return Env(ce, cn, self._water_depth_or_inf())

    def _build_external(self) -> None:
        """依 ``external_sections`` 與目前狀態/水深建立外力模組(C# CreateExternal、CreateBank 與 RefreshBank)。"""
        sec = self.external_sections or {}
        load = self.sp.loading.name
        # 外力模組的初始水深(初始已錨泊的鏈長、初始 fast 繫纜)不含區域覆寫(C# CreateExternal 用 environment.waterDepth);
        # 岸壁/浪/交互作用的步末結果則用所在位置的有效水深(C# RefreshBank/RefreshWaves/RefreshInteraction 的 DepthAt);無區域時兩者相同
        depth_init = self._water_depth_or_inf(zones=False)
        depth = self._water_depth_or_inf()
        k = self._kin()
        self.external = ExternalForceModel(self.sp.raw, load, sec, self.ltp, self.dt, k, depth_init)
        bk = sec.get("banks")
        has_banks = isinstance(bk, dict) and (bool(bk.get("lines")) or bool(bk.get("definitions")))
        self.bank = BankEffectModel(self.sp.raw, load, bk, self.ltp) if has_banks else None
        if self.bank is not None and self.bank.active:
            rpm = self.state.n * 60.0
            self.bank.pre_step(rpm)
            self.bank.update_last(k, depth, rpm)
        # 波浪漂移力(C# CreateWaves / RefreshWaves):純函數,以目前狀態與有效水深算步末結果
        wv = sec.get("waves")
        self.waves = WaveDriftModel(self.sp.raw, load, wv) if isinstance(wv, dict) else None
        if self.waves is not None and self.waves.active:
            self.waves.update_last(k, depth)
        # 船間交互作用(C# CreateInteraction / RefreshInteraction):目標船回到初始位置,以目前狀態算步末結果
        si = sec.get("shipInteraction")
        self.interaction = ShipInteractionModel(self.sp.raw, load, si, self.ltp) if isinstance(si, dict) and si.get("enabled") else None
        if self.interaction is not None and self.interaction.active:
            self.interaction.refresh(k, depth)
        # 橫搖的浪激勵成分跟著情境浪設定(__init__ 時尚無 roll 屬性 → 略過)
        if getattr(self, "roll", None) is not None:
            self._sync_roll_waves()
        # 浪一階運動的浪成分同樣跟著情境浪設定(__init__ 時尚未建立 → 略過)
        if getattr(self, "seakeeping", None) is not None:
            self._sync_seakeeping_waves()

    def configure_external(self, sections: dict[str, Any] | None) -> None:
        """設定情境的外力區段(``external.normalise_sections`` 的結果;None = 無)並以目前狀態重建模組。"""
        self.external_sections = dict(sections or {})
        self.external_events.clear()
        self._build_external()

    @property
    def external_active(self) -> bool:
        return (self.external is not None and self.external.active) or (self.bank is not None and self.bank.active)

    def _emit(self, ev: dict[str, Any] | None) -> dict[str, Any] | None:
        if ev is not None:
            ev = dict(ev, tick=self.state.tick)
            self.external_events.append(ev)
        return ev

    def tug_control(self, tug_id: str | None, mode: str | None = None, direction_deg: float | None = None,
                    power_pct: float | None = None) -> dict[str, Any]:
        """tugControl 指令(C# ExternalForceModel.TugControl);拒絕時 ``CommandRejected``(原因同 C#),接受時回傳 tugCommand 事件。"""
        reason, ev = self.external.tug_control(tug_id, mode, direction_deg, power_pct)
        if reason is not None:
            raise CommandRejected(reason, f"tugControl 被拒:{reason}")
        return self._emit(ev)

    def anchor_command(self, side: str | None, action: str | None, target_shackles: float | None = None,
                       length_m: float | None = None) -> dict[str, Any]:
        """anchor 指令(C# ExternalForceModel.AnchorCommand);接受時回傳 anchorLetGo / anchorCommand 事件。"""
        reason, ev = self.external.anchor_command(side, action, target_shackles, length_m)
        if reason is not None:
            raise CommandRejected(reason, f"anchor 被拒:{reason}")
        return self._emit(ev)

    def mooring_command(self, line_id: str | None, action: str | None, bollard: str | None = None, tension_t: float | None = None,
                        length_m: float | None = None) -> dict[str, Any]:
        """mooring 指令(C# ExternalForceModel.MooringCommand);接受時回傳 mooringCommand 事件。"""
        reason, ev = self.external.mooring_command(line_id, action, bollard, tension_t, length_m, self._kin(), self._env_sample())
        if reason is not None:
            raise CommandRejected(reason, f"mooring 被拒:{reason}")
        return self._emit(ev)

    def _telegraph_for_rpm(self, rpm: float) -> str:
        if abs(rpm) < 1e-6:
            return "STOP"
        best, bd = "STOP", 1e9
        for k, v in self.eng["telegraph"].items():
            dd = abs(float(v) - rpm)
            if dd < bd and (float(v) == 0.0) == (rpm == 0.0) and (float(v) > 0) == (rpm > 0):
                best, bd = k, dd
        return best

    def set_rudder(self, angle_deg: float) -> None:
        """隨動舵令(使用舵輪):解除自動舵;autopilot / nfu 模式回到 fu(emergency 保持,電話下令仍以舵令表示;C# 相同)。"""
        self.ctl.autopilot = False
        if self.ctl.steering_mode in ("autopilot", "nfu"):
            self._set_steering_mode("fu", None)
        self.ctl.rudder_order = max(-self.delta_max, min(self.delta_max, angle_deg * DEG))

    def set_telegraph(self, order: str) -> None:
        if order not in TELEGRAPH_ORDERS:
            raise ValueError(f"未知車令 {order!r}")
        self.ctl.telegraph = order
        self.ctl.rpm_order = float(self.eng["telegraph"][order])

    def set_rpm(self, rpm: float) -> None:
        """直接下轉速(機側/駕駛台遙控);幅度限制在 [minRpm, maxRpm]。"""
        if abs(rpm) < 1e-6:
            rpm = 0.0
        else:
            mag = min(max(abs(rpm), self.n_min * 60.0), self.n_max * 60.0)
            rpm = math.copysign(mag, rpm)
        self.ctl.rpm_order = rpm
        self.ctl.telegraph = self._telegraph_for_rpm(rpm)

    def set_thruster(self, order: float) -> None:
        self.ctl.thruster_order = max(-1.0, min(1.0, float(order))) if self.thr_installed else 0.0

    def set_autopilot(self, enabled: bool | None, heading_deg: float | None = None, rot_limit_degpm: float | None = None,
                      rudder_limit_deg: float | None = None) -> None:
        """自動舵設定;``enabled`` 為 None 時不改啟用狀態(只更新航向等設定)。操舵模式同步:啟用 → autopilot,解除 → fu(原為 autopilot 時)。
        啟用要求在下列情況整個拒絕(``CommandRejected``,狀態不變;順序與 C# SimulationEngine 相同):
        emergency 模式(應急操舵接不到自動舵,需先 fu;D35)→ ``emergencySteering``;
        autopilotFailure / gyroFailure(自動舵不可用)→ ``autopilotUnavailable``。
        ``rot_limit_degpm`` 取 max(1, |值|) 度/分(與 steeringMode autopilot、C# 相同)。"""
        if enabled is True and self.ctl.steering_mode == "emergency":
            raise CommandRejected(REJECT_EMERGENCY_STEERING, "應急操舵(emergency)中不可啟用自動舵,需先 steeringMode fu")
        if enabled is True and not self.autopilot_available:
            raise CommandRejected(REJECT_AUTOPILOT_UNAVAILABLE, self._autopilot_unavailable_message())
        if enabled is not None:
            self.ctl.autopilot = bool(enabled)
        if heading_deg is not None:
            self.ctl.autopilot_heading = heading_deg * DEG
        if rot_limit_degpm is not None:
            self.ctl.autopilot_rot_limit = max(1.0, abs(float(rot_limit_degpm))) * DEG / 60.0
        if rudder_limit_deg is not None:
            self.ctl.autopilot_rudder_limit = rudder_limit_deg * DEG
        if self.ctl.autopilot:
            self._set_steering_mode("autopilot", None)
        elif self.ctl.steering_mode == "autopilot":
            self._set_steering_mode("fu", None)

    # ------------------------------------------------------------------
    # 操舵模式(D32、D35;C# SimulationEngine SteeringMode 指令)
    # ------------------------------------------------------------------
    def set_steering_mode(self, mode: str, pump: Any = None, direction: Any = None, heading_deg: float | None = None,
                          rot_limit_degpm: float | None = None) -> dict[str, Any]:
        """``steeringMode`` 指令:``mode`` fu / nfu / autopilot / emergency(不分大小寫),``pump`` 1 / 2 / both(其他值不變),
        ``direction`` port / starboard / stop(僅 nfu;不明方向視同 stop、省略則維持),``heading_deg`` / ``rot_limit_degpm``(僅 autopilot)。

        - emergency → autopilot 拒絕(``CommandRejected`` emergencySteering,狀態不變)。
        - autopilotFailure / gyroFailure 時切到 autopilot 拒絕(``CommandRejected`` autopilotUnavailable,狀態不變;C# 相同)。
        - autopilot:給 heading 時設定航向;未給且原本未啟用時保持目前航向;rotLimit 取 max(1, |值|) 度/分。
        - 進出 nfu 時舵令先同步到目前舵角(舵停在原處);離開 nfu 時推動方向歸零。
        回傳 {from, to, pump, pumpFrom, changed}(changed:模式或泵有變;C# 此時發 steeringModeChanged)。
        """
        m = str(mode).strip().lower() if mode is not None else ""
        if m not in STEERING_MODES:
            raise ValueError(f"未知操舵模式 {mode!r}(fu / nfu / autopilot / emergency)")
        if m == "autopilot" and self.ctl.steering_mode == "emergency":
            raise CommandRejected(REJECT_EMERGENCY_STEERING, "應急操舵(emergency)中不可切到自動舵,需先 steeringMode fu")
        if m == "autopilot" and not self.autopilot_available:
            raise CommandRejected(REJECT_AUTOPILOT_UNAVAILABLE, self._autopilot_unavailable_message())
        p = normalize_pump(pump)
        if m == "autopilot":
            if heading_deg is not None:
                self.ctl.autopilot_heading = (float(heading_deg) % 360.0) * DEG
            elif not self.ctl.autopilot:
                self.ctl.autopilot_heading = self.state.psi  # 保持目前航向(Python 無感測器層,指示值 = 真值)
            if rot_limit_degpm is not None:
                self.ctl.autopilot_rot_limit = max(1.0, abs(float(rot_limit_degpm))) * DEG / 60.0
        info = self._set_steering_mode(m, p)
        if m == "nfu":
            self.apply_nfu(direction)
        return info

    @property
    def autopilot_available(self) -> bool:
        """自動舵可用:faults 不含 autopilotFailure 與 gyroFailure(C# SimulationEngine.AutopilotAvailable)。"""
        return not any(f in self.faults for f in AUTOPILOT_BLOCKING_FAULTS)

    def _autopilot_unavailable_message(self) -> str:
        names = "、".join(f for f in AUTOPILOT_BLOCKING_FAULTS if f in self.faults)
        return f"自動舵不可用({names}),不可啟用自動舵"

    def _set_steering_mode(self, to: str, pump: str | None) -> dict[str, Any]:
        c = self.ctl
        frm, pump_from = c.steering_mode, c.steering_pump
        if pump is not None:
            c.steering_pump = pump
        c.steering_mode = to
        if frm != to and "nfu" in (frm, to):
            self._hold_rudder()
        if to != "nfu":
            c.nfu_direction = 0
        c.autopilot = to == "autopilot"
        return {"from": frm, "to": to, "pump": c.steering_pump, "pumpFrom": pump_from,
                "changed": frm != to or pump_from != c.steering_pump}

    def _hold_rudder(self) -> None:
        """舵令同步到目前舵角(夾在滿舵範圍內):舵停在原處。"""
        self.ctl.rudder_order = max(-self.delta_max, min(self.delta_max, self.state.delta))

    def apply_nfu(self, direction: Any) -> int:
        """NFU 推桿:port / starboard → 舵令為該側滿舵(舵以舵機速率移動);stop → 舵令為目前舵角;
        None → 維持目前推動方向;不明方向視同 stop(D35)。回傳推動方向 −1 / 0 / +1。"""
        c = self.ctl
        if direction is None:
            d = c.nfu_direction
        else:
            d = NFU_DIRECTIONS.get(str(direction).strip().lower(), 0)
        c.nfu_direction = d
        if d == 0:
            self._hold_rudder()
        else:
            c.rudder_order = d * self.delta_max
        return d

    def rudder_rate_for_step(self) -> float:
        """本步舵機速率(rad/s;C# RudderRateForStep):emergency 為應急速率,其他模式依泵換算;steeringPumpFailure 再減半。"""
        factor = 0.5 if FAULT_STEERING_PUMP in self.faults else 1.0
        if self.ctl.steering_mode == "emergency":
            return factor * self.delta_rate_emergency
        pump_t = self._sg_two_pumps_s if self.ctl.steering_pump == "both" else self._sg_one_pump_s
        scale = self._sg_nominal_s / pump_t if pump_t else 1.0
        return factor * self.delta_rate * scale

    def rudder_jammed(self) -> bool:
        """舵動不了:steeringGear(emergency 除外)或 steeringFuOnly 時的 fu / autopilot(C# rudderJammed)。"""
        mode = self.ctl.steering_mode
        return (FAULT_STEERING_GEAR in self.faults and mode != "emergency") or \
            (FAULT_STEERING_FU_ONLY in self.faults and mode in ("fu", "autopilot"))

    def steering_json(self) -> dict[str, Any]:
        """state.steering(state.schema.json):mode、pump;nfuActive 只在 nfu 模式輸出。"""
        c = self.ctl
        out: dict[str, Any] = {"mode": c.steering_mode, "pump": c.steering_pump}
        if c.steering_mode == "nfu":
            out["nfuActive"] = c.nfu_direction != 0
        return out

    # ------------------------------------------------------------------
    # 故障、快照
    # ------------------------------------------------------------------
    def inject_fault(self, name: str, args: dict[str, Any] | None = None) -> bool:
        """加入故障(同名不重複,與 C# InjectFault 相同);回傳該名稱是否會改變模型行為(``MODELLED_FAULTS``)。

        自動舵啟用中注入使自動舵不可用的故障(autopilotFailure / gyroFailure)時自動舵跳脫:舵令同步到目前舵角、
        模式回 fu(C# TripAutopilot;是否跳脫可由呼叫前後的 ``ctl.autopilot`` 判斷)。
        ``tugLineBreak``:``args`` 是指令的 args.args 物件(C# FaultArgString;呼叫端不得把 args 本身傳入),
        其 ``id`` 指定的拖船須存在且未離開(否則 ``CommandRejected`` unknownTug / tugUnavailable、不加入 faults);
        斷該船(省略 = 第一艘拉中/待命中的拖船)的拖纜,tugLineParted 事件記入 ``external_events``。"""
        name = str(name)
        tug_id = args.get("id") if isinstance(args, dict) and isinstance(args.get("id"), str) else None
        if name == FAULT_TUG_LINE_BREAK and tug_id is not None:
            if not self.external.supported:
                raise CommandRejected("externalForcesUnsupported", "動力學模型不支援外力")
            tug = self.external.tug(tug_id)
            if tug is None:
                raise CommandRejected("unknownTug", f"沒有拖船 {tug_id}")
            if tug.status == "unavailable":  # 已離開的拖船沒有拖纜可斷(同 C# tugUnavailable,不加入 faults)
                raise CommandRejected("tugUnavailable", f"拖船 {tug_id} 已離開")
        if name not in self.faults:
            self.faults.append(name)
        if self.ctl.autopilot and not self.autopilot_available:
            self._hold_rudder()
            self._set_steering_mode("fu", None)
        if name == FAULT_TUG_LINE_BREAK:
            self._emit(self.external.part_tug_line(tug_id))
        return name in MODELLED_FAULTS

    def clear_fault(self, name: str | None = None) -> int:
        """清除故障:``name`` 為 None、空字串或 all(不分大小寫)時清除全部(C# ClearFault 的語意);回傳清除的筆數。"""
        if name is None or str(name) == "" or str(name).lower() == "all":
            n = len(self.faults)
            if FAULT_TUG_LINE_BREAK in self.faults:
                self.external.restore_tug_lines()
            self.faults = []
            return n
        name = str(name)
        n = self.faults.count(name)
        self.faults = [f for f in self.faults if f != name]
        if n and name == FAULT_TUG_LINE_BREAK:
            self.external.restore_tug_lines()  # 斷纜的拖船可重新帶纜(C# RestoreTugLines)
        return n

    def snapshot(self) -> dict[str, Any]:
        """完整可還原的快照(運動狀態、控制、環境、主機狀態機、故障、擱淺、陣風係數與亂數狀態)。"""
        return {
            "state": copy.deepcopy(self.state),
            "ctl": copy.deepcopy(self.ctl),
            "env": copy.deepcopy(self.env),
            "engine": (self._eng_mode, self._eng_timer, self._n_target, self._n_tau),
            "aground": self.aground,
            "faults": list(self.faults),
            "gust_factor": self.gust_factor,
            "rng": self.rng.getstate(),
            # 外力模組(拖船出力/方向/計時、錨位/鏈長/旗標、碰墊接觸事件、繫纜狀態、岸壁步首轉速;C# ExternalForceSnapshot)
            "external_sections": copy.deepcopy(self.external_sections),
            "external": copy.deepcopy(self.external),
            "bank": copy.deepcopy(self.bank),
            "waves": copy.deepcopy(self.waves),
            "interaction": copy.deepcopy(self.interaction),
            # 時變流場是否已被 setEnvironment 常數覆寫(C# EngineSnapshot.Environment.CurrentOverridden;倒帶到覆寫前即恢復時變)
            "current_overridden": self.current_overridden,
            # 橫搖(φ、φ'、相位與浪激勵成分;C# EngineSnapshot.Roll;未啟用為 None)
            "roll": copy.deepcopy(self.roll),
            # 浪一階運動(浪成分、相位與最近一次結果;C# 無對應快照欄位:純函數,還原後重算;未啟用為 None)
            "seakeeping": copy.deepcopy(self.seakeeping),
        }

    def restore(self, snap: dict[str, Any]) -> None:
        """還原 ``snapshot()`` 的內容(快照本身不被修改,可重複還原)。"""
        self.state = copy.deepcopy(snap["state"])
        self.ctl = copy.deepcopy(snap["ctl"])
        self.env = copy.deepcopy(snap["env"])
        self._eng_mode, self._eng_timer, self._n_target, self._n_tau = snap["engine"]
        self.aground = bool(snap["aground"])
        self.faults = list(snap["faults"])
        self.gust_factor = float(snap["gust_factor"])
        self.rng.setstate(snap["rng"])
        self.current_overridden = bool(snap.get("current_overridden", False))  # 舊快照視為未覆寫(C# ?? false)
        self._refresh_current()
        self._update_shallow()
        if "external" in snap:
            self.external_sections = copy.deepcopy(snap["external_sections"])
            self.external = copy.deepcopy(snap["external"])
            self.bank = copy.deepcopy(snap["bank"])
            self.waves = copy.deepcopy(snap.get("waves"))
            self.interaction = copy.deepcopy(snap.get("interaction"))
        else:  # 舊快照:外力模組回到初始
            self._build_external()
        if "roll" in snap:
            self.roll = copy.deepcopy(snap["roll"])
        else:  # 舊快照:橫搖回到初始(C# 缺 Roll 欄位時相同)
            self._build_roll()
        if "seakeeping" in snap:
            self.seakeeping = copy.deepcopy(snap["seakeeping"])
        else:  # 舊快照:依設定重建(純函數,以還原後的狀態重算)
            self._build_seakeeping()

    # ------------------------------------------------------------------
    # 穩態輔助
    # ------------------------------------------------------------------
    def surge_balance(self, u: float, n: float) -> float:
        """直航穩態:X_H + X_P(含舵零角的阻力)在 v=r=0 時的合力。"""
        X, _, _, _ = self.forces(u, 0.0, 0.0, self.delta_neutral, n, 0.0, 0.0, 0.0, 0.0)
        return X

    def steady_speed_for_rpm(self, rpm: float) -> float:
        """給定轉速的直航穩態速度(m/s),二分法。"""
        n = rpm / 60.0
        if n <= 0:
            return 0.0
        lo, hi = 0.0, 20.0
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            if self.surge_balance(mid, n) > 0:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    def steady_rpm_for_speed(self, u: float) -> float:
        """給定直航速度所需轉速(rpm),二分法(可超過 maxRpm,供初始化用)。"""
        if u <= 0:
            return 0.0
        lo, hi = 0.0, 3.0 * self.n_max
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            if self.surge_balance(u, mid) < 0:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi) * 60.0

    # ------------------------------------------------------------------
    # 力
    # ------------------------------------------------------------------
    def forces(self, u: float, v: float, r: float, delta: float, n: float, thr: float, psi: float,
               ug_e: float = 0.0, ug_n: float = 0.0, breakdown: ForceBreakdown | None = None) -> tuple[float, float, float, float]:
        """回傳 (X, Y, N, 推力 T)。ug_e/ug_n 為對地速度(風的相對速度用)。"""
        L, d, rho = self.L, self.d, self.rho
        h = self.h
        U2 = u * u + v * v
        U = math.sqrt(U2)
        Ue = U if U > self.u_floor else self.u_floor
        vp = v / Ue
        rp = r * L / Ue
        beta = math.atan2(-v, u) if U > 1e-9 else 0.0

        # ---- 船體(Yasukawa & Yoshimura 2015 式 (6)–(8);X、Y 以 ½ρLdU²、N 以 ½ρL²dU² 無因次化)----
        q = 0.5 * rho * L * d * U2
        r0 = r0_prime(self.resistance, U, L, d) * self.f_res
        vp2 = vp * vp
        rp2 = rp * rp
        X_nl = q * (h["Xvv"] * vp2 + h["Xvr"] * vp * rp + h["Xrr"] * rp2 + h["Xvvvv"] * vp2 * vp2)
        YH_lin = q * self.f_lin_sway * (h["Yv"] * vp + h["Yr"] * rp)
        NH_lin = q * L * self.f_lin_yaw * (h["Nv"] * vp + h["Nr"] * rp)
        YH_nl = q * self.f_nonlin * (h["Yvvv"] * vp2 * vp + h["Yvvr"] * vp2 * rp + h["Yvrr"] * vp * rp2 + h["Yrrr"] * rp2 * rp)
        NH_nl = q * L * self.f_nonlin * (h["Nvvv"] * vp2 * vp + h["Nvvr"] * vp2 * rp + h["Nvrr"] * vp * rp2 + h["Nrrr"] * rp2 * rp)
        # 大漂角 / 低速:MMG 多項式只在 |β| 約 20–30°、r' 約 1 內有效(規劃書 6.2),超出時與截面橫流阻力混合。
        # 混合權重取兩個通道的最大值:(1) 船舯漂角 |β|(blendStart/End);(2) 艏搖在船艏/艉造成的局部流向角
        # atan(½L|r|/|u|)(yawBlendStart/End)。通道 (2) 使 U→0 時(多項式以 U 無因次化而歸零)仍有艏搖阻尼。
        ab = abs(beta)
        if ab > math.pi / 2:
            ab = math.pi - ab
        a_yaw = math.atan2(0.5 * L * abs(r), abs(u))
        w_cf = max(_smoothstep(ab, self.cf_a, self.cf_b), _smoothstep(a_yaw, self.cf_ya, self.cf_yb))
        # 阻力永遠與縱向速度反向(倒退時向前推):正常區用標準式 −R0'·½ρLdU²(β 小時 U² ≈ u²),
        # 橫流區改用 −R0'·½ρLd·u|u|,純橫移時縱向阻力為零(橫向力由橫流阻力提供)。
        su = 1.0 if u > 0.0 else (-1.0 if u < 0.0 else 0.0)
        X_res = -0.5 * rho * L * d * r0 * ((1.0 - w_cf) * U2 * su + w_cf * u * abs(u))
        if w_cf > 0.0:
            # 線性項為升力型(Munk 力矩 ∝ sin 2β),在橫流區隨 |cos β| 消失:純橫移(β = 90°)時不再產生
            # 虛假的艏搖力矩;正常區(w_cf = 0)係數不變。多項式 X 項同樣淡出(X'vvvv v'⁴ 在 β → 90° 會給出向前推力)。
            f_lin = 1.0 - w_cf * (1.0 - abs(math.cos(beta)))
            Ycf = 0.0
            Ncf = 0.0
            nstrip = 10
            dx = L / nstrip
            coef = 0.5 * rho * d * self.cf_cd * self.f_nonlin * dx
            for i in range(nstrip):
                xs = -0.5 * L + (i + 0.5) * dx
                vl = v + xs * r
                f = -coef * vl * abs(vl)
                Ycf += f
                Ncf += xs * f
            XH = X_res + (1.0 - w_cf) * X_nl
            YH = f_lin * YH_lin + (1.0 - w_cf) * YH_nl + w_cf * Ycf
            NH = f_lin * NH_lin + (1.0 - w_cf) * NH_nl + w_cf * Ncf
        else:
            XH = X_res + X_nl
            YH = YH_lin + YH_nl
            NH = NH_lin + NH_nl

        # ---- 螺槳 ----
        beta_p = beta - self.xP / L * rp
        if beta_p > 1.5:
            beta_p = 1.5
        elif beta_p < -1.5:
            beta_p = -1.5
        wP = self.wP0 * math.exp(-self.wake_c * beta_p * beta_p)
        va = u * (1.0 - wP)
        T, Q, J, KT = self.prop.thrust_torque(n, va, rho) if abs(J_limit := self.j_max) > 0 else (0.0, 0.0, 0.0, 0.0)
        if n > 0 and J > J_limit:
            # 風車區:多項式截止在 jMax
            T, Q, _, KT = self.prop.thrust_torque(n, J_limit * n * self.prop.diameter, rho)
        XP = (1.0 - self.tP) * T
        YP = 0.0
        NP = 0.0
        if n < 0.0 and T < 0.0:
            # 倒車橫向力:右旋槳艉向左(bow to starboard)
            YP = -self.prop.side_force_factor * abs(T) if self.right_handed else self.prop.side_force_factor * abs(T)
            NP = self.xP * YP

        # ---- 舵 ----
        swirl = 0.0
        if n > 0.0 and KT > 0.0:
            slip = math.sqrt(va * va + 8.0 * KT * n * n * self.prop.diameter**2 / math.pi)
            ur_core = va + self.kappa * (slip - va)
            uR = self.eps * math.sqrt(self.eta * ur_core * ur_core + (1.0 - self.eta) * va * va)
            # 流向由舵面積加權的平均流速決定(η 在滑流內、1−η 在滑流外):倒退中正車時滑流仍由前向後流過舵,u_R > 0
            if self.eta * ur_core + (1.0 - self.eta) * va < 0.0:
                uR = -uR
            # 滑流旋轉造成的有效舵角偏移:隨螺槳負荷(滑流加速因子)增大,上限 5 倍
            if va > 1e-6 and self.swirl_angle != 0.0:
                sfac = slip / va - 1.0
                swirl = self.swirl_angle * (sfac if sfac < 5.0 else 5.0)
        else:
            uR = self.eps * va
        beta_r = beta - self.lR / L * rp
        gR = self.gR_plus if beta_r > 0 else self.gR_minus
        vR = U * gR * beta_r
        UR2 = uR * uR + vR * vR
        alpha = wrap_pi((delta - self.delta_neutral - swirl) - math.atan2(vR, uR))
        a = abs(alpha)
        if a <= self.sch_lin:
            cn = self.f_alpha * math.sin(a)
        elif self.sch_enabled and a <= self.sch_max:
            cn = self.f_alpha * (math.sin(self.sch_lin) + self.sch_slope * (a - self.sch_lin))
        elif self.sch_enabled:
            cn = self.f_alpha * (math.sin(self.sch_lin) + self.sch_slope * (self.sch_max - self.sch_lin))
        else:
            # 一般舵:超過線性區後以 sin 衰減(失速簡化)
            cn = self.f_alpha * math.sin(a) if a <= math.pi / 2 else self.f_alpha * math.sin(math.pi - a)
        FN = 0.5 * rho * self.A_R * UR2 * math.copysign(cn, alpha)
        cd = math.cos(delta)
        sd = math.sin(delta)
        XR = -(1.0 - self.tR) * FN * sd
        YR = -(1.0 + self.aH) * FN * cd
        NR = -(self.xR + self.aH * self.xH) * FN * cd

        # ---- 艏側推 ----
        XT = YT = NT = 0.0
        if thr != 0.0 and self.thr_T > 0.0:
            uu = abs(u) / self.thr_u_half
            fade = math.exp(-0.6931471805599453 * uu * uu)
            YT = thr * self.thr_T * fade
            NT = self.thr_x * YT

        # ---- 風 ----
        XW = YW = NW = 0.0
        if self.env.wind_speed > 0.0:
            Vw = self.env.wind_speed * self.gust_factor  # 本秒有效風速(C# EnvironmentConditions.WindEffectiveSpeedMps)
            wd = self.env.wind_dir_from
            we = -Vw * math.sin(wd) - ug_e
            wn = -Vw * math.cos(wd) - ug_n
            sp_, cp_ = math.sin(psi), math.cos(psi)
            u_rw = we * sp_ + wn * cp_
            v_rw = we * cp_ - wn * sp_
            Vrw2 = u_rw * u_rw + v_rw * v_rw
            if Vrw2 > 1e-6:
                epsw = math.atan2(-v_rw, -u_rw)  # 0 頂風;正 = 風自右舷
                ae = abs(epsw)
                cdl = self.w_CDlH if ae <= math.pi / 2 else self.w_CDlT  # C_Dl,AF(以正面積為基準的表列值)
                s2 = math.sin(2.0 * ae)
                # Blendermann (1994):分母中的 C_Dl 以側面積 A_L 為基準,C_Dl = C_Dl,AF·A_F/A_L(MSS blendermann94 同)
                cdl_al = cdl * self.w_AT / self.w_AL if self.w_AL > 0.0 else cdl
                den = 1.0 - 0.5 * self.w_delta * (1.0 - cdl_al / self.w_CDt) * s2 * s2
                qa = 0.5 * self.rho_a * Vrw2
                XW = -qa * self.w_AT * cdl * math.cos(ae) / den
                cy = self.w_CDt * math.sin(ae) / den
                cnw = (self.w_sL / self.loa - 0.18 * (ae - math.pi / 2)) * cy
                sgn = 1.0 if epsw >= 0 else -1.0
                YW = -sgn * qa * self.w_AL * cy
                NW = -sgn * qa * self.w_AL * self.loa * cnw

        X = XH + XP + XR + XT + XW
        Y = YH + YP + YR + YT + YW
        N = NH + NP + NR + NT + NW
        if breakdown is not None:
            breakdown.hull = (XH, YH, NH)
            breakdown.propeller = (XP, YP, NP)
            breakdown.rudder = (XR, YR, NR)
            breakdown.thruster = (XT, YT, NT)
            breakdown.wind = (XW, YW, NW)
            breakdown.thrust, breakdown.torque, breakdown.j, breakdown.kt = T, Q, J, KT
            breakdown.alpha_r, breakdown.u_r = alpha, uR
        return X, Y, N, T

    # ------------------------------------------------------------------
    # 積分
    # ------------------------------------------------------------------
    def _derivs(self, s: tuple[float, ...], delta_cmd: float, n_target: float, n_tau: float, thr_cmd: float,
                rudder_rate: float | None = None, ext: tuple[float, float, float] | None = None) -> tuple[float, ...]:
        """狀態導數。``rudder_rate`` 為本步的舵機速率(rad/s;舵機故障時 0,舵角不動),None 取係數檔值。
        ``ext`` 為該 RK4 階段的船體座標外力 (X, Y, N)(拖船/錨/泊位/岸壁;None = 無外力,與舊版逐位元相同)。"""
        if rudder_rate is None:
            rudder_rate = self.delta_rate
        x, y, psi, u, v, r, delta, n, thr, _track = s
        ce, cn_ = self.env.current_en
        sp_, cp_ = math.sin(psi), math.cos(psi)
        ug_e = u * sp_ + v * cp_ + ce
        ug_n = u * cp_ - v * sp_ + cn_
        X, Y, N, _ = self.forces(u, v, r, delta, n, thr, psi, ug_e, ug_n)
        if ext is not None:
            X += ext[0]
            Y += ext[1]
            N += ext[2]
        m, mx, my = self.m, self.mx, self.my
        xg = self.xG
        du = (X + (m + my) * v * r + xg * m * r * r) / (m + mx)
        # 2×2:[(m+my) xg·m; xg·m (Izz+Jzz+xg²m)]·[dv; dr] = [Y − (m+mx)·u·r; N − xg·m·u·r]
        a11 = m + my
        a12 = xg * m
        a22 = self.Izz + self.Jzz + xg * xg * m
        b1 = Y - (m + mx) * u * r
        b2 = N - xg * m * u * r
        det = a11 * a22 - a12 * a12
        dv = (b1 * a22 - a12 * b2) / det
        dr = (a11 * b2 - a12 * b1) / det
        # 致動器
        e_d = delta_cmd - delta
        dd = e_d / 1.0
        if dd > rudder_rate:
            dd = rudder_rate
        elif dd < -rudder_rate:
            dd = -rudder_rate
        e_n = n_target - n
        dn = e_n / n_tau
        if dn > self.n_rate:
            dn = self.n_rate
        elif dn < -self.n_rate:
            dn = -self.n_rate
        e_t = thr_cmd - thr
        dth = e_t / 2.0
        if dth > self.thr_rate:
            dth = self.thr_rate
        elif dth < -self.thr_rate:
            dth = -self.thr_rate
        return (ug_e, ug_n, r, du, dv, dr, dd, dn, dth, math.sqrt(ug_e * ug_e + ug_n * ug_n))

    def _engine_logic(self, engine_failed: bool = False) -> None:
        """車鐘/轉速指令 → 本步的轉速目標與時間常數(規劃書 6.2「主機/推進控制」)。

        模式:stopped / stopping(停俥滑行)/ run(已點火朝指令轉速)/ reversing(換向:燃油切斷、等軸轉速降到起動門檻且逾
        reversalDelay_s)/ starting(停俥後重新起動,startDelay_s)。一旦進入 run,直到指令改變方向或歸零才離開。
        ``engine_failed``(mainEngine 故障):指令視為 0,軸轉速以停俥時間常數衰減(C# ActuatorModel.EffectiveRpmOrder)。
        """
        n_cmd = 0.0 if engine_failed else self.ctl.rpm_order / 60.0
        n = self.state.n
        small = 0.02 * self.n_max
        dt = self.dt
        if abs(n_cmd) < 1e-9:
            self._eng_mode = "stopped" if abs(n) < small else "stopping"
            self._n_target, self._n_tau = 0.0, self.n_stop_tau
            self._eng_timer = 0.0
            return
        cmd_dir = 1.0 if n_cmd > 0 else -1.0
        if self._eng_mode == "run" and self._n_target * cmd_dir > 0:
            self._n_target, self._n_tau = n_cmd, self.n_tau
            return
        shaft_dir = 0.0 if abs(n) < small else (1.0 if n > 0 else -1.0)
        if shaft_dir == cmd_dir:
            self._eng_mode = "run"
            self._n_target, self._n_tau = n_cmd, self.n_tau
            self._eng_timer = 0.0
            return
        if shaft_dir != 0.0 or self._eng_mode == "reversing":
            # 換向:燃油切斷、軸轉速衰減;計時自下令起算;逾時且 |n| 低於起動門檻才反向點火
            if self._eng_mode != "reversing":
                self._eng_mode = "reversing"
                self._eng_timer = 0.0
            self._eng_timer += dt
            if self._eng_timer >= self.n_rev_delay and abs(n) <= self.n_start_threshold:
                self._eng_mode = "run"
                self._n_target, self._n_tau = n_cmd, self.n_tau
            else:
                self._n_target, self._n_tau = 0.0, self.n_stop_tau
            return
        # 軸靜止、未在換向:起動延遲
        if self._eng_mode != "starting":
            self._eng_mode = "starting"
            self._eng_timer = 0.0
        self._eng_timer += dt
        if self._eng_timer >= self.n_start_delay:
            self._eng_mode = "run"
            self._n_target, self._n_tau = n_cmd, self.n_tau
        else:
            self._n_target, self._n_tau = 0.0, self.n_stop_tau

    def _autopilot(self) -> None:
        """簡單 PID 航向控制(含 ROT 與舵角限制)。"""
        if not self.ctl.autopilot:
            return
        s = self.state
        err = wrap_pi(self.ctl.autopilot_heading - s.psi)
        rot_cmd = max(-self.ctl.autopilot_rot_limit, min(self.ctl.autopilot_rot_limit, 0.02 * err))
        kp, kd = 3.0, 60.0  # 舵角 = Kp·航向誤差(以 ROT 限制) − Kd·(r − rot_cmd)
        delta_cmd = kp * err - kd * (s.r - rot_cmd)
        lim = min(self.ctl.autopilot_rudder_limit, self.delta_max)
        self.ctl.rudder_order = max(-lim, min(lim, delta_cmd))

    def step(self) -> None:
        """前進一個固定步長(RK4)。凍結時狀態不變(時間不前進);擱淺時只前進時間。"""
        if self.ctl.frozen:
            return
        s = self.state
        t0 = s.tick * self.dt  # 步首練習時間(C# Advance 的 t;空間變化流場的目標船取流用)
        # 潮汐/區域水深:淺水修正以步首(tick·dt、步首位置)的有效水深重算(C# 每步由 EnvironmentSample 取樣;無潮汐也無區域時係數不變)
        if self.tide is not None or self.depth_zones:
            self._update_shallow()
        # 陣風:每秒以種子亂數更新一次(即使 gustiness = 0 也抽號,使亂數序列與快照的計數一致;C# Advance 同)
        if s.tick % self._steps_per_second == 0:
            self.gust_factor = 1.0 + self.env.gustiness * (2.0 * self.rng.random() - 1.0)
        rudder_jammed = self.rudder_jammed()
        engine_failed = FAULT_MAIN_ENGINE in self.faults
        thruster_failed = FAULT_BOW_THRUSTER in self.faults
        self._autopilot()
        self._engine_logic(engine_failed)
        if self.roll is not None:
            # 橫搖(C# Advance:3-DOF RK4 之前,以步首狀態、步首環境取樣(含陣風的風、自船位置的流)與目前 Hs 推進;不回饋 3-DOF)
            w_eff = self.env.wind_speed * self.gust_factor
            wind_e = -w_eff * math.sin(self.env.wind_dir_from)
            wind_n = -w_eff * math.cos(self.env.wind_dir_from)
            cur_e, cur_n = self.env.current_en
            self.roll.step(self._kin(), wind_e, wind_n, cur_e, cur_n, self.waves.hs if self.waves is not None else 0.0, t0, self.dt)
        if self.aground:
            s.u = s.v = s.r = 0.0
            s.t += self.dt
            s.tick += 1
            self._refresh_current()
            self._refresh_seakeeping()
            return
        dt = self.dt
        y0 = s.as_tuple()
        dcmd, nt, ntau = self.ctl.rudder_order, self._n_target, self._n_tau
        tcmd = 0.0 if thruster_failed else self.ctl.thruster_order  # 側推故障:令視為 0,實際推力依延遲衰減
        rate = 0.0 if rudder_jammed else self.rudder_rate_for_step()  # 舵機故障:速率 0,舵角停在目前位置(舵令照記)
        ext = self.external if self.external is not None and self.external.active else None
        bank = self.bank if self.bank is not None and self.bank.active else None
        waves = self.waves if self.waves is not None and self.waves.active else None
        interaction = self.interaction if self.interaction is not None and self.interaction.active else None
        field = None
        env_s = None
        if ext is not None or bank is not None or waves is not None or interaction is not None:
            # 外力(C# Advance):環境取樣於步首;拖船出力以步首對水速度更新;岸壁螺槳項用步首轉速(四階段共用);船間交互作用取步首的目標船狀態
            env_s = self._env_sample()
            if ext is not None:
                ext.pre_step(Kin(y0[0], y0[1], y0[2], y0[3], y0[4], y0[5]), dt)
            if bank is not None:
                bank.pre_step(y0[7] * 60.0)
            if interaction is not None:
                interaction.pre_step()

            def base_field(k: Kin) -> tuple[float, float, float] | None:
                """外力模組 / 岸壁 / 兩者之和(C# baseField;兩者皆無時 None)。"""
                if bank is None:
                    return ext.evaluate(k, env_s) if ext is not None else None
                fb = bank.evaluate(k, env_s)
                if ext is None:
                    return fb
                fa = ext.evaluate(k, env_s)
                return (fa[0] + fb[0], fa[1] + fb[1], fa[2] + fb[2])

            def wave_field(k: Kin) -> tuple[float, float, float] | None:
                """外力模組/岸壁 (+ 浪)(C# field 在加入船間交互作用之前;皆無時 None)。"""
                fa = base_field(k)
                if waves is None:
                    return fa
                # 波浪漂移力與前者相加(C# SumForceField(baseField, waves);只有浪時直接取浪)
                fw = waves.evaluate(k, env_s)
                if fa is None:
                    return fw
                return (fa[0] + fw[0], fa[1] + fw[1], fa[2] + fw[2])

            def field(y: tuple[float, ...]) -> tuple[float, float, float]:
                k = Kin(y[0], y[1], y[2], y[3], y[4], y[5])
                fa = wave_field(k)
                if interaction is None:
                    return fa  # type: ignore[return-value]
                # 船間交互作用最後相加(C# SumForceField(field, interaction);只有它時直接取它)
                fi = interaction.evaluate(k, env_s)
                if fa is None:
                    return fi
                return (fa[0] + fi[0], fa[1] + fi[1], fa[2] + fi[2])
        k1 = self._derivs(y0, dcmd, nt, ntau, tcmd, rate, field(y0) if field else None)
        y1 = tuple(a + 0.5 * dt * b for a, b in zip(y0, k1))
        k2 = self._derivs(y1, dcmd, nt, ntau, tcmd, rate, field(y1) if field else None)
        y2 = tuple(a + 0.5 * dt * b for a, b in zip(y0, k2))
        k3 = self._derivs(y2, dcmd, nt, ntau, tcmd, rate, field(y2) if field else None)
        y3 = tuple(a + dt * b for a, b in zip(y0, k3))
        k4 = self._derivs(y3, dcmd, nt, ntau, tcmd, rate, field(y3) if field else None)
        yn = tuple(a + dt / 6.0 * (b1 + 2.0 * b2 + 2.0 * b3 + b4) for a, b1, b2, b3, b4 in zip(y0, k1, k2, k3, k4))
        s.x, s.y, s.psi, s.u, s.v, s.r, s.delta, s.n, s.thr, s.track = yn
        if s.psi >= TWO_PI or s.psi < 0.0:
            s.psi = math.fmod(s.psi, TWO_PI)
            if s.psi < 0.0:
                s.psi += TWO_PI
        # 舵角硬限制、轉速限制
        if s.delta > self.delta_max:
            s.delta = self.delta_max
        elif s.delta < -self.delta_max:
            s.delta = -self.delta_max
        s.t += dt
        s.tick += 1
        # 時變流場:步末以新時刻的模型值覆寫流向/流速(C# Advance 的 RefreshCurrent;state 與下一步的取樣用新時刻的流)
        self._refresh_current()
        if ext is not None:
            # 步末:錨(鏈長/走錨/事件)、泊位(碰墊事件/硬接觸/繫纜);環境為步首取樣(C# 相同)
            events: list[dict[str, Any]] = []
            ext.post_step(self._kin(), env_s, dt, events)
            for ev in events:
                self._emit(ev)
        if bank is not None:
            bank.update_last(self._kin(), self._water_depth_or_inf(), s.n * 60.0)
        if waves is not None:
            waves.update_last(self._kin(), self._water_depth_or_inf())
        if interaction is not None:
            # 目標船推進(C# TrafficManager.Step 在自船之後)→ 步末結果 → 門檻事件(C# RaiseInteractionTransition)
            events_si: list[dict[str, Any]] = []
            # 空間變化流場:目標船以自身位置、步首時刻 t0 取流(C# TrafficManager.Step 的 currentAt);均勻流時 None(位元與舊版相同)
            interaction.post_step(self._kin(), Env(env_s.current_e, env_s.current_n, self._water_depth_or_inf()), dt, events_si,
                                  current_at=(lambda x, y: self.current_en_at(t0, x, y)) if self.current_field_active else None)
            for ev in events_si:
                self._emit(ev)
        # 浪一階運動步末結果(C# Advance 的 RefreshSeakeeping:浪 UpdateLast 之後、擱淺檢查之前;不影響 3-DOF;未啟用時不做任何事)
        self._refresh_seakeeping()
        # 擱淺/水深檢查
        if self.env.water_depth is not None and self.depth_below_keel() <= 0.0:
            self.aground = True
            s.u = s.v = s.r = 0.0

    def run(self, seconds: float, callback=None) -> None:
        steps = int(round(seconds / self.dt))
        for _ in range(steps):
            self.step()
            if callback is not None and callback(self):
                break

    # ------------------------------------------------------------------
    # 輸出
    # ------------------------------------------------------------------
    def squat(self) -> float:
        h = self._effective_depth()
        if h is None:
            return 0.0
        U = math.hypot(self.state.u, self.state.v)
        fnh = U / math.sqrt(GRAVITY * h)
        if fnh >= 0.95:
            fnh = 0.95
        return self.squat_cs * self.vol / (self.L * self.L) * fnh * fnh / math.sqrt(1.0 - fnh * fnh)

    def depth_below_keel(self) -> float:
        h = self._effective_depth()
        if h is None:
            return 999.0
        return h - max(self.sp.loading.draft_fore_m, self.sp.loading.draft_aft_m) - self.squat()

    def ground_velocity(self) -> tuple[float, float]:
        s = self.state
        ce, cn_ = self.env.current_en
        return s.u * math.sin(s.psi) + s.v * math.cos(s.psi) + ce, s.u * math.cos(s.psi) - s.v * math.sin(s.psi) + cn_

    def state_hash(self) -> str:
        """狀態雜湊(sha256 over 全部浮點狀態的 IEEE-754 位元,含本秒陣風係數)。"""
        s = self.state
        payload = struct.pack("<d10dq", s.t, s.x, s.y, s.psi, s.u, s.v, s.r, s.delta, s.n, s.thr, self.gust_factor, s.tick)
        # 操舵模式只在非預設(nfu / emergency / 泵非 "1")時追加 3 個 int64(模式索引、泵索引、NFU 方向;與 C# 相同的配置規則):
        # fu 與 autopilot(與既有自動舵同義,其舵令已在狀態內)維持舊版雜湊
        c = self.ctl
        if c.steering_mode in ("nfu", "emergency") or c.steering_pump != "1":
            payload += struct.pack("<3q", STEERING_MODES.index(c.steering_mode), STEERING_PUMPS.index(c.steering_pump), c.nfu_direction)
        # 外力與岸壁:只在使用時追加(欄位與順序同 C# ExternalForceModel.WriteHash / BankEffectModel.WriteHash),未使用的情境雜湊不變
        if self.external is not None and self.external.active:
            payload += self.external.hash_bytes()
        if self.bank is not None and self.bank.active:
            payload += self.bank.hash_bytes()
        # 波浪漂移力:有 environment.waves 時追加(C# WaveDriftModel.WriteHash;無浪的情境雜湊不變)
        if self.waves is not None and self.waves.active:
            payload += self.waves.hash_bytes()
        # 船間交互作用:啟用時追加(C# ShipInteractionModel.WriteHash;未啟用的情境雜湊不變)
        if self.interaction is not None and self.interaction.active:
            payload += self.interaction.hash_bytes()
        # 橫搖:情境啟用 ship.roll 時追加(C# RollModel.WriteHash;未啟用的情境雜湊不變)
        if self.roll is not None:
            payload += self.roll.hash_bytes()
        # 浪一階運動:情境啟用 ship.seakeeping 且有輸出(有浪、Hs > 0)時追加(C# SeakeepingModel.WriteHash;未啟用或無浪的情境雜湊不變)
        if self.seakeeping is not None and self.seakeeping.last is not None:
            payload += self.seakeeping.hash_bytes()
        return hashlib.sha256(payload).hexdigest()

    def set_start_utc(self, iso_or_none: str | None) -> datetime:
        """設定練習開始 UTC(C# SimulationEngine.ResolveStartUtc 的規則):ISO 8601 可解析者採用(無時區視為 UTC),
        否則取現在時刻(截到毫秒)。回傳採用的時刻。"""
        start = parse_utc(iso_or_none)
        if start is None:
            now = datetime.now(timezone.utc)
            start = now.replace(microsecond=now.microsecond - now.microsecond % 1000)
        self.start_utc = start
        return start

    def utc_at(self, t: float) -> str | None:
        """模擬時間 t(秒)的 UTC 字串(state.utc;格式同 C# UtcFormat:yyyy-MM-ddTHH:mm:ss.fffZ);未設定開始時刻時 None。"""
        if self.start_utc is None:
            return None
        return format_utc(self.start_utc + timedelta(seconds=t))

    def state_json(self) -> dict[str, Any]:
        """依 state.schema.json 的自船狀態(wind.trueSpeed 為含陣風係數的有效風速,與 C# BuildState 相同)。"""
        s = self.state
        ug_e, ug_n = self.ground_velocity()
        sog = math.hypot(ug_e, ug_n)
        cog = deg360(math.atan2(ug_e, ug_n)) if sog > 1e-3 else deg360(s.psi)
        lat, lon = self.ltp.to_geodetic(s.x, s.y)
        wind = self.env
        w_eff = wind.wind_speed * self.gust_factor
        # 相對風(船體座標)
        we = -w_eff * math.sin(wind.wind_dir_from) - ug_e
        wn = -w_eff * math.cos(wind.wind_dir_from) - ug_n
        rel_speed = math.hypot(we, wn)
        rel_dir = deg360(math.atan2(-we, -wn) - s.psi) if rel_speed > 1e-6 else 0.0
        if FAULT_MAIN_ENGINE in self.faults:
            eng_state = "failed"
        else:
            eng_state = "stopped" if self._eng_mode == "stopped" else ("starting" if self._eng_mode in ("starting", "reversing") else "running")
        load_pct = min(100.0, 100.0 * (abs(s.n) / self.n_max) ** 3) if self.n_max > 0 else 0.0
        utc = self.utc_at(s.t)
        return {
            "t": round(s.t, 6),
            "tick": s.tick,
            **({"utc": utc} if utc is not None else {}),
            "shipId": self.sp.ship_id,
            "pos": {"lat": lat, "lon": lon, "x": s.x, "y": s.y},
            "heading": deg360(s.psi),
            "cog": cog,
            "sog": sog / KN_TO_MPS,
            "stw": s.u / KN_TO_MPS,
            "rot": math.degrees(s.r) * 60.0,
            "u": s.u,
            "v": s.v,
            "r": s.r,
            "drift": math.degrees(math.atan2(-s.v, s.u)) if math.hypot(s.u, s.v) > 1e-3 else 0.0,
            "rudder": math.degrees(s.delta),
            "rudderOrder": round(math.degrees(self.ctl.rudder_order), 6),  # 度→弧度→度的浮點誤差
            "rpm": s.n * 60.0,
            "rpmOrder": round(self.ctl.rpm_order, 6),
            "telegraph": self.ctl.telegraph,
            "thruster": {"order": self.ctl.thruster_order, "actual": s.thr},
            "depthBelowKeel": self.depth_below_keel(),
            "waterDepth": self._effective_depth() if self.env.water_depth is not None else 999.0,
            **({"tideHeight_m": self.tide_height()} if self.tide is not None else {}),
            "squat": self.squat(),
            "wind": {"trueSpeed": w_eff / KN_TO_MPS, "trueDir": deg360(wind.wind_dir_from),
                     "relSpeed": rel_speed / KN_TO_MPS, "relDir": rel_dir},
            "current": {"set": deg360(wind.current_set), "drift": wind.current_speed / KN_TO_MPS},
            **({"currentSource": self.current_source} if self.current_source is not None else {}),
            "loading": self.sp.loading.name,
            "draft": {"fore": self.sp.loading.draft_fore_m, "aft": self.sp.loading.draft_aft_m},
            "engine": {"state": eng_state, "startsRemaining": max_consecutive_starts(self.sp.engine), "load_pct": load_pct},
            "faults": list(self.faults),
            "flags": {"frozen": self.ctl.frozen, "aground": self.aground, "collision": False},
            "steering": self.steering_json(),
            **self.external_state_json(),
        }

    def external_state_json(self) -> dict[str, Any]:
        """state.tugs[] / anchors[] / berth / bank(C# BuildState:拖船有定義才輸出、錨在 particulars 有錨資料時輸出、
        泊位有定義才輸出、岸壁使用中才輸出)。"""
        out: dict[str, Any] = {}
        if self.external is not None:
            k = self._kin()
            for key, val in (("tugs", self.external.tug_states(k)), ("anchors", self.external.anchor_states()),
                             ("berth", self.external.berth_state())):
                if val is not None:
                    out[key] = val
        if self.bank is not None and self.bank.active:
            out["bank"] = self.bank.state()
        if self.waves is not None and self.waves.active:
            out["waves"] = self.waves.state()
        if self.interaction is not None and self.interaction.active:
            out["shipInteraction"] = self.interaction.state()
        if self.roll is not None:
            out["roll"] = self.roll.state()
        if self.seakeeping is not None and self.seakeeping.last is not None:
            out["waveMotion"] = self.seakeeping.state()
        return out


def make_ship(ship_id: str, loading: str = "full", dt: float = 0.02, coeffs: dict[str, Any] | None = None,
              prefer_file: bool = True, seed: int = 1) -> MMGShip:
    """便利函式:讀 particulars 與係數檔(無則即時估計)建立模型。"""
    from .coefficients import load_or_estimate
    from .particulars import load_particulars

    sp = load_particulars(ship_id, loading)
    c = coeffs if coeffs is not None else load_or_estimate(sp, prefer_file=prefer_file)
    return MMGShip(sp, c, dt=dt, seed=seed)
