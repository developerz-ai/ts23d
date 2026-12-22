// Lids and eyeball: an almond opening with a clean rim over a ball whose pupil and iris are true
// curves. Cut from the sculpt's cells, the rim was ragged and the pupil square, and the eye read as a
// ball in a hole.

import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { v3 } from './creature-curve.ts';
import { type EyeSpec, eyeball, irisAngle } from './creature-eye.ts';
import { lidMesh, opening } from './creature-lids.ts';

const EYE: EyeSpec = {
  centre: [0.1, 0.04, 0.03],
  r: 0.011,
  iris: 0.009,
  upper: 0.2,
  lower: 0.16,
  lid: 0.0013,
  tilt: 14,
  aperture: 40,
  colours: {
    sclera: [0.2, 0.15, 0.1],
    iris: [0.6, 0.4, 0.1],
    pupil: [0.01, 0.01, 0.01],
    rim: [0.02, 0.02, 0.02],
  },
};
/** A flat cheek through the front third of the ball, facing the opening. */
const a = (40 * Math.PI) / 180;
const out: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
const cheek = (p: Vec3): number =>
  Math.max(
    v3.dot(v3.sub([p[0], Math.abs(p[1]), p[2]], EYE.centre), out) - EYE.r * 0.55,
    EYE.r * 1.02 -
      v3.len(v3.sub([p[0], Math.abs(p[1]), p[2]], v3.add(EYE.centre, v3.mul(out, EYE.r * 0.32)))),
  );
const COAT: Vec3 = [0.5, 0.4, 0.3];

const at = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

describe('the lids', () => {
  const m = lidMesh(EYE, 0, cheek, () => COAT);

  it('open in an almond: about half as high as long, pointed at both corners', () => {
    const ys = Array.from({ length: 64 }, (_, i) =>
      opening({ ...EYE, tilt: 0 }, (i * Math.PI) / 32),
    );
    const long = Math.max(...ys.map((q) => q[0])) - Math.min(...ys.map((q) => q[0]));
    const high = Math.max(...ys.map((q) => q[1])) - Math.min(...ys.map((q) => q[1]));
    expect(high / long).toBeGreaterThan(0.4);
    expect(high / long).toBeLessThan(0.65);
    // Close to a corner an ellipse is sin φ of its height open; an almond is narrower.
    const flat = { ...EYE, tilt: 0 };
    const peak = (phi: number): number => Math.abs(opening(flat, phi)[1]);
    for (const [phi, top] of [
      [0.3, Math.PI / 2],
      [Math.PI - 0.3, Math.PI / 2],
      [-0.3, -Math.PI / 2],
      [Math.PI + 0.3, -Math.PI / 2],
    ] as const)
      expect(peak(phi) / peak(top)).toBeLessThan(0.9 * dmath.sin(0.3));
  });

  it('ride clear of the ball and cover the top of the iris', () => {
    // Each of the ring's seven rows but the last, its back edge under the ball's skin, clears the
    // eyeball itself, cornea and all, wherever between straight ahead and the opening it looks.
    const ball = eyeball(EYE, 0);
    const reach = (d: Vec3): number => {
      let [best, r] = [-1, 0];
      for (let i = 0; i < ball.positions.length / 3; i++) {
        const q = at(ball, i);
        const near = v3.dot(v3.norm(q), d);
        if (near > best) [best, r] = [near, v3.len(q)];
      }
      return r;
    };
    for (const yaw of [0, 20, 40]) {
      const [c, s] = [dmath.cos((yaw * Math.PI) / 180), dmath.sin((yaw * Math.PI) / 180)];
      for (let i = 0; i < m.positions.length / 3; i++) {
        if (i % 7 === 6) continue;
        const p = at(m, i);
        const [x, y, z] = v3.sub([p[0], Math.abs(p[1]), p[2]], EYE.centre);
        const seen: Vec3 = [x * c + y * s, y * c - x * s, z];
        expect(v3.len(seen)).toBeGreaterThan(reach(v3.norm(seen)) + 0.01 * EYE.r);
      }
    }
    expect(opening({ ...EYE, tilt: 0 }, Math.PI / 2)[1] * EYE.r).toBeLessThan(EYE.iris);
  });

  it('are closed and face outward, dark at the rim and the coat’s colour where they meet it', () => {
    const edges = new Map<string, number>();
    let volume = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [i, j, k] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
      volume += v3.dot(at(m, i), v3.cross(at(m, j), at(m, k))) / 6;
      for (const [u, v] of [
        [i, j],
        [j, k],
        [k, i],
      ] as const) {
        const key = u < v ? `${u},${v}` : `${v},${u}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    expect([...edges.values()].every((n) => n === 2)).toBe(true);
    expect(volume).toBeGreaterThan(0);
    const red = [...m.colors].filter((_, i) => i % 3 === 0);
    expect(Math.min(...red)).toBeLessThan(0.05);
    expect(Math.max(...red)).toBeCloseTo(COAT[0], 5);
  });
});

describe('the eyeball', () => {
  /** Angle off the gaze of every vertex of a colour, and round it. */
  const ring = (m: Mesh, dark: (red: number) => boolean): [number, number][] => {
    const all: [number, number][] = [];
    for (let i = 0; i < m.positions.length / 3; i++) {
      const p = at(m, i);
      if (dark(m.colors[i * 3] ?? 0) && p[0] > 0)
        all.push([dmath.atan2(dmath.hypot(p[1], p[2]), p[0]), dmath.atan2(p[2], p[1])]);
    }
    return all;
  };

  it('a round pupil is a circle, at both near LODs', () => {
    for (const lod of [0, 1] as const) {
      const edge = ring(eyeball(EYE, lod), (r) => r < 0.02).filter(([th]) => th > 1e-3);
      expect(edge.length).toBeGreaterThanOrEqual(14);
      const th = edge.map(([t]) => t);
      expect(Math.max(...th) - Math.min(...th)).toBeLessThan(1e-4);
      expect((Math.max(...th) / irisAngle(EYE)) * 1).toBeGreaterThan(0.35);
    }
  });

  it('a slit pupil stands upright, five times as tall as wide, at both near LODs', () => {
    // Fourteen sides had no corner at the top and bottom: from LOD0 to LOD1 the slit lost a third.
    for (const lod of [0, 1] as const) {
      const edge = ring(eyeball({ ...EYE, pupil: 'slit' }, lod), (r) => r < 0.02).filter(
        ([th]) => th > 1e-3,
      );
      const along = (phi: number): number =>
        edge.reduce((best, [th, f]) => (Math.abs(f - phi) < 0.05 ? th : best), 0);
      expect(along(Math.PI / 2) / along(0)).toBeGreaterThan(5);
      expect(along(-Math.PI / 2)).toBeCloseTo(along(Math.PI / 2), 5);
    }
  });
});
