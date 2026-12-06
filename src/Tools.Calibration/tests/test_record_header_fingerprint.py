"""核心紀錄標頭的選填欄位 ``mathFingerprint``(第四十輪;數學函式指紋,SimCore.Host ``--replay`` 判讀用,docs/design/testing.md 2.1)。

Python 端讀核心紀錄的地方(``nmea_check.read_states``、``test_scenario_params`` 比對 ``header.scenario`` / ``header.parameterSet``)
只取自己要的鍵,這個欄位接受並忽略。Python 參考伺服器(``simosa_brm.server``)不寫紀錄,所以也不寫指紋。
指紋的值依作業系統的數學函式庫而不同,這裡只檢查格式,不寫死。
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from simosa_brm import nmea_check as nc
from simosa_brm import paths

FIXTURES_DIR = paths.repo_root() / "src" / "Instruments.Web" / "tests" / "fixtures"
FINGERPRINT = re.compile(r"^m1-[0-9a-f]{16}$")


def _fixtures() -> list[Path]:
    files = sorted(FIXTURES_DIR.glob("record-*-core.jsonl"))
    assert len(files) >= 30, f"只找到 {len(files)} 份核心紀錄夾具"
    return files


def test_fixture_headers_carry_well_formed_fingerprint_header_version_stays_2():
    seen = set()
    for p in _fixtures():
        with open(p, encoding="utf-8") as f:
            header = json.loads(f.readline())
        assert header["kind"] == "header" and header["version"] == 2, p.name
        assert FINGERPRINT.match(header.get("mathFingerprint", "")), f"{p.name}:mathFingerprint 格式不對"
        seen.add(header["mathFingerprint"])
    # 夾具都在同一台(同一種作業系統的)電腦上重錄
    assert len(seen) == 1


def test_readers_ignore_fingerprint(tmp_path: Path):
    src = FIXTURES_DIR / "record-E07-core.jsonl"
    lines = src.read_text(encoding="utf-8").splitlines()
    header = json.loads(lines[0])
    assert "mathFingerprint" in header
    del header["mathFingerprint"]
    without = tmp_path / "without.jsonl"
    without.write_text("\n".join([json.dumps(header, ensure_ascii=False)] + lines[1:]) + "\n", encoding="utf-8")
    a = nc.read_states(src)
    b = nc.read_states(without)
    assert len(a) == 30
    assert a == b


def test_python_reference_server_writes_no_records():
    """參考伺服器不寫紀錄檔,所以不需要(也沒有)指紋;若日後加了寫紀錄,這個測試提醒要一併決定指紋怎麼處理。"""
    src = (paths.repo_root() / "src" / "Tools.Calibration" / "simosa_brm" / "server.py").read_text(encoding="utf-8")
    assert ".jsonl" not in src
    assert "mathFingerprint" not in src
