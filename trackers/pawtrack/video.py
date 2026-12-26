"""Frame source. Timestamps are presentation timestamps (PTS) from the container, rebased so
the file starts at 0 (same as mpv / <video>.currentTime). Never frame_index / fps, so VFR is fine."""
import functools
import math
import os
import sys
from fractions import Fraction

import av
import numpy as np

PRE_ROLL_MS = 250  # paw-20y5: seeks aim this far early: an open-GOP keyframe's leading B-frames (shown before it) cannot decode


def start_us(c):
    """The container start the clock counts from (us): its start time, never below 0 (paw-hujp). An audio lead (Opus pre-skip,
    AAC priming) makes it negative; Chromium still shows the first video frame at 0 and the app subtracts the start only when
    it is positive."""
    return max(0, c.start_time or 0)


def pts_ms(pts, time_base, t0_us):
    """A PTS -> whole ms on that clock: the exact time rounded half up (paw-qwqn), as the app's Math.round of its frame clock
    (an NTSC frame at 500.5 ms is 501 on both sides)."""
    return math.floor(pts * Fraction(time_base) * 1000 - Fraction(t0_us, 1000) + Fraction(1, 2))


def decoded(c, s):
    """The frames of stream s from where the container stands, as c.decode(s) gives them, past what cannot be decoded: a damaged spot
    costs its own pictures (every player goes on after it), not the run."""
    bad = 0
    for packet in c.demux(s):
        try:
            got = packet.decode()
        except av.error.FFmpegError as e:
            if not bad and not isinstance(e, av.error.InvalidDataError):
                raise
            bad += 1   # (after a damaged packet the AV1 decoder says "out of memory" until the next keyframe)
            continue
        yield from got
    if bad:
        print(f"pawtrack: {bad} damaged packets skipped", file=sys.stderr)


def turns(f):
    """The quarter turns to the left the player gives frame f (the file's display matrix: what phones record): 0 for most files."""
    return round(f.rotation / 90) % 4


def upright(f, k, width=None, conv=None):
    """Frame f as the player shows it, k quarter turns to the left (turns(f), not 0): bgr, scaled to `width` as shown (aspect kept)."""
    w, h = (f.height, f.width) if k % 2 else (f.width, f.height)
    if width:
        w, h = width, max(2, round(h * width / w / 2) * 2)
    size = {"width": h, "height": w} if k % 2 else {"width": w, "height": h}
    a = (conv or av.video.reformatter.VideoReformatter()).reformat(f, format="bgr24", **size).to_ndarray()
    return np.ascontiguousarray(np.rot90(a, k))


def _sideways(path):
    """Does the player turn this file's picture by a quarter? Only a decoded frame says so."""
    try:
        with av.open(path) as c:
            f = next(decoded(c, c.streams.video[0]), None)
            return f is not None and turns(f) % 2 == 1
    except av.error.FFmpegError:
        return False


def probe(path):
    """Media facts the webview can't read: {"duration_ms","fps","is_vfr","width","height","frame_count"}.
    Demuxes packets only (and decodes one frame, for its turn). duration_ms = end of the last video frame on the same
    rebased PTS clock as open_frames, so the last scene ends exactly there.
    Reads the whole file (~1-2 s per GB from SSD), so the answer is kept while the file stays as it is: the loop search asks
    once per shot."""
    st = os.stat(path)
    return dict(_probe(path, st.st_size, st.st_mtime_ns))


@functools.lru_cache(maxsize=8)
def _probe(path, size, mtime):
    with av.open(path) as c:
        s = c.streams.video[0]
        tb, t0_us = s.time_base, start_us(c)
        pk = sorted((p.pts, p.duration or 0) for p in c.demux(s) if p.pts is not None)
        w, h = s.codec_context.width, s.codec_context.height
        rate = s.average_rate or s.guessed_rate
    if not pk:
        raise ValueError("no video packets")
    if _sideways(path):  # the size as shown, as open_frames gives it
        w, h = h, w
    pts = np.array([p for p, _ in pk], float)
    dt = np.diff(pts)
    med = float(np.median(dt)) if len(dt) else 0.0
    last_dur = pk[-1][1] or med
    vfr = bool(len(dt) and np.abs(dt - med).max() > max(1.5, 0.01 * med))  # in ticks
    return {"duration_ms": pts_ms(pk[-1][0] + Fraction(last_dur), tb, t0_us),
            "fps": round(float(rate) if rate else (1 / (med * float(tb)) if med else 0.0), 3),
            "is_vfr": vfr, "width": w, "height": h, "frame_count": len(pk)}


def open_frames(path, start_ms=0, end_ms=None, width=None, threads=None, lazy=False):
    """Returns (estimated_frame_count, iterator of (t_ms, bgr ndarray)).
    width: if set, frames are scaled (aspect kept) by swscale right after decode. A list of widths (None: as decoded):
    each frame comes as a list of arrays, one per width, all scaled from the one decoded frame (paw-9nvi.13). threads: the
    decoder's threads (default: FFmpeg's choice, about one per core; each holds a frame, ~12 MB at 4K). lazy: a function that
    makes the array comes in its place, for a caller that needs only some of them. A file the player turns comes turned, and
    `width` is the width as shown (upright)."""
    c = av.open(path)
    s = c.streams.video[0]
    s.thread_type = "AUTO"
    if threads:
        s.thread_count = threads
    t0_us = start_us(c)
    dur_ms = (c.duration or 0) / 1000
    rate = float(s.average_rate or s.guessed_rate or 30)
    stop = dur_ms if end_ms is None else min(end_ms, dur_ms or end_ms)
    total = max(1, round((stop - start_ms) / 1000 * rate))  # estimate only (VFR); progress clamps
    def scaled(width):
        if width and s.codec_context.width:
            return {"width": width, "height": max(2, round(s.codec_context.height * width / s.codec_context.width / 2) * 2)}
        return {}
    sizes = [scaled(w) for w in width] if isinstance(width, list) else None
    size = scaled(None if sizes else width)
    # one converter per size, kept for the file: a frame's own to_ndarray rebuilds its scaler at every change of size (6 ms a
    # 1080p frame for two sizes, 1 ms this way; the same pixels)
    conv = [(av.video.reformatter.VideoReformatter(), z) for z in sizes or [size]]
    widths = width if sizes else [width]
    def arrays(f):
        k = turns(f)
        if k:
            return [upright(f, k, w, r) for (r, _), w in zip(conv, widths)]
        return [r.reformat(f, format="bgr24", **z).to_ndarray() for r, z in conv]

    def gen():
        with c:
            if start_ms > PRE_ROLL_MS:
                c.seek(int((start_ms - PRE_ROLL_MS) * 1000 + t0_us), backward=True)  # lands on the keyframe before
            for f in decoded(c, s):
                if f.pts is None:
                    print("pawtrack: frame without pts skipped", file=sys.stderr)
                    continue
                t = pts_ms(f.pts, f.time_base, t0_us)
                if t < start_ms:
                    continue
                if end_ms is not None and t > end_ms:
                    break
                one = lambda f=f: arrays(f) if sizes else arrays(f)[0]
                yield t, one if lazy else one()

    return total, gen()


SEEK_MS = 2000  # frames_at in a file without a keyframe index: a gap longer than this seeks instead of decoding through


def frames_at(path, targets, end_ms, tick=lambda: None):
    """[(t_ms, bgr)]: for each of `targets` (ms, rising) the first frame at or after it, none past end_ms: what open_frames'
    frames give, but only those are converted, and the decoder jumps to the next target when a keyframe lies between.
    tick() per decoded frame."""
    out, last, sought = [], None, None  # last: the last decoded frame's time
    with av.open(path) as c:
        s = c.streams.video[0]
        s.thread_type = "AUTO"
        t0_us, conv = start_us(c), av.video.reformatter.VideoReformatter()
        dec = decoded(c, s)

        def jump(ms):   # is it worth a seek: does a keyframe lie between the last decoded frame and ms?
            if last is None:
                return ms > 0
            if not len(s.index_entries):
                return ms - last > SEEK_MS
            k = s.index_entries.search_timestamp(int(Fraction(int(ms * 1000) + t0_us, 1_000_000) / s.time_base), backward=True)
            return k >= 0 and pts_ms(s.index_entries[k].timestamp, s.time_base, t0_us) > last
        while len(out) < len(targets):
            want = targets[len(out)] - PRE_ROLL_MS
            if sought != want and jump(want):
                c.seek(int(want * 1000 + t0_us), backward=True)
                dec, sought = decoded(c, s), want
            f = next(dec, None)
            if f is None:
                break
            if f.pts is None:
                continue
            last = pts_ms(f.pts, f.time_base, t0_us)
            if last > end_ms:
                break
            tick()
            n = sum(x <= last for x in targets[len(out):])
            if n:
                k = turns(f)
                out += [(last, upright(f, k, None, conv) if k else conv.reformat(f, format="bgr24").to_ndarray())] * n
    return out
