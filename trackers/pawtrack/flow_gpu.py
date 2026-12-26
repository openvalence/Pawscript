"""Farneback dense flow on the GPU, many frame pairs at once (paw-9nvi.13): OpenCV's calcOpticalFlowFarneback (flags 0: box
window, no initial flow) step by step in torch ops, so its field matches the CPU one to float rounding.

Per pyramid level (OpenCV's own: each level blurred from the full frame then resized, levels stop under 32 px): polynomial
expansion of every frame (separable 2 * poly_n + 1 taps, edges replicated), then per pair the matrices from the next frame's
coefficients sampled at the flow-displaced position (bilinear; outside: the frame's own), `iterations` times the window
average (box, edges replicated) and the 2 x 2 solve. A frame's expansion is shared by the two pairs it is in.

The profiler's hot spot, the matrices step (a gather and ~20 elementwise ops, ~60 % of the GPU time), is one fused CUDA kernel
(_KERNEL) when it is there: a prebuilt module `pawtrack_flow_cuda` (shipped for sm_86 / sm_89: build() with
TORCH_CUDA_ARCH_LIST="8.6;8.9" in an MSVC prompt; no nvcc on the user's machine), else one build() left in torch's extension
cache (a dev box), else the same step in torch ops. Any failure falls back to torch ops, and no CUDA at all to the CPU
(flow_field.make_flow)."""
import math

import numpy as np
import torch
import torch.nn.functional as F

MIN_SIZE = 32  # OpenCV: a pyramid level smaller than this is not used


def available():
    return torch.cuda.is_available()


_KERNEL = r"""
#include <torch/extension.h>

__global__ void matrices_kernel(const float* __restrict__ R0, const float* __restrict__ R1, const float* __restrict__ flow,
                                const float* __restrict__ sm, float* __restrict__ M, int B, int h, int w) {
    // FarnebackUpdateMatrices, one thread per pixel; planar (B, C, h, w) tensors
    long i = (long)blockIdx.x * blockDim.x + threadIdx.x;
    long hw = (long)h * w;
    if (i >= B * hw) return;
    long b = i / hw, p = i - b * hw;
    int y = (int)(p / w), x = (int)(p - (long)y * w);
    const float* r0 = R0 + b * 5 * hw;
    const float* r1 = R1 + b * 5 * hw;
    float dx = flow[b * 2 * hw + p], dy = flow[(b * 2 + 1) * hw + p];
    float fx = x + dx, fy = y + dy;
    int x1 = (int)floorf(fx), y1 = (int)floorf(fy);
    fx -= x1; fy -= y1;
    float r2, r3, r4, r5, r6;
    if ((unsigned)x1 < (unsigned)(w - 1) && (unsigned)y1 < (unsigned)(h - 1)) {
        float a00 = (1.f - fx) * (1.f - fy), a01 = fx * (1.f - fy), a10 = (1.f - fx) * fy, a11 = fx * fy;
        long q = (long)y1 * w + x1;
#define S(c) (a00 * r1[c * hw + q] + a01 * r1[c * hw + q + 1] + a10 * r1[c * hw + q + w] + a11 * r1[c * hw + q + w + 1])
        r2 = S(0); r3 = S(1); r4 = S(2); r5 = S(3); r6 = S(4);
#undef S
        r4 = (r0[2 * hw + p] + r4) * 0.5f;
        r5 = (r0[3 * hw + p] + r5) * 0.5f;
        r6 = (r0[4 * hw + p] + r6) * 0.25f;
    } else {
        r2 = r3 = 0.f;
        r4 = r0[2 * hw + p];
        r5 = r0[3 * hw + p];
        r6 = r0[4 * hw + p] * 0.5f;
    }
    r2 = (r0[p] - r2) * 0.5f;
    r3 = (r0[hw + p] - r3) * 0.5f;
    r2 += r4 * dy + r6 * dx;
    r3 += r6 * dy + r5 * dx;
    float s = sm[p];
    r2 *= s; r3 *= s; r4 *= s; r5 *= s; r6 *= s;
    float* m = M + b * 5 * hw + p;
    m[0] = r4 * r4 + r6 * r6;
    m[hw] = (r4 + r5) * r6;
    m[2 * hw] = r5 * r5 + r6 * r6;
    m[3 * hw] = r4 * r2 + r6 * r3;
    m[4 * hw] = r6 * r2 + r5 * r3;
}

torch::Tensor matrices(torch::Tensor R0, torch::Tensor R1, torch::Tensor flow, torch::Tensor sm) {
    int B = R0.size(0), h = R0.size(2), w = R0.size(3);
    auto M = torch::empty_like(R0);
    long n = (long)B * h * w;
    int threads = 256;
    matrices_kernel<<<(unsigned)((n + threads - 1) / threads), threads>>>(R0.data_ptr<float>(), R1.data_ptr<float>(),
        flow.data_ptr<float>(), sm.data_ptr<float>(), M.data_ptr<float>(), B, h, w);
    return M;
}
"""
_EXT = []


def _ext():
    """The fused matrices kernel (module docstring), or None. Never compiles here (that is build()'s job): a prebuilt module on
    the path, else the one build() left in torch's extension cache."""
    if not _EXT:
        mod = None
        try:
            import pawtrack_flow_cuda as mod  # prebuilt
        except ImportError:
            try:
                import glob
                import importlib.util
                import os
                from torch.utils.cpp_extension import _get_build_directory
                for f in glob.glob(os.path.join(_get_build_directory("pawtrack_flow_cuda", False), "pawtrack_flow_cuda*.pyd"))[:1] +                         glob.glob(os.path.join(_get_build_directory("pawtrack_flow_cuda", False), "pawtrack_flow_cuda*.so"))[:1]:
                    spec = importlib.util.spec_from_file_location("pawtrack_flow_cuda", f)
                    mod = importlib.util.module_from_spec(spec)
                    spec.loader.exec_module(mod)
            except Exception:  # none built, or built for another torch: torch ops
                mod = None
        _EXT.append(mod)
    return _EXT[0]


def build(directory=None):
    """Compile the fused kernel (nvcc + MSVC) -> the module; directory: where the .pyd goes (default: torch's extension cache)."""
    import os
    from torch.utils.cpp_extension import load_inline
    flags = ["-O3"] + (["-Xcompiler", "/Zc:preprocessor"] if os.name == "nt" else [])  # CCCL needs MSVC's conforming preprocessor
    return load_inline("pawtrack_flow_cuda", "torch::Tensor matrices(torch::Tensor R0, torch::Tensor R1, torch::Tensor flow, "
                       "torch::Tensor sm);", cuda_sources=_KERNEL, functions=["matrices"], extra_cuda_cflags=flags,
                       build_directory=directory, verbose=False)


def _gauss_kernel(ksize, sigma):
    """cv2.getGaussianKernel (its fixed small kernels when sigma <= 0)."""
    if sigma <= 0 and ksize in (1, 3, 5, 7):
        return {1: [1.0], 3: [0.25, 0.5, 0.25], 5: [0.0625, 0.25, 0.375, 0.25, 0.0625],
                7: [0.03125, 0.109375, 0.21875, 0.28125, 0.21875, 0.109375, 0.03125]}[ksize]
    sigma = sigma if sigma > 0 else ((ksize - 1) * 0.5 - 1) * 0.3 + 0.8
    x = np.arange(ksize) - (ksize - 1) / 2
    k = np.exp(-x * x / (2 * sigma * sigma))
    return list(k / k.sum())


def _poly_consts(n, sigma):
    """FarnebackPrepareGaussian: the g, x g, x^2 g taps (float32) and ig11, ig03, ig33, ig55."""
    if sigma < np.finfo(np.float32).eps:
        sigma = n * 0.3
    x = np.arange(-n, n + 1)
    g = np.exp(-x * x / (2 * sigma * sigma))
    g = (g / g.sum()).astype(np.float32)
    xg, xxg = (x * g).astype(np.float32), (x * x * g).astype(np.float32)
    gd, xd = g.astype(np.float64), x.astype(np.float64)
    G = np.zeros((6, 6))
    w = np.outer(gd, gd)  # [y, x]
    G[0, 0] = w.sum()
    G[1, 1] = (w * xd[None] ** 2).sum()
    G[3, 3] = (w * xd[None] ** 4).sum()
    G[5, 5] = (w * xd[None] ** 2 * xd[:, None] ** 2).sum()
    G[2, 2] = G[0, 3] = G[0, 4] = G[3, 0] = G[4, 0] = G[1, 1]
    G[4, 4] = G[3, 3]
    G[3, 4] = G[4, 3] = G[5, 5]
    iG = np.linalg.inv(G)
    return g, xg, xxg, iG[1, 1], iG[0, 3], iG[3, 3], iG[5, 5]


def _border_scale(h, w, dev):
    """FarnebackUpdateMatrices' fade of the outer 5 px."""
    b = [0.14, 0.14, 0.4472, 0.4472, 0.4472]
    def ramp(n):
        r = np.ones(n, np.float32)
        for i in range(min(5, n)):
            r[i] *= b[i]
            r[n - 1 - i] *= b[i]
        return r
    return torch.from_numpy(np.outer(ramp(h), ramp(w))).to(dev)


def _area(n_out, n_in):
    """The cv2.INTER_AREA weights of a downscale n_in -> n_out (n_out, n_in)."""
    s = n_in / n_out
    A = np.zeros((n_out, n_in))
    for i in range(n_out):
        a, b = i * s, min(n_in, (i + 1) * s)
        for j in range(int(math.floor(a)), int(math.ceil(b))):
            A[i, j] = max(0.0, min(b, j + 1) - max(a, j)) / (b - a)
    return A


class Farneback:
    """Batched Farneback with one parameter set. __call__(frames (N + 1, H, W) uint8 on the device) -> flow (N, H, W, 2) of
    each frame from the one before; field(frames, cell) -> the flow averaged to cell px blocks (N, H // cell, W // cell, 2)."""

    def __init__(self, pyr_scale, levels, winsize, iterations, poly_n, poly_sigma, flags=0, device="cuda", fused=True):
        assert flags == 0, "box window, no initial flow"
        self.fused = fused
        self.pyr, self.levels, self.win, self.iters, self.dev = pyr_scale, levels, winsize, iterations, torch.device(device)
        g, xg, xxg, self.ig11, self.ig03, self.ig33, self.ig55 = _poly_consts(poly_n, poly_sigma)
        self.n = poly_n
        t = lambda a: torch.from_numpy(np.ascontiguousarray(a)).to(self.dev)
        self.kv = t(np.stack([g, xg, xxg])[:, None, :, None])  # vertical: 3 out, 1 in, taps along y
        kh = np.zeros((6, 3, 1, 2 * poly_n + 1), np.float32)  # horizontal: b1, b4, b2 of row0; b3, b6 of row1; b5 of row2
        kh[0, 0, 0], kh[1, 0, 0], kh[2, 0, 0], kh[3, 1, 0], kh[4, 1, 0], kh[5, 2, 0] = g, xxg, xg, g, xg, g
        self.kh = t(kh)
        self.cache = {}

    def _level_sizes(self, H, W):
        k, scale = 0, 1.0
        while k < self.levels:
            scale *= self.pyr
            if W * scale < MIN_SIZE or H * scale < MIN_SIZE:
                break
            k += 1
        return [(k_, self.pyr ** k_) for k_ in range(k, -1, -1)]

    def _poly(self, I):
        """FarnebackPolyExp of (B, h, w) float32 -> R (B, 5, h, w)."""
        n = self.n
        r = F.conv2d(F.pad(I[:, None], (0, 0, n, n), mode="replicate"), self.kv)  # (B, 3, h, w), float32 as OpenCV's rows
        b = F.conv2d(F.pad(r, (n, n, 0, 0), mode="replicate"), self.kh)  # b1, b4, b2, b3, b6, b5 (OpenCV: in double)
        b1, b4, b2, b3, b6, b5 = b.unbind(1)
        return torch.stack([b3 * self.ig11, b2 * self.ig11, b1 * self.ig03 + b5 * self.ig33, b1 * self.ig03 + b4 * self.ig33,
                            b6 * self.ig55], 1)

    def _matrices(self, R0, R1, flow, scale_map):
        """FarnebackUpdateMatrices: R0, R1 (B, 5, h, w), flow (B, 2, h, w) -> M (B, 5, h, w)."""
        if self.fused and (ext := _ext()) is not None:
            return ext.matrices(R0.contiguous(), R1.contiguous(), flow.contiguous(), scale_map.contiguous())
        B, _, h, w = R0.shape
        dx, dy = flow[:, 0], flow[:, 1]
        xs = torch.arange(w, device=self.dev, dtype=torch.float32)[None, None]
        ys = torch.arange(h, device=self.dev, dtype=torch.float32)[None, :, None]
        fx, fy = xs + dx, ys + dy
        x1, y1 = torch.floor(fx), torch.floor(fy)
        fx, fy = fx - x1, fy - y1
        x1, y1 = x1.long(), y1.long()
        inside = (x1 >= 0) & (x1 < w - 1) & (y1 >= 0) & (y1 < h - 1)
        xc, yc = x1.clamp(0, w - 2), y1.clamp(0, h - 2)
        base = (yc * w + xc).view(B, 1, -1).expand(B, 5, -1)
        flat = R1.reshape(B, 5, -1)
        at = lambda off: torch.gather(flat, 2, base + off).view(B, 5, h, w)
        a00, a01, a10, a11 = ((1 - fx) * (1 - fy))[:, None], (fx * (1 - fy))[:, None], ((1 - fx) * fy)[:, None], (fx * fy)[:, None]
        r = a00 * at(0) + a01 * at(1) + a10 * at(w) + a11 * at(w + 1)
        R00, R01, R02, R03, R04 = R0.unbind(1)
        ins = inside
        r2 = torch.where(ins, r[:, 0], 0.0)
        r3 = torch.where(ins, r[:, 1], 0.0)
        r4 = torch.where(ins, (R02 + r[:, 2]) * 0.5, R02)
        r5 = torch.where(ins, (R03 + r[:, 3]) * 0.5, R03)
        r6 = torch.where(ins, (R04 + r[:, 4]) * 0.25, R04 * 0.5)
        r2 = (R00 - r2) * 0.5
        r3 = (R01 - r3) * 0.5
        r2 = r2 + r4 * dy + r6 * dx
        r3 = r3 + r6 * dy + r5 * dx
        r2, r3, r4, r5, r6 = (v * scale_map for v in (r2, r3, r4, r5, r6))
        return torch.stack([r4 * r4 + r6 * r6, (r4 + r5) * r6, r5 * r5 + r6 * r6, r4 * r2 + r6 * r3, r6 * r2 + r5 * r3], 1)

    def _solve(self, M):
        """FarnebackUpdateFlow_Blur's window average (box, edges replicated) and solve -> flow (B, 2, h, w). float32 throughout
        (OpenCV sums in double): the flow differs by < 1e-4 px."""
        m = self.win // 2
        S = F.pad(M, (m, m, m, m), mode="replicate")
        S = F.avg_pool2d(F.avg_pool2d(S, (1, self.win), stride=1), (self.win, 1), stride=1)  # separable: 2 x win taps
        g11, g12, g22, h1, h2 = S.unbind(1)
        idet = 1.0 / (g11 * g22 - g12 * g12 + 1e-3)
        return torch.stack([(g11 * h2 - g12 * h1) * idet, (g22 * h1 - g12 * h2) * idet], 1)

    def __call__(self, frames):
        N1, H, W = frames.shape
        img = frames.float()
        flow = None
        for k, scale in self._level_sizes(H, W):
            sigma = (1.0 / scale - 1) * 0.5
            ks = max(int(np.rint(sigma * 5)) | 1, 3)
            kern = torch.tensor(_gauss_kernel(ks, sigma), dtype=torch.float32, device=self.dev)
            p = ks // 2
            I = F.conv2d(F.pad(img[:, None], (0, 0, p, p), mode="reflect"), kern.view(1, 1, -1, 1))
            I = F.conv2d(F.pad(I, (p, p, 0, 0), mode="reflect"), kern.view(1, 1, 1, -1))[:, 0]
            h, w = int(np.rint(H * scale)), int(np.rint(W * scale))
            if (h, w) != (H, W):
                I = F.interpolate(I[:, None], size=(h, w), mode="bilinear", align_corners=False)[:, 0]
            if flow is None:
                flow = torch.zeros(N1 - 1, 2, h, w, device=self.dev)
            else:
                flow = F.interpolate(flow, size=(h, w), mode="bilinear", align_corners=False) * (1.0 / self.pyr)
            R = self._poly(I)
            R0, R1 = R[:-1], R[1:]
            sm = self.cache.setdefault(("border", h, w), _border_scale(h, w, self.dev))
            M = self._matrices(R0, R1, flow, sm)
            for i in range(self.iters):
                flow = self._solve(M)
                if i < self.iters - 1:
                    M = self._matrices(R0, R1, flow, sm)
        return flow.permute(0, 2, 3, 1)

    def field(self, frames, cell):
        flow = self(frames)
        _, H, W, _ = flow.shape
        gh, gw = max(1, H // cell), max(1, W // cell)
        key = ("area", H, W, gh, gw)
        if key not in self.cache:
            self.cache[key] = tuple(torch.from_numpy(a).to(self.dev) for a in (_area(gh, H), _area(gw, W)))
        Ay, Ax = self.cache[key]
        # paw-a0cz: a matmul, which the sidecar runs as TF32 (gpu.probe): in float64 the field stays OpenCV's (TF32 moved it up
        # to 0.017 px and was no faster)
        return torch.einsum("ih,nhwc,jw->nijc", Ay, flow.double(), Ax).float()
