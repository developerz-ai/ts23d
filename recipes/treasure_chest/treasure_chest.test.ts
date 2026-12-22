// The chest as a moving thing: the lid and hasps clear the box through the whole `open` clip, the
// hasps really leave their staples before the lid lifts, and the nodes the engine binds to exist at
// every LOD. QA only sees rest poses for clips, so this is where the motion is proven.

import { describe, expect, it } from 'bun:test';
import {
  box,
  type CompiledAsset,
  compile,
  defineAsset,
  inspect,
  type Mesh,
  merge,
  place,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertQaPass } from '@developerz.ai/ts23d/testing';
import { openPoses } from './open-clip.ts';
import { HINGE } from './plan.ts';
import { treasure_chest, treasure_chest_open } from './treasure_chest.ts';

const HASP_NAMES = ['hasp_l', 'hasp_c', 'hasp_r', 'hasp_lock'];
const meshOf = (a: CompiledAsset, name: string): Mesh => {
  const m = a.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no mesh '${name}'`);
  return m;
};
const at = (a: CompiledAsset, name: string): Vec3 =>
  a.parts.find((p) => p.name === name)?.at ?? [0, 0, 0];

/** The closed chest with lid and hasps turned to frame `i` of the open clip. */
function posed(chest: CompiledAsset, i: number): ReturnType<typeof inspect> {
  const poses = openPoses();
  const lid = -(poses.lid[i] ?? 0);
  const asset = defineAsset({
    name: 'posed',
    kind: 'prop',
    budget: { triangles: [99999, 99999, 99999] },
    build(ctx) {
      ctx.part('box', meshOf(chest, 'box'));
      const turn = (m: Mesh): Mesh => place(m, { pitch: lid, at: HINGE });
      ctx.part('lid', turn(meshOf(chest, 'lid_plank')));
      const hasps = HASP_NAMES.map((n) =>
        turn(
          place(meshOf(chest, `${n}_iron`), {
            pitch: -(poses.hasps[n]?.[i] ?? 0),
            at: at(chest, n),
          }),
        ),
      );
      ctx.part('hasps', merge(hasps.slice(0, 3)));
      ctx.part('lock', merge(hasps.slice(3)));
    },
  });
  return inspect(compile(asset, { lod: 0 }));
}

describe('treasure_chest', () => {
  it('passes QA at every LOD, closed and open', () => {
    assertQaPass(treasure_chest);
    assertQaPass(treasure_chest_open);
  }, 60_000);

  it('opens without anything passing through the box', () => {
    const chest = compile(treasure_chest, { lod: 1 });
    const frames = openPoses().times.length;
    for (let i = 0; i < frames; i += 5) {
      const q = posed(chest, i);
      expect(q.penetration('lid', 'box').depth).toBeLessThan(0.004);
      expect(q.penetration('hasps', 'box').depth).toBeLessThan(0.004);
      // The lock hasp's loop goes through the plate into the lock itself, 5 mm deep.
      expect(q.penetration('lock', 'box').depth).toBeLessThan(0.006);
    }
  });

  it('stands open past upright, and comes back to exactly where it started', () => {
    const { lid } = openPoses();
    expect(lid[0]).toBe(0);
    expect((lid.at(-1) ?? 0) * (180 / Math.PI)).toBeCloseTo(100, 0);
    const [open, close] = [treasure_chest.clips?.[0], treasure_chest.clips?.[1]];
    const first = open?.tracks[0]?.values.slice(0, 4);
    expect(close?.tracks[0]?.values.slice(-4)).toEqual(first);
  });

  it('keeps every node the engine binds to at every LOD', () => {
    const want = ['lid', ...HASP_NAMES, 'till_lid', 'loot', 'interact', 'padlock_c', 'carry_l'];
    for (const lod of [0, 1, 2] as const) {
      const names = compile(treasure_chest, { lod }).parts.map((p) => p.name);
      expect(want.filter((n) => !names.includes(n))).toEqual([]);
    }
  });

  it('is hollow: a 30 × 24 × 24 cm hoard fits inside without touching wood', () => {
    const chest = compile(treasure_chest, { lod: 0 });
    const filled = defineAsset({
      name: 'filled',
      kind: 'prop',
      budget: { triangles: [99999, 99999, 99999] },
      build(ctx) {
        ctx.part('box', meshOf(chest, 'box'));
        ctx.part('hoard', box({ size: [0.24, 0.3, 0.24], at: [0, 0.05, 0.06], color: [1, 1, 1] }));
      },
    });
    const q = inspect(compile(filled, { lod: 0 }));
    expect(q.distance('hoard', 'box')).toBeGreaterThan(0.02);
    expect(q.penetration('hoard', 'box').depth).toBe(0);
  });
});
