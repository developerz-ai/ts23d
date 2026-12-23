import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '../core/index.ts';
import type { WeightBone } from '../passes/index.ts';
import { applySimilarity, type Similarity, yawSimilarity } from '../primitives/index.ts';
import { nearestPoints, pairing, solveUpright } from './model-fit-pairs.ts';
import { capsuleProjector } from './model-flesh.ts';

const rng = createRng(5);
const cloud = (n: number, size = 1): Vec3[] =>
  Array.from({ length: n }, () => [
    rng.range(-size, size),
    rng.range(-size, size),
    rng.range(0, size),
  ]);

/** What `nearestPoints` must equal: the whole scan, the first of equals. */
function scan(points: readonly Vec3[], f: Vec3): { at: number; d: number } {
  let [best, at] = [Infinity, 0];
  points.forEach((p, i) => {
    const d = dmath.pow(p[0] - f[0], 2) + dmath.pow(p[1] - f[1], 2) + dmath.pow(p[2] - f[2], 2);
    if (d < best) [best, at] = [d, i];
  });
  return { at, d: best };
}

describe('nearestPoints', () => {
  it('a tie goes to the first point, whatever the hint says', () => {
    const points: Vec3[] = [
      [2, 0, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
    ];
    for (const guess of [0, 1, 2, 3]) {
      const hint = Int32Array.of(guess);
      expect([...nearestPoints(Float64Array.from(points.flat()), [[0, 0, 0]], hint)]).toEqual([1]);
      expect([...hint]).toEqual([1]);
    }
  });

  it('a tie of distances too small to square is one as well', () => {
    const points = Float64Array.of(-1e-170, 0, 0, 0, 0, 0);
    const hint = Int32Array.of(1);
    expect([...nearestPoints(points, [[0, 0, 0]], hint)]).toEqual([0]);
    expect([...hint]).toEqual([0]);
  });

  it('a hint past the points is no guess at all', () => {
    const hint = Int32Array.of(1);
    expect([...nearestPoints(Float64Array.of(1, 0, 0), [[0, 0, 0]], hint)]).toEqual([1]);
    expect([...hint]).toEqual([0]);
  });

  it('is the full scan to the bit, from any hint', () => {
    const points = cloud(300);
    points.push(...points.slice(0, 40)); // duplicates: ties
    const flesh = cloud(200, 1.4);
    const hint = Int32Array.from(flesh, () => rng.int(0, points.length - 1));
    const far = nearestPoints(Float64Array.from(points.flat()), flesh, hint);
    flesh.forEach((f, i) => {
      const want = scan(points, f);
      expect([hint[i], far[i]]).toEqual([want.at, want.d]);
    });
  });
});

describe('capsuleProjector', () => {
  /** The projection as written before the early out: every capsule, its root taken. */
  const plain = (caps: readonly WeightBone[], p: Vec3): { q: Vec3; e: number } => {
    let [best, q] = [Infinity, p];
    for (const c of caps) {
      const u: Vec3 = [c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]];
      const w: Vec3 = [p[0] - c.a[0], p[1] - c.a[1], p[2] - c.a[2]];
      const l2 = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
      const t =
        l2 > 0 ? Math.min(1, Math.max(0, (w[0] * u[0] + w[1] * u[1] + w[2] * u[2]) / l2)) : 0;
      const r = (c.r1 ?? 0) + ((c.r2 ?? c.r1 ?? 0) - (c.r1 ?? 0)) * t;
      const o: Vec3 = [c.a[0] + u[0] * t, c.a[1] + u[1] * t, c.a[2] + u[2] * t];
      const d = dmath.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      const e = Math.abs(d - r);
      if (e >= best) continue;
      best = e;
      const k = d > 1e-9 ? r / d : 0;
      q = [o[0] + (p[0] - o[0]) * k, o[1] + (p[1] - o[1]) * k, o[2] + (p[2] - o[2]) * k];
    }
    return { q, e: best };
  };

  it('is the plain projection to the bit: inside, outside, on an axis, a ball, no radius', () => {
    const caps: WeightBone[] = cloud(24).map((a, i) => ({
      a,
      b: i % 6 === 0 ? a : (cloud(1)[0] ?? a),
      ...(i % 5 === 0 ? {} : { r1: rng.range(0.01, 0.4) }),
      ...(i % 3 === 0 ? {} : { r2: rng.range(0.01, 0.4) }),
    }));
    const project = capsuleProjector(caps);
    for (const p of [...cloud(2000, 2), ...caps.map((c) => c.a)])
      expect(project(p)).toEqual(plain(caps, p));
    expect(capsuleProjector([])([1, 2, 3])).toEqual({ q: [1, 2, 3], e: Infinity });
  });
});

describe('pairing + solveUpright', () => {
  it('keeps the closest share of each side, and a round on exact pairs returns the similarity', () => {
    const points = cloud(60);
    const want: Similarity = { ...yawSimilarity(20), s: 1.3, t: [0.2, -0.1, 0.05] };
    const flesh = points.map((p) => applySimilarity(want, p));
    // A projector that knows the answer: each point's own image.
    const round = pairing(points, flesh, (p) => ({ q: p, e: 0 }), 0.5);
    const got = round(want);
    expect(got.pairs.length).toBe(60);
    expect(got.residual).toBeCloseTo(0, 12);
    const m = solveUpright(got.pairs);
    expect(m.s).toBeCloseTo(1.3, 9);
    for (let i = 0; i < 3; i++) expect(m.t[i]).toBeCloseTo(want.t[i] ?? 0, 9);
    // The same round twice is the same round: the hint it keeps changes nothing.
    expect(round(want)).toEqual(got);
  });
});
