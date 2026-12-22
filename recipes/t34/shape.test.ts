// The parts that make a T-34 a T-34, measured. Failure first: the road wheel's ribs were pegs that
// stopped halfway to the rim with nothing between them, and the front mudguards were single sheets
// running out to a point.

import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  box,
  depthView,
  dmath,
  hex,
  type Mesh,
  planar,
  type Vec3,
} from '@developerz.ai/ts23d';
import { trackGuards } from './guards.ts';
import { black, green, PANNIER_Z } from './plan.ts';
import { roadWheel } from './wheels.ts';

const R = 0.415;
const same = (m: Mesh, i: number, c: Vec3): boolean =>
  [0, 1, 2].every((k) => Math.abs((m.colors[i * 3 + k] ?? 0) - (c[k] ?? 0)) < 1e-4);
const only = (m: Mesh, keep: (i: number) => boolean): Mesh => ({
  ...m,
  indices: m.indices.filter((_, t) => keep(m.indices[t - (t % 3)] ?? 0)),
});

/** Separate dark holes met walking once round the wheel's face at radius `at`. */
function holesRound(wheel: Mesh, at: number): number {
  const px = 0.002;
  const box = boundsOf(wheel);
  const view = depthView(
    [only(wheel, (i) => !same(wheel, i, black)), only(wheel, (i) => same(wheel, i, black))],
    box,
    1,
    1,
    px,
  );
  const dark = Array.from({ length: 720 }, (_, k) => {
    const a = (k / 720) * Math.PI * 2;
    const col = Math.floor((at * dmath.cos(a) - box.min[0]) / px);
    const row = Math.floor((at * dmath.sin(a) - box.min[2]) / px);
    return view.part[row * view.width + col] === 1;
  });
  return dark.filter((d, k) => d && !dark[(k + 719) % 720]).length;
}

/** How far the web's ribs reach: the radii of its raised vertices between hub cap and rim. */
function ribReach(wheel: Mesh): [number, number] {
  let lo = Infinity;
  let hi = 0;
  for (let i = 0; i < wheel.positions.length; i += 3) {
    const [x, y, z] = [
      wheel.positions[i] ?? 0,
      wheel.positions[i + 1] ?? 0,
      wheel.positions[i + 2] ?? 0,
    ];
    const rad = dmath.hypot(x, z);
    // A rib's crown: proud of the web (y 0.16) and below the hub cap and the rim's lip.
    if (y < 0.176 || y > 0.1895 || rad < 0.105 || rad > 0.335) continue;
    lo = Math.min(lo, rad);
    hi = Math.max(hi, rad);
  }
  return [lo, hi];
}

describe('T-34 road wheel', () => {
  for (const lod of [0, 1] as const) {
    const wheel = roadWheel(lod, R, green);
    it(`LOD${lod}: twelve ribs run from the hub flange to the rim`, () => {
      const [from, to] = ribReach(wheel);
      expect(from).toBeLessThan(0.12);
      expect(to).toBeGreaterThan(0.32);
    });
    it(`LOD${lod}: a hole between every two ribs, twelve in all`, () =>
      expect(holesRound(wheel, 0.236)).toBe(12));
  }
  it('counts none on a plain disc', () =>
    expect(
      holesRound(
        box({ size: [0.83, 0.17, 0.83], at: [0, 0, -0.415], color: hex('#4e5a2c') }),
        0.236,
      ),
    ).toBe(0));
});

describe('T-34 front mudguard', () => {
  /** Heights (lowest, highest) of the vertices in the last `depth` metres before the front edge. */
  const edge = (m: Mesh, depth: number): [number, number] => {
    const front = boundsOf(m).max[0];
    const z = Array.from({ length: m.positions.length / 3 }, (_, i) => i * 3)
      .filter((i) => (m.positions[i] ?? 0) > front - depth)
      .map((i) => m.positions[i + 2] ?? 0);
    return [Math.min(...z), Math.max(...z)];
  };
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: a level shelf to the hinge, a flap hanging two hands deep, never a point`, () => {
      const [foot, hinge] = edge(trackGuards(lod, green), 0.07);
      expect(hinge - foot).toBeGreaterThan(0.2);
      expect(PANNIER_Z - hinge).toBeLessThan(0.06);
    });
  it('fails the single sheet it replaced', () => {
    const sheet = planar({
      points: [
        [2.58, 0.9, 1],
        [2.58, 1.5, 1],
        [3, 1.5, 0.93],
        [3, 0.9, 0.93],
      ],
      color: green,
    });
    const [foot, hinge] = edge(sheet, 0.07);
    expect(hinge - foot).toBeLessThan(0.01);
  });
});
