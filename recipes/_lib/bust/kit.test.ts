import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Field, type Vec3 } from '@developerz.ai/ts23d';
import { chain, cone2, roundConeField, scrape } from './kit.ts';

const rng = createRng(17);
const point = (s: number): Vec3 => [rng.range(-s, s), rng.range(-s, s), rng.range(-s, s)];

/** The round cone as published (Quílez), every term taken per point. */
const cone =
  (a: Vec3, b: Vec3, ra: number, rb: number): Field =>
  (p) => {
    const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = bx * bx + by * by + bz * bz;
    const rr = ra - rb;
    const a2 = l2 - rr * rr;
    const il2 = 1 / l2;
    const [px, py, pz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const y = px * bx + py * by + pz * bz;
    const z = y - l2;
    const [qx, qy, qz] = [px * l2 - bx * y, py * l2 - by * y, pz * l2 - bz * y];
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra;
  };

describe('roundConeField', () => {
  it('is the published formula to the bit: either end the fatter, equal radii, on the axis', () => {
    for (let i = 0; i < 40; i++) {
      const [a, b] = [point(0.1), point(0.1)];
      const [ra, rb] = [rng.range(0.001, 0.02), i % 4 === 0 ? 0.01 : rng.range(0.001, 0.02)];
      const rA = i % 4 === 0 ? 0.01 : ra;
      const f = roundConeField(a, b, rA, rb);
      const g = cone(a, b, rA, rb);
      for (let j = 0; j < 100; j++) {
        const p = point(0.2);
        expect(f(p)).toBe(g(p));
      }
      for (const p of [a, b]) expect(f(p)).toBe(g(p));
    }
  });
});

describe('chain', () => {
  interface Seg {
    readonly f: Field;
    readonly c: Vec3;
    readonly R: number;
  }
  const far = (p: Vec3, c: Vec3): number => dmath.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);

  /** The stroke as first written: segments in sixes, a six or a segment skipped when the root of
   *  its sphere's distance says it cannot win. The skip rounds, so it is part of the bits. */
  const segments = (pts: readonly Vec3[], radii: readonly number[]): Seg[] =>
    pts.slice(1).map((b, i) => {
      const a = pts[i] ?? b;
      const [ra, rb] = [radii[i] ?? 0, radii[i + 1] ?? 0];
      const rr = Math.max(ra, rb);
      const ball = far(a, b) < Math.abs(ra - rb) + 1e-6;
      const big = ra >= rb ? a : b;
      return {
        f: ball ? (p) => far(p, big) - rr : cone(a, b, ra, rb),
        c: [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
        R: far(b, a) / 2 + rr,
      };
    });
  const sixes = (segs: readonly Seg[]): Field => {
    const chunks = Array.from({ length: Math.ceil(segs.length / 6) }, (_, i) => {
      const s = segs.slice(i * 6, i * 6 + 6);
      const mean = (k: 0 | 1 | 2): number => s.reduce((sum, x) => sum + x.c[k], 0) * (1 / s.length);
      const c: Vec3 = [mean(0), mean(1), mean(2)];
      return { c, R: Math.max(...s.map((x) => far(x.c, c) + x.R)), s };
    });
    return (p) => {
      let best = Number.POSITIVE_INFINITY;
      for (const { c, R, s } of chunks) {
        if (far(p, c) - R >= best) continue;
        for (const x of s) if (far(p, x.c) - x.R < best) best = Math.min(best, x.f(p));
      }
      return best;
    };
  };

  it('is the stroke as first written to the bit, and the least over its segments', () => {
    for (let i = 0; i < 25; i++) {
      const pts = Array.from({ length: rng.int(2, 24) }, () => point(0.1));
      if (pts.length > 4) pts[3] = pts[2] ?? [0, 0, 0]; // no length: a ball
      const radii = pts.map(() => rng.range(0.001, 0.03));
      const edit = chain(pts, radii);
      if (!('field' in edit)) throw new Error('a stroke is one field edit');
      const segs = segments(pts, radii);
      const want = sixes(segs);
      for (const p of [
        ...pts,
        ...Array.from({ length: 300 }, (_, j) => point(j % 2 ? 0.12 : 0.4)),
      ]) {
        const got = edit.field(p);
        expect(got).toBe(want(p));
        expect(Math.abs(got - Math.min(...segs.map((x) => x.f(p))))).toBeLessThan(1e-12);
      }
    }
  });
});

describe('declared bounds', () => {
  it('no stroke is steeper than the bound it declares: too low a one cuts pieces off a shape', () => {
    for (let i = 0; i < 60; i++) {
      const pts = Array.from({ length: 5 }, () => point(0.1));
      const radii = pts.map(() => rng.range(0.001, 0.03));
      const [a, b] = [point(0.1), point(0.1)];
      for (const edit of [
        chain(pts, radii),
        cone2(a, b, 0.01, rng.range(0.001, 0.05)),
        scrape(a, b, 1, 0.01),
        scrape([a[0], 0, a[2]], [b[0], 0, b[2]], 1, 0.01),
      ]) {
        if (!('field' in edit)) continue; // a ball: a primitive, no bound to declare
        expect(edit.lipschitz).toBe(1);
        for (let j = 0; j < 100; j++) {
          const p = point(0.3);
          const s = j % 2 ? 1e-4 : 0.1;
          const q: Vec3 = [
            p[0] + rng.range(-s, s),
            p[1] + rng.range(-s, s),
            p[2] + rng.range(-s, s),
          ];
          const apart = dmath.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
          expect(Math.abs(edit.field(p) - edit.field(q))).toBeLessThan(apart + 1e-12);
        }
      }
    }
  });
});
