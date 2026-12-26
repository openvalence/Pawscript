"""sam_side's child with shaft_clip's stand-in for SAM (tests/test_long_track.py): python side_oracle.py [fail after n frames]."""
import sys

import shaft_clip as sc
from pawtrack import sam_side
from pawtrack.trackers import sam2_mask

track, left = sc.sam({"penis": sc.SHAFT_C, "anus": sc.BODY_C, "hips": sc.BODY_C}, tol=40), int(sys.argv[1]) if len(sys.argv) > 1 else -1


def some(frames, roi, p):
    for k, row in enumerate(track(frames, roi, p)):
        if k == left:
            raise RuntimeError("out of memory, say")
        yield row


if __name__ == "__main__":
    sam2_mask.track = some
    sam_side.main()
