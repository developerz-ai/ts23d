// The sunlance carbine, in its own frame: the pistol grip's axis is +Z through the origin, the
// barrel runs toward +X above it. Side profiles cut from plate (a shouldered stock, a stepped
// receiver, a raked magazine), a ribbed shroud the left hand holds, an amber sunstone cell on top.

import {
  box,
  cylinder,
  type Lod,
  type Mesh,
  merge,
  prism,
  sweep,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { peak, without } from '../_lib/rts/far-marks.ts';
import { BRASS, GLOW, IRON, LEATHER, SLATE, tube } from '../_lib/rts/style.ts';

/** Grip radius: what the right fist closes round. */
export const HANDLE_R = 0.019;

/** The barrel shroud: x0..x1 along the barrel at height z, tapering. */
export const SHROUD = { x0: 0.26, x1: 0.58, z: 0.105, r0: 0.03, r1: 0.027 } as const;
/** Shroud radius at local x. */
export const shroudR = (x: number): number =>
  SHROUD.r0 + ((SHROUD.r1 - SHROUD.r0) * (x - SHROUD.x0)) / (SHROUD.x1 - SHROUD.x0);
/** Where along the shroud the left glove holds it. */
export const HOLD_X = 0.335;
/** The muzzle, where the flash starts. */
export const MUZZLE: Vec3 = [0.72, 0, SHROUD.z];

export interface Carbine {
  readonly body: Mesh;
  /** The barrel shroud, what the left hand holds. */
  readonly shroud: Mesh;
  readonly grip: Mesh;
  /** The glowing cell, and the sling: near LODs only. */
  readonly cell: Mesh;
  readonly sling: Mesh | null;
}

const RECEIVER: readonly Vec2[] = [
  [-0.09, 0.055],
  [0.05, 0.045],
  [0.22, 0.05],
  [0.28, 0.075],
  [0.28, 0.13],
  [0.24, 0.145],
  [-0.05, 0.145],
  [-0.09, 0.13],
];
const STOCK: readonly Vec2[] = [
  [-0.33, -0.01],
  [-0.3, -0.015],
  [-0.2, 0.05],
  [-0.08, 0.062],
  [-0.08, 0.125],
  [-0.33, 0.118],
];
const MAGAZINE: readonly Vec2[] = [
  [0.095, 0.06],
  [0.075, -0.075],
  [0.135, -0.085],
  [0.165, 0.06],
];
/** Far away: receiver and stock as one plate. */
const FAR: readonly Vec2[] = [
  [-0.33, -0.01],
  [0.28, 0.05],
  [0.28, 0.14],
  [-0.33, 0.12],
];

export function carbine(lod: Lod): Carbine {
  const plate = (profile: readonly Vec2[], depth: number, color: Vec3): Mesh =>
    prism({ profile, depth, plane: 'xz', color });
  const grip = sweep({
    // Never 4-sided: a square grip measures a different Ø at every heading (D310).
    section: { radius: HANDLE_R, segments: lod === 2 ? 6 : 12 },
    path: [
      [0, 0, -0.07],
      [0, 0, 0.06],
    ],
    color: LEATHER,
    // Far away both ends are inside the receiver and the fist.
    caps: lod < 2,
  });
  // Far away shroud and barrel are one taper to the muzzle, as thick in the left fist as near.
  const [grasp, muzzle] = [shroudR(HOLD_X), 0.017];
  const root = grasp + ((grasp - muzzle) * (HOLD_X - SHROUD.x0)) / (MUZZLE[0] - HOLD_X);
  const shroud = tube(
    lod,
    [SHROUD.x0, 0, SHROUD.z],
    [lod === 2 ? MUZZLE[0] : SHROUD.x1, 0, SHROUD.z],
    lod === 2 ? root : SHROUD.r0,
    lod === 2 ? muzzle : SHROUD.r1,
    SLATE,
  );
  if (lod === 2)
    return {
      // Its front end is inside the shroud.
      body: without(plate(FAR, 0.05, IRON), ({ n }) => n[0] > 0.9),
      shroud,
      grip,
      cell: peak(
        [
          [0.09, -0.024, 0.13],
          [0.19, -0.024, 0.13],
          [0.19, 0.024, 0.13],
          [0.09, 0.024, 0.13],
        ],
        [0.14, 0, 0.185],
        GLOW,
      ),
      sling: null,
    };
  const body: Mesh[] = [
    plate(RECEIVER, 0.05, IRON),
    plate(STOCK, 0.04, SLATE),
    plate(MAGAZINE, 0.032, SLATE),
    tube(1, [0.56, 0, SHROUD.z], [0.7, 0, SHROUD.z], 0.0145, 0.0145, IRON),
    tube(1, [0.68, 0, SHROUD.z], [MUZZLE[0], 0, SHROUD.z], 0.02, 0.022, BRASS),
    box({ size: [0.025, 0.01, 0.045], at: [0.53, 0, 0.128], color: BRASS }),
  ];
  if (lod === 0) {
    // Butt plate, cooling ribs, trigger guard, bolt handle.
    body.push(box({ size: [0.014, 0.046, 0.14], at: [-0.335, 0, -0.018], color: IRON }));
    for (let i = 0; i < 4; i++) {
      // Ahead of the hand that holds it.
      const x = 0.405 + i * 0.045;
      body.push(
        tube(
          1,
          [x, 0, SHROUD.z],
          [x + 0.016, 0, SHROUD.z],
          shroudR(x) + 0.005,
          shroudR(x) + 0.005,
          IRON,
        ),
      );
    }
    body.push(
      sweep({
        section: { radius: 0.004, segments: 4 },
        path: [
          // From inside the grip.
          [0.012, 0, 0.002],
          [0.05, 0, -0.012],
          [0.08, 0, 0.01],
          [0.082, 0, 0.05],
        ],
        color: IRON,
      }),
      box({ size: [0.016, 0.03, 0.012], at: [0.13, -0.036, 0.105], color: BRASS }),
    );
  }
  return {
    body: merge(body),
    shroud,
    grip,
    cell: cylinder({
      radius: 0.017,
      length: 0.075,
      segments: lod === 0 ? 12 : 8,
      axis: 'x',
      at: [0.14, 0, 0.153],
      color: GLOW,
    }),
    // Leather sling from the stock's heel, sagging behind the grip, to a swivel under the shroud.
    sling: sweep({
      section: { radius: 0.0085, segments: 4 },
      path: [
        [-0.29, 0, 0.0],
        [-0.16, 0, -0.1],
        [0.02, 0, -0.15],
        [0.24, 0, -0.09],
        [0.43, 0, 0.078],
      ],
      color: LEATHER,
      caps: true,
    }),
  };
}
