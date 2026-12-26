"""Bodies first, then roles (paw-svnz): WHICH CHARACTER a part belongs to.

A character has exactly one head, one torso, one tail, one pair of hips ..., so the parts of a picture are divided between the
characters with those capacities, never `head 2` on one of them:
  1. units     parts that are halves of one thing (touching / the other half behind something) are ONE unit;
  2. anchors   the characters = the distinct heads (else torsos, hips, tail); one anchor = one character (solo);
  3. bodies    SAM's whole-object mask from each anchor (positive: its interior point; negative: the other's), the overlap of the
               two split by the distance to each anchor; internal, never a proposal or a label;
  4. assign    every unit to a body with the capacities (unpaired part: one per body, paired: two) solved jointly: cost = share of
               the unit outside the body + distance to the body + appearance unlike the body's anchor; exhaustive (<= 14 units);
  5. roles     which body is Bottom (c1, receiving or alone): the left-head rule (a learned Role on body-level cues was measured
               no better and went in paw-s57x).
  6. learned   with a trained head's `who` ridge (fit_who), name_learned replaces 5 (partlabel.assign_bodies / assign_who).
Pure numpy / scipy / cv2; SAM comes in as a callable, so everything is testable on synthetic layouts.
"""
import itertools

import numpy as np

from pawtrack import progress

PAIRED = ("shoulder", "forearm", "hand", "thigh", "calf", "foot", "breast", "thighs", "shin", "paws")   # = partlabel.PAIRED (test/groups-vocab.test.mjs)
ANCHOR_PARTS = ("head", "torso", "hips", "tail", "penis", "balls", "knot", "sheath")   # in this order; a doubled one founds the second character
MERGE_GAP = 4          # px on the working grid (320 wide): blobs of one part this close are one unit (tidy.MERGE_GAP)
BODY_MAX = 0.85        # a body mask covering more of the picture than this is the whole scene, not a character
W_OV, W_DIST, W_APP = 1.0, 2.0, 0.5   # the assignment cost: outside share, distance (picture width), appearance (1 - cos)
BIG = 1e3              # a capacity violation
GATE = 0.95            # who confidence at which the app may apply the sidecar's who by itself: no way of naming measured held-out reaches it (RESULTS.md, paw-svnz)
SOLO_CONF = 0.87       # one body = Bottom: right for 0.873 of the blobs of the owner's pictures that show one character (painted masks)
LEFT_CONF = 0.5        # the left-head rule on two bodies: 0.53 of the blobs / 0.48 of the pictures held out, i.e. chance (the old 0.745 was on a different split)
# paw-yiim, the learned Bottom / Top (name_learned; experiments/seedlab/notes/confirm.md: measured only together with seedsam's heat prior)
WHO_LAMBDAS = (0.01, 0.03, 0.1, 0.3, 1.0, 3.0)   # the ridge penalty, chosen by leave-fold-out over the training sources only
LEARNED_CONF = 0.7     # held-out who of the learned naming on Suggest's parts: 0.78 / 0.63 of the found parts (v2 / v1 labels)


# ------------------------------------------------------------------ units and anchors
def _gap(a, b):
    from pawtrack import tidy
    return tidy.gap(a, b)


def units(parts):
    """parts [{part, mask (bool, h, w), score?, feat?, hist?}] -> [{part, ids, mask, score, feat, hist}]: blobs of one UNPAIRED part
    that touch (gap <= MERGE_GAP) or are the two halves of one thing (tidy.other_half: both score well, near, something between)
    are one unit; everything else is its own unit."""
    from pawtrack import tidy
    n = len(parts)
    root = list(range(n))

    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    ms = [np.asarray(p["mask"], bool) for p in parts]
    for i, j in itertools.combinations(range(n), 2):
        if parts[i]["part"] != parts[j]["part"] or parts[i]["part"] in PAIRED or parts[i]["part"] == "head":   # two heads are two characters, whatever lies between
            continue
        near = _gap(ms[i], ms[j]) <= MERGE_GAP
        if not near:
            a = {"score": parts[i].get("score", 1.0), "_mask": ms[i]}
            b = {"score": parts[j].get("score", 1.0), "_mask": ms[j]}
            others = [ms[k] for k in range(n) if parts[k]["part"] != parts[i]["part"]]
            near = tidy.other_half(a, b, others)
        if near:
            root[find(i)] = find(j)
    out = {}
    for i in range(n):
        out.setdefault(find(i), []).append(i)
    us = []
    for ids in out.values():
        m = np.any([ms[i] for i in ids], 0)
        u = {"part": parts[ids[0]]["part"], "ids": ids, "mask": m, "score": max(parts[i].get("score", 1.0) for i in ids)}
        for k in ("feat", "hist"):
            v = [parts[i][k] for i in ids if parts[i].get(k) is not None]
            u[k] = (lambda x: x / max(float(np.linalg.norm(x)), 1e-6))(np.mean(v, 0)) if v else None
        us.append(u)
    return us


def center(m):
    ys, xs = np.nonzero(m)
    h, w = m.shape
    return ((xs.mean() + .5) / w, (ys.mean() + .5) / h) if len(xs) else (0.5, 0.5)


def interior(m):
    """The deepest point of a mask (normalized x, y): where SAM is asked about it."""
    from scipy.ndimage import distance_transform_edt
    d = distance_transform_edt(m)
    y, x = np.unravel_index(int(np.argmax(d)), d.shape)
    return ((x + .5) / m.shape[1], (y + .5) / m.shape[0])


def anchors(us, aspect=1.0):
    """The characters of a picture as anchor unit sets: [[unit idx, ...], ...]. Two heads (else torsos, hips, tail) = two characters;
    one head and a doubled torso / hips / tail: the nearer one joins the head, the other founds the second character; no doubled
    anchor part = ONE character ([[]]: everything). More than two of an anchor part -> None (not a two-character picture: the caller
    keeps its old split; never an invented Extra)."""
    by = {p: sorted([i for i, u in enumerate(us) if u["part"] == p], key=lambda i: -us[i]["score"]) for p in ANCHOR_PARTS}
    if any(len(by[p]) > 2 for p in ANCHOR_PARTS[:4]):
        return None
    if len(by["head"]) == 2:
        return [[by["head"][0]], [by["head"][1]]]
    for p in ANCHOR_PARTS[1:]:
        if len(by[p]) == 2:
            a, b = by[p]
            if by["head"]:
                h = center(us[by["head"][0]]["mask"])
                d = lambda i: np.hypot((center(us[i]["mask"])[0] - h[0]) * aspect, center(us[i]["mask"])[1] - h[1])
                a, b = (a, b) if d(a) <= d(b) else (b, a)
                return [[by["head"][0], a], [b]]
            return [[a], [b]]
    return [[]]


# ------------------------------------------------------------------ bodies (SAM, internal)
def body_mask(cov, scores, pos, neg, pick="largest"):
    """SAM's candidates cov (k, h, w) coverage -> the whole-object mask: of those holding every positive, none of the negatives and
    covering <= BODY_MAX of the picture, the largest ('largest') or the best scoring ('score'); None when no candidate is valid."""
    best = None
    h, w = cov.shape[1:]
    at = lambda m, p: m[min(h - 1, int(p[1] * h)), min(w - 1, int(p[0] * w))]
    for k in range(len(cov)):
        m = cov[k] >= 0.5
        if not m.any() or m.mean() > BODY_MAX or not all(at(m, p) for p in pos) or any(at(m, p) for p in neg):
            continue
        key = float(m.sum()) if pick == "largest" else float(scores[k])
        if best is None or key > best[0]:
            best = (key, m)
    return None if best is None else best[1]


def bodies(us, sets, sam, pick="largest"):
    """Anchor sets -> [bool mask (h, w) | None] one per set, the overlap of two bodies split by the distance to each one's anchor
    units. sam(points (n, 2) normalized, labels (n,)) -> (coverage (k, h, w), scores (k,)). A single set has no body (None)."""
    if len(sets) < 2 or not all(sets):
        return [None] * len(sets)
    pts = [[interior(us[i]["mask"]) for i in s] for s in sets]
    out = []
    for k, s in enumerate(sets):
        pos, neg = pts[k], [p for j, q in enumerate(pts) if j != k for p in q]
        cov, sc = sam(np.array(pos + neg, np.float32), np.array([1] * len(pos) + [0] * len(neg), np.int32))
        out.append(body_mask(np.asarray(cov), sc, pos, neg, pick))
    if out[0] is not None and out[1] is not None:
        both = out[0] & out[1]
        if both.any():
            from scipy.ndimage import distance_transform_edt
            d = [distance_transform_edt(~np.any([us[i]["mask"] for i in s], 0)) for s in sets]
            near0 = d[0] <= d[1]
            out = [out[0] & ~(both & ~near0), out[1] & ~(both & near0)]
    return out


# ------------------------------------------------------------------ joint assignment
def cost_matrix(us, sets, bods, aspect=1.0, w=(W_OV, W_DIST, W_APP)):
    """(n_units, n_bodies) cost of a unit being on a body: share outside the body mask (1 without a body: then distance and appearance
    decide), distance of its center to the body's anchor center (x true aspect, picture heights), 1 - cos of its feature (and color)
    to the anchors' mean. Anchor units cost 0 on their own body and BIG on the other."""
    n, nb = len(us), len(sets)
    C = np.zeros((n, nb))
    anc = [[us[i] for i in s] for s in sets]
    cen = np.array([center(u["mask"]) for u in us])
    for k in range(nb):
        ac = np.mean([center(a["mask"]) for a in anc[k]], 0) if anc[k] else cen.mean(0)
        for i, u in enumerate(us):
            ov = 1.0 if bods[k] is None else 1.0 - float((u["mask"] & bods[k]).sum()) / max(float(u["mask"].sum()), 1.0)
            d = float(np.hypot((cen[i, 0] - ac[0]) * aspect, cen[i, 1] - ac[1]))
            app = []
            for key in ("feat", "hist"):
                ref = [a[key] for a in anc[k] if a.get(key) is not None]
                if ref and u.get(key) is not None:
                    r = np.mean(ref, 0)
                    app.append(1.0 - float(u[key] @ r) / max(float(np.linalg.norm(r)), 1e-6))
            C[i, k] = w[0] * ov + w[1] * d + w[2] * (np.mean(app) if app else 0.0)
    for k, s in enumerate(sets):
        for i in s:
            C[i] = BIG
            C[i, k] = 0.0
    return C


def assign(us, C, caps=True):
    """Joint assignment of the units to the two bodies of cost matrix C (n, 2) under the capacities: one unit of an unpaired part and two
    blobs of a paired part per body (a violation costs BIG). The capacities only couple the units of one part, so each part is solved
    exhaustively on its own (<= 2^m options, m = its units) and the sum is the joint optimum. -> (labels (n,) in {0, 1}, margin (n,):
    the extra cost of moving only that unit, 0 = it could as well be on the other body)."""
    n = len(us)
    lab, marg = np.zeros(n, int), np.zeros(n)
    for p in {u["part"] for u in us}:
        ix = [i for i, u in enumerate(us) if u["part"] == p]
        m = len(ix)
        if m > 12:   # a doubled-up part of this size is not one character's: nearest body each (no capacity)
            for i in ix:
                lab[i], marg[i] = int(C[i, 1] < C[i, 0]), abs(C[i, 0] - C[i, 1])
            continue
        bits = ((np.arange(2 ** m)[:, None] >> np.arange(m)[None, :]) & 1).astype(np.int8)
        tot = C[np.array(ix)[None, :], bits].sum(1)
        if caps:
            cap = 2 if p in PAIRED else 1
            w = np.array([len(us[i]["ids"]) for i in ix])
            for q in (0, 1):
                tot = tot + BIG * np.maximum(0, ((bits == q) * w).sum(1) - cap)
        b = int(np.argmin(tot))
        for j, i in enumerate(ix):
            lab[i] = bits[b, j]
            marg[i] = float(tot[bits[:, j] != bits[b, j]].min() - tot[b])
    return lab, marg


def refine(us, sets, bods, lab, aspect=1.0, rounds=2, w=(W_OV, W_DIST, W_APP)):
    """Re-solve with each body's reference (center, appearance) = ALL the units currently on it, not only its anchors."""
    C = cost_matrix(us, sets, bods, aspect, w)
    lab, marg = assign(us, C)
    for _ in range(rounds):
        sets2 = [[i for i in range(len(us)) if lab[i] == k] or sets[k] for k in (0, 1)]
        C = cost_matrix(us, sets2, bods, aspect, w)
        for k, s in enumerate(sets):   # the anchors stay put
            for i in s:
                C[i] = BIG
                C[i, k] = 0.0
        new, marg = assign(us, C)
        if (new == lab).all():
            break
        lab = new
    return lab, marg


# ------------------------------------------------------------------ roles
CUES = ("dx", "dy", "penis", "balls", "reach", "reachany", "rear", "area", "n")


def _body_cues(us, mine, other, aspect):
    """The cues of one body (unit indices `mine`) against the other (`other`): where it is (head x, else the parts' mean), how low,
    penis / knot present, balls present, how close its penis lies to the other's hips / thighs / tail (0 none .. 1 touching), whether its
    own hips lie toward the other body from its head (its rear presented), its parts' area, how many parts."""
    P = lambda ix, names: [us[i] for i in ix if us[i]["part"] in names]
    cen = lambda ix: np.mean([center(us[i]["mask"]) for i in ix], 0) if ix else np.array([0.5, 0.5])
    head = P(mine, ("head",))
    mc, oc = cen(mine), cen(other)
    mx = center(head[0]["mask"])[0] if head else mc[0]
    ohead = P(other, ("head",))
    ox = center(ohead[0]["mask"])[0] if ohead else oc[0]
    pen = P(mine, ("penis", "knot"))
    rear = [u["mask"] for u in P(other, ("hips", "thighs", "thigh", "taint", "tail"))]
    reach = reachany = 0.0
    if pen:
        pm = np.any([u["mask"] for u in pen], 0)
        if rear:
            reach = float(np.exp(-_gap(pm, np.any(rear, 0)) / (0.1 * pm.shape[1])))
        if other:
            reachany = float(np.exp(-_gap(pm, np.any([us[i]["mask"] for i in other], 0)) / (0.1 * pm.shape[1])))
    hips = P(mine, ("hips",))
    toward = 0.0
    if hips and head:
        toward = float(np.clip((center(hips[0]["mask"])[0] - center(head[0]["mask"])[0]) * aspect * np.sign(ox - mx) * 4, -1, 1))
    return np.array([mx * aspect, mc[1], float(bool(pen)), float(bool(P(mine, ("balls",)))), reach, reachany, toward,
                     float(sum(u["mask"].mean() for u in (us[i] for i in mine))), float(len(mine))])


def role_cues(us, lab, aspect=1.0):
    """The antisymmetric cue vector d = cues(body 0) - cues(body 1) of a two-body split (lab (n,) in {0, 1}), len(CUES)."""
    a = [i for i in range(len(us)) if lab[i] == 0]
    b = [i for i in range(len(us)) if lab[i] == 1]
    if not a or not b:
        return np.zeros(len(CUES))
    return _body_cues(us, a, b, aspect) - _body_cues(us, b, a, aspect)


def left_first(us, lab, aspect=1.0):
    """The old rule as a probability: 1.0 when body 0's head (else the mean of its parts) is further left than body 1's, else 0.0."""
    d = role_cues(us, lab, aspect)
    return 1.0 if d[0] < 0 else 0.0


def name(us, lab, aspect=1.0):
    """The final who for each unit: -> (who list 'c1' | 'c2', by, confidence 0..1). One body: c1 (solo = Bottom), by 'solo'. Two bodies:
    the left-head rule ('left'); confidence = the held-out accuracy of how it was decided (SOLO_CONF, LEFT_CONF)."""
    if len(set(lab)) < 2:
        return ["c1"] * len(us), "solo", SOLO_CONF
    first = bool(left_first(us, lab, aspect))
    return [("c1" if (l == 0) == first else "c2") for l in lab], "left", LEFT_CONF


# ------------------------------------------------------------------ the learned Bottom / Top (paw-yiim)
def _cap(part):
    return 2 if part in PAIRED else 1


def who_rows(items, fx):
    """items [{part, mask}] of one picture, fx (patch features (S, D), grid) -> X (n, D + 4 x len(PARTS) + 10): the pooled feature under
    each mask, its part, where it sits among the picture's parts, and how crowded the picture is with that part."""
    from collections import Counter
    from pawtrack import autoname, seeder
    P = len(seeder.PARTS)
    fx = (np.asarray(fx[0], np.float32), fx[1])   # once per picture: _pool would convert the float16 features for every part
    cen, area = [], []
    for it in items:
        m = np.asarray(it["mask"], bool)
        ys, xs = np.nonzero(m)
        cen.append((xs.mean() / m.shape[1], ys.mean() / m.shape[0]) if len(xs) else (0.5, 0.5))
        area.append(float(np.sqrt(m.mean())))
    cen = np.array(cen, np.float32).reshape(-1, 2)
    mu = cen.mean(0) if len(items) else np.zeros(2, np.float32)
    cnt = Counter(it["part"] for it in items)
    dup = sum(max(0, c - _cap(p)) for p, c in cnt.items())
    X = []
    for i, it in enumerate(items):
        oh = np.zeros(P, np.float32)
        if it["part"] in seeder.PI:   # a tagger-only part (slit, anus) has no part column
            oh[seeder.PI[it["part"]]] = 1
        d = cen[i] - mu
        over = float(cnt[it["part"]] > _cap(it["part"]))
        geo = np.array([1.0, cen[i][0], cen[i][1], area[i], d[0], d[1], len(items) / 20.0, min(dup, 4) / 4.0, over, float(cnt["head"] >= 2)], np.float32)
        X.append(np.concatenate([autoname._unit(autoname._pool(fx[0], fx[1], it["mask"])), oh, geo, oh * d[0], oh * d[1], oh * over]))
    return np.array(X, np.float32).reshape(len(items), -1)


def _ridge(X, y, lam):
    """Closed-form ridge without intercept (the rows carry a constant): the dual form while there are fewer rows than features."""
    if len(X) <= X.shape[1]:
        return X.T @ np.linalg.solve(X @ X.T + lam * np.eye(len(X), dtype=np.float32), y)
    return np.linalg.solve(X.T @ X + lam * np.eye(X.shape[1], dtype=np.float32), X.T @ y)


def fit_who(frames, feats):
    """Train's learned Bottom / Top: frames [{key, t, groups [{part, mask, who}]}] (the painted ones), feats {(key, t): (f, grid)} ->
    the ridge weights as a list (head.json `who`), or None when no painted group carries c1 / c2. +1 = Top (c2). The penalty is chosen
    by leave-fold-out over these frames' sources (seedscore.folds)."""
    from collections import Counter
    from pawtrack import seedscore
    fold = seedscore.folds(dict(Counter(f["key"] for f in frames)))
    Xs, ys, gs = [], [], []
    for f in frames:
        progress.check()
        from pawtrack.partlabel import role
        items = [g for g in f["groups"] if role(g.get("who"))]   # any Bottom / Top (Bottom 2 too) by its role; toys and tentacles never
        if items and (f["key"], f["t"]) in feats:
            Xs.append(who_rows(items, feats[(f["key"], f["t"])]))
            ys.append(np.array([1.0 if role(g["who"]) == "c2" else -1.0 for g in items], np.float32))
            gs.append(np.full(len(items), fold[f["key"]]))
    if not Xs:
        return None
    X, y, g = np.concatenate(Xs), np.concatenate(ys), np.concatenate(gs)
    acc = {}
    for lam in WHO_LAMBDAS:
        ok = 0
        for k in set(g.tolist()):
            progress.check()
            tr = g != k
            if tr.all() or not tr.any():
                continue
            ok += int((np.sign(X[~tr] @ _ridge(X[tr], y[tr], lam)) == y[~tr]).sum())
        acc[lam] = ok
    return [float(v) for v in _ridge(X, y, max(WHO_LAMBDAS, key=lambda lam: (acc[lam], lam)))]


def decide(parts, s):
    """parts [part name], s [score, > 0 = Top] per unit -> ['c1' | 'c2']. No positive score: one character, all Bottom. Otherwise a
    character holds at most its capacity of a part: the surplus goes to the other character while that one has room."""
    who = ["c2" if v > 0 else "c1" for v in s]
    if "c2" not in who:
        return who
    for p in set(parts):
        ids = sorted((i for i, q in enumerate(parts) if q == p), key=lambda i: -s[i])
        cap = _cap(p)
        top = [i for i in ids if who[i] == "c2"]
        for i in top[cap:]:
            who[i] = "c1"
        bot = [i for i in ids if who[i] == "c1"]
        room = cap - sum(who[i] == "c2" for i in ids)
        for i in bot[:max(0, min(room, len(bot) - cap))]:
            who[i] = "c2"
    return who


def name_learned(items, body, fx, w, us=None):
    """The hybrid decode. items [{part, mask, score?}] of one picture; body: each item's body (0 | 1) when the picture has two, else None;
    fx (patch features, grid); w: fit_who's weights. Two bodies stay: the one with the higher mean score is Top when that mean is positive,
    else the picture is one character. One body: each unit (us: units(items), computed when not given) is named by its own score under the
    capacities (decide). -> ['c1' | 'c2'] per item, or None (no model, no features, or a model of other features: the caller keeps its rule)."""
    if w is None or fx is None or not items:
        return None
    w = np.asarray(w, np.float32)
    if body is not None:
        X = who_rows(items, fx)
        if X.shape[1] != len(w):
            return None
        s, body = X @ w, np.asarray(body)
        mean = [float(s[body == k].mean()) if (body == k).any() else -np.inf for k in (0, 1)]
        top = int(np.argmax(mean))
        return ["c2" if b == top and mean[top] > 0 else "c1" for b in body]
    us = units(items) if us is None else us
    X = who_rows(us, fx)
    if X.shape[1] != len(w):
        return None
    out = [None] * len(items)
    for u, x in zip(us, decide([u["part"] for u in us], (X @ w).tolist())):
        for j in u["ids"]:
            out[j] = x
    return out
