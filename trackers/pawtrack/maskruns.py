"""A bool mask as its runs of set pixels, row by row, and what the mask measures (sam2_mask.mask_stats, shaft.frame_measure)
read off it. A mask of a million pixels is a few thousand runs, and everything measured is a line's (a place along the axis, a
distance from it): along a row such a value only rises or only falls, so sums have a closed form and extremes sit where a run
starts or ends. The same numbers as reading every pixel, to rounding (paw-1x30v; tests/test_maskruns.py holds them to it)."""
import cv2
import numpy as np


class Line:
    """f(x, y) = (x - ox) * gx + (y - oy) * gy, evaluated the same way wherever it is used (a pixel on a limit is on the same
    side of it everywhere)."""

    def __init__(self, o, g):
        # a slope that only rounding made (an upright axis' 6e-17) is none: along a row f would step every so many pixels
        self.ox, self.oy, self.gx, self.gy = float(o[0]), float(o[1]), *(float(v) if abs(v) > 1e-12 else 0.0 for v in g)

    def __call__(self, x, y):
        return (x - self.ox) * self.gx + (y - self.oy) * self.gy

    def __neg__(self):
        return Line((self.ox, self.oy), (-self.gx, -self.gy))


class Runs:
    """y (row), a (first x), b (last x) per run, in reading order; n = pixels; mask = the bool mask (H, W) they came from (a
    part of it, upto() / within(), keeps the whole one)."""

    def __init__(self, mask, y, a, b):
        self.mask, self.shape, self.y, self.a, self.b = mask, mask.shape, y, a, b
        self.n = int((b - a + 1).sum())

    @classmethod
    def of(cls, mask):
        """A bool mask's runs (Runs: itself)."""
        if isinstance(mask, cls):
            return mask
        x0, y0, w, h = cv2.boundingRect(np.ascontiguousarray(mask).view(np.uint8))
        pad = np.zeros((h, w + 2), bool)
        pad[:, 1:-1] = mask[y0:y0 + h, x0:x0 + w]
        y, x = np.divmod(np.flatnonzero(pad[:, 1:] != pad[:, :-1]), w + 1)   # a run's first pixel, then the one past its last
        return cls(mask, y[::2] + y0, x[::2] + x0, x[1::2] + x0 - 1)

    def pixels(self):
        """Every pixel -> (xs, ys), in reading order."""
        k = self.b - self.a + 1
        first = np.cumsum(k) - k
        return np.arange(self.n) - np.repeat(first - self.a, k), np.repeat(self.y, k)

    def ends(self):
        """Each run's first and last pixel -> (xs, ys)."""
        return np.concatenate([self.a, self.b]), np.concatenate([self.y, self.y])

    def sums(self, ox=0, oy=0):
        """Whole-number sums over the pixels from the origin (ox, oy) -> (n, x, y, x x, x y, y y) as floats."""
        a, b, y = self.a - ox, self.b - ox, self.y - oy
        k, sx = b - a + 1, (a + b) * (b - a + 1) // 2
        sq = lambda q: q * (q + 1) * (2 * q + 1) // 6   # 0 .. q squared, summed (and, the sign turned, q + 1 .. 0 below 0)
        return tuple(float(v.sum()) for v in (k, sx, k * y, sq(b) - sq(a - 1), sx * y, k * y * y))

    def center(self):
        n, sx, sy, *_ = self.sums()
        return np.array([sx / n, sy / n])

    def cov(self):
        """np.cov of the pixels (n >= 2)."""
        n, sx, sy, xx, xy, yy = self.sums(*(int(v) for v in self.center()))   # near the center: nothing is lost in the subtraction
        c = xy - sx * sy / n
        return np.array([[xx - sx * sx / n, c], [c, yy - sy * sy / n]]) / (n - 1)

    def upto(self, f, t):
        """The pixels with f <= t (f a Line)."""
        y, a, b = self.y, self.a, self.b
        fa, fb = f(a, y) <= t, f(b, y) <= t
        if (fa != fb).any():   # a run f crosses t in: up to the last pixel under it (f rising) or from the first (falling), set
            q = (t - f(0, y)) / f.gx   # right by f itself where the division rounded
            if f.gx > 0:
                e = np.floor(np.clip(q, a, b)).astype(int)
                e = np.where(f(e, y) > t, e - 1, np.where(f(e + 1, y) <= t, e + 1, e))
                b = np.where(fb, b, e)
            else:
                e = np.ceil(np.clip(q, a, b)).astype(int)
                e = np.where(f(e, y) > t, e + 1, np.where(f(e - 1, y) <= t, e - 1, e))
                a = np.where(fa, a, e)
        k = fa | fb
        return Runs(self.mask, y[k], a[k], b[k])

    def within(self, f, t):
        """The pixels with |f| <= t."""
        return self.upto(f, t).upto(-f, t)

    def span(self, f):
        """(min, max) of f over the pixels."""
        v = f(*self.ends())
        return float(v.min()), float(v.max())

    def percentile(self, f, q):
        """np.percentile(f of every pixel, q): halves f's range until few pixels past the wanted one are left, then reads those."""
        if q > 50:
            return -self.percentile(-f, 100 - q)
        pos = q / 100 * (self.n - 1)
        k = int(pos)
        m = min(k + 2, self.n)   # the m smallest hold it
        r, (lo, hi) = self, self.span(f)
        while r.n > 2 * m + 256:
            t = (lo + hi) / 2
            if not lo < t < hi:
                break
            s = r.upto(f, t)
            if s.n >= m:
                r, hi = s, t
            else:
                lo = t
        v = np.partition(f(*r.pixels()), m - 1)[:m]
        top = v[m - 1]
        low = v[:m - 1].max() if m - 1 == k + 1 and m > 1 else top
        return float(low + (top - low) * (pos - k))

    def outermost(self, f, edges):
        """The pixels that can be the outermost ones across a Line f's direction in the slices f is cut into at edges -> (xs, ys):
        where a run starts or ends, and where a row passes from one slice to the next (those read off the whole mask: a part's
        caller drops the ones outside it)."""
        xs, ys = self.ends()
        if f.gx and self.n:
            W, rows = self.shape[1], np.arange(self.y[0], self.y[-1] + 1)
            at = (np.asarray(edges, float) - f(0, rows)[:, None]) / f.gx
            r, j = np.nonzero((at > -2) & (at < W + 1))
            x = (np.floor(at[r, j] - 1e-6).astype(int)[:, None] + np.arange(3)).ravel()   # the pixel before, after, and one for rounding
            r = np.repeat(rows[r], 3)
            ok = (x >= 0) & (x < W)
            ok[ok] = self.mask[r[ok], x[ok]]
            xs, ys = np.concatenate([xs, x[ok]]), np.concatenate([ys, r[ok]])
        return xs, ys

    def distance(self, x, y):
        """cv2.distanceTransform (DIST_L2, 3 x 3) from pixel (x, y) to the nearest pixel, 0 on one: its steps cost 0.955 and,
        diagonal, 1.3693."""
        dx = np.abs(np.clip(x, self.a, self.b) - x)
        dy = np.abs(self.y - y)
        lo = np.minimum(dx, dy)
        return float((0.955 * (np.maximum(dx, dy) - lo) + 1.3693 * lo).min())
