"""paw-atp: the tagger's weights come from Settings > Models (paw-cdot) only: describe never fetches them from the
network on its own (a scratch copy of trackers/ pulled 1.1 GB); PAWTRACK_ALLOW_DOWNLOAD=1 lets a script do it."""
import pytest

from pawtrack import describe


def test_missing_weights_are_an_error_not_a_download(tmp_path, monkeypatch):
    monkeypatch.setattr(describe, "MODEL_DIR", tmp_path)
    monkeypatch.delenv("PAWTRACK_ALLOW_DOWNLOAD", raising=False)
    monkeypatch.setattr(describe.urllib.request, "urlopen", lambda *a, **k: pytest.fail("fetched from the network"))
    with pytest.raises(RuntimeError, match="Settings > Models"):
        describe._download(describe.WEIGHTS, describe.WEIGHTS_SHA256)
    assert not any(tmp_path.iterdir())


def test_a_script_may_opt_in(tmp_path, monkeypatch):
    monkeypatch.setattr(describe, "MODEL_DIR", tmp_path)
    monkeypatch.setenv("PAWTRACK_ALLOW_DOWNLOAD", "1")
    asked = []
    monkeypatch.setattr(describe.urllib.request, "urlopen", lambda url: asked.append(url) or (_ for _ in ()).throw(OSError("offline")))
    with pytest.raises(OSError):
        describe._download("hydra/x.py")
    assert asked and asked[0].endswith("/hydra/x.py")


def test_load_does_not_say_it_is_fetching(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(describe, "MODEL_DIR", tmp_path)
    monkeypatch.setattr(describe, "_MODEL", None)
    monkeypatch.delenv("PAWTRACK_ALLOW_DOWNLOAD", raising=False)
    with pytest.raises(RuntimeError, match="Settings > Models"):
        describe.load(device="cpu")
    assert "fetching" not in capsys.readouterr().err
