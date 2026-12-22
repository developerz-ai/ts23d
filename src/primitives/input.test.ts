// Bad numbers a primitive must refuse with T3D_RECIPE_INVALID: each one used to build a mesh with
// NaN vertices, triangles without area or faces turned inside out.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, Ts23dError, type Vec2, type Vec3 } from '../core/index.ts';
import { box } from './box.ts';
import { heightfield } from './heightfield.ts';
import { lathe } from './lathe.ts';
import { loft } from './loft.ts';
import { sculpt } from './sculpt.ts';
import type { SculptEdit } from './sculpt-edit.ts';
import { extrudeSvg } from './svg-extrude.ts';
import { sweep } from './sweep.ts';
import { tiled } from './tiled.ts';

const color: Vec3 = [0.5, 0.5, 0.5];
const bad: Vec3 = [0, Number.NaN, 0];
const TANK: readonly Vec2[] = [
  [0.5, 0],
  [0.5, 1],
];
const face = { origin: [0, 0, 0], u: [2, 0, 0], v: [0, 0, 2], color } as const;
const ground = { rect: [0, 0, 1, 1], cells: [2, 2], color } as const;
const ring = (z: number): Vec3[] => [
  [0, 0, z],
  [1, 0, z],
  [0, 1, z],
];
const ARROW = '<svg viewBox="0 0 10 10"><path d="M1 1 L9 1 L9 9 L5 5 L1 9 Z"/></svg>';
const ball: SculptEdit = { shape: 'sphere', at: [0, 0, 0], size: 0.1 };
const clay = (e: SculptEdit): Mesh => sculpt({ edits: [ball, e], resolution: 0.02, color });
const field = (p: Vec3): number => dmath.hypot(p[0], p[1], p[2]) - 0.1;
const bounds: [Vec3, Vec3] = [
  [-0.11, -0.11, -0.11],
  [0.11, 0.11, 0.11],
];

const REFUSED: Record<string, () => Mesh> = {
  'box at': () => box({ size: [1, 1, 1], at: bad, color }),
  'short at': () => box({ size: [1, 1, 1], at: [0, 0] as unknown as Vec3, color }),
  'lathe at': () => lathe({ profile: TANK, segments: 8, at: bad, color }),
  'lathe creaseDeg': () => lathe({ profile: TANK, segments: 8, creaseDeg: Number.NaN, color }),
  'tiled uOffset': () => tiled({ ...face, uOffset: Number.NaN }),
  'tiled vOffset': () => tiled({ ...face, vOffset: Number.NaN }),
  'loft ring': () => loft({ rings: [ring(0), ring(Number.NaN)], color }),
  'heightfield height': () => heightfield({ ...ground, height: () => Number.NaN }),
  'heightfield skirt': () => heightfield({ ...ground, height: () => 1, skirt: Number.NaN }),
  'extrudeSvg depth': () =>
    extrudeSvg(ARROW, { depth: Number.POSITIVE_INFINITY, scale: 0.1, color }),
  'extrudeSvg at': () => extrudeSvg(ARROW, { depth: 1, at: bad, scale: 0.1, color }),
  'extrudeSvg bevel': () => extrudeSvg(ARROW, { depth: 3, bevel: 1, scale: 0.1, color }),
  'sweep section': () =>
    sweep({
      section: [
        [0, 0],
        [0.1, 0],
        [0.2, 0],
      ],
      path: [
        [0, 0, 0],
        [0, 0, 1],
      ],
      color,
    }),
  'sculpt at': () => clay({ ...ball, at: bad }),
  'sculpt to': () => clay({ shape: 'capsule', at: [0, 0, 0], to: bad, size: 0.1 }),
  'sculpt rotate': () => clay({ shape: 'roundBox', at: [0, 0, 0], size: 0.1, rotate: bad }),
  'sculpt round': () => clay({ shape: 'roundBox', at: [0, 0, 0], size: 0.1, round: -0.02 }),
  'sculpt field blend': () => clay({ field, bounds, blend: Number.NaN }),
  'sculpt group blend': () => clay({ group: [ball], blend: -0.02 }),
  'sculpt lipschitz': () => clay({ field, bounds, lipschitz: Number.NaN }),
};

describe('primitives refuse input that breaks geometry', () => {
  for (const [name, build] of Object.entries(REFUSED))
    it(name, () => {
      try {
        build();
      } catch (e) {
        expect(e).toBeInstanceOf(Ts23dError);
        expect(String(e)).toContain('T3D_RECIPE_INVALID');
        // The message names the option, and the fix is there.
        expect(String(e)).toContain(name.split(' ').at(-1) ?? name);
        return;
      }
      throw new Error(`${name} built a mesh`);
    });

  it('takes the same calls with good numbers', () => {
    expect(clay({ field, bounds, blend: 0.02, lipschitz: 1 }).indices.length).toBeGreaterThan(0);
    expect(clay({ group: [ball], blend: 0.02 }).indices.length).toBeGreaterThan(0);
    const ok = extrudeSvg(ARROW, { depth: 3, bevel: 0.05, scale: 0.1, color });
    expect(ok.indices.length).toBeGreaterThan(0);
    expect(tiled({ ...face, uOffset: -0.3, vOffset: -0.2 }).indices.length).toBeGreaterThan(0);
  });
});

it('a skirt emits no wall triangle without area where the terrain meets its base', () => {
  // Flat on the base: no wall. A slope off one edge: that edge none, the far one two quads, each
  // side a triangle and a quad.
  for (const [height, walls] of [
    [(): number => 0, 0],
    [(x: number): number => x, 10],
    [(x: number): number => -x, 10],
  ] as const) {
    const m = heightfield({ ...ground, height, skirt: 0 });
    expect(m.indices.length / 3 - 2 * ground.cells[0] * ground.cells[1]).toBe(walls);
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = (m.indices[t + k] ?? 0) * 3;
        return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
      });
      const [ax = 0, ay = 0, az = 0] = a ?? [];
      const [ux, uy, uz] = [(b?.[0] ?? 0) - ax, (b?.[1] ?? 0) - ay, (b?.[2] ?? 0) - az];
      const [vx, vy, vz] = [(c?.[0] ?? 0) - ax, (c?.[1] ?? 0) - ay, (c?.[2] ?? 0) - az];
      const area2 = dmath.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      expect(area2).toBeGreaterThan(1e-6);
    }
  }
});
