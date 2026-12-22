import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec2 } from '../core/index.ts';
import { earClip, triangulate } from './triangulate.ts';

const area = (p: readonly Vec2[]): number =>
  p.reduce((s, a, i) => {
    const b = p[(i + 1) % p.length] ?? a;
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2;
const filled = (p: readonly Vec2[], t: readonly [number, number, number][]): number =>
  t.reduce((s, [a, b, c]) => s + area([p[a] ?? [0, 0], p[b] ?? [0, 0], p[c] ?? [0, 0]]), 0);

describe('triangulate', () => {
  it('fills polygons with repeated points completely (the old clipper silently half-filled)', () => {
    const cases: Vec2[][] = [
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
        [0, 0],
      ],
      [
        [0, 0],
        [2, 0],
        [2, 2],
        [1, 2],
        [1, 1],
        [1, 2],
        [0, 2],
      ],
      [
        [0, 0],
        [3, 0],
        [3, 1],
        [1, 1],
        [1, 2],
        [3, 2],
        [3, 3],
        [0, 3],
        [0, 0],
      ],
      [
        [0, 0],
        [3, 0],
        [3, 3],
        [2, 3],
        [2, 1],
        [2, 1],
        [1, 1],
        [1, 3],
        [0, 3],
      ],
    ];
    for (const p of cases) expect(filled(p, triangulate(p))).toBeCloseTo(area(p), 12);
  });

  it('either winding in, counter-clockwise triangles out, n − 2 of them', () => {
    const l: Vec2[] = [
      [0, 0],
      [2, 0],
      [2, 1],
      [1, 1],
      [1, 2],
      [0, 2],
    ];
    for (const p of [l, [...l].reverse()]) {
      const t = triangulate(p);
      expect(t).toHaveLength(p.length - 2);
      for (const [a, b, c] of t)
        expect(area([p[a] ?? [0, 0], p[b] ?? [0, 0], p[c] ?? [0, 0]])).toBeGreaterThan(0);
      expect(filled(p, t)).toBeCloseTo(Math.abs(area(p)), 12);
    }
  });

  it('leaves no triangle without area where points lie on a line but for rounding', () => {
    // A notch whose tip lies on the diagonal, and stars with points put on their edges: the plain
    // clipper cut along such a line and left the points on it a sliver of 1e-17 m².
    const r = createRng(5);
    const shapes: Vec2[][] = [0.1, 0.125, 1].map((k) =>
      [
        [1, 1],
        [9, 1],
        [9, 9],
        [5, 5],
        [1, 9],
      ].map(([x = 0, y = 0]): Vec2 => [x * k - 0.5 * k, 0.3 - y * k]),
    );
    for (let s = 0; s < 300; s++) {
      const n = r.int(3, 9);
      const turn = r.range(0, 6);
      const star = Array.from({ length: n }, (_, i): Vec2 => {
        const a = turn + (i / n) * Math.PI * 2;
        const d = r.range(0.2, 1);
        return [dmath.cos(a) * d, dmath.sin(a) * d];
      });
      shapes.push(
        star.flatMap((a, i): Vec2[] => {
          const b = star[(i + 1) % n] ?? a;
          const t = r.range(0.2, 0.8);
          return [a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
        }),
      );
    }
    for (const p of shapes) {
      const t = triangulate(p);
      for (const [a, b, c] of t)
        expect(area([p[a] ?? [0, 0], p[b] ?? [0, 0], p[c] ?? [0, 0]])).toBeGreaterThan(1e-12);
      expect(filled(p, t)).toBeCloseTo(Math.abs(area(p)), 9);
    }
  });

  it('fills random star polygons exactly', () => {
    const r = createRng(11);
    for (let s = 0; s < 100; s++) {
      const n = 5 + r.int(0, 80);
      const p = Array.from({ length: n }, (_, i): Vec2 => {
        const a = (i / n) * Math.PI * 2;
        const rad = 0.2 + r.next();
        return [1e3 + dmath.cos(a) * rad, 1e3 + dmath.sin(a) * rad];
      });
      const t = triangulate(p);
      expect(t).toHaveLength(n - 2);
      expect(filled(p, t)).toBeCloseTo(area(p), 6);
    }
  });

  it('a self-intersecting bow-tie still gets triangles, not an empty fill', () => {
    expect(
      earClip([
        [0, 0],
        [2, 2],
        [2, 0],
        [0, 2],
      ]).length,
    ).toBeGreaterThan(0);
  });
});
