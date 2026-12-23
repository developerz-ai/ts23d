// Mud splashed up the crate's lowest boards and its corner posts: on their own faces and grain, in the
// colour each has there after it has weathered, and gone at a ragged edge. It was one sheet in front of
// the battens before, clear of the boards, and hid the braces' feet.

import { hex, type Mesh, merge, type Vec3 } from '@developerz.ai/ts23d';
import { moved, stainOn, type Wall, wallOf } from '../_lib/finish/stains.ts';
import { boardUv, LONG_BOARDS } from '../_lib/wood/long-boards.ts';
import { BATTEN, PLANK, PROUD, plankAt, type Size, WIDE } from './crate-far.ts';
import { SAWN, sawnUv } from './sawn.ts';

const MUD = hex('#4a3d2f');
/** How high it splashes, m. */
export const SPLASH = 0.15;
/** Off the wood, m. */
const LIFT = 0.0006;

/** `c` at height `z`, muddy at the foot and clean from `top` up. */
const muddy = (c: Vec3, z: number, top: number): Vec3 => {
  const k = 0.85 * Math.max(0, 1 - z / top);
  return [c[0] + (MUD[0] - c[0]) * k, c[1] + (MUD[1] - c[1]) * k, c[2] + (MUD[2] - c[2]) * k];
};

/** `m` muddy from its foot to `top`. */
export function soiled(m: Mesh, top: number): Mesh {
  const colors = new Float32Array(m.colors);
  for (let v = 0; v < colors.length; v += 3) {
    const here: Vec3 = [colors[v] ?? 0, colors[v + 1] ?? 0, colors[v + 2] ?? 0];
    colors.set(muddy(here, m.positions[v + 2] ?? 0, top), v);
  }
  return { ...m, colors };
}

/** The weathered crate with its splashes, `board`: height of its lowest boards. */
export function splashed(crate: Mesh, [X, Y, Z]: Size, board: number, lod: 0 | 1): Mesh {
  // Splashes, not a tide line: high ones and low ones side by side, and no side like the next.
  const drops = [
    1, 0.45, 0.72, 0.38, 0.95, 0.62, 0.34, 0.8, 0.5, 0.9, 0.42, 0.66, 0.36, 0.85, 0.55,
  ];
  const tops = (first: number): number[] =>
    lod === 0
      ? Array.from({ length: 12 }, (_, i) => drops[(first + i) % drops.length] ?? 1)
      : [1, 0.6, 1];
  const stain = (wall: Wall, wide: number, heights: readonly number[]): Mesh =>
    stainOn(crate, wall, wide, heights, MUD);
  const stains = ([1, -1] as const).flatMap((side) =>
    [false, true].flatMap((turned) => {
      const [deep, wide] = turned ? [Y, X] : [X, Y];
      // The boards of the ends stand between those of the long sides.
      const w = wide - 2 * PROUD - (turned ? 0 : 0.04);
      const x = deep / 2 + LIFT;
      const plank: Wall = {
        ...wallOf({ side, turned, x: x - PROUD, w, h: board }, LONG_BOARDS, PLANK),
        // The grain of the board beneath.
        uv: (a, z) =>
          boardUv(plankAt(0, side, turned), turned ? -a * side : a * side, z / board, board),
      };
      const post: Wall = {
        ...wallOf({ side, turned, x, w: WIDE, h: Z }, SAWN, BATTEN),
        uv: (a, z) => sawnUv(20, boardUv(20, z, a / WIDE + 0.5, WIDE)),
      };
      return [
        stain(
          plank,
          wide - 2 * WIDE,
          tops((side > 0 ? 0 : 4) + (turned ? 7 : 0)).map((k) => k * SPLASH),
        ),
        ...[-1, 1].map((end) => {
          const off = (end * (wide - WIDE)) / 2;
          // Between the post's chamfers.
          return stain(moved(post, turned ? [off, 0, 0] : [0, off, 0]), WIDE - 0.009, [
            SPLASH,
            SPLASH,
          ]);
        }),
      ];
    }),
  );
  return merge([crate, ...stains]);
}
