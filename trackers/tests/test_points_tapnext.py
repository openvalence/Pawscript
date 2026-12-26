"""TAPNext++ point tracker (tapnext_points): the same synthetic checks as CoTracker3. Needs the `tapnext`
extra and a CUDA GPU (skipped otherwise)."""
from test_cli import video  # noqa: F401 (fixture)
from test_points_cotracker import TAP256, check_blob, check_proj, check_rod, gpu


@gpu("tapnet", TAP256)
def test_tapnext_blob(video):
    check_blob("tapnext_points", video, model="256")


@gpu("tapnet", TAP256)
def test_tapnext_rod(tmp_path):
    check_rod("tapnext_points", tmp_path, model="256")


@gpu("tapnet", TAP256)
def test_tapnext_proj(video):
    check_proj("tapnext_points", video, model="256")
