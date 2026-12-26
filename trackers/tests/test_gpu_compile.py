"""paw-dp1yr: pawtrack.gpu.compiled: eager where torch.compile is off, and eager from then on when the compiled call
fails (one note, the track goes on)."""
import os

import pytest

torch = pytest.importorskip("torch")
from pawtrack import gpu  # noqa: E402


def test_off_is_the_function_itself(monkeypatch):
    monkeypatch.setattr(gpu, "COMPILE", False)
    f = lambda x: x + 1  # noqa: E731
    assert gpu.compiled(f, "f") is f


def test_a_failed_compile_runs_eager(monkeypatch, capsys):
    calls = []

    def broken(fn, **kw):
        def run(*a, **k):
            calls.append("compiled")
            raise RuntimeError("no triton kernel today")
        return run
    monkeypatch.setattr(gpu, "COMPILE", True)
    monkeypatch.setattr(torch, "compile", broken)
    f = gpu.compiled(lambda x: x * 2, "double", fullgraph=True)
    assert f(3) == 6 and f(4) == 8
    assert calls == ["compiled"]   # tried once, eager after
    assert capsys.readouterr().err.count("torch.compile failed") == 1


def test_out_of_memory_is_not_hidden(monkeypatch):
    def oom(fn, **kw):
        def run(*a, **k):
            raise torch.OutOfMemoryError("CUDA out of memory")
        return run
    monkeypatch.setattr(gpu, "COMPILE", True)
    monkeypatch.setattr(torch, "compile", oom)
    with pytest.raises(torch.OutOfMemoryError):
        gpu.compiled(lambda x: x, "f")(1)


def test_compile_is_off_when_asked(monkeypatch):
    monkeypatch.setenv("PAWTRACK_COMPILE", "0")
    monkeypatch.setattr(gpu, "COMPILE", None)
    assert gpu.compile_ok() is False


@pytest.mark.skipif(os.name != "nt", reason="short names are Windows'")
def test_the_kernel_cache_gets_an_ascii_name_for_a_folder_with_an_accent(tmp_path):
    d = tmp_path / "Jörg Müller" / "triton"
    s = gpu.short_dir(d)
    assert d.is_dir() and os.path.samefile(s, d)
    assert s.isascii() or s == str(d)   # the same folder where the drive keeps no short names (compile_ok is off there)
    assert gpu.short_dir("C:/plain/triton") == "C:/plain/triton"


@pytest.mark.skipif(os.name != "nt", reason="short names are Windows'")
def test_the_kernel_cache_gets_its_short_name_for_a_long_folder(tmp_path):
    d = tmp_path / ("x" * 60) / ("y" * 60)
    s = gpu.short_dir(d)
    assert os.path.samefile(s, d)
    assert len(s) < len(str(d)) or s == str(d)


def test_compile_is_off_when_the_kernel_cache_has_no_ascii_name(monkeypatch):
    monkeypatch.delenv("PAWTRACK_COMPILE", raising=False)
    monkeypatch.setenv("TRITON_CACHE_DIR", "C:/Jörg/triton")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(torch.version, "hip", None, raising=False)
    monkeypatch.setattr(gpu, "COMPILE", None)
    assert gpu.compile_ok() is False


def test_without_triton_sam_is_eager_and_nothing_is_said(monkeypatch, capfd):
    """The shipped runtimes have no triton: no "compiling" stage, no line about it in the log."""
    find = gpu.importlib.util.find_spec
    monkeypatch.setattr(gpu.importlib.util, "find_spec", lambda n, *a: None if n == "triton" else find(n, *a))
    monkeypatch.delenv("PAWTRACK_COMPILE", raising=False)
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.setattr(gpu, "COMPILE", None)
    f = lambda x: x + 1  # noqa: E731
    assert gpu.compiled(f, "sam2 image_encoder") is f
    assert capfd.readouterr() == ("", "")
