// The arms as things that were weighed and held: the axe head weighs what the museum's does, the sword
// balances where a one-handed sword must, the `hand` socket is inside what the hand closes on, and no
// LOD shows a wall inside out, a crack or wood where the hole is.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  backViews,
  box,
  type CompiledAsset,
  defineAsset,
  dmath,
  inspect,
  type Mesh,
  massProperties,
  type Vec3,
} from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import { assertQaPass, compiled } from '@developerz.ai/ts23d/testing';
import { backOf } from '../_lib/backs.ts';
import { HILT } from './hilt.ts';
import { arming_sword, bearded_axe, round_shield } from './medieval_arms.ts';
import { SHIELD } from './shield-board.ts';

/** Middle of the grip, where the sword's own space has its shoulder at 0: the asset's origin. */
const HAND = (HILT.grip[0] + HILT.grip[1]) / 2;

const massOf = (a: CompiledAsset, part: string): number =>
  massProperties(a).parts.find((p) => p.name === part)?.mass ?? 0;

const meshOf = (a: CompiledAsset, part: string): Mesh => {
  const m = a.parts.find((p) => p.name === part)?.mesh;
  if (!m) throw new Error(`no mesh '${part}'`);
  return m;
};
const socketOf = (a: CompiledAsset, name: string): Vec3 => {
  const at = a.parts.find((p) => p.name === name)?.at;
  if (!at) throw new Error(`no socket '${name}'`);
  return at;
};

const corner = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];
const triangles = (m: Mesh): (readonly [Vec3, Vec3, Vec3])[] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => [
    corner(m, m.indices[t * 3] ?? 0),
    corner(m, m.indices[t * 3 + 1] ?? 0),
    corner(m, m.indices[t * 3 + 2] ?? 0),
  ]);
/** Metres from the X axis to the triangle, seen along X; 0 when it covers the axis. */
function offAxis(t: readonly [Vec3, Vec3, Vec3]): number {
  const edges = t.map((a, i) => [a, t[(i + 1) % 3] ?? a] as const);
  const turns = edges.map(([a, b]) => Math.sign(a[1] * b[2] - a[2] * b[1]));
  if (turns.every((s) => s > 0) || turns.every((s) => s < 0)) return 0;
  return Math.min(
    ...edges.map(([a, b]) => {
      const [y, z] = [b[1] - a[1], b[2] - a[2]];
      const s = -(a[1] * y + a[2] * z) / (y * y + z * z || 1);
      const k = Math.min(1, Math.max(0, s));
      return dmath.hypot(a[1] + k * y, a[2] + k * z);
    }),
  );
}

/** Metres from the socket out to the surface of `part`, in eight directions square to X; 0: none. */
function reach(a: CompiledAsset, part: string, socket: string): number[] {
  const at = socketOf(a, socket);
  const out = Array.from({ length: 8 }, () => 0);
  for (const t of triangles(meshOf(a, part)))
    t.forEach((p, i) => {
      const q = t[(i + 1) % 3] ?? p;
      if (p[0] > at[0] === q[0] > at[0]) return;
      const k = (at[0] - p[0]) / (q[0] - p[0]);
      const [y, z] = [p[1] + (q[1] - p[1]) * k - at[1], p[2] + (q[2] - p[2]) * k - at[2]];
      const way = Math.floor(((dmath.atan2(z, y) + Math.PI) / (2 * Math.PI)) * 8) % 8;
      out[way] = Math.max(out[way] ?? 0, dmath.hypot(y, z));
    });
  return out;
}

describe('medieval_arms', () => {
  for (const a of [arming_sword, bearded_axe, round_shield])
    it(`${a.name} passes QA at every LOD: size and mass of the piece it is after`, () => {
      assertQaPass(a);
    }, 120_000);

  it('keeps its colours when an engine switches LODs', () => {
    // The shield's back at LOD1 (8.9): the shadow of a joint ran out over half the plank. The axe's haft
    // at LOD2 (8.0): brown all along, for its rings stand in the dark of the hand and of the head.
    for (const a of [arming_sword, bearded_axe, round_shield])
      for (const { lod, apart } of lodColour(([0, 1, 2] as const).map((l) => compiled(a, l))))
        expect({ asset: a.name, lod, near: apart < 3 }).toEqual({ asset: a.name, lod, near: true });
  });

  it('forges the axe head to its 591 g', () => {
    const head = massOf(compiled(bearded_axe, 0), 'head');
    expect(Math.abs(head / 0.591 - 1)).toBeLessThan(0.05);
  });

  it('balances the sword 10 to 15 cm in front of the guard', () => {
    const sword = massProperties(compiled(arming_sword, 0));
    const balance = sword.centerOfMass[0] - (HILT.guardX - HAND);
    expect(balance).toBeGreaterThan(0.1);
    expect(balance).toBeLessThan(0.15);
  });

  it('puts the hand socket where a hand closes round the grip', () => {
    const held: readonly (readonly [Asset, string])[] = [
      [arming_sword, 'grip'],
      [bearded_axe, 'haft'],
    ];
    for (const [asset, part] of held) {
      for (const way of reach(compiled(asset, 0), part, 'hand')) {
        expect(way).toBeGreaterThan(0.009);
        expect(way).toBeLessThan(0.023);
      }
    }
  });

  it('turns the back of the axe eye outwards at every LOD', () => {
    for (const lod of [0, 1, 2] as const) {
      // The edge looks to −Y, so whatever stands behind the haft is the wall of the eye.
      const wall = triangles(meshOf(compiled(bearded_axe, lod), 'head')).flatMap(([a, b, c]) => {
        const [u, v] = [b, c].map((p) => [p[0] - a[0], p[1] - a[1], p[2] - a[2]]);
        const [ux = 0, uy = 0, uz = 0] = u ?? [];
        const [vx = 0, vy = 0, vz = 0] = v ?? [];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
        const [y, z] = [(a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
        // Not the slanted rims above and below, which look along the haft.
        const side = Math.abs(n[0]) < 0.5 * dmath.hypot(n[1], n[2]);
        return y > 0 && side ? [n[1] * y + n[2] * z] : [];
      });
      expect(wall.length).toBeGreaterThan(3);
      expect(wall.filter((out) => out <= 0).length).toBe(0);
    }
  });

  it('keeps the sockets that strike on the metal at every LOD', () => {
    const struck: readonly (readonly [Asset, string, string])[] = [
      [arming_sword, 'blade', 'edge'],
      [arming_sword, 'blade', 'tip'],
      [bearded_axe, 'head', 'edge'],
      [round_shield, 'boss', 'boss_tip'],
    ];
    for (const [asset, part, socket] of struck)
      for (const lod of [0, 1, 2] as const) {
        const a = compiled(asset, lod);
        const probe = defineAsset({
          name: 'probe',
          kind: 'prop',
          budget: { triangles: [99999, 99999, 99999] },
          build(ctx) {
            ctx.part('metal', meshOf(a, part));
            const at = socketOf(a, socket);
            ctx.part('point', box({ size: [1e-4, 1e-4, 1e-4], at, color: [1, 1, 1] }));
          },
        });
        const off = inspect(compiled(probe, 0)).distance('point', 'metal');
        expect({ socket, lod, near: off < 0.002 }).toEqual({ socket, lod, near: true });
      }
  });

  it('closes the pommel round: no crack where its first and last points meet', () => {
    const m = meshOf(compiled(arming_sword, 0), 'pommel');
    const seam = new Map<number, number[]>();
    for (let i = 0; i < m.positions.length / 3; i++) {
      const [x, y, z] = corner(m, i);
      // The seam points at the grip, on y = 0; what lies behind the wheel is the peened tang.
      if (Math.abs(y) > 1e-7 || x < HILT.pommel.x - HAND) continue;
      const row = Math.round(z * 1e6);
      seam.set(row, [...(seam.get(row) ?? []), x]);
    }
    const wide = [...seam.values()].map((xs) => Math.max(...xs) - Math.min(...xs));
    expect(wide.length).toBeGreaterThan(8);
    expect(Math.max(...wide)).toBeLessThan(1e-6);
  });

  it('cuts the planks of the shield to the hole: no wood across the opening', () => {
    for (const lod of [0, 1] as const) {
      const all = triangles(meshOf(compiled(round_shield, lod), 'board'));
      const depth = (t: readonly Vec3[]): number =>
        Math.max(...t.map((p) => p[0])) - Math.min(...t.map((p) => p[0]));
      // The wall of the hole runs through the board, the bare back lies flat behind it.
      const hole = Math.min(...all.filter((t) => depth(t) > 0.007).map(offAxis));
      const flat = all.filter((t) => depth(t) < 0.002 && t.every((p) => p[0] < 0));
      expect(hole).toBeWithin(0.06, SHIELD.hole);
      // Up to the edge of the hole and no further: a back that is missing fails too.
      expect(Math.min(...flat.map(offAxis))).toBeWithin(hole - 1e-5, hole + 1e-3);
    }
  });

  it('leaves a fist its room behind the boss of the shield', () => {
    const shield = compiled(round_shield, 0);
    const boss = shield.parts.find((p) => p.name === 'boss')?.mesh;
    let inside = 1;
    for (let i = 0; boss && i < boss.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = boss.positions.subarray(i, i + 3);
      if (dmath.hypot(y, z) < 0.02 && x > 0) inside = Math.min(inside, x);
    }
    // The start value, 1, is a boss with nothing over the hole.
    expect(inside).toBeWithin(0.055, 0.1);
  });
});

describe('the shield’s stitching', () => {
  it('shows its thread, not the back of it: every stitch was sewn inside out', () => {
    const near = compiled(round_shield, 0);
    for (const v of backViews(near)) expect([v.view, v.share < 0.004]).toEqual([v.view, true]);
    expect(backOf(near, 'rim', 0.0008)).toBeLessThan(0.00005);
  }, 120_000);
});
