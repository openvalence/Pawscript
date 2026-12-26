"""PROTOCOL v4.68 (paw-yiim): blobs split at heat saddles and exclusive heat before SAM (pawtrack/seeder.py). Synthetic heat; no models, no GPU."""
import numpy as np

from pawtrack import seeder, tidy

yy, xx = np.mgrid[0:60, 0:100]


def bump(cx, cy, s=200):
    return np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / s)


def test_two_peaks_with_a_deep_saddle_split_one_peak_and_a_shallow_saddle_do_not():
    up = bump(30, 30) + bump(70, 30)
    m = up >= 0.2                                     # one connected blob: the saddle (0.27) is above the threshold
    assert __import__("cv2").connectedComponents(m.astype(np.uint8))[0] == 2
    pieces = seeder.split_blob(up, m)
    assert len(pieces) == 2 and not (pieces[0] & pieces[1]).any() and (pieces[0] | pieces[1]).sum() == m.sum()
    one = bump(50, 30, 400)
    assert len(seeder.split_blob(one, one >= 0.5)) == 1
    shallow = bump(44, 30) + bump(56, 30)
    assert len(seeder.split_blob(shallow, shallow >= 0.5)) == 1, "a saddle above SPLIT_DEPTH x the lower peak stays one piece"
    assert len(seeder.split_blob(up, m, depth=0.0)) == 1, "depth 0 merges every basin back"


def test_a_piece_under_min_px_is_dropped_and_never_everything():
    up = bump(30, 30) + 0.6 * bump(50, 30, 20)       # a big bump and a small sharp one, joined above 0.3
    m = up >= 0.3
    assert __import__("cv2").connectedComponents(m.astype(np.uint8))[0] == 2
    assert len(seeder.split_blob(up, m)) == 2
    assert len(seeder.split_blob(up, m, min_px=m.sum())) == 1, "nothing big enough left: the blob itself"


def heat_two_hands(gap_heat):
    """(ph, pw, K) heat: two hands side by side on a 16 x 9 grid joined by `gap_heat` between them."""
    h = np.zeros((9, 16, len(seeder.PARTS)), np.float32)
    hand = seeder.PI["hand"]
    h[3:6, 3:7, hand] = 0.95
    h[3:6, 9:13, hand] = 0.95
    h[3:6, 7:9, hand] = gap_heat
    return h


def test_regions_split_two_joined_hands_and_proposals_keep_them_apart():
    use = np.array([p == "hand" for p in seeder.PARTS])
    heat = heat_two_hands(0.55)   # above the threshold: one connected blob without the split
    assert len(seeder.regions(heat, (320, 180), use)) == 1
    assert len(seeder.regions(heat, (320, 180), use, split=seeder.SPLIT_DEPTH)) == 2
    props = seeder.proposals(heat, (320, 180), use)
    assert seeder.SPLIT_DEPTH is not None and len(props) == 2, "the pieces are not merged back (no merge_near on split pieces)"
    assert len(tidy.tidy_regions(seeder.regions(heat, (320, 180), use, split=seeder.SPLIT_DEPTH))) == 1, "merge_near would undo the split"


def test_exclusive_heat_gives_way_to_a_hotter_unrelated_part_not_to_a_related_one():
    h = np.zeros((2, 2, len(seeder.PARTS)), np.float32)
    P = seeder.PI
    h[0, 0, P["head"]], h[0, 0, P["hand"]] = 0.6, 0.9       # unrelated: the cooler head loses that cell
    h[1, 1, P["hips"]], h[1, 1, P["thighs"]] = 0.6, 0.9     # thighs lie on the hips (ON_PART): both keep it
    x = seeder.exclusive(h)
    assert x[0, 0, P["head"]] == 0 and x[0, 0, P["hand"]] == np.float32(0.9)
    assert x[1, 1, P["hips"]] == np.float32(0.6) and x[1, 1, P["thighs"]] == np.float32(0.9)


def test_paired_list_matches_partlabel_and_an_unpaired_part_is_never_split():
    from pawtrack import partlabel
    assert seeder.PAIRED == partlabel.PAIRED
    h = heat_two_hands(0.55)
    h[..., seeder.PI["torso"]], h[..., seeder.PI["hand"]] = h[..., seeder.PI["hand"]], 0
    use = np.array([p == "torso" for p in seeder.PARTS])
    assert len(seeder.regions(h, (320, 180), use, split=seeder.SPLIT_DEPTH)) == 1, "two pieces of a torso would found a second character"

