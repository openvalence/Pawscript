// Parts-first tracking (paw-ym1, PROTOCOL v4.14): the owner's finding (2026-11-09) that a sparse grid plus well-seeded

/** group_points 0 (sidecar v4.46 group_counts, paw-9qim): k groups share n box points: the groups' total = 10 % of n
 *  each, at most 3/4 of n, at least 16 each while that fits; each gets `base` (16, or an even share of a smaller
 *  total), the rest by sqrt(area). -> {base, avg, total} (k = 0: null). */
export function groupShare(n, k) {
  if (!(k > 0)) return null;
  const total = Math.min(Math.floor(0.75 * n), Math.max(16 * k, k * Math.round(0.1 * n)));
  return { base: Math.max(1, Math.min(16, Math.floor(total / k))), avg: Math.round(total / k), total };
}
