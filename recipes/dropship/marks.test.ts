// The dropship's glass from afar and the oil on its armour. Failure first: at LOD2 the two panes that face
// the key light shone grey like the hull, and the oil was five equal black wedges, all leaning aft.

import { describe, expect, it } from 'bun:test';
import { beauty, decodePng, dmath, type Mesh, type Vec3, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { dropship } from './dropship.ts';

const mesh = (lod: 0 | 2, name: string): Mesh => {
  const m = compiled(dropship, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name}`);
  return m;
};
const point = (a: ArrayLike<number>, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const l = dmath.norm(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

describe('the far canopy', () => {
  it('is dark blue glass in every pane one sees from the nose', () => {
    const [eye, target]: [Vec3, Vec3] = [
      [15, -7, 5],
      [7.6, 0, 3],
    ];
    const [width, height, fovDeg] = [300, 200, 24];
    const picture = decodePng(
      beauty(compiled(dropship, 2), { width, height, eye, target, fovDeg, supersample: 2 }),
    );
    const ahead = unit(minus(target, eye));
    const right = unit(cross(ahead, [0, 0, 1]));
    const up = cross(right, ahead);
    const zoom = height / 2 / dmath.tan((fovDeg * Math.PI) / 360);
    const m = mesh(2, 'canopy');
    const seen: { r: number; b: number }[] = [];
    // A pane is four corners in a row.
    for (let v = 0; v < m.positions.length / 3; v += 4) {
      const corners = [0, 1, 2, 3].map((k) => point(m.positions, v + k));
      const middle = [0, 1, 2].map((k) => corners.reduce((s, p) => s + (p[k] ?? 0), 0) / 4) as [
        number,
        number,
        number,
      ];
      const to = minus(middle, eye);
      if (dot(point(m.normals, v), unit(to)) > -0.25) continue;
      const far = dot(to, ahead);
      const x = Math.round(width / 2 + (zoom * dot(to, right)) / far);
      const y = Math.round(height / 2 - (zoom * dot(to, up)) / far);
      const [r = 0, , b = 0] = picture.data.subarray((y * width + x) * 4);
      seen.push({ r, b });
    }
    expect(seen.length).toBeGreaterThanOrEqual(5);
    for (const { r, b } of seen) {
      expect(r).toBeLessThan(70);
      expect(b - r).toBeGreaterThan(12);
    }
  }, 120_000);
});

describe('the oil under the gear-bay bolts', () => {
  /** The runs on one armour side: they lie 4.7 cm off the sponson, over the hazard band and aft of the
   *  hull number. */
  const runsOf = (side: 'l' | 'r') => {
    const m = mesh(0, `sponson_${side}`);
    const all = Array.from({ length: m.positions.length / 3 }, (_, v) => ({
      p: point(m.positions, v),
      light: point(m.colors, v).reduce((s, c) => s + c, 0),
    })).filter(
      ({ p }) => Math.abs(Math.abs(p[1]) - 2.347) < 2e-4 && p[2] > 1.95 && p[2] < 2.36 && p[0] < 1,
    );
    const out: (typeof all)[] = [];
    for (const v of all.sort((a, b) => a.p[0] - b.p[0])) {
      const last = out.at(-1);
      if (last && v.p[0] - (last.at(-1)?.p[0] ?? 0) < 0.1) last.push(v);
      else out.push([v]);
    }
    return out.map((vs) => {
      const [xs, zs] = [vs.map((v) => v.p[0]), vs.map((v) => v.p[2])];
      const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
      const mid = (z: number): number => {
        const row = vs.filter((v) => Math.abs(v.p[2] - z) < 1e-3).map((v) => v.p[0]);
        return (Math.min(...row) + Math.max(...row)) / 2;
      };
      const rim = vs.filter((v) => v.p[0] < x0 + 1e-3 || v.p[0] > x1 - 1e-3 || v.p[2] < z0 + 1e-3);
      return {
        lean: Math.abs(mid(z0) - mid(z1)),
        len: z1 - z0,
        core: Math.min(...vs.map((v) => v.light)),
        rim: Math.min(...rim.map((v) => v.light)),
        plate: Math.max(...vs.map((v) => v.light)),
      };
    });
  };

  for (const side of ['l', 'r'] as const)
    it(`${side}: a few runs of their own lengths, straight down, that fade out`, () => {
      const runs = runsOf(side);
      expect(runs.length).toBeWithin(2, 4);
      for (const r of runs) {
        expect(r.lean).toBeLessThan(0.002);
        expect(r.core).toBeLessThan(0.5 * r.plate);
        expect(r.rim).toBeGreaterThan(0.8 * r.plate);
      }
      const lens = runs.map((r) => r.len);
      expect(Math.max(...lens)).toBeGreaterThan(1.5 * Math.min(...lens));
    });
});

describe('the orange stripe along the armour', () => {
  it('is there at every LOD, both sides (none at LOD1, between two that wore it)', () => {
    for (const lod of [0, 1, 2] as const)
      for (const side of [1, -1]) {
        let area = 0;
        for (const [, m] of worldMeshes(compiled(dropship, lod).parts))
          for (let t = 0; t < m.indices.length; t += 3) {
            const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
            const [a, b, c] = ids.map((v) => point(m.positions, v)) as [Vec3, Vec3, Vec3];
            const orange = ids.every((v) => {
              const [r, g, blue] = point(m.colors, v);
              return r > 0.1 && r > 2.5 * g && g > blue;
            });
            if (!orange || a[1] * side < 2 || a[2] < 2.3 || a[2] > 2.55) continue;
            const n = cross(minus(b, a), minus(c, a));
            if (n[1] * side > 0.9 * dmath.norm(n)) area += dmath.norm(n) / 2;
          }
        expect(area).toBeGreaterThan(0.3);
      }
  });
});
