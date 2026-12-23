// The river check looks at the tile as it is put together. Failure first: it read each part in its own
// frame, so a wood moved over the water with `at` passed, and one moved off it failed.

import { expect, it } from 'bun:test';
import {
  compile,
  defineAsset,
  heightfield,
  type Mesh,
  merge,
  type Vec3,
} from '@developerz.ai/ts23d';
import { buried, riverShows } from './river-shows.ts';
import { waterSurface } from './water.ts';

const RECT = [-300, -300, 300, 300] as const;
const flat = (y0: number, y1: number, z: number): Mesh =>
  heightfield({ rect: [-300, y0, 300, y1], cells: [1, 1], height: () => z, color: [0, 0.2, 0] });
const water = waterSurface(
  {
    path: [
      [-300, 0],
      [300, 0],
    ],
    width: () => 14,
    level: () => 100,
  },
  {
    rect: RECT,
    step: 20,
    lift: 0.5,
    ground: () => 100,
    deep: [0, 0, 1],
    shallow: [0, 1, 1],
  },
);
/** What the check says of `woods`, each built somewhere and moved by `at`. */
const says = (
  name: string,
  woods: Readonly<Record<string, { mesh: Mesh; at?: Vec3 }>>,
  ground = flat(-300, 300, 95),
): readonly string[] =>
  riverShows(
    'river',
    'terrain',
  )(
    compile(
      defineAsset({
        name,
        kind: 'terrain',
        budget: { triangles: [100_000, 100_000, 100_000] },
        build(ctx) {
          ctx.part('terrain', ground);
          ctx.part('river', water);
          for (const [part, { mesh, at }] of Object.entries(woods))
            ctx.part(part, mesh, at ? { at } : {});
        },
      }),
    ),
  ).map((f) => f.message);
/** The same of one wood 5 m over the water, built from `y0` to `y1`. */
const said = (name: string, y0: number, y1: number, at: Vec3): readonly string[] =>
  says(name, { forest: { mesh: flat(y0, y1, 105), at } });

it('sees a wood that was moved over the water', () => {
  expect(said('moved_over', 100, 200, [0, -150, 0]).join()).toMatch(/'forest' lies over 100\.0 %/);
  expect(said('built_over', -50, 50, [0, 0, 0]).join()).toMatch(/'forest' lies over 100\.0 %/);
}, 120_000);

it('lets one be that was moved off it', () => {
  expect(said('moved_off', -50, 50, [0, 150, 0])).toEqual([]);
}, 120_000);

/** A slab over 0.6 % of the river's length from `x` on, `over` metres above the water. */
const slab = (x: number, over = 0.01): Mesh =>
  heightfield({
    rect: [x, -20, x + 3.6, 20],
    cells: [1, 1],
    height: () => 100.5 + over,
    color: [0, 0.2, 0],
  });

it('adds up what several parts cover, and says how much of it is whose', () => {
  // Failure first: each was within the 1 % on its own, and so was the next, however many there were.
  const two = says('two_slabs', { near: { mesh: slab(-100) }, far: { mesh: slab(100) } });
  expect(two).toHaveLength(2);
  expect(two[0]).toMatch(/'near' lies over 0\.6 %.*1\.2 % .* together/);
  expect(two[1]).toMatch(/'far' lies over 0\.6 %.*1\.2 % .* together/);
  expect(says('one_slab', { near: { mesh: slab(-100) } })).toEqual([]);
  // With a hump of the ground, itself within the 1 %, it is as much.
  const hump = merge([flat(-300, 300, 95), slab(100)]);
  expect(says('hump', {}, hump)).toEqual([]);
  const said = says('hump_and_slab', { near: { mesh: slab(-100) } }, hump);
  expect(said.join()).toMatch(/^'near' lies over 0\.6 %.*1\.2 % .* together/);
}, 120_000);

it('counts water under two layers once, in one part or in two', () => {
  const both = merge([slab(-100), slab(-100, 0.02)]);
  expect(buried(both, water)).toBeCloseTo(0.006, 6);
  expect(says('two_layers', { near: { mesh: both } })).toEqual([]);
  expect(
    says('two_parts', { near: { mesh: slab(-100) }, over: { mesh: slab(-100, 0.02) } }),
  ).toEqual([]);
}, 120_000);
