"""夾具重錄工具 tools/fixtures/rerecord-core-fixtures.py 的重播判定(第四十輪):只接受判定表第 1 列(指紋相同、全部一致)。

結果行要與 C# 的 ``ReplayVerdicts.AllConsistent``(src/SimCore/Recording/ReplayVerdict.cs)逐字相同;本檔讀 C# 原始碼核對,
任何一邊改字而另一邊沒改就會失敗(夾具工具若因此拒絕所有重播,重錄就做不下去)。
"""
from __future__ import annotations

import importlib.util
import re
import sys

from simosa_brm import paths

ROOT = paths.repo_root()


def _tool():
    path = ROOT / "tools" / "fixtures" / "rerecord-core-fixtures.py"
    spec = importlib.util.spec_from_file_location("rerecord_core_fixtures", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules.setdefault("rerecord_core_fixtures", mod)
    spec.loader.exec_module(mod)
    return mod


def _cs_const(name: str) -> str:
    src = (ROOT / "src" / "SimCore" / "Recording" / "ReplayVerdict.cs").read_text(encoding="utf-8")
    m = re.search(r"public const string " + re.escape(name) + r'\s*=\s*"([^"]*)"\s*;', src)
    assert m, f"ReplayVerdict.cs 找不到 const {name}"
    return m.group(1)


def _output(result: str, fingerprint: str, extra: str = "") -> str:
    return "\n".join([
        "  完整性雜湊:一致",
        "  事件序列:紀錄 9 / 重播 9,一致",
        fingerprint,
        "  評估摘要:與紀錄一致",
        extra,
        result,
    ]) + "\n"


SAME = "  數學函式指紋:紀錄 m1-0123456789abcdef / 本機 m1-0123456789abcdef,相同"
DIFF = "  數學函式指紋:紀錄 m1-0123456789abcdef / 本機 m1-fedcba9876543210,不同"
NONE = "  數學函式指紋:紀錄沒有(2026.12.40 之前錄的)/ 本機 m1-0123456789abcdef"
VERSION_DIFFERS = "  數學函式指紋:紀錄 m2-0123456789abcdef / 本機 m1-0123456789abcdef,無法比較(引數表版本不同)"
MALFORMED = "  數學函式指紋:紀錄 (空字串) / 本機 m1-0123456789abcdef,無法比較(格式不正確)"


def test_ok_line_matches_csharp_constant():
    assert _tool().REPLAY_OK_LINE == _cs_const("AllConsistent")


def test_accepts_only_row1_with_same_fingerprint():
    t = _tool()
    ok = _cs_const("AllConsistent")
    assert t.replay_problem(_output(ok, SAME)) is None
    # 第 4 列(指紋不同,雜湊仍一致)與第 5 列(預期的雜湊不同):結束碼 0,但夾具不接受
    assert t.replay_problem(_output(_cs_const("AllConsistentFingerprintDiffers"), DIFF)) is not None
    assert t.replay_problem(_output(_cs_const("ExpectedHashDifference"), DIFF)) is not None
    assert t.replay_problem(_output(ok, DIFF)) is not None
    # 沒有指紋(舊版主控程序)或沒有指紋行
    assert t.replay_problem(_output(ok, NONE)) is not None
    # 指紋無法比較(引數表版本不同、格式不正確;審查後修正 F-B):雜湊一致時結果行是第 1 列,但夾具仍不接受
    assert t.replay_problem(_output(ok, VERSION_DIFFERS)) is not None
    assert t.replay_problem(_output(ok, MALFORMED)) is not None
    assert t.replay_problem(_output(ok, "")) is not None
    # 其他結果行、兩行結果、評估摘要不一致
    assert t.replay_problem(_output(_cs_const("HashMismatch"), SAME)) is not None
    assert t.replay_problem(_output(_cs_const("HashOkButIntegrityOrEvents"), SAME)) is not None
    assert t.replay_problem(_output(ok, SAME, ok)) is not None
    assert t.replay_problem(_output(ok, SAME).replace("與紀錄一致", "與紀錄不一致")) is not None
