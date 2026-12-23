import { describe, expect, test } from 'bun:test';
import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { pointTriangleDistance } from './point-triangle.ts';

const a: Vec3 = [0, 0, 0];
const b: Vec3 = [2, 0, 0];
const c: Vec3 = [0, 2, 0];

/** Brute force: densest barycentric sampling of the triangle. */
const brute = (p: Vec3): number => {
  let best = Infinity;
  const N = 200;
  for (let i = 0; i <= N; i++)
    for (let j = 0; i + j <= N; j++) {
      const u = i / N;
      const v = j / N;
      const q = [
        a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v,
        a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v,
        0,
      ];
      best = Math.min(
        best,
        dmath.hypot(p[0] - (q[0] ?? 0), p[1] - (q[1] ?? 0), p[2] - (q[2] ?? 0)),
      );
    }
  return best;
};

describe('pointTriangleDistance', () => {
  test('a point beyond the hypotenuse is not measured to the plane (would read 0)', () => {
    expect(pointTriangleDistance([2, 2, 0], a, b, c)).toBeCloseTo(Math.SQRT2, 9);
  });
  test('measures a slope to its edge, not to a corner', () => {
    // Straight down the Y axis on the middle of the edge (2,0,0)–(0,0,2).
    expect(pointTriangleDistance([1, 1, 1], [0, 0, 0], [2, 0, 0], [0, 0, 2])).toBe(1);
  });
  test('a triangle with no area is the segment, or the point, its corners make', () => {
    const [o, far, mid]: [Vec3, Vec3, Vec3] = [
      [0, 0, 0],
      [2, 2, 0],
      [1, 1, 0],
    ];
    // Two corners the same, whichever two; three on a line, whichever is in the middle.
    for (const t of [
      [o, o, far],
      [o, far, o],
      [far, o, o],
      [o, mid, far],
      [mid, o, far],
      [o, far, mid],
    ] as const) {
      expect(pointTriangleDistance([0, 1, 0], ...t)).toBeCloseTo(Math.SQRT1_2, 12);
      expect(pointTriangleDistance([3, 2, 0], ...t)).toBeCloseTo(1, 12);
    }
    expect(pointTriangleDistance([0, 0, 2], o, o, o)).toBe(2);
  });
  test('three 32-bit corners all but on a line: the point is on it, not 121 m away', () => {
    const [p, q, r]: [Vec3, Vec3, Vec3] = [
      [22.240039825439453, -69.72445678710938, 61.908111572265625],
      [-24.69706153869629, 29.61233139038086, -41.086299896240234],
      [-40.3427619934082, 62.72459411621094, -75.41777038574219],
    ];
    const on: Vec3 = [4.050220936427531, -42.4376421959896, 39.80529174109934];
    const l = dmath.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]);
    // The distance to the longest side, by the area of the triangle it makes with the point.
    const u = [on[0] - p[0], on[1] - p[1], on[2] - p[2]] as const;
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]] as const;
    const across = dmath.hypot(
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    );
    expect(pointTriangleDistance(on, p, q, r)).toBeCloseTo(across / l, 4);
  });
  test('a thin triangle has a face, however long it is: a point on it is 0 away', () => {
    const thin = (l: number, h: number): readonly [Vec3, Vec3, Vec3] => [
      [0, 0, 0],
      [l, 0, 0],
      [l, h, 0],
    ];
    for (const [l, h] of [
      [1024, 1 / 1024],
      [100000, 0.0625],
      [131072, 0.0625],
      [16384, 1 / 1024],
    ] as const) {
      const [p, q, r] = thin(l, h);
      const [x, y] = [(l * 3) / 4, (h * 3) / 8];
      const turns: readonly (readonly [Vec3, Vec3, Vec3])[] = [
        [p, q, r],
        [q, r, p],
        [r, p, q],
        [p, r, q],
      ];
      for (const t of turns) {
        expect(pointTriangleDistance([x, y, 0], ...t)).toBeLessThan(h * 1e-3);
        // Over the face, and beside it: 1 cm past the long side it stands on.
        expect(pointTriangleDistance([x, y, 0.5], ...t)).toBeCloseTo(0.5, 6);
        expect(pointTriangleDistance([x, -0.01, 0], ...t)).toBeCloseTo(0.01, 6);
      }
    }
  });
  test('every Voronoi region matches brute force', () => {
    const probes: Vec3[] = [
      [-1, -1, 0.5],
      [3, -0.5, 0.2],
      [-0.5, 3, -0.3],
      [1, -1, 1],
      [-1, 1, 0],
      [1.5, 1.5, 0.4],
      [0.5, 0.5, 0.7],
      [0.3, 0.2, -2],
    ];
    for (const p of probes)
      expect(Math.abs(pointTriangleDistance(p, a, b, c) - brute(p))).toBeLessThan(0.02);
  });
});
