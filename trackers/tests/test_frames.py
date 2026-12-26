"""frames: exact frames by time."""
import numpy as np
import pytest

import make_video as mv
from pawtrack import frames
from pawtrack.video import frames_at, open_frames


@pytest.fixture(scope="module")
def video(tmp_path_factory):
    return str(mv.make(tmp_path_factory.mktemp("f") / "syn.mp4"))


def test_grab_nearest_at_or_before(video):
    _, it = open_frames(video)
    ref = dict(it)
    ts = sorted(ref)
    want = [0, 50, 1000, 3333, 9990, 2000, 50]  # unsorted, repeated, between frames, near the end
    got = frames.grab(video, want)
    for t, img in zip(want, got):
        exp = ref[max(x for x in ts if x <= t)]
        assert np.abs(img.astype(int) - exp.astype(int)).mean() < 1.0, t



def test_two_sizes_are_the_same_pixels_from_one_converter_each(video, monkeypatch):
    """A Track reads each frame at two sizes: every size keeps its own converter for the file (a frame's own one was rebuilt at
    each change of size: 6 ms a 1080p frame in place of 1), and the pixels are those of a decode at that size alone."""
    import av
    made, real = [], av.video.reformatter.VideoReformatter
    monkeypatch.setattr(av.video.reformatter, "VideoReformatter", lambda: made.append(1) or real())
    both = list(open_frames(video, 0, 1000, width=[None, 64])[1])
    assert len(made) == 2 and len(both) > 10
    for k, w in enumerate((None, 64)):
        for (t, pair), (u, one) in zip(both, open_frames(video, 0, 1000, width=w)[1], strict=True):
            assert t == u and np.array_equal(pair[k], one)


@pytest.mark.parametrize("deg", [90, 180, -90])
def test_a_turned_file_reads_as_the_player_shows_it(video, tmp_path, deg):
    """A phone's portrait video is stored sideways with a display matrix, which PyAV does not apply: the tracker saw it lying down
    (Flow upside down, boxes and masks on the wrong place)."""
    import av

    from pawtrack.video import frames_at, probe
    path, k = str(tmp_path / "phone.mp4"), deg // 90 % 4
    with av.open(video) as a, av.open(path, "w") as b:
        src = a.streams.video[0]
        dst = b.add_stream_from_template(src)
        dst.set_display_rotation(deg)
        for p in a.demux(src):
            if p.dts is not None:
                p.stream = dst
                b.mux(p)
    lying, up = list(open_frames(video, 0, 1000)[1]), list(open_frames(path, 0, 1000)[1])
    assert len(up) == len(lying) > 10
    for (t, x), (u, y) in zip(lying, up, strict=True):
        assert t == u and np.array_equal(np.rot90(x, k), y)
    h, w = up[0][1].shape[:2]
    m = probe(path)
    assert (m["width"], m["height"]) == (w, h)
    small = next(open_frames(path, 0, 1000, width=[None, 64])[1])[1][1]   # the width as shown
    assert small.shape == (round(h * 64 / w / 2) * 2, 64, 3)
    assert np.array_equal(frames_at(path, [500], 1000)[0][1], dict(up)[500])
    # the reader the painted frames, SAM and the suggestions use: the same picture, full size and scaled to the width as shown
    ts = [t for t, _ in up][3:9:2]
    for t, img in zip(ts, frames.grab(path, ts)):
        assert np.array_equal(img, dict(up)[t])
    assert frames.grab(path, ts[:1], width=64)[0].shape == small.shape
    assert frames.grab(path, ts[:1], width=w + 500)[0].shape == (h, w, 3)   # never scaled up


def test_a_damaged_spot_costs_its_own_pictures_only(video, tmp_path):
    """One packet that cannot be decoded ended Detect, both tracks and the shot hashes with an FFmpeg error, on a video every player
    plays past the spot."""
    import av
    from pawtrack.cli import cmd_scenes
    sound, bad = tmp_path / "sound.mp4", tmp_path / "bad.mp4"
    with av.open(video) as i, av.open(str(sound), "w") as o:
        s = o.add_stream("libx264", rate=mv.FPS, options={"g": "30"})
        s.width, s.height, s.pix_fmt = mv.W, mv.H, "yuv420p"
        for f in i.decode(video=0):
            o.mux(s.encode(av.VideoFrame.from_ndarray(f.to_ndarray(format="bgr24"), format="bgr24")))
        o.mux(s.encode())
    with av.open(str(sound)) as c:
        hit = [p for p in c.demux(video=0) if p.pts is not None][100]
        at, size = hit.pos, hit.size
    b = bytearray(sound.read_bytes())
    b[at:at + size] = bytes(size)
    bad.write_bytes(b)
    good, left = dict(open_frames(str(sound), width=64)[1]), dict(open_frames(str(bad), width=64)[1])
    assert len(good) == mv.N and mv.N - 31 <= len(left) < mv.N   # at most the pictures up to the next keyframe
    assert all(np.array_equal(left[t], good[t]) for t in good if t < 3000 or t > 4100)
    sc = cmd_scenes({"video": str(bad)}, lambda e: None)["scenes"]
    assert sc[0]["start_ms"] == 0 and sc[-1]["end_ms"] == 10000 and any(s["start_ms"] == 5000 for s in sc)
    got = frames.grab(str(bad), [500, 3400, 9000], 64)
    assert np.array_equal(got[0], good[500]) and np.array_equal(got[2], good[9000])
    assert [t for t, _ in frames_at(str(bad), [500, 9000], 10000)] == [500, 9000]
