"""The sidecar's clock is the app's (Chromium's <video>): every frame at the same whole ms, found by the same seek.
Frames carry their index in pixels (16 black / white blocks), so what a decode or a seek returns can be read back.
  paw-hujp  an audio lead (container start < 0) does not move the frames: Chromium shows frame 0 at 0
  paw-qwqn  an NTSC frame on a half ms (29.97: 500.5 ms) is the app's Math.round of it (501), on every path
  paw-20y5  a seek next to an open-GOP keyframe still starts on the wanted frame (its leading B-frames decode)"""
import math
import shutil
import subprocess

import numpy as np
import pytest

from pawtrack import cli
from pawtrack.frames import grab
from pawtrack.video import open_frames, probe

W, H, BITS = 320, 192, 16


def frame(i):
    img = np.full((H, W, 3), 128, np.uint8)
    for b in range(BITS):
        x, y = (b % 8) * 40, (b // 8) * 40
        img[y:y + 40, x:x + 40] = 255 if (i >> b) & 1 else 0
    yy = int(115 + 20 * np.sin(i / 5))  # some motion, so the encoder makes real P / B frames
    img[yy:yy + 30, 200:260] = (i * 7) % 256
    return img


def index(bgr):
    g = bgr.mean(2)
    return sum(1 << b for b in range(BITS) if g[(b // 8) * 40 + 20, (b % 8) * 40 + 20] > 128)


def ffmpeg(*args, stdin=None):
    ff = shutil.which("ffmpeg")
    if not ff:
        pytest.skip("ffmpeg not on PATH")
    subprocess.run([ff, "-v", "error", "-y", *map(str, args)], input=stdin, check=True)


def write(path, n, fps, *enc):
    ffmpeg("-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", fps, "-i", "-", *enc, path,
           stdin=b"".join(frame(i).tobytes() for i in range(n)))
    return str(path)


def decoded(video):
    _, it = open_frames(video)
    out = [(t, index(img)) for t, img in it]
    assert [i for _, i in out] == list(range(len(out)))
    return [t for t, _ in out]


def test_audio_lead_keeps_frames_at_their_time(tmp_path):
    """paw-hujp: video from 0, audio from -100 ms (an encoder's priming / pre-skip; ffprobe start_time -0.1): frame k at
    k x 33.3 ms as Chromium shows it, not 100 ms later; seeks and grab on that clock too."""
    v = write(tmp_path / "v.mp4", 90, "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "15")
    ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-t", "3", "-c:a", "aac", tmp_path / "a.m4a")
    lead = tmp_path / "lead.mkv"
    ffmpeg("-i", v, "-itsoffset", "-0.1", "-i", tmp_path / "a.m4a", "-map", "0:v", "-map", "1:a", "-c", "copy",
           "-avoid_negative_ts", "disabled", lead)
    lead = str(lead)
    T = decoded(lead)
    assert T == [round(k * 1000 / 30) for k in range(90)]
    assert probe(lead)["duration_ms"] == 3000
    _, it = open_frames(lead, T[40])
    assert index(next(it)[1]) == 40
    assert [index(img) for img in grab(lead, [0, 50, T[40], 2999])] == [0, 1, 40, 89]


def test_half_ms_frames_round_half_up(tmp_path):
    """paw-qwqn: at 30000/1001 frame k is at k x 1001 / 30 ms, frames 15, 45, 75 ... on a half ms. The app sends
    Math.round of its frame clock (501 for 500.5; test/lane.test.mjs); the sidecar dated the frame 500 (round half to even on
    a float just under), so a cut or a shot start at 501 left frame 15 in the shot before and its groups unused."""
    v = write(tmp_path / "ntsc.mp4", 90, "30000/1001", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "15", "-bf", "3")
    app = [math.floor(k * 1001 / 30 + 0.5) for k in range(90)]  # Math.round(timeOf(k))
    assert decoded(v) == app
    _, it = open_frames(v, app[15], app[15] + 200)   # a shot cut at 501 (K on frame 15): its track starts on frame 15, dated 501,
    t, img = next(it)                                # so points' 'mine' window takes the groups painted there (t_ms 501)
    assert (t, index(img)) == (app[15], 15)
    _, it = open_frames(v, 0, app[15] - 1)           # the shot before (end 501, decoded to end - 1) ends on frame 14
    assert index(list(it)[-1][1]) == 14
    det = cli._fixed_cuts([app[45]])
    assert [k for k in range(90) if det(app[k], None)] == [45]
    assert probe(v)["duration_ms"] == app[89] + 33  # 3003.0 ms: the last frame's end, the same rule
    assert [index(img) for img in grab(v, [app[15], app[15] - 1])] == [15, 14]


def test_seek_next_to_an_open_gop_keyframe(tmp_path):
    """paw-20y5: x264 open GOP (keyframe every 15, 3 B-frames): the frames just before a keyframe are coded after it and
    lean on the GOP before. A seek straight to them landed on the keyframe and dropped them: open_frames started a frame
    late, grab gave the next frame. Every frame start (and 1 ms either side) in the first 3 s."""
    v = write(tmp_path / "open.mp4", 120, "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-g", "15", "-bf", "3",
              "-x264-params", "open-gop=1")
    T = np.array(decoded(v))
    bad = []
    for s in sorted({int(x) for k in range(1, 90) for x in (T[k] - 1, T[k], T[k] + 1)}):
        _, it = open_frames(v, s, s + 100)
        got, want = index(next(it)[1]), int(np.searchsorted(T, s))
        g, wg = index(grab(v, [s])[0]), int(np.searchsorted(T, s, side="right")) - 1
        if (got, g) != (want, wg):
            bad.append((s, want, got, wg, g))
    assert not bad, bad[:6]
