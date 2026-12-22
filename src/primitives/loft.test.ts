import { describe, expect, it } from 'bun:test';
import { boundsOf, dmath, type Mesh, Ts23dError, triangleCount, type Vec3 } from '../core/index.ts';
import { zeroArea } from './closed.ts';
import { loft, ringXY } from './loft.ts';

const C: Vec3 = [0.6, 0.5, 0.2];

const fails = (f: () => unknown): Ts23dError => {
  try {
    f();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  throw new Error('expected a Ts23dError');
};

/** Sum of normal · (vertex − axis point at that height): > 0 everywhere means outward. */
const outward = (m: Mesh): boolean => {
  for (let i = 0; i < m.positions.length / 3; i++) {
    const x = m.positions[i * 3] ?? 0;
    const y = m.positions[i * 3 + 1] ?? 0;
    const d = x * (m.normals[i * 3] ?? 0) + y * (m.normals[i * 3 + 1] ?? 0);
    if (dmath.hypot(x, y) > 1e-6 && d <= 0) return false;
  }
  return true;
};

describe('loft', () => {
  it('throws T3D_RECIPE_INVALID with a fix on degenerate rings', () => {
    expect(fails(() => loft({ rings: [ringXY([0, 0, 0], 1, 1, 8)], color: C })).fix).toContain(
      'at least 2 rings',
    );
    const uneven = fails(() =>
      loft({ rings: [ringXY([0, 0, 0], 1, 1, 8), ringXY([0, 0, 1], 1, 1, 6)], color: C }),
    );
    expect(uneven.code).toBe('T3D_RECIPE_INVALID');
    expect(uneven.fix).toContain('same vertex count');
    const thin = fails(() =>
      loft({
        rings: [
          [
            [0, 0, 0],
            [1, 0, 0],
          ],
          [
            [0, 0, 1],
            [1, 0, 1],
          ],
        ],
        color: C,
      }),
    );
    expect(thin.fix).toContain('3');
  });

  it('triangle count = 2·N·(R−1) + N per cap', () => {
    for (const [n, r] of [
      [3, 2],
      [8, 4],
      [16, 7],
    ] as const) {
      const rings = Array.from({ length: r }, (_, i) => ringXY([0, 0, i], 1, 0.5, n));
      expect(triangleCount(loft({ rings, color: C }))).toBe(2 * n * (r - 1));
      const capped = loft({ rings, color: C, capStart: true, capEnd: true });
      expect(triangleCount(capped)).toBe(2 * n * (r - 1) + 2 * n);
    }
  });

  it('bounds follow the ellipse radii', () => {
    const m = loft({ rings: [ringXY([0, 0, 0], 2, 1, 16), ringXY([0, 0, 3], 2, 1, 16)], color: C });
    const b = boundsOf(m);
    expect(b.max[0]).toBeCloseTo(2, 5);
    expect(b.min[1]).toBeCloseTo(-1, 5);
    expect(b.max[2]).toBeCloseTo(3, 5);
  });

  it('smooth normals point outward whichever way the rings wind', () => {
    const up = [0, 1, 2].map((z) => ringXY([0, 0, z], 1, 1, 12));
    expect(outward(loft({ rings: up, color: C }))).toBe(true);
    expect(outward(loft({ rings: up.map((r) => [...r].reverse()), color: C }))).toBe(true);
    // A haystack: the top ring collapses to a point; the apex must not produce NaN normals.
    const stack = loft({
      rings: [
        ringXY([0, 0, 0], 1, 1, 8),
        ringXY([0, 0, 1], 1.1, 1.1, 8),
        ringXY([0, 0, 2], 0, 0, 8),
      ],
      color: C,
    });
    expect([...stack.normals].every(Number.isFinite)).toBe(true);
  });

  it('wobble scales the radius per angle; colour callback runs per vertex; deterministic', () => {
    const lobes = (a: number): number => 1 + 0.5 * Math.max(0, dmath.cos(4 * a));
    const ring = ringXY([0, 0, 0], 1, 1, 16, lobes);
    expect(dmath.hypot(ring[0]?.[0] ?? 0, ring[0]?.[1] ?? 0)).toBeCloseTo(1.5, 5);
    const o = {
      rings: [ring, ringXY([0, 0, 1], 1, 1, 16)],
      color: (_r: readonly Vec3[], i: number): Vec3 => (i === 0 ? [1, 0, 0] : [0, 0, 1]),
    };
    const m = loft(o);
    expect(m.colors[0]).toBe(1);
    expect(m.colors[m.colors.length - 1]).toBe(1);
    expect(Bun.hash(m.positions)).toBe(Bun.hash(loft(o).positions));
  });

  it("uv 'length' tiles U in metres along the loft; 'row' tiles U around", () => {
    const rings = [ringXY([0, 0, 0], 1, 1, 8), ringXY([0, 0, 4], 1, 1, 8)];
    const len = loft({ rings, color: C });
    expect(len.uvs[len.uvs.length - 2]).toBeCloseTo(1, 5); // 4 m over a 4 m strip (trim sheet v3 span)
    const row = loft({ rings, color: C, uv: 'row' });
    expect(row.uvs[8 * 2]).toBeGreaterThan(1.45); // ~6.12 m of perimeter / 4 m (trim sheet v3 span)
  });
});

describe('loft repeated ring vertices', () => {
  it('a ring with a repeated vertex (a rounded rect whose straight side is 0) emits no slivers', () => {
    // A 0.06 × 0.06 square with 0.03 corners: each corner's last point is the next one's first.
    const ring = (z: number): Vec3[] => [
      [0.03, 0, z],
      [0, 0.03, z],
      [0, 0.03, z],
      [-0.03, 0, z],
      [0, -0.03, z],
    ];
    for (const caps of [false, true]) {
      const m = loft({
        rings: [ring(0), ring(0.1)],
        color: [1, 1, 1],
        capStart: caps,
        capEnd: caps,
      });
      expect(zeroArea(m)).toBe(0);
      expect(triangleCount(m)).toBe(2 * 4 + (caps ? 2 * 4 : 0));
    }
  });

  it('an end ring given twice (a colour edge) still caps square to the loft', () => {
    const rings = [0, 0, 0.5, 1, 1].map((z) => ringXY([0, 0, z], 0.2, 0.2, 8));
    const m = loft({ rings, color: C, capStart: true, capEnd: true });
    const facing = new Set<string>();
    for (const v of m.indices) {
      const n = [0, 1, 2].map((k) => m.normals[v * 3 + k] ?? 0);
      expect(dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0)).toBeCloseTo(1, 5);
      if (Math.abs(n[2] ?? 0) > 0.99) facing.add(`${m.positions[v * 3 + 2]}: ${n[2]}`);
    }
    expect([...facing].sort()).toEqual(['0: -1', '1: 1']);
  });
});
