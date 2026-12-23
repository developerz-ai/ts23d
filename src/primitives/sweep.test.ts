import { describe, expect, it } from 'bun:test';
import { boundsOf, dmath, Ts23dError, triangleCount, type Vec2, type Vec3 } from '../core/index.ts';
import { zeroArea } from './closed.ts';
import { cylinder } from './lathe.ts';
import { sweep } from './sweep.ts';
import { transportFrames } from './transport.ts';

const C: Vec3 = [0.5, 0.4, 0.3];
const straight: Vec3[] = [
  [0, 0, 0],
  [0, 0, 1],
  [0, 0, 2],
];

const fails = (f: () => unknown): Ts23dError => {
  try {
    f();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  throw new Error('expected a Ts23dError');
};

describe('sweep', () => {
  it('throws T3D_RECIPE_INVALID with a fix on a degenerate path', () => {
    const one = fails(() =>
      sweep({ section: { radius: 1, segments: 6 }, path: [[0, 0, 0]], color: C }),
    );
    expect(one.code).toBe('T3D_RECIPE_INVALID');
    expect(one.fix).toContain('at least 2');
    const zero = fails(() =>
      sweep({
        section: { radius: 1, segments: 6 },
        path: [
          [1, 1, 1],
          [1, 1, 1],
        ],
        color: C,
      }),
    );
    expect(zero.fix).toContain('distinct');
    const bad = fails(() =>
      sweep({ section: { radius: 1, segments: 6 }, path: straight, scale: [1, 1], color: C }),
    );
    expect(bad.fix).toContain('one scale per path point');
  });

  it('refuses a path that doubles straight back, naming the point', () => {
    for (const back of [0, 0.5, -1]) {
      const e = fails(() =>
        sweep({
          section: { radius: 0.1, segments: 6 },
          path: [
            [0, 0, -1],
            [0, 0, 0],
            [0, 0, 1],
            [0, 0, back],
          ],
          color: C,
        }),
      );
      expect(e.code).toBe('T3D_RECIPE_INVALID');
      expect(e.message).toContain('point 2');
    }
    // A hairpin with two points round its bend is a path like any other.
    const bend: Vec3[] = [
      [0, 0, 0],
      [0, 0, 1],
      [0.3, 0, 1],
      [0.3, 0, 0],
    ];
    const m = sweep({ section: { radius: 0.1, segments: 6 }, path: bend, color: C, caps: true });
    expect(zeroArea(m)).toBe(0);
  });

  it('triangle count = 2·S·(P−1) + S per cap', () => {
    for (const [segments, points] of [
      [3, 2],
      [8, 5],
      [12, 9],
    ] as const) {
      const path: Vec3[] = Array.from({ length: points }, (_, i) => [0, 0, i * 0.5]);
      const open = sweep({ section: { radius: 0.2, segments }, path, color: C });
      expect(triangleCount(open)).toBe(2 * segments * (points - 1));
      const capped = sweep({ section: { radius: 0.2, segments }, path, color: C, caps: true });
      expect(triangleCount(capped)).toBe(2 * segments * (points - 1) + 2 * segments);
      const end = sweep({ section: { radius: 0.2, segments }, path, color: C, caps: 'end' });
      expect(triangleCount(end)).toBe(2 * segments * (points - 1) + segments);
    }
  });

  it('a straight path equals a cylinder of the same size', () => {
    const s = sweep({
      section: { radius: 0.5, segments: 16 },
      path: straight,
      color: C,
      caps: true,
    });
    const c = cylinder({ radius: 0.5, length: 2, segments: 16, at: [0, 0, 1], color: C });
    const bs = boundsOf(s);
    const bc = boundsOf(c);
    for (let k = 0; k < 3; k++) {
      expect(bs.min[k]).toBeCloseTo(bc.min[k] ?? 0, 5);
      expect(bs.max[k]).toBeCloseTo(bc.max[k] ?? 0, 5);
    }
    // Same surface: every sweep vertex sits on the r = 0.5 cylinder or a cap.
    for (let i = 0; i < s.positions.length; i += 3) {
      const r = dmath.hypot(s.positions[i] ?? 0, s.positions[i + 1] ?? 0);
      const z = s.positions[i + 2] ?? 0;
      expect(Math.abs(r - 0.5) < 1e-5 || r < 1e-6 || z < 1e-6 || z > 2 - 1e-6).toBe(true);
    }
  });

  it('smooth normals point outward from the path', () => {
    const path: Vec3[] = [
      [0, 0, 0],
      [1, 0, 1],
      [1, 1, 2],
      [0, 2, 2.5],
    ];
    const m = sweep({ section: { radius: 0.3, segments: 8 }, path, color: C });
    const per = 9; // segments + 1 seam vertex per ring
    for (let i = 0; i < m.positions.length / 3; i++) {
      const c: Vec3 = path[Math.floor(i / per)] ?? [0, 0, 0];
      const out = [0, 1, 2].map((k) => (m.positions[i * 3 + k] ?? 0) - (c[k] ?? 0));
      const d = [0, 1, 2].reduce((s, k) => s + (out[k] ?? 0) * (m.normals[i * 3 + k] ?? 0), 0);
      expect(d).toBeGreaterThan(0);
    }
  });

  it('parallel transport never flips the frame on a helix', () => {
    const path: Vec3[] = Array.from({ length: 40 }, (_, i) => [
      dmath.cos(i * 0.3),
      dmath.sin(i * 0.3),
      i * 0.1,
    ]);
    const f = transportFrames(path);
    for (let i = 1; i < f.length; i++) {
      const a = f[i - 1]?.n ?? [0, 0, 0];
      const b = f[i]?.n ?? [0, 0, 0];
      expect(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]).toBeGreaterThan(0.9);
    }
  });

  it('tapers by scale, maps U along the length in metres, and is deterministic', () => {
    const o = {
      section: { radius: 1, segments: 6 },
      path: straight,
      scale: [1, 0.5, 0.1],
      color: C,
    } as const;
    const a = sweep(o);
    const top = boundsOf(a);
    expect(top.max[0]).toBeCloseTo(1, 5);
    const lastU = a.uvs[(a.uvs.length / 2 - 1) * 2] ?? 0;
    expect(lastU).toBeCloseTo(0.5, 5); // 2 m of length over a 4 m strip (trim sheet v3 span)
    expect(Bun.hash(a.positions)).toBe(Bun.hash(sweep(o).positions));
  });

  it('accepts a polygon section in either winding', () => {
    const sq = [
      [-0.1, -0.1],
      [0.1, -0.1],
      [0.1, 0.1],
      [-0.1, 0.1],
    ] as const;
    const ccw = sweep({ section: sq, path: straight, color: C });
    const cw = sweep({ section: [...sq].reverse(), path: straight, color: C });
    expect(triangleCount(ccw)).toBe(16);
    expect(Array.from(ccw.normals.slice(0, 3))).toEqual(Array.from(cw.normals.slice(0, 3)));
  });
});

describe('sweep poles', () => {
  it('a ring scaled to 0 (a tapered tip) is a pole: no zero-area slivers, end cap skipped', () => {
    for (const caps of [false, true] as const) {
      const m = sweep({
        section: { radius: 1, segments: 5 },
        path: straight,
        scale: [0, 0.2, 0],
        color: C,
        caps,
      });
      expect(zeroArea(m)).toBe(0);
      // One triangle per segment in each pole band, no caps on the poles.
      expect(triangleCount(m)).toBe(2 * 5);
    }
  });
});

describe('sweep input', () => {
  const up: Vec3[] = [
    [0, 0, 0],
    [0, 0, 1],
  ];

  it('names a section that crosses itself: a bow tie has width, but its two halves cancel', () => {
    const bow: Vec2[] = [
      [0, 0],
      [1, 1],
      [0, 1],
      [1, 0],
    ];
    expect(() => sweep({ section: bow, path: up, color: [1, 1, 1] })).toThrow(/cross/);
  });

  it('takes a section with more points than a call takes arguments', () => {
    const n = 1_000_000;
    const section = Array.from({ length: n }, (_, i): Vec2 => {
      const a = (i / n) * 2 * Math.PI;
      return [dmath.cos(a), dmath.sin(a)];
    });
    expect(sweep({ section, path: up, color: [1, 1, 1] }).indices.length).toBe(6 * n);
  }, 120_000);

  const circle = { radius: 0.2, segments: 6 } as const;
  const NaN_ = Number.NaN;

  it('refuses NaN path points, bad segment counts and non-finite or negative scale / twist', () => {
    const bad: readonly (() => unknown)[] = [
      () =>
        sweep({
          section: circle,
          path: [
            [0, 0, 0],
            [0, NaN_, 1],
            [0, 0, 2],
          ],
          color: C,
        }),
      () =>
        sweep({
          section: circle,
          path: [
            [0, 0, 0],
            [0, 0, Infinity],
          ],
          color: C,
        }),
      () => sweep({ section: { radius: 0.2, segments: NaN_ }, path: straight, color: C }),
      () => sweep({ section: { radius: 0.2, segments: 3.5 }, path: straight, color: C }),
      () => sweep({ section: { radius: Infinity, segments: 6 }, path: straight, color: C }),
      () =>
        sweep({
          section: [
            [0, 0],
            [1, 0],
            [NaN_, 1],
          ],
          path: straight,
          color: C,
        }),
      () => sweep({ section: circle, path: straight, scale: [1, -1, 1], color: C }),
      () => sweep({ section: circle, path: straight, scale: [1, NaN_, 1], color: C }),
      () => sweep({ section: circle, path: straight, twist: NaN_, color: C }),
    ];
    for (const f of bad) expect(fails(f).code).toBe('T3D_RECIPE_INVALID');
    expect(
      fails(() =>
        transportFrames([
          [0, 0, 0],
          [NaN_, 0, 0],
        ]),
      ).code,
    ).toBe('T3D_RECIPE_INVALID');
  });

  it('skips cap triangles without area (a section with a repeated point)', () => {
    const m = sweep({
      section: [
        [0, 0.1],
        [0, 0.1],
        [-0.1, -0.1],
        [0.1, -0.1],
      ],
      path: straight,
      color: C,
      caps: true,
    });
    expect(zeroArea(caps(m))).toBe(0);
    // 4 section points → 3 real fan triangles per cap.
    expect(triangleCount(caps(m))).toBe(6);
  });
});

/** The cap triangles only: those whose three normals are ±Z on this straight Z path. */
function caps(m: ReturnType<typeof sweep>): ReturnType<typeof sweep> {
  const keep: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    if (tri.every((i) => Math.abs(m.normals[i * 3 + 2] ?? 0) > 0.999)) keep.push(...tri);
  }
  return { ...m, indices: new Uint32Array(keep) };
}
