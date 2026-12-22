// The left foot: an ankle block with a slewing ring under it (node `foot_*`), and the sole that turns on
// the ring (node `sole_*`): two rocker pads across the machine, joined by a frame, reaching inwards
// under the load. Space: ankle pin at the origin, sole at −LEG.ankle, inside of the machine −Y.

import { type Mesh, merge, place, prism, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { bolts, circleY, pin } from './fittings.ts';
import { block, COLOR, type Corner, coat, grimy, plate, turned } from './kit.ts';
import { CHECKER, STEEL } from './materials.ts';
import { FOOT, LEG, type Lod } from './plan.ts';

const GROUND = -LEG.ankle;
const RING = GROUND + 0.135;
/** Ankle ram's pin on the heel lever, from the ankle: plan.ts has it in asset space. */
const LEVER = [-0.27, -0.01] as const;

const splashed = (strength: number) => grimy(LEG.ankle, 0.42, strength);

export function ankle(lod: Lod): Mesh {
  const paint = { color: COLOR.frame, lod, dirt: splashed(0.9) };
  const lug: Corner[] = [
    [0.12, 0.12, 0.11],
    [0.21, RING + 0.055, 0.05],
    [0.21, RING + 0.02, 0],
    [-0.21, RING + 0.02, 0],
    [LEVER[0] - 0.07, LEVER[1] - 0.07, 0.06],
    [LEVER[0] - 0.07, LEVER[1] + 0.07, 0.06],
    [-0.12, 0.12, 0.13],
  ];
  const cheeks = ([1, -1] as const).map((s) =>
    plate({ ...paint, outline: lug, thick: 0.03, y: s * 0.075, bevel: 0.006 }),
  );
  const body = [
    block([0.17, 0.12, 0.16], [0.02, 0, -0.05], paint),
    turned(
      [
        [0.105, -0.15],
        [0.105, 0.15],
      ],
      [0, 0, 0],
      { ...paint, segments: [26, 12, 8] },
    ),
    // The spigot the ring turns on.
    turned(
      [
        [0.13, RING - 0.03],
        [0.13, RING + 0.03],
      ],
      [0, 0, 0],
      { ...paint, axis: 'z', segments: [20, 10, 6] },
    ),
    pin([0, 0, 0], 0.046, 0.21, lod),
    pin([LEVER[0], 0, LEVER[1]], 0.026, 0.1, lod),
  ];
  const ring = turned(
    lod === 0
      ? [
          [0.235, RING + 0.004],
          [0.24, RING + 0.01],
          [0.24, RING + 0.032],
          [0.232, RING + 0.038],
        ]
      : [
          [0.24, RING + 0.004],
          [0.24, RING + 0.036],
        ],
    [0, 0, 0],
    { ...paint, axis: 'z', segments: [40, 16, 8] },
  );
  const heads = bolts(
    circleY([0, 0, 0], 0.21, lod === 0 ? 14 : 0, 0.22).map(
      ([x, , y]): Vec3 => [x, y, RING + 0.037],
    ),
    0.024,
    'z',
    { lod },
  );
  return merge([...cheeks, ...body, ring, ...heads]);
}

/** One pad across the machine: flat in the middle, turned up at toe and heel like a sled. */
function pad(x: number, out: 1 | -1, lod: Lod): Mesh[] {
  const wide = FOOT.inner + FOOT.outer;
  const middle = (FOOT.outer - FOOT.inner) / 2;
  const top = GROUND + 0.03;
  // `out` points to the end of the foot; the upturn is there.
  const p = (d: number, z: number): Vec2 => [x + out * d, z];
  const profile = [
    p(-0.15, top),
    p(0.07, top),
    p(0.13, top + 0.018),
    p(0.17, top + 0.075),
    p(0.148, top + 0.088),
    p(0.112, top + 0.046),
    p(0.06, top + 0.026),
    p(-0.15, top + 0.026),
  ];
  const paint = { color: COLOR.frame, lod, dirt: splashed(1.1) };
  const shoe = coat(
    prism({
      profile: out > 0 ? profile : [...profile].reverse(),
      depth: wide,
      plane: 'xz',
      color: [1, 1, 1],
    }),
    { ...paint, board: CHECKER, spread: lod + 1, color: COLOR.steel },
  );
  const lift = (m: Mesh): Mesh => place(m, { at: [0, middle, 0] });
  const cleats = ([-0.115, -0.03, 0.055] as const).map((d) =>
    coat(
      prism({
        profile: [
          [x + d - 0.02, top + 0.002],
          [x + d - 0.012, GROUND],
          [x + d + 0.012, GROUND],
          [x + d + 0.02, top + 0.002],
        ],
        depth: wide - 0.05,
        plane: 'xz',
        color: [1, 1, 1],
      }),
      { color: COLOR.steel, lod, board: STEEL, dirt: splashed(0.8) },
    ),
  );
  return [lift(shoe), ...cleats.map(lift)];
}

/** A tapered beam lying along X between the pads at `y`. */
function runner(y: number, lod: Lod): Mesh {
  const low = GROUND + 0.05;
  return plate({
    color: COLOR.frame,
    lod,
    dirt: splashed(1),
    outline: [
      [0.5, low, 0.01],
      [0.5, low + 0.05, 0.02],
      [0.24, RING - 0.004, 0.06],
      [-0.24, RING - 0.004, 0.06],
      [-0.5, low + 0.05, 0.02],
      [-0.5, low, 0.01],
    ],
    windows: [
      [
        [0.34, low + 0.022, 0.01],
        [0.23, low + 0.055, 0.012],
        [0.12, low + 0.055, 0.012],
        [0.12, low + 0.022, 0.01],
      ],
      [
        [-0.12, low + 0.022, 0.01],
        [-0.12, low + 0.055, 0.012],
        [-0.23, low + 0.055, 0.012],
        [-0.34, low + 0.022, 0.01],
      ],
    ],
    thick: 0.022,
    y,
  });
}

export function sole(lod: Lod): Mesh {
  const paint = { color: COLOR.frame, lod, dirt: splashed(1) };
  const table = turned(
    [
      [0.25, GROUND + 0.05],
      [0.25, RING - 0.006],
      [0.236, RING],
    ],
    [0, 0, 0],
    { ...paint, axis: 'z', segments: [40, 16, 8] },
  );
  const deck = block([0.54, 0.5, 0.016], [0, -0.44, RING - 0.012], {
    ...paint,
    board: CHECKER,
    spread: lod + 1,
    color: COLOR.steel,
  });
  return merge([
    ...pad(FOOT.front - 0.17, 1, lod),
    ...pad(FOOT.rear + 0.17, -1, lod),
    ...[0.2, -0.2, -0.68].map((y) => runner(y, lod)),
    table,
    deck,
  ]);
}
