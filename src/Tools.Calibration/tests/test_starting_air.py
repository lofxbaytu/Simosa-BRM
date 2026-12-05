"""state.engine.startsRemaining(第三十八輪,主機起動空氣):參考實作只輸出上限(與 C# 初值一致),不模擬消耗、用完時擋下與補氣。

上限 = particulars engine.maxConsecutiveStarts(No.1 交船文件 19 次);缺值(No.2)用 ASSUMED 19,與 C# StartingAir.AssumedMaxConsecutiveStarts、
網頁 ship-config.ts ASSUMED_MAX_CONSECUTIVE_STARTS 相同(本檔以原始碼字面值核對三處常數)。
"""

from __future__ import annotations

import json
import re

from simosa_brm.mmg import ASSUMED_MAX_CONSECUTIVE_STARTS, make_ship, max_consecutive_starts
from simosa_brm.paths import repo_root


def test_fsb1_uses_delivery_document_value() -> None:
    particulars = json.loads((repo_root() / "data" / "ships" / "FSB1" / "particulars.json").read_text(encoding="utf-8"))
    assert particulars["engine"]["maxConsecutiveStarts"] == 19
    assert make_ship("FSB1", "full").state_json()["engine"]["startsRemaining"] == 19


def test_fsb2_uses_assumed_value_not_zero() -> None:
    particulars = json.loads((repo_root() / "data" / "ships" / "FSB2" / "particulars.json").read_text(encoding="utf-8"))
    assert particulars["engine"]["maxConsecutiveStarts"] is None  # 交船文件沒有;假設值不寫回 particulars
    for loading in ("full", "ballast"):
        assert make_ship("FSB2", loading).state_json()["engine"]["startsRemaining"] == ASSUMED_MAX_CONSECUTIVE_STARTS == 19


def test_capacity_rule_matches_csharp() -> None:
    assert max_consecutive_starts({"maxConsecutiveStarts": 12}) == 12
    assert max_consecutive_starts({"maxConsecutiveStarts": None}) == 19
    assert max_consecutive_starts({}) == 19
    assert max_consecutive_starts({"maxConsecutiveStarts": 0}) == 19


def test_reference_does_not_consume_starts() -> None:
    ship = make_ship("FSB1", "full")
    for order in ("DSAH", "STOP", "DSAS", "STOP"):
        ship.set_telegraph(order)
        for _ in range(50):
            ship.step()
    assert ship.state_json()["engine"]["startsRemaining"] == 19


def test_assumed_constant_same_in_csharp_and_web() -> None:
    root = repo_root()
    cs = (root / "src" / "SimCore" / "Physics" / "StartingAir.cs").read_text(encoding="utf-8")
    ts = (root / "src" / "Instruments.Web" / "src" / "lib" / "ship-config.ts").read_text(encoding="utf-8")
    m_cs = re.search(r"public const int AssumedMaxConsecutiveStarts = (\d+);", cs)
    m_ts = re.search(r"export const ASSUMED_MAX_CONSECUTIVE_STARTS = (\d+);", ts)
    assert m_cs and m_ts
    assert int(m_cs.group(1)) == int(m_ts.group(1)) == ASSUMED_MAX_CONSECUTIVE_STARTS
