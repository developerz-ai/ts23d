// Far-LOD legs (farLegs): colour blocks survive (a ring where the paint changes, not one colour
// per joint), the outline of the near leg, nothing standing out through the trunk, rounded paws on
// the ground with the leg in them, inside a LOD2 budget.

import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath, merge, triangleCount } from '../core/index.ts';
import { farLegs, LEG_SIDES } from './creature-far-legs.ts';
import { farPaw } from './creature-far-paw.ts';
import { limbNodes } from './creature-limbs.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const FOX: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'canid',
  mass: 6,
  length: 0.68,
  height: 0.425,
  colours: {
    coat: [0.5, 0.1, 0.05],
    nose: [0.02, 0.02, 0.02],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.09, 0.08],
  },
};
const RED: Vec3 = [0.8, 0.1, 0.05];
const BLACK: Vec3 = [0.02, 0.02, 0.02];

/** Mean red of the surface between two heights (triangle interiors sampled, colour interpolated). */
function meanRed(m: Mesh, lo: number, hi: number): { red: number; n: number } {
  let sum = 0;
  let n = 0;
  const at = (i: number, k: number): number => m.positions[i * 3 + k] ?? 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    for (let u = 0.1; u < 1; u += 0.2)
      for (let v = 0.1; u + v < 1; v += 0.2) {
        const w = 1 - u - v;
        const z = at(a, 2) * u + at(b, 2) * v + at(c, 2) * w;
        if (z < lo || z > hi) continue;
        sum += (m.colors[a * 3] ?? 0) * u + (m.colors[b * 3] ?? 0) * v + (m.colors[c * 3] ?? 0) * w;
        n++;
      }
  }
  return { red: sum / Math.max(1, n), n };
}

describe('farLegs: the far legs keep their colour blocks', () => {
  const b = bonesOf(FOX);
  const H = b.height;
  // Black stockings from just under the elbow down: the edge sits between two joints.
  const edge = 0.36 * H;
  const m = farLegs(b, (p) => (p[2] < edge ? BLACK : RED));
  if (!m) throw new Error('a quadruped has legs');

  it('a stocking edge between two joints stays an edge, not a joint-to-joint gradient', () => {
    // One paint sample (⅙ of a joint span) either side of the edge is the ring spacing.
    const below = meanRed(m, 0.16 * H, edge - 0.08 * H);
    const above = meanRed(m, edge + 0.08 * H, 0.56 * H);
    expect(below.n).toBeGreaterThan(20);
    expect(above.n).toBeGreaterThan(20);
    expect(below.red).toBeLessThan(0.03);
    expect(above.red).toBeGreaterThan(0.77);
  });

  /** The left foreleg's vertices within a hand of its axis, above `lo` and below `hi`. */
  const foreleg = (mesh: Mesh, lo: number, hi: number): Vec3[] => {
    const fore = b.legs.find((l) => l.name === 'fore');
    const out: Vec3[] = [];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const p: Vec3 = [
        mesh.positions[i] ?? 0,
        mesh.positions[i + 1] ?? 0,
        mesh.positions[i + 2] ?? 0,
      ];
      if (p[1] > 0 && p[2] > lo && p[2] < hi && Math.abs(p[0] - (fore?.foot[0] ?? 0)) < 0.08)
        out.push(p);
    }
    return out;
  };

  it('eight sides round, and the whole set inside a far-LOD share (≤ 1 200 triangles)', () => {
    expect(LEG_SIDES).toBe(8);
    const fore = b.legs.find((l) => l.name === 'fore');
    const [, , wrist] = fore?.joints ?? [];
    if (!fore || !wrist) throw new Error('no wrist');
    // Directions round the leg's axis among the forearm's vertices: the eight sides, evenly.
    const turns = new Set(
      foreleg(m, wrist[2], 0.5 * H).map((p) =>
        Math.round((dmath.atan2(p[1] - wrist[1], p[0] - wrist[0]) / Math.PI) * 4),
      ),
    );
    expect(turns.size).toBeGreaterThanOrEqual(8);
    expect(m.indices.length / 3).toBeLessThanOrEqual(1200);
  });

  it('no part of a leg that lies in the trunk comes out through it (the pale slash)', () => {
    // A trunk like a fox's flank: everything above the elbow, 6 cm out from the leg's axis.
    const fore = b.legs.find((l) => l.name === 'fore');
    const [S, E] = fore?.joints ?? [];
    if (!S || !E) throw new Error('no shoulder');
    const skin = S[1] + 0.02;
    const trunk = (p: Vec3): number => Math.max(Math.abs(p[1]) - skin, E[2] - p[2]);
    const at = (mesh: Mesh | null): number => {
      let out = 0;
      for (const p of mesh ? foreleg(mesh, E[2] + 0.01, H) : []) out = Math.max(out, p[1] - skin);
      return out;
    };
    // Without the trunk the shoulder's bulge stands well out of it; grown out of it, not at all.
    expect(at(farLegs(b, () => RED))).toBeGreaterThan(0.003);
    expect(at(farLegs(b, () => RED, trunk))).toBeLessThanOrEqual(1e-4);
  });

  it('a leg wholly under the trunk’s skin leaves its paw alone, no sleeve of one ring laid twice', () => {
    const buried = farLegs(
      b,
      () => RED,
      () => -1,
    );
    const paws = merge(b.legs.map((l) => farPaw(l, l.radii.at(-1) ?? 0, () => RED, false)));
    expect(triangleCount(buried ?? paws)).toBe(2 * triangleCount(paws));
    expect(triangleCount(m)).toBeGreaterThan(2 * triangleCount(paws));
  });

  it('a leg whose axis crosses the trunk’s very skin is not pinched off there', () => {
    // An equid's shoulder came to a point: every way out of the ring's centre measured 0.
    const fore = b.legs.find((l) => l.name === 'fore');
    const graze = fore && limbNodes(fore, 6)[8];
    if (!graze) throw new Error('no forearm');
    const mesh = farLegs(
      b,
      () => RED,
      (p) => graze.at[2] - 1e-4 - p[2],
    );
    const N = mesh?.normals ?? new Float32Array(1);
    let least = 1;
    for (let i = 0; i < N.length; i += 3)
      least = Math.min(least, dmath.hypot(N[i] ?? 0, N[i + 1] ?? 0, N[i + 2] ?? 0));
    expect(least).toBeGreaterThan(0.99);
  });

  it('the leg ends inside its paw: no light between them', () => {
    for (const l of b.legs) {
      let [leg, crown] = [Infinity, 0];
      const P = l.joints[l.joints.length - 1] ?? l.foot;
      for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
        const d = dmath.hypot(x - P[0], y - P[1]);
        // The centre of the sleeve's end cap, and the paw's highest point.
        if (d < 1e-6) leg = Math.min(leg, z);
        if (y > 0 && Math.abs(x - l.foot[0]) < l.footSize[0] && z <= l.footSize[2] * 1.11)
          crown = Math.max(crown, d > 1e-6 ? z : 0);
      }
      expect(leg).toBeLessThan(crown);
    }
  });

  it('a paw has toes: its front edge is parted, and dark between them (a round clog was not)', () => {
    for (const l of b.legs) {
      const [sx, sy, sz] = l.footSize;
      const front: { y: number; x: number; red: number }[] = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
        // The paw's widest ring, forward of its middle.
        if (
          y > 0 &&
          z > sz * 0.15 &&
          z < sz * 0.5 &&
          x - l.foot[0] > sx * 0.5 &&
          x - l.foot[0] < sx * 1.5
        )
          front.push({ y: y - l.foot[1], x: x - l.foot[0], red: m.colors[i] ?? 1 });
      }
      const middle = front.filter((p) => Math.abs(p.y) < 0.1 * sy);
      const toes = front.filter((p) => Math.abs(p.y) > 0.2 * sy);
      expect(middle.length).toBeGreaterThan(0);
      expect(toes.length).toBeGreaterThanOrEqual(2);
      const tip = Math.max(...toes.map((p) => p.x));
      expect(tip - Math.max(...middle.map((p) => p.x))).toBeGreaterThan(0.1 * sy);
      expect(Math.max(...middle.map((p) => p.red))).toBeLessThan(
        0.6 * Math.max(...toes.map((p) => p.red)),
      );
    }
  });

  it('paws are rounded spindles resting on the ground inside the foot’s footprint', () => {
    let low = Infinity;
    for (let i = 2; i < m.positions.length; i += 3) low = Math.min(low, m.positions[i] ?? 0);
    expect(low).toBeGreaterThanOrEqual(-1e-6);
    expect(low).toBeLessThan(0.002);
    for (const l of b.legs) {
      const [sx, sy, sz] = l.footSize;
      // Vertices of this paw: under the foot's top, within reach of its centre.
      const xs: number[] = [];
      const ys: number[] = [];
      for (let i = 0; i < m.positions.length; i += 3) {
        const [x, y, z] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
        if (y > 0 && z < sz * 0.5 && Math.abs(x - l.foot[0]) < sx * 1.5) {
          xs.push(x - l.foot[0]);
          ys.push(y - l.foot[1]);
        }
      }
      // Round: at least ten distinct directions about the paw's axis at its widest ring.
      expect(new Set(ys.map((y) => y.toFixed(5))).size).toBeGreaterThanOrEqual(10);
      expect(Math.max(...xs)).toBeLessThanOrEqual(sx * 1.05);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(-sx * 1.05);
      expect(Math.max(...ys.map(Math.abs))).toBeLessThanOrEqual(sy * 1.25);
    }
  });
});
