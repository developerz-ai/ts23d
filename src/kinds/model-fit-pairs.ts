// The inner step of model-fit.ts: which points of a model pair with which points of the plan's
// flesh under a similarity, and the upright similarity that best maps one onto the other. Every
// registration runs it some two hundred times over every flesh sample, so the search looks only at
// the points near enough along X to win; ties still go to the first point, as a plain scan's do.

import { dmath, type Vec3 } from '../core/index.ts';
import { applySimilarity, type Similarity, yawSimilarity } from '../primitives/index.ts';

export type Pair = readonly [Vec3, Vec3];

/** Least-squares upright similarity (yaw about Z, uniform scale, translation) of source → target. */
export function solveUpright(pairs: readonly Pair[], scale?: number): Similarity {
  const mean = (k: 0 | 1, a: 0 | 1 | 2): number =>
    pairs.reduce((s, p) => s + p[k][a], 0) / pairs.length;
  const ca: Vec3 = [mean(0, 0), mean(0, 1), mean(0, 2)];
  const cq: Vec3 = [mean(1, 0), mean(1, 1), mean(1, 2)];
  let [dot, crs, zz, aa] = [0, 0, 0, 0];
  for (const [a, q] of pairs) {
    const [ax, ay, az] = [a[0] - ca[0], a[1] - ca[1], a[2] - ca[2]];
    const [qx, qy, qz] = [q[0] - cq[0], q[1] - cq[1], q[2] - cq[2]];
    dot += ax * qx + ay * qy;
    crs += ax * qy - ay * qx;
    zz += az * qz;
    aa += ax * ax + ay * ay + az * az;
  }
  const yaw = dmath.atan2(crs, dot);
  const s = scale ?? (aa > 0 ? (dmath.hypot(dot, crs) + zz) / aa : 1);
  const m: Similarity = { ...yawSimilarity((yaw * 180) / Math.PI), s };
  const r = applySimilarity(m, ca);
  return { ...m, t: [cq[0] - r[0], cq[1] - r[1], cq[2] - r[2]] };
}

/**
 * Index of the point of `moved` (xyz triples) nearest each of `flesh`, the first on a tie, and
 * its squared distance. `hint` holds a guess per flesh point (the last answer: a small move
 * rarely changes it) and is left holding this answer; it bounds the search, never the result.
 */
export function nearestPoints(
  moved: Float64Array,
  flesh: readonly Vec3[],
  hint: Int32Array,
): Float64Array {
  const out = new Float64Array(flesh.length);
  const n = moved.length;
  // The points by X, and their X in that order.
  const order = Int32Array.from({ length: n / 3 }, (_, i) => i * 3);
  order.sort((a, b) => (moved[a] as number) - (moved[b] as number));
  const xs = Float64Array.from(order, (i) => moved[i] as number);
  for (let f = 0; f < flesh.length; f++) {
    const [x, y, z] = flesh[f] ?? [0, 0, 0];
    const h = (hint[f] ?? 0) * 3;
    const [hx, hy, hz] = [(moved[h] ?? 0) - x, (moved[h + 1] ?? 0) - y, (moved[h + 2] ?? 0) - z];
    let best = h >= 0 && h < n ? hx * hx + hy * hy + hz * hz : Number.POSITIVE_INFINITY;
    let at = -1;
    // From the first point whose X could still win (with room for the rounding, and for a distance
    // whose square is nought) up, until one lies too far past: `best` only shrinks.
    let lo = 0;
    let hi = xs.length;
    const from = x - Math.sqrt(best) * (1 + 1e-9) - Math.abs(x) * 1e-12 - 1e-150;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((xs[mid] as number) < from) lo = mid + 1;
      else hi = mid;
    }
    for (let o = lo; o < order.length; o++) {
      const dx = (xs[o] as number) - x;
      const near = dx * dx;
      if (near > best) {
        if (dx > 0) break;
        continue;
      }
      const i = order[o] as number;
      const dy = (moved[i + 1] as number) - y;
      const dz = (moved[i + 2] as number) - z;
      const d = near + dy * dy + dz * dz;
      if (d < best || (d === best && (at < 0 || i < at))) {
        best = d;
        at = i;
      }
    }
    hint[f] = at / 3;
    out[f] = best;
  }
  return out;
}

export interface Round {
  readonly pairs: Pair[];
  /** Mean distance of the pairs kept. */
  readonly residual: number;
}

/**
 * Trimmed two-sided rounds of `points` against the flesh: each point pairs with its projection,
 * each flesh sample with its nearest point, and the closest `keep` of either side stay.
 */
export function pairing(
  points: readonly Vec3[],
  flesh: readonly Vec3[],
  project: (p: Vec3) => { q: Vec3; e: number },
  keep: number,
): (m: Similarity) => Round {
  const moved = new Float64Array(points.length * 3);
  const hint = new Int32Array(flesh.length);
  return (m) => {
    const fwd = points.map((p, i) => {
      const to = applySimilarity(m, p);
      moved.set(to, i * 3);
      const hit = project(to);
      return { pair: [p, hit.q] as Pair, e: hit.e };
    });
    const far = nearestPoints(moved, flesh, hint);
    const back = flesh.map((f, i) => ({
      pair: [points[hint[i] ?? 0] ?? f, f] as Pair,
      e: Math.sqrt(far[i] ?? 0),
    }));
    const kept = [fwd, back].flatMap((side) =>
      side.sort((a, b) => a.e - b.e).slice(0, Math.max(3, Math.floor(side.length * keep))),
    );
    return {
      pairs: kept.map((k) => k.pair),
      residual: kept.reduce((s, k) => s + k.e, 0) / kept.length,
    };
  };
}
