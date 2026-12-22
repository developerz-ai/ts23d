// A plate is planes and edges, not a swelling. Failure first: the soft panel armour used to be made
// of has one smooth face, so nothing on it catches the light.

import { describe, expect, it } from 'bun:test';
import { cross, dmath, dot, type Mesh, normalize, sub, type Vec3 } from '@developerz.ai/ts23d';
import { flatOf, type Surface, st } from './limb.ts';
import { panel } from './panel.ts';
import { plate } from './plate.ts';
import { BONE, BONE_EDGE, SEAM } from './style.ts';

/** A round post 20 cm across: angle 0 faces +X. */
const POST: Surface = {
  stations: [st([0, 0, 0], 0.1, 0.1, 0.1), st([0, 0, 0.5], 0.1, 0.1, 0.1)],
  outside: [0, 1, 0],
  flat: flatOf(8),
};
const shape = {
  lod: 0,
  on: POST,
  from: 0.1,
  to: 0.4,
  half: [0.9, 0.7],
  rows: 2,
  cols: 4,
  color: BONE,
} as const;
const built = (o = {}): Mesh => plate({ ...shape, lift: [0.02, 0.02], keel: 0.015, ...o });

const at = (m: Mesh, v: number, from: ArrayLike<number> = m.positions): Vec3 => [
  from[v * 3] ?? 0,
  from[v * 3 + 1] ?? 0,
  from[v * 3 + 2] ?? 0,
];

/** Each triangle: its own normal, its vertices' normals, its colour and its middle. */
const faces = (m: Mesh) =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const v = [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0) as [number, number, number];
    const [a, b, c] = v.map((i) => at(m, i)) as [Vec3, Vec3, Vec3];
    return {
      n: normalize(cross(sub(b, a), sub(c, a))),
      own: v.map((i) => at(m, i, m.normals)) as [Vec3, Vec3, Vec3],
      color: at(m, v[0], m.colors),
      mid: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3] as Vec3,
    };
  });
const flat = (m: Mesh): number => {
  const all = faces(m);
  return all.filter((f) => f.own.every((n) => dot(n, f.own[0]) > 0.9999)).length / all.length;
};
const isColor = (a: Vec3, b: Vec3): boolean => dmath.hypot(...sub(a, b)) < 1e-3;

describe('plate', () => {
  it('sees the soft panel: hardly a flat facet on its face', () => {
    expect(flat(panel({ ...shape, lift: 0.02, dome: 0.015 }))).toBeLessThan(0.7);
  });

  it('is flat facets that face out of the body', () => {
    const m = built();
    expect(flat(m)).toBe(1);
    for (const f of faces(m)) {
      expect(dot(f.n, f.own[0])).toBeGreaterThan(0.95);
      if (isColor(f.color, BONE)) expect(f.n[0]).toBeGreaterThan(0.4);
    }
  });

  it('moulded, is lit as one shell each side of the keel, and still breaks at it', () => {
    /** Largest turn of the light across an edge two triangles of the face share, off the keel or on it. */
    const jump = (m: Mesh, onKeel: boolean): number => {
      const sides = new Map<string, Vec3[]>();
      for (let v = 0; v < m.positions.length / 3; v++) {
        const p = at(m, v);
        if (!isColor(at(m, v, m.colors), BONE) || Math.abs(p[1]) < 1e-6 !== onKeel) continue;
        const key = p.map((x) => x.toFixed(5)).join();
        sides.set(key, [...(sides.get(key) ?? []), at(m, v, m.normals)]);
      }
      return Math.min(...[...sides.values()].flatMap((l) => l.map((n) => dot(n, l[0] as Vec3))));
    };
    expect(jump(built(), false)).toBeLessThan(0.98);
    const m = built({ moulded: 1 });
    expect(jump(m, false)).toBeGreaterThan(0.995);
    expect(jump(m, true)).toBeLessThan(0.98);
  });

  it('breaks over its keel, and comes to a point where it has a peak', () => {
    const reach = (m: Mesh, z: number): number =>
      Math.max(...faces(m).flatMap((f) => (Math.abs(f.mid[2] - z) < 0.12 ? [f.mid[0]] : [])));
    expect(reach(built(), 0.25)).toBeGreaterThan(reach(built({ keel: 0 }), 0.25) + 0.004);
    const top = (m: Mesh, z: number): number => {
      let x = 0;
      for (let v = 0; v < m.positions.length / 3; v++) {
        const p = at(m, v);
        if (Math.abs(p[2] - z) < 0.02) x = Math.max(x, p[0]);
      }
      return x;
    };
    const knee = built({ peak: 0.5, keel: 0.03 });
    expect(top(knee, 0.25)).toBeGreaterThan(top(knee, 0.11) + 0.015);
  });

  it('has a paler chamfer and a dark return near, no chamfer at LOD1, the face alone far', () => {
    const tones = (lod: 0 | 1 | 2): boolean[] => {
      const all = faces(built({ lod }));
      return [BONE, BONE_EDGE, SEAM].map((c) => all.some((f) => isColor(f.color, c)));
    };
    expect(tones(0)).toEqual([true, true, true]);
    expect(tones(1)).toEqual([true, false, true]);
    expect(tones(2)).toEqual([true, false, false]);
  });
});
