"""Exact frames by time:
  grab(path, times, width)          nearest frame at or before each time, one decode pass with seeks
  luma(rgb)                         8-bit gray as OpenValence/Paw's dct64 hash takes it"""
import av
import numpy as np

from pawtrack.video import PRE_ROLL_MS, decoded, pts_ms, start_us, turns, upright

SEEK_MS = 2000  # a gap longer than this between wanted times seeks instead of decoding through


def _size(s, width):
    w, h = s.codec_context.width, s.codec_context.height
    if not width or not w or width >= w:
        return {}
    return {"width": int(width), "height": max(2, round(h * width / w / 2) * 2)}


def grab(path, times, width=None, on=None):
    """[bgr] for each time in `times` (ms): the nearest frame at or before it (the first frame for a time before
    it, the last frame for one after the end). Sorted once, decoded in one pass, seeking across gaps > SEEK_MS.
    on(done): called as the wanted times are reached (progress)."""
    want = sorted({int(t) for t in times})
    got = {}
    with av.open(str(path)) as c:
        s = c.streams.video[0]
        s.thread_type = "AUTO"
        t0_us, size = start_us(c), _size(s, width)
        i, prev, dec, sought = 0, None, None, None  # prev = [t, av frame, ndarray|None]

        def arr(p):
            if p[2] is None:
                f, k = p[1], turns(p[1])
                if k:  # a file the player turns comes as shown, like open_frames gives it
                    shown = f.height if k % 2 else f.width
                    p[2] = upright(f, k, int(width) if width and width < shown else None)
                else:
                    p[2] = f.to_ndarray(format="bgr24", **size)
            return p[2]
        while i < len(want):
            if on:
                on(i)
            if dec is None or (prev is not None and want[i] - prev[0] > SEEK_MS and sought != want[i]):
                c.seek(int(max(0, want[i] - PRE_ROLL_MS) * 1000 + t0_us), backward=True)
                dec, prev, sought = decoded(c, s), None, want[i]
            f = next(dec, None)
            if f is None:  # end of stream: everything left gets the last frame
                if prev is None:
                    raise ValueError(f"no frame at or before {want[i]} ms")
                while i < len(want):
                    got[want[i]] = arr(prev)
                    i += 1
                break
            if f.pts is None:
                continue
            t = pts_ms(f.pts, f.time_base, t0_us)
            cur = [t, f, None]
            while i < len(want) and want[i] < t:
                got[want[i]] = arr(prev or cur)
                i += 1
            prev = cur
    return [got[int(t)] for t in times]


def luma(rgb):
    """H x W x 3 8-bit RGB -> H x W gray, (77 R + 150 G + 29 B) >> 8: BT.601 in 8-bit fixed point, exactly the gray the
    dct64 hash is defined on (OpenValence/Paw spec/bean.md; cv2's gray rounds differently)."""
    c = rgb.astype(np.uint32)
    return ((77 * c[..., 0] + 150 * c[..., 1] + 29 * c[..., 2]) >> 8).astype(np.uint8)
