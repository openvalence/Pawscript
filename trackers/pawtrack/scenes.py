"""Scene boundaries from one CPU pass over 160 px frames: hard cuts, plus the soft transitions a hard-cut test misses.

Hard cut: mean HSV difference between consecutive frames, compared with the largest difference in the recent window
(adaptive), plus an absolute floor. Own implementation instead of PySceneDetect (BSD-3) to keep deps and API churn out.
Comparing against the window *max* rather than mean keeps 2D animation shot on twos/threes (held frames -> diff
0,0,x,0,0,x) from looking like a stream of cuts.
cut_repeat (paw-fc0r): inside a fast loop every step is big, so the window max hides a cut to a similar-colored angle.
Every loop frame has a near twin one cycle back and a cut's first frame has none: a frame whose novelty (32 px BGR
difference to the closest frame of the last NOV_MS) is >= NOV_RATIO x the window's largest novelty (+1), with the HSV
step >= cut_min_content, is a cut too (truth set: experiments/cuts/RESULTS.md).
Two sides (paw-tbj1c, cut_repeat too): a loop whose cycles are not exact has no near twin, so between two similar angles
novelty fails as well. A step that stands out of its cut_window neighbors on both sides (SIDE_STEP) is judged NOV_MS later on
the two sides it parts, each within its own shot: a cut when even the closest two pictures across it are >= cut_min_content
apart and NOV_RATIO times (+1) as far as a picture is from the nearest other drawing of its own side (the median, the worse
side). A stroke, a zoom or a smear brings the sides together somewhere; two views never meet. Known only NOV_MS on, so
the camera is not reset there (as at a dissolve). Numbers: trackers/experiments/simcuts/README.md.

On top (finish(), over per-frame numbers kept during the pass plus a ~4.5 s ring of small frames):
  blank     a run >= BLANK_MS of dark frames (luma mean < BLANK_DARK, or > BLANK_LIGHT: white, and luma std < BLANK_STD),
            trimmed to its first .. last near-black frame (at most BLANK_PX of the pixels further than BLANK_PEAK from
            black / white; paw-ix6c: the dim ends of the fade ramps and a dark picture are no blank, a run with no
            near-black frame is none at all), is its own scene, kind 'blank' (cut_blank).
  fade      the monotone luma ramp into / out of a blank (>= FADE_MS, luma moving >= FADE_DROP toward the blank, the
            same content frame to frame: gray correlation >= FADE_CORR, or already dark) belongs to its own picture
            (owner, paw-ef73.13: "it's really one shot just fade in"): the blank holds only the dark run, the scene
            before ends at its first dark frame (out 'fade', out_ms = the ramp), the next starts after its last dark
            frame (in 'fade', in_ms = the ramp); the blank's own in / out carry the same. No hard cut inside a ramp.
            Held frames (twos) keep the ramp monotone; the walk stops once luma has not moved for RAMP_FLAT_MS (the
            scene's own level). A still that fades out is measured without its ramp.
  dissolve  a stretch >= DISSOLVE_MS whose steps are small but whose ends differ by a cut-sized jump (the cut test on
            the pair, and >= DISSOLVE_PRE x the change over the same span just before it: steady motion is no dissolve)
            and whose inner frames are blends of the ends (correlation of (x - a) with (c - a) >= BLEND_CORR at 1/4,
            1/2, 3/4, the blend weight increasing, 0.25..0.75 in the middle): one cut where the blend passes 0.5
            (cut_dissolve). Compared on BLEND_W px BGR frames (no hue wrap-around).
            Under strokes no single frame is a blend of the two ends (the bodies have moved on), so each shot is searched
            once more on pictures averaged over SLOW_AVG_MS, about a stroke (paw-km5xj): a cut there too. Missed, two views
            share one run scene and one direction, and one of them plays upside down.
  return    (paw-12q0v) a cut after which the picture before it comes back within BACK_MS is no cut, nor is any between the two: a loop
            with one hard drawing jump a stroke, held drawings around it (every step before it is small, so the window
            max says cut, once a stroke). The picture = the frames of the last RING_MS since the raw cut before; back =
            a frame NOV_RATIO times (+1) closer to one of them than the smallest jump between. Real cuts too near a
            false one are found again (cut_min_scene_ms no longer counts from it).
  flash     a cut whose content returns within FLASH_MS (the frame after differs from the frame before by less than a
            cut) is no cut at all.
  still     a run >= STILL_MS of frames that do not change (under STILL_PX of pixels move more than HELD gray levels;
            not blank): a title card, a frozen frame. A scene it (nearly) fills is kind 'still'; one at a scene's start
            or end is split off as its own 'still' scene when the rest keeps cut_min_scene_ms; a still inside a scene
            (a pose held mid-action) is not a cut (cut_blank).
cut_min_scene_ms applies to hard cuts only (on both sides, the range's end too); blank, fade and dissolve boundaries
always stand. Blank runs a flicker (<= FLASH_MS) apart are one blank.

cut_live (live footage: long takes, a real camera): the adaptive rule above reads a body that starts to move after a
still moment as a cut (the window holds only noise, the step clears 3x it and the floor), so it is replaced by one where
a cut is a single-frame jump of the whole picture with steady frames on both sides: each frame as LIVE_W px gray scaled
to zero mean and unit std (exposure and flicker cancel), its step = mean |difference| to the frame before; a cut needs
step >= LIVE_CUT, >= LIVE_PX on LIVE_SPREAD of the pixels, and >= LIVE_SPIKE x the largest step of the LIVE_SIDE frames
on each side; shots last >= LIVE_MIN_SHOT_MS. No cut_repeat, dissolve or still search; blanks and fades stay.
"""
import bisect

import cv2
import numpy as np

from pawtrack.registry import param

SCENE_PARAMS = [
    param("cut_enabled", "Detect cuts", "bool", True),
    param("cut_threshold", "Cut ratio vs recent motion", "float", 3.0, 1.0, 50.0),
    param("cut_min_content", "Min frame difference (0-255)", "float", 15.0, 0.0, 255.0),
    param("cut_window", "Adaptive window (frames)", "int", 8, 1, 120),
    param("cut_min_scene_ms", "Min shot length (ms)", "int", 500, 0, 60000),
    param("cut_blank", "Blank / fade / still segments", "bool", True),
    param("cut_dissolve", "Cut at dissolves", "bool", True),
    param("cut_repeat", "Cuts inside fast loops (compare with the last cycle)", "bool", True),
    param("cut_live", "Live footage: whole-picture jumps only", "bool", False),
]
SCAN_WIDTH = 160  # px; cut detection never needs more

BLANK_DARK, BLANK_LIGHT, BLANK_STD = 16.0, 240.0, 10.0  # luma mean / std (0-255) of a blank frame
BLANK_PEAK, BLANK_PX = 20, 0.001  # gray levels from black (white) a blank frame's pixels stay within; the share that may not
BLANK_MS = 150
FADE_MS, FADE_DROP, FADE_CORR = 200, 20.0, 0.2
FADE_TOL, RAMP_FLAT_MS, FADE_MAX_MS = 1.5, 250, 5000  # luma a ramp may step back; flat time that ends it; longest
DISSOLVE_MS, BLEND_CORR = 300, 0.8
DISSOLVE_PRE = 2.0  # the ends' jump vs the same span just before it (motion changes the picture steadily)
LAGS_MS = (300, 500, 800, 1200, 2000)  # end-to-end spans a dissolve is looked for at
RING_MS = 2 * LAGS_MS[-1] + 500
SLOW_MS = (1200, 2000, 3000)  # the spans a dissolve under strokes is looked for at, on averaged pictures
SLOW_BIN_MS, SLOW_AVG_MS = 100, 700
SLOW_CORR, SLOW_JUMP = 0.85, 25.0  # the inner averages' least blend correlation; the two views' least mean |BGR| difference
SLOW_STEADY = 4.0  # ... and how many times (+1) the change inside either view it has to be: a camera drift changes both
FLASH_MS = 80
STILL_MS, HELD, STILL_PX = 2000, 4, 0.01
BLEND_W = 32  # px; the dissolve test's frames (BGR): small motion averages out, hue wrap-around does not count
NOV_MS = 1500  # cut_repeat: a frame's novelty = its difference to the closest of the frames this far back (a cycle)
BACK_MS = 800  # a picture back this soon was never cut away from: half a slow stroke; an insert this long is a shot
NOV_RATIO = 5.0  # ... a cut when the novelty is this many times its recent max (+1): stricter than cut_threshold
SIDE_STEP = 1.25  # two sides: the step over the largest within cut_window on either side (+1); a run of big steps is motion
DRAWN = 0.6  # ... and the mean |BGR| step (BLEND_W) of a new drawing; under it the last one is held
LIVE_W = 48  # px; cut_live's gray frames
LIVE_STD = 4.0  # gray levels; the smallest std a frame is scaled by (a dark frame's noise is not a picture)
LIVE_CUT = 0.6  # std units; two unrelated pictures step ~1.1
LIVE_PX, LIVE_SPREAD = 0.5, 0.4  # std units a pixel must change by; the share of pixels that must
LIVE_SIDE = 3  # frames each side that must be steady
LIVE_SPIKE = 3.0  # the cut's step over the largest step on either side
LIVE_MIN_SHOT_MS = 2000


def _small(img):
    if img.shape[1] > SCAN_WIDTH:
        img = cv2.resize(img, (SCAN_WIDTH, max(2, img.shape[0] * SCAN_WIDTH // img.shape[1])),
                         interpolation=cv2.INTER_AREA)
    return img


def _blend_frame(img):
    h = max(2, img.shape[0] * BLEND_W // img.shape[1])
    return cv2.resize(img, (BLEND_W, h), interpolation=cv2.INTER_AREA).astype(np.float32)


def _blend(a, x, c):
    """-> (weight, correlation) of x - a along c - a."""
    v, w = c - a, x - a
    vv, ww = float((v * v).sum()), float((w * w).sum())
    if vv < 1e-6 or ww < 1e-6:
        return 0.0, 0.0
    vw = float((v * w).sum())
    return vw / vv, vw / (vv * ww) ** 0.5


class CutDetector:
    """Call once per frame, in order: returns True if this frame starts a new scene by the online hard-cut test (the
    camera detector resets there; eval/inventory.py uses it alone). finish(start_ms, end_ms) -> the scene list with
    blanks, fades, dissolves, flashes and stills resolved (see the module doc): the `scenes` command and track's own
    cut pass."""

    def __init__(self, p):
        self.p = p
        self.prev = self.prev8 = self.prevg = None
        self.recent = []
        self.last_cut_ms = None
        self.t, self.d, self.raw, self.m, self.s, self.corr, self.held = [], [], [], [], [], [], []
        self.lit = []  # per frame: share of pixels further than BLANK_PEAK from black (white), only for a dark (light) mean
        self.ring = []  # contiguous frames: (index, BLEND_W px BGR float32)
        self.e = []  # per frame: mean |BGR step| at BLEND_W
        self.nov, self.nrecent = [], []  # per frame: novelty (cut_repeat, NOV_MS), None = not needed so far (_novelty); the recent window's frames
        self.judged = 1  # the first frame the two-sided test has not looked at yet (_sides)
        self.flash = None  # open (cut index, hsv of the frame before, its score)
        self.backs, self.same = [], []  # open [raw cut, the frames before it, the last raw cut it is joined over]; [(first, last)] raw cuts that are none
        self.flashes, self.dissolves = [], []  # [(first, return)], [(start, cut, end)] frame indices
        self.region = None  # open dissolve candidate [first, last]
        self.bins = {}  # SLOW_BIN_MS slot -> [sum of its BLEND_W px frames, count] (the open one), its mean as uint8 (closed)
        self.slot = None
        self.found = {}
        self.live = bool(p.get("cut_live"))
        self.min_ms = max(p["cut_min_scene_ms"], LIVE_MIN_SHOT_MS) if self.live else p["cut_min_scene_ms"]
        self.lz, self.lstep, self.lspread = None, [], []  # cut_live: the last scaled frame; per frame: step, spread

    def __call__(self, t_ms, img):
        if not self.p["cut_enabled"]:
            return False
        img = _small(img)
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        g8 = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        g = g8.astype(np.float32)
        mu, sd = cv2.meanStdDev(g)
        m, s = float(mu[0, 0]), float(sd[0, 0])
        gm = g - m
        i, prev, prev8, prevg = len(self.t), self.prev, self.prev8, self.prevg
        self.prev, self.prev8, self.prevg = hsv, g8, gm
        self.t.append(t_ms)
        self.m.append(m)
        self.s.append(s)
        far = (g8 > BLANK_PEAK) if m < BLANK_DARK else (g8 < 255 - BLANK_PEAK) if m > BLANK_LIGHT else None
        self.lit.append(1.0 if far is None else np.count_nonzero(far) / g8.size)
        if prev is None or prev.shape != hsv.shape:
            self.last_cut_ms = t_ms if prev is None else self.last_cut_ms
            self.d.append(0.0), self.raw.append(False), self.corr.append(1.0), self.held.append(False)
            self._novelties()
            self.ring.clear()
            self.e.append(0.0)
            self.nov.append(0.0)
            self._ring(i, img)
            if self.live:
                self._live(i, g8)
            return False
        score = cv2.norm(hsv, prev, cv2.NORM_L1) / hsv.size
        base = max(self.recent) if self.recent else 0.0
        self.recent = (self.recent + [score])[-self.p["cut_window"]:]
        raw = not self.live and score >= self.p["cut_min_content"] and score >= self.p["cut_threshold"] * (base + 1.0)
        small = _blend_frame(img)
        self.nov.append(None)
        before, self.nrecent = self.nrecent, (self.nrecent + [i])[-self.p["cut_window"]:]
        if self.p["cut_repeat"] and not self.live and not raw and score >= self.p["cut_min_content"]:
            # paw-fc0r: in a fast loop every step is big, so the window max hides a cut; but every frame of a loop has a
            # near twin one cycle back and a cut's first frame has none: the same ratio test on that novelty
            self.nov[i] = self._novelty(i, small)
            nbase = max((self._novelty(j) for j in before), default=0.0)
            raw = self.nov[i] >= max(NOV_RATIO, self.p["cut_threshold"]) * (nbase + 1.0)
        den = s * self.s[-2] * g.size
        self.corr.append(float((gm * prevg).sum()) / den if den > 1e-6 else 1.0)
        self.held.append(np.count_nonzero(cv2.absdiff(g8, prev8) > HELD) < STILL_PX * g8.size)
        self.d.append(score)
        self.raw.append(raw)
        if self.flash is not None:  # a cut whose content comes back within FLASH_MS: a flash, no cut
            j0, before, sc = self.flash
            if t_ms - self.t[j0] > FLASH_MS + 1:
                self.flash = None
            elif cv2.norm(hsv, before, cv2.NORM_L1) / hsv.size < min(self.p["cut_min_content"], sc / self.p["cut_threshold"]):
                self.flashes.append((j0, i))
                self.flash = None
        if raw and self.flash is None:
            self.flash = (i, prev, score)
        back = not self.live and self._back(i, small)
        self._ring(i, img, small)
        if self.live:
            return self._live(i, g8)
        self._sides(t_ms - NOV_MS)
        if self.p["cut_dissolve"]:
            self._dissolve(i)
        cut = raw and not back and t_ms - self.last_cut_ms >= self.min_ms
        if cut:
            self.last_cut_ms = t_ms
        return cut

    def _back(self, i, small):
        """A picture from before a raw cut is back at frame i (not in the ring yet): no cut there, nor since (self.same)."""
        t, plain = self.t, self.s[i] < BLANK_STD  # one flat color (a flash, a black frame) is no picture to know again
        self.backs = [b for b in self.backs if t[i] - t[b[0] - 1] <= BACK_MS]
        if self.raw[i]:
            a = next((j for j in range(i - 1, self.ring[0][0], -1) if self.raw[j]), 0)
            before = [f for j, f in self.ring if j >= a and self.s[j] >= BLANK_STD]
            if before:
                self.backs.append([i, np.stack(before).reshape(len(before), -1), None])
        if plain or not self.backs:
            return False
        last, hit = next(j for j in range(i, 0, -1) if self.raw[j]), False
        for b in self.backs:
            if b[2] == last or b[1].shape[1] != small.size:
                continue
            jump = min(float(np.abs(self._step(j, i, small)).mean()) for j in range(b[0], last + 1) if self.raw[j])
            if jump >= NOV_RATIO * (float(np.abs(b[1] - small.ravel()).mean(1).min()) + 1.0):
                b[2], hit = last, True
                self.same.append((b[0], last))
        return hit

    def _step(self, j, i, small):
        return (small if j == i else self._frame(j)[1]) - self._frame(j - 1)[1]

    def _sides(self, upto):
        """The two-sided test (see the module doc) of every frame up to `upto` ms not judged yet: a cut sets its raw flag."""
        t, d, p = self.t, self.d, self.p
        while self.judged < len(t) and t[self.judged] <= upto:
            k, w = self.judged, p["cut_window"]
            self.judged += 1
            if self.live or not p["cut_repeat"] or self.raw[k] or min(d[k], self.e[k]) < p["cut_min_content"] or k <= self.ring[0][0]:
                continue
            if d[k] < SIDE_STEP * (max(d[max(0, k - w):k] + d[k + 1:k + 1 + w]) + 1.0):
                continue
            a = max(self.ring[0][0], bisect.bisect_left(t, t[k] - NOV_MS))
            b = bisect.bisect_left(t, t[k] + NOV_MS)
            cuts = [j for j in range(a, b) if self.raw[j] and not any(x <= j <= y for x, y in self.same + self.flashes)]
            a, b = max([a, *(j for j in cuts if j < k)]), min([b, *(j for j in cuts if j > k)])
            if t[k] - t[a] < self.min_ms or t[min(b, len(t) - 1)] - t[k] < self.min_ms:
                continue
            X = np.stack([self._frame(j)[1].ravel() for j in range(a, b)])
            m, drawing, gap = k - a, np.cumsum([self.e[j] >= DRAWN for j in range(a, b)]), np.inf
            for x in X[:m]:
                gap = min(gap, float(np.abs(X[m:] - x).mean(1).min()))
                if gap < p["cut_min_content"]:
                    break
            else:
                near = [float(np.median([np.abs(Y[g != q] - y).mean(1).min(initial=np.inf) for y, q in zip(Y, g)]))
                        for Y, g in ((X[:m], drawing[:m]), (X[m:], drawing[m:]))]  # inf: one held drawing
                self.raw[k] = gap >= max(NOV_RATIO, p["cut_threshold"]) * (max([x for x in near if x < np.inf], default=0.0) + 1.0)

    def _live(self, i, g8):
        """cut_live: frame i's step and spread; frame i - LIVE_SIDE decided now that its later side is known (its raw
        flag set; True returned when it starts a shot: the camera resets LIVE_SIDE frames late)."""
        z = cv2.resize(g8, (LIVE_W, max(2, g8.shape[0] * LIVE_W // g8.shape[1])), interpolation=cv2.INTER_AREA)
        z = z.astype(np.float32)
        z = (z - z.mean()) / max(float(z.std()), LIVE_STD)
        if self.lz is None or self.lz.shape != z.shape:
            step, spread = 0.0, 0.0
        else:
            d = np.abs(z - self.lz)
            step, spread = float(d.mean()), float(np.count_nonzero(d > LIVE_PX)) / d.size
        self.lz = z
        self.lstep.append(step)
        self.lspread.append(spread)
        j = i - LIVE_SIDE
        if j < 1 or len(self.lstep) <= i:
            return False
        s = self.lstep
        side = max(s[max(1, j - LIVE_SIDE):j] + s[j + 1:j + LIVE_SIDE + 1], default=0.0)
        if s[j] < LIVE_CUT or self.lspread[j] < LIVE_SPREAD or s[j] < LIVE_SPIKE * side:
            return False
        self.raw[j] = True
        if self.t[j] - self.last_cut_ms < self.min_ms:
            return False
        self.last_cut_ms = self.t[j]
        return True

    def _ring(self, i, img, small=None):
        small = _blend_frame(img) if small is None else small
        self._bin(int(self.t[i] // SLOW_BIN_MS), small)
        if len(self.e) <= i:
            self.e.append(float(np.abs(small - self.ring[-1][1]).mean()))
        self.ring.append((i, small))
        while self.t[i] - self.t[self.ring[0][0]] > RING_MS:
            if self.nrecent and self.t[self.nrecent[0]] - self.t[self.ring[0][0]] <= NOV_MS:
                self._novelties()  # a very low frame rate: the window reaches back to the frame that goes
            self.ring.pop(0)

    def _novelty(self, j, small=None):
        """Frame j's difference to the closest of the frames NOV_MS before it (small: frame j itself, not in the ring yet). Read
        only where a step is big enough to be a cut, so it is measured then, not for every frame."""
        if self.nov[j] is None:
            near = [f for k, f in self.ring if k < j and self.t[j] - self.t[k] <= NOV_MS]
            small = self._frame(j)[1] if small is None else small
            self.nov[j] = float(np.abs(small.ravel() - np.stack(near).reshape(len(near), -1)).mean(1).min()) if near else 0.0
        return self.nov[j]

    def _novelties(self):
        for j in self.nrecent:
            self._novelty(j)

    def _bin(self, k, small):
        # ponytail: the whole video's slots stay in memory (~17 KB a second: ~60 MB an hour)
        if k != self.slot or self.bins[k][0].shape != small.shape:
            if self.slot is not None:
                x, c = self.bins[self.slot]
                self.bins[self.slot] = np.round(x / c).astype(np.uint8)
            self.slot, self.bins[k] = k, [np.zeros_like(small), 0]
        self.bins[k][0] += small
        self.bins[k][1] += 1

    def _slow(self, a, b):
        """The dissolves under strokes inside the shot [a, b) ms -> [(start, middle, end)] ms (see the module doc)."""
        ks = [k for k in sorted(self.bins) if a <= k * SLOW_BIN_MS and (k + 1) * SLOW_BIN_MS <= b]
        half, w = SLOW_AVG_MS / 2, SLOW_AVG_MS
        if len(ks) < 2 or b - a < SLOW_MS[0] + 4 * w or len({np.shape(self._slot(k)) for k in ks}) > 1:
            return []
        T = (np.array(ks) + 0.5) * SLOW_BIN_MS
        C = np.vstack([np.zeros((1, self._slot(ks[0]).size)), np.cumsum([self._slot(k).ravel() for k in ks], 0, dtype=np.float64)])

        def mean(t):
            i, j = np.searchsorted(T, (t - half, t + half))
            i = min(i, len(ks) - 1)  # (no frame that near, a long held drawing in a variable-rate file: the next one)
            j = max(i + 1, j)
            return (C[j] - C[i]) / (j - i)

        hits = []
        for span in SLOW_MS:
            for t in np.arange(a + span / 2 + 2 * w, b - span / 2 - 2 * w + 1, SLOW_BIN_MS):
                t0, t1 = t - span / 2 - half, t + span / 2 + half  # the middles of the two views' pictures
                A, Z = mean(t0), mean(t1)
                v = Z - A
                jump = float(np.abs(v).mean())
                if jump < SLOW_JUMP:
                    continue
                inside = max(np.abs(A - mean(max(a + half, t0 - w - 300))).mean(), np.abs(Z - mean(min(b - half, t1 + w + 300))).mean())
                if jump < SLOW_STEADY * (inside + 1.0):
                    continue
                q = [_blend(A, mean(t + s * span), Z) for s in (-0.25, 0.0, 0.25)]
                if min(r for _, r in q) >= SLOW_CORR and 0.0 < q[0][0] < q[1][0] < q[2][0] < 1.0 and 0.3 < q[1][0] < 0.7:
                    hits.append((min(r for _, r in q) * jump / (inside + 1.0), t, span))
        out = []
        for _, t, span in sorted(hits, reverse=True):
            if all(abs(t - m) >= SLOW_MS[-1] for _, m, _ in out):
                A, Z = mean(t - span / 2 - half), mean(t + span / 2 + half)
                x = np.arange(t - span / 2, t + span / 2 + 1, SLOW_BIN_MS)
                w = np.array([_blend(A, mean(y), Z)[0] for y in x])
                m = int(np.argmax(w >= 0.5)) or len(x) // 2
                out.append((x[max(np.flatnonzero(w[:m] <= 0.1), default=0)], x[m], x[min(m + np.flatnonzero(w[m:] >= 0.9), default=-1)]))
        return sorted(out)

    def _slot(self, k):
        x = self.bins[k]
        return x[0] / x[1] if isinstance(x, list) else x  # (the open one: a mean of floats)

    def _frame(self, j):
        return self.ring[j - self.ring[0][0]]

    def _blank(self, j):
        return (self.m[j] < BLANK_DARK or self.m[j] > BLANK_LIGHT) and self.s[j] < BLANK_STD

    def _dissolve(self, c):
        """Online dissolve candidates ending at frame c; overlapping candidates merge into one region, refined once
        no later candidate can reach it."""
        t, r0 = self.t, self.ring[0][0]
        if self.region and t[c] - t[self.region[1]] > LAGS_MS[-1]:
            self._close()
        if self._blank(c):
            return
        times = t[r0:c + 1]
        hc = self._frame(c)
        for lag in LAGS_MS:
            k = bisect.bisect_right(times, t[c] - lag) - 1
            if k < 0:
                break
            a = r0 + k
            if c - a < 4 or self._blank(a) or any(self.raw[a + 1:c + 1]):
                continue
            step = max(self.e[a + 1:c + 1])
            ha = self._frame(a)
            jump = float(np.abs(hc[1] - ha[1]).mean())
            if jump < self.p["cut_min_content"] or jump < self.p["cut_threshold"] * (step + 1.0):
                continue
            if a - (c - a) >= r0 and jump < DISSOLVE_PRE * (float(np.abs(ha[1] - self._frame(a - (c - a))[1]).mean()) + 1.0):
                continue  # the same lag just before changes as much: motion, not a change of picture
            ws = []
            for q in (0.25, 0.5, 0.75):
                w, r = _blend(ha[1], self._frame(a + round((c - a) * q))[1], hc[1])
                if r < BLEND_CORR:
                    break
                ws.append(w)
            if len(ws) < 3 or not (0.0 < ws[0] < ws[1] < ws[2] < 1.0) or not 0.25 <= ws[1] <= 0.75:
                continue
            if self.region and a <= self.region[1]:
                self.region = [min(self.region[0], a), c]
            else:
                if self.region:
                    self._close()
                self.region = [a, c]

    def _close(self):
        (a, c), self.region = self.region, None
        a = max(a, self.ring[0][0])
        if c - a < 2:
            return
        A, B = self._frame(a)[1], self._frame(c)[1]
        w = [_blend(A, self._frame(j)[1], B)[0] for j in range(a, c + 1)]
        mid = next((k for k, x in enumerate(w) if x >= 0.5), None)
        if mid is None:
            return
        st = max([k for k in range(mid) if w[k] <= 0.1], default=0)
        en = min([k for k in range(mid, len(w)) if w[k] >= 0.9], default=len(w) - 1)
        if self.t[a + en] - self.t[a + st] >= DISSOLVE_MS:
            self.dissolves.append((a + st, a + mid, a + en))

    # ------------------------------------------------------------------ offline resolution

    def _ramp(self, edge, step, blank_x, x):
        """The fade ramp next to a blank run, x = luma distance from the blank's side (black: luma, white: 255 - luma).
        edge = the run's first frame (step -1: walk back from edge - 1) or the first frame after it (step +1: walk
        forward from edge). -> (boundary frame, ramp ms), or (edge, 0) without a ramp."""
        t, n = self.t, len(self.t)
        j, prev = edge - 1 if step < 0 else edge, None
        top, top_j = -1.0, None
        while 0 <= j < n and abs(t[j] - t[edge]) <= FADE_MAX_MS:
            later = (prev if step < 0 else j) if prev is not None else (edge if step < 0 else j)
            dark = self.s[later] < 2 * BLANK_STD
            if not dark and (self.corr[later] < FADE_CORR or self.raw[later]):
                break  # a different picture: a hard cut, not a fade
            if prev is not None and x[j] < x[prev] - FADE_TOL:
                break
            if x[j] > top + 1.0:
                top, top_j = x[j], j
            elif abs(t[j] - t[top_j]) > RAMP_FLAT_MS:
                break
            prev, j = j, j + step
        if top_j is None or top - blank_x < FADE_DROP:
            return edge, 0
        b = top_j + 1 if step < 0 else top_j
        ms = abs(t[edge] - t[b]) if b < n else 0
        return (b, ms) if ms >= FADE_MS else (edge, 0)

    def finish(self, start_ms, end_ms):
        """-> [{start_ms, end_ms, kind: 'blank'|'still'|None, transition: {in, out, in_ms?, out_ms?}}], contiguous over
        [start_ms, end_ms]. in / out: 'cut' | 'fade' | 'dissolve' (None at the range's ends); *_ms: the fade's or the
        whole dissolve's length."""
        p, t, n = self.p, self.t, len(self.t)
        self._sides(np.inf)
        if self.region:
            self._close()
        found = self.found = {"blank": 0, "fade": 0, "dissolve": 0, "flash": len(self.flashes), "still": 0}
        if n == 0 or not p["cut_enabled"]:
            return [{"start_ms": start_ms, "end_ms": end_ms, "kind": None, "transition": {"in": None, "out": None}}]
        tt = lambda j: end_ms if j >= n else t[j]
        raw = list(self.raw)
        for a, b in self.flashes + self.same:
            for j in range(a, b + 1):
                raw[j] = False
        bounds = {}  # frame index -> (kind, ms) of the transition into it
        blanks, spans = [], []  # [(first, end)] blank scenes (the dark run only); [(first, last)] where hard cuts do not count
        clean = {}  # a blank's first frame / end -> the neighbor's last / first clean frame across its fade (_stills)
        if p["cut_blank"]:
            isb = [self._blank(j) for j in range(n)]
            j = 0
            while j < n:
                if not isb[j]:
                    j += 1
                    continue
                e = j
                while e < n and isb[e]:
                    e += 1
                run, black = (j, e), [k for k in range(j, e) if self.lit[k] <= BLANK_PX]
                if tt(e) - t[j] >= BLANK_MS and black:
                    j, e = black[0], black[-1] + 1  # the near-black frames only: the dim ones are the ramps' (paw-ix6c)
                    x = [255.0 - v for v in self.m] if self.m[j] > BLANK_LIGHT else self.m
                    lvl = float(np.mean(x[j:e]))
                    f, fms = self._ramp(j, -1, lvl, x) if j > 0 else (0, 0)
                    g, gms = self._ramp(e, +1, lvl, x) if e < n else (n, 0)
                    a = j
                    if spans and tt(f) - tt(spans[-1][1]) <= FLASH_MS:  # touching the last blank (or a flicker apart): one
                        bounds.pop(blanks[-1][1], None)
                        clean.pop(blanks[-1][1], None)
                        a, f = blanks.pop()[0], spans.pop()[0]
                    elif j > 0:  # the fade out is the end of the scene before: it ends at the first dark frame
                        bounds[j] = ("fade", fms) if fms else ("cut", 0)
                        clean[j] = min(f, run[0])  # (the dim frames are no clean picture even where the walk finds no ramp)
                        found["fade"] += bool(fms)
                    if e < n:  # the fade in is the start of the next scene: it starts after the last dark frame
                        bounds[e] = ("fade", gms) if gms else ("cut", 0)
                        clean[e] = max(g, run[1])
                        found["fade"] += bool(gms)
                    blanks.append((a, e))
                    spans.append((f, g))  # the ramps too: a hard cut inside a fade is the fade's own step
                j = run[1]
            found["blank"] = len(blanks)
        for a, mid, c in self.dissolves:
            if any(a < g and c >= f for f, g in spans):
                continue
            bounds[mid] = ("dissolve", t[c] - t[a])
            spans.append((a, c))
            found["dissolve"] += 1
        fixed = sorted(bounds)
        last = t[0]
        for j in range(1, n):
            if j in bounds:
                last = t[j]
            elif raw[j] and not any(f <= j <= g for f, g in spans):
                nxt = next((b for b in fixed if b > j), n)
                if t[j] - last >= self.min_ms and tt(nxt) - t[j] >= self.min_ms:
                    bounds[j] = ("cut", 0)
                    last = t[j]
        if p["cut_dissolve"] and not self.live:
            dark = [(t[f], tt(g)) for f, g in spans]
            for a, b in zip([0, *sorted(bounds)], [*sorted(bounds), n]):
                for u, m, v in self._slow(t[a], tt(b)) if b > a else ():
                    if not any(u < y and v > x for x, y in dark):
                        bounds[bisect.bisect_left(t, m)] = ("dissolve", v - u)
                        found["dissolve"] += 1
        edges = sorted(b for b in bounds if 0 < b < n)
        firsts = {f for f, _ in blanks}
        sc = [{"a": a, "b": b, "kind": "blank" if a in firsts else None} for a, b in zip([0, *edges], [*edges, n])]
        if p["cut_blank"] and not self.live:
            self._stills(sc, tt, found, clean)
        out = []
        for s in sc:
            tin = bounds.get(s["a"], ("cut", 0)) if s["a"] else None
            tout = bounds.get(s["b"], ("cut", 0)) if s["b"] < n else None
            tr = {"in": tin and tin[0], "out": tout and tout[0]}
            if tin and tin[1]:
                tr["in_ms"] = int(tin[1])
            if tout and tout[1]:
                tr["out_ms"] = int(tout[1])
            out.append({"start_ms": int(t[s["a"]]) if s["a"] else start_ms,
                        "end_ms": int(t[s["b"]]) if s["b"] < n else end_ms, "kind": s["kind"], "transition": tr})
        return out

    def _stills(self, sc, tt, found, clean):
        """Mark / split off still runs in the scene list sc ([{a, b, kind}], frame indices), in place. clean: a scene
        edge at a blank -> the scene's clean edge past its fade (a title card that fades out is still a still)."""
        n, ms = len(self.t), self.p["cut_min_scene_ms"]
        j = 1
        while j < n:
            if not self.held[j] or self._blank(j):
                j += 1
                continue
            e = j
            while e < n and self.held[e] and not self._blank(e):
                e += 1
            r0, r1, j = j - 1, e, e  # frames r0 .. e-1 show one picture
            if tt(r1) - tt(r0) < STILL_MS:
                continue
            found["still"] += 1
            k = next(k for k, s in enumerate(sc) if s["a"] <= r0 < s["b"])
            s = sc[k]
            a, b = s["a"], s["b"]
            if s["kind"]:
                continue
            ca, cb = clean.get(a, a), clean.get(b, b)  # a non-blank scene starts at a blank's end, ends at its first frame
            lo, hi = max(ca, r0), min(cb, r1)
            if tt(hi) - tt(lo) < STILL_MS:
                continue
            if tt(hi) - tt(lo) >= 0.9 * (tt(cb) - tt(ca)):
                s["kind"] = "still"
            elif tt(lo) - tt(ca) <= 100 and tt(cb) - tt(hi) >= ms:
                sc[k:k + 1] = [{"a": a, "b": hi, "kind": "still"}, {"a": hi, "b": b, "kind": None}]
            elif tt(cb) - tt(hi) <= 100 and tt(lo) - tt(ca) >= ms:
                sc[k:k + 1] = [{"a": a, "b": lo, "kind": None}, {"a": lo, "b": b, "kind": "still"}]
