"""gray_frames: the frames the app hashes for a bean's shots (OpenValence/Paw dct64). The gray must be the spec's integer
luma, bit for bit: test/paw-shots.test.mjs hashes the same vector's luma in JS and pins the same sha256."""
import base64
import hashlib
import json
from pathlib import Path

import numpy as np
import pytest

import make_video as mv
from pawtrack import frames
from pawtrack.cli import cmd_gray_frames

VEC = Path(__file__).resolve().parents[2] / "test" / "fixtures" / "paw-hash" / "hash-rgb.json"
RGB_GRAY_SHA256 = "202601ee8889abc14f2766165a18a5978913e4f359a6839313fcf9ebfdce92bf"


def test_luma_is_the_specs_integer_gray():
    v = json.loads(VEC.read_text())
    rgb = np.frombuffer(bytes.fromhex(v["rgb"]), np.uint8).reshape(v["h"], v["w"], 3)
    assert hashlib.sha256(frames.luma(rgb).tobytes()).hexdigest() == RGB_GRAY_SHA256


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("g") / "syn.mp4"))


def test_gray_frames_answers_one_frame_per_time(video):
    events = []
    r = cmd_gray_frames({"video": video, "times": [6000, 0, 2500, 2500], "width": 128}, events.append)
    assert (r["w"], r["h"]) == (128, 72)
    g = np.frombuffer(base64.b64decode(r["gray"]), np.uint8).reshape(4, 72, 128)
    assert np.array_equal(g[2], g[3])
    ref = frames.grab(video, [6000], 128)[0]
    assert np.array_equal(g[0], frames.luma(ref[..., ::-1]))
    with pytest.raises(ValueError):
        cmd_gray_frames({"video": video, "times": []}, events.append)
