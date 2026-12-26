"""gpu_lock.py never takes the card beside the owner's tracker because it could not read who is running (paw-kavbm)."""
import json
import subprocess
import sys
from pathlib import Path

import pytest

pytestmark = pytest.mark.skipif(sys.platform != "win32", reason="gpu_lock.py is Windows only")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ROWS = [{"ProcessId": 10, "ParentProcessId": 1, "Name": "pawscript.exe", "CommandLine": "pawscript.exe"},
        {"ProcessId": 11, "ParentProcessId": 10, "Name": "python.exe", "CommandLine": "python -m pawtrack.cli"},
        {"ProcessId": 12, "ParentProcessId": 1, "Name": "python.exe", "CommandLine": "python -m pawtrack.cli C:/J\u00f6rg"}]


def test_a_letter_nothing_can_decode_hides_no_sidecar(monkeypatch):
    import gpu_lock
    raw = json.dumps(ROWS, ensure_ascii=False).encode("utf-8").replace("\u00f6".encode("utf-8"), b"\x81")   # what the OEM code page sent
    monkeypatch.setattr(subprocess, "check_output", lambda *a, **k: raw)
    assert gpu_lock.owner_sidecars() == [11]


def test_an_unreadable_process_list_counts_as_busy(monkeypatch):
    import gpu_lock
    for out in (b"", b"not json"):
        monkeypatch.setattr(subprocess, "check_output", lambda *a, _o=out, **k: _o)
        assert gpu_lock.owner_sidecars() is None and gpu_lock.owner_busy() is True

    def late(*a, **k):
        raise subprocess.TimeoutExpired("powershell", 20)
    monkeypatch.setattr(subprocess, "check_output", late)
    assert gpu_lock.owner_busy() is True


def test_no_app_is_not_busy(monkeypatch):
    import gpu_lock
    monkeypatch.setattr(subprocess, "check_output", lambda *a, **k: json.dumps(ROWS[2:]).encode())
    assert gpu_lock.owner_sidecars() == [] and gpu_lock.owner_busy() is False


def test_the_real_list_reads_with_an_accent_on_a_command_line():
    import gpu_lock
    p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)", "J\u00fcrgen \u732b"])
    try:
        assert gpu_lock.owner_sidecars() is not None
    finally:
        p.kill()
