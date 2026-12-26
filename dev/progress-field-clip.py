# dev/progress-field-clip.py -- the synthetic activity clip for dev/progress-field-check.mjs: still 0-20 s, fast 20-50, slow 50-75,
# medium 75-110, still 110-130, fast 130-180; hard cuts between (each part's ground in its own hue, so the scene pass finds them:
# a gray ground's step is under its cut_min_content); a textured gray 100 px blob bobbing about (320, 180), 1.6 Hz in the fast parts.
#   python dev/progress-field-clip.py <out.mp4> [seed]      (numpy + ffmpeg on PATH: trackers\.venv has both)
import subprocess, sys
import numpy as np
out = sys.argv[1]
W, H, FPS = 640, 360, 30
PARTS = [(0, 20, 0, 0), (20, 50, 1.6, 50), (50, 75, 0.25, 30), (75, 110, 0.8, 40), (110, 130, 0, 0), (130, 180, 1.6, 50)]
TINT = [(1, .45, .45), (.45, 1, .45), (.45, .45, 1), (1, 1, .4), (1, .4, 1), (.4, 1, 1)]   # BGR gains, one hue a part
rng = np.random.default_rng(int(sys.argv[2]) if len(sys.argv) > 2 else 7)
def smooth(a, k):
    for ax in (0, 1):
        a = sum(np.roll(a, s, ax) for s in range(-k, k + 1)) / (2 * k + 1)
    return a
blob = smooth(rng.uniform(0, 255, (100, 100)), 3); blob = (blob - blob.min()) / (np.ptp(blob)) * 200 + 40
bgs = []
for i in range(len(PARTS)):
    b = smooth(rng.uniform(0, 255, (H, W)), 12); b = (b - b.min()) / np.ptp(b) * 50 + 60 + 25 * i
    bgs.append(np.stack([b * g for g in TINT[i]], -1))
p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '30', '-pix_fmt', 'yuv420p', '-an', out], stdin=subprocess.PIPE)
for n in range(180 * FPS):
    t = n / FPS
    k = next(i for i, q in enumerate(PARTS) if q[0] <= t < q[1]); a, _, hz, amp = PARTS[k]
    f = bgs[k].copy()
    cy = 180 + amp * np.sin(2 * np.pi * hz * (t - a)); y0 = int(round(cy)) - 50
    f[y0:y0 + 100, 270:370] = blob[..., None]
    p.stdin.write(np.clip(f, 0, 255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait()
