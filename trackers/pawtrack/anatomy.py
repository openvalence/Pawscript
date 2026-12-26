"""What touches what on one picture (owner report 2026-11-21): the body is a chain, so a region's name has to fit the regions of its own
character it touches, and a secondary (seeder.INNER) is a section of its owner, never a region of its own.

  fits / factor   a candidate part is scored x 1 / MISFIT when it touches a region of its character that is neither above or below it
                  on the chain (a hidden part in between is skipped), nor the torso, nor a fellow part on the torso; and x COMPLETES
                  when it touches its parent and a child (a forearm between a shoulder and a hand). A prior, not a ban: a clearly
                  dominant score still wins; regions of another character say nothing.
  name_regions    Suggest's decode after who (tidy.finish): each head-drawn group picks the best of its parts' heat x factor; the owner's
                  named regions are fixed context, the other suggestions' names soft context as they came; a paired part takes the side
                  of the limb it continues.
  attach          Suggest's secondaries ride on an owner of their character they lie on (a painted one first, else a suggested one, as
                  its `_section`), clipped to it unless ESCAPES; with no owner they are dropped.
  owner_near      the namer offers a secondary only for a region lying inside an owner of it (autoname.Namer.propose).
Pure numpy / scipy on one mask grid (the working grid, 320 wide).
"""
import numpy as np

# child part -> the part it hangs on (= skeleton.js LINKS, first column; test/groups-vocab.test.mjs keeps them equal)
LINKS = {"thigh": "torso", "calf": "thigh", "foot": "calf", "neck": "torso", "head": "neck", "shoulder": "torso", "forearm": "shoulder",
         "hand": "forearm", "breast": "torso", "tail": "torso", "penis": "torso", "balls": "torso", "taint": "torso", "sheath": "torso",
         "slit": "torso", "anus": "torso", "clit": "slit"}
ESCAPES = ("tongue",)   # = groups.js ESCAPES: the only secondary that may reach outside its owner
CHAIN = set(LINKS) | {"torso"}
TOUCH_PX = 3            # two regions touch when their masks come this close (px on the working grid)
MISFIT = 3.0            # touching a region of the same character the part cannot touch: its score / this (once, however many)
COMPLETES = 2.0         # touching its chain parent and a child: its score x this
INSIDE = 0.5            # the namer offers a secondary only for a region with at least this share inside an owner of it


def _inner():
    from pawtrack.seeder import INNER, RETIRED
    return INNER, RETIRED


def v3(p):
    """A part by its taxonomy v3 name (hips -> torso, thighs -> thigh, shin -> calf, paws -> foot)."""
    return _inner()[1].get(p, p)


def base(p):
    """The part a region counts as on the chain: its v3 name; a secondary counts as its owner (a knot as the penis)."""
    inner, _ = _inner()
    p = v3(p)
    return next((o for o, s in inner.items() if s == p), p)


def secondary(p):
    return p in _inner()[0].values()


def ancestors(p):
    out, x = [], LINKS.get(p)
    while x:
        out.append(x)
        x = LINKS.get(x)
    return out


def neutral(p):
    """A part the chain says nothing for as a name: the torso (every part rests on it, so it would win every region that touches
    something odd: a thigh under a hand) and parts off the chain. Adjacency never moves a region to or from one."""
    b = base(p)
    return b == "torso" or b not in CHAIN


def fits(p, q):
    """May a region of part p touch one of part q of the same character? The same part, a part off the chain, the torso (the trunk every
    part rests on), two parts on the torso, or one above the other along the chain (a part hidden between them is skipped: a hand on a
    shoulder when the forearm is foreshortened)."""
    p, q = base(p), base(q)
    return (p == q or "torso" in (p, q) or p not in CHAIN or q not in CHAIN or LINKS.get(p) == LINKS.get(q) == "torso"
            or q in ancestors(p) or p in ancestors(q))


def factor(p, near):
    """The adjacency factor of part p for a region touching regions of its character with parts `near`: 1 / MISFIT when any of them does
    not fit it, x COMPLETES when it touches its chain parent and a child."""
    bp = base(p)
    if bp not in CHAIN or not near:
        return 1.0
    nb = [base(q) for q in near]
    f = 1.0 / MISFIT if any(not fits(bp, q) for q in nb) else 1.0
    return f * COMPLETES if LINKS.get(bp) in nb and any(LINKS.get(q) == bp for q in nb) else f


def touching(masks, px=TOUCH_PX):
    """(n, n) bool: masks i and j (same grid) touch or overlap within px."""
    from pawtrack import tidy
    n = len(masks)
    T = np.zeros((n, n), bool)
    for i in range(n):
        for j in range(i + 1, n):
            T[i, j] = T[j, i] = tidy.gap(np.asarray(masks[i], bool), np.asarray(masks[j], bool), px) <= px
    return T


def context(i, names, whos, touch):
    """The parts of the regions of region i's character it touches (names None: unknown, left out)."""
    return [names[j] for j in range(len(names)) if j != i and names[j] and whos[j] == whos[i] and touch[i, j]]


def chain_side(i, part, names, whos, sides, touch, order):
    """The side of the limb region i continues: a touching region of its character, in `order`, whose part is part's chain parent or child
    and has a side. None when there is none or part has no side."""
    from pawtrack.partlabel import PAIRED
    bp = base(part)
    if bp not in PAIRED:
        return None
    for j in order:
        q = base(names[j]) if names[j] else None
        if j != i and touch[i, j] and whos[j] == whos[i] and sides[j] and q in PAIRED and (LINKS.get(bp) == q or LINKS.get(q) == bp):
            return sides[j]
    return None


def name_regions(groups, painted=()):
    """Suggest's groups after who (`_mask`, `who`, `part`, `side`; `alt` {part: mean heat under it} when the head drew it) and the owner's
    named regions `painted` [{part, who, side, mask}] (same grid) -> the groups with each head-drawn one renamed to the best of alt x factor
    among the parts whose factor beats its own part's (the head's decode stands where the chain says nothing) and its character has room
    for (one of an unpaired part, two of a paired one); secondaries are not renamed (attach places them), and nothing is renamed to or
    from a neutral part. A paired part takes the side of
    the limb it continues (painted first), else a renamed one its first free side; name = who_part_side. The input is not modified."""
    from pawtrack.partlabel import PAIRED
    idx = [i for i, g in enumerate(groups) if "_mask" in g and g.get("part") and g.get("who")]
    regs = [groups[i] for i in idx] + list(painted)
    if len(idx) == 0 or len(regs) < 2:
        return groups
    names = [r["part"] for r in regs]
    whos = [r.get("who") for r in regs]
    sides = [r.get("side") for r in regs]
    touch = touching([r["_mask"] if "_mask" in r else r["mask"] for r in regs])
    new = list(names)
    for k, g in enumerate(regs[:len(idx)]):
        if not g.get("alt") or secondary(g["part"]) or neutral(g["part"]):
            continue
        near = context(k, names, whos, touch)
        own = factor(g["part"], near)
        have = [v3(names[j]) for j in range(len(regs)) if j != k and whos[j] == whos[k]]
        adj = {p: (f, s * f) for p, s in g["alt"].items() if p != g["part"] and not secondary(p) and not neutral(p) and have.count(v3(p)) < (2 if p in PAIRED else 1)
               for f in (factor(p, near),) if f > own}
        best = max(adj, key=lambda p: adj[p][1], default=None)
        if best is not None and adj[best][1] > g["alt"].get(g["part"], g.get("score", 0.0)) * own:
            new[k] = best
    settled = list(range(len(idx), len(regs)))   # sides are taken from the painted, then from suggestions already placed, surest first
    used = {(whos[k], new[k], sides[k]) for k in range(len(regs)) if new[k] == names[k]}
    out = list(groups)
    for k in sorted(range(len(idx)), key=lambda k: -regs[k].get("score", 0.0)):
        part, side = new[k], sides[k]
        cs = chain_side(k, part, new, whos, sides, touch, settled)
        if cs and (whos[k], part, cs) not in used - {(whos[k], names[k], sides[k])}:
            side = cs
        elif part != names[k]:
            side = None if part not in PAIRED else "r" if (whos[k], part, "l") in used and (whos[k], part, "r") not in used else "l"
        used.add((whos[k], part, side))
        sides[k] = side
        settled.append(k)
        if (part, side) != (names[k], regs[k].get("side")):
            out[idx[k]] = {**groups[idx[k]], "part": part, "side": side, "name": "_".join(x for x in (whos[k], part, side) if x)}
    return out


def attach(items, painted=()):
    """Suggest's final items [{part, who, mask, ...}] -> the same where every secondary rides on an owner of its character it lies on
    (overlaps; the tongue: touches): a painted one first (the item stays, clipped to it, `on` = its name: Accept folds it), else the
    suggested item that holds most of it (the secondary goes into its `_section` {part, mask}, clipped to it unless ESCAPES); with no
    owner the secondary is dropped."""
    inner, _ = _inner()
    owner = {s: o for o, s in inner.items()}
    out = [dict(r) for r in items]
    drop = set()
    for k, r in enumerate(out):
        part = r.get("part")
        if part not in owner:
            continue
        esc, m = part in ESCAPES, np.asarray(r["mask"], bool)
        hit = lambda o: (m & o).sum() if not esc else max((m & o).sum(), 1) if touching([m, o])[0, 1] else 0
        pp = [(hit(p["mask"]), p) for p in painted if v3(p["part"]) == owner[part] and p.get("who") == r.get("who")]
        pp = [x for x in pp if x[0] > 0]
        if pp:
            p = max(pp, key=lambda x: x[0])[1]
            r["mask"] = m if esc else m & p["mask"]
            r["on"] = p.get("name") or "_".join(x for x in (p.get("who"), p["part"], p.get("side")) if x)
            continue
        drop.add(k)
        ss = [(hit(o["mask"]), j) for j, o in enumerate(out) if j != k and j not in drop and o.get("part") not in owner
              and v3(o.get("part")) == owner[part] and o.get("who") == r.get("who")]
        ss = [x for x in ss if x[0] > 0]
        if ss:
            o = out[max(ss)[1]]
            sec = m if esc else m & o["mask"]
            was = o.get("_section")
            o["_section"] = {"part": part, "mask": sec | was["mask"] if was else sec, "score": max(r.get("score", 0), was["score"] if was else 0)}
        else:
            from pawtrack import seedsam
            seedsam.dropped(r, "owner", owner[part])
    return [r for k, r in enumerate(out) if k not in drop]


def adjust(P, parts, names, whos, masks, fixed=()):
    """The namer's probabilities P (n, K over `parts`) x the adjacency factor of each blob's parts (the blobs' current names as context;
    `fixed`: the owner's blobs, left as they are; a neutral part keeps its ratio to the blob's current name, a blob named a neutral part is
    left as it is); a secondary is zeroed for a blob not lying inside an owner of it. Rows renormalized (a row left with nothing keeps
    P's). -> (P', touch)."""
    touch = touching(masks)
    P = np.asarray(P, float)
    Pa = P.copy()
    for i in range(len(names)):
        if i in fixed:
            continue
        near = context(i, names, whos, touch)
        f0 = factor(names[i], near) if names[i] else 1.0
        for k, p in enumerate(parts):
            if secondary(p) and not owner_near(i, p, names, masks):
                Pa[i, k] = 0.0
            elif not (names[i] and neutral(names[i])):
                Pa[i, k] *= f0 if neutral(p) else factor(p, near)
        s = Pa[i].sum()
        Pa[i] = Pa[i] / s if s > 0 else P[i]
    return Pa, touch


def owner_near(i, part, names, masks):
    """Does region i lie inside a region whose part owns secondary `part` (at least INSIDE of it within that owner, holes filled, grown
    by TOUCH_PX)?"""
    import cv2
    from scipy.ndimage import binary_fill_holes
    inner, _ = _inner()
    own = next((o for o, s in inner.items() if s == part), None)
    m = np.asarray(masks[i], bool)
    if own is None or not m.any():
        return False
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * TOUCH_PX + 1, 2 * TOUCH_PX + 1))
    for j, q in enumerate(names):
        if j != i and q and not secondary(q) and v3(q) == own:
            o = cv2.dilate(binary_fill_holes(np.asarray(masks[j], bool)).astype(np.uint8), k) > 0
            if (m & o).sum() >= INSIDE * m.sum():
                return True
    return False
