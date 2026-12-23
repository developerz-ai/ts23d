// The walker from across a valley (LOD2): the same outline in under a thousand triangles, cut from the
// same pins and lengths. Bolts, hoses, glass and the inside of the cab are gone; the silhouette, the
// colours and every moving node stay.

import { lathe, type Mesh, merge, place, prism, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { hazard } from './ballast.ts';
import { HANGER } from './bridge.ts';
import { LOGS_AT } from './grapple.ts';
import { block, COLOR, coat } from './kit.ts';
import { BARK, LOG_END } from './materials.ts';
import { BRIDGE, FOOT, HIP, LEG, type Ram, SIDES } from './plan.ts';

const lod = 2;
const GLASS: Vec3 = [0.05, 0.075, 0.085];
/** What the near machine's roofs and lids average to. */
const dirt = (_: Vec3, n: Vec3): number => (n[2] > 0.6 ? 0.28 : 0);

/** A slab of `thick` along Y (or along X, for outlines in YZ). */
const slab = (
  profile: readonly Vec2[],
  thick: number,
  color: Vec3,
  y = 0,
  plane: 'xz' | 'yz' = 'xz',
): Mesh =>
  coat(place(prism({ profile, depth: thick, plane, color: [1, 1, 1] }), { at: [0, y, 0] }), {
    color,
    lod,
    dirt,
    hardAngle: 20,
  });
const brick = (size: Vec3, at: Vec3, color: Vec3): Mesh => block(size, at, { color, lod, dirt });

export function farBridge(): Mesh {
  const forks = SIDES.map((s) =>
    slab(
      [
        [0.16, HIP.z - 0.19],
        [0.33, BRIDGE.top],
        [-0.36, BRIDGE.top],
        [-0.82, 2.8],
        [-0.8, 2.6],
        [-0.16, HIP.z - 0.19],
      ],
      0.4,
      COLOR.frame,
      s * HIP.y,
    ),
  );
  return merge([
    ...forks,
    brick([0.55, 1.68, 0.43], [0, 0, (BRIDGE.low + BRIDGE.top) / 2], COLOR.frame),
    brick([0.5, 2.36, 0.09], [0, 0, BRIDGE.top + 0.045], COLOR.dark),
    brick([0.42, 0.72, 0.5], [0.43, 0, 2.62], COLOR.frame),
    brick([0.2, 0.2, 0.2], [0, 0, BRIDGE.low - 0.07], COLOR.frame),
  ]);
}

export function farCab(): Mesh {
  const side: Vec2[] = [
    [0.64, 1.8],
    [1.3, 1.8],
    [1.62, 2.3],
    [1.44, 3.28],
    [0.64, 3.32],
  ];
  const window: Vec2[] = [
    [0.73, 2.36],
    [1.53, 2.36],
    [1.39, 3.17],
    [0.73, 3.2],
  ];
  // One dark slab a little wider than the cab shows on both sides, another between them in front.
  const front: Vec2[] = [
    [1.3, 1.9],
    [1.608, 2.36],
    [1.632, 2.36],
    [1.47, 3.2],
    [1.3, 3.2],
  ];
  return merge([
    slab(side, 1.045, COLOR.body),
    slab(window, 1.055, GLASS),
    slab(front, 0.88, GLASS),
    brick([0.94, 1.1, 0.12], [1.04, 0, 3.37], COLOR.cream),
    brick([0.08, 0.86, 0.1], [1.49, 0, 3.43], [0.9, 0.86, 0.75]),
    // The mast is a thin dark rod; only the beacon on it is orange.
    brick([0.035, 0.035, 0.5], [0.72, -0.4, 3.66], COLOR.dark),
    brick([0.09, 0.09, 0.12], [0.72, -0.4, 3.96], COLOR.body),
  ]);
}

export const farPower = (): Mesh =>
  merge([
    slab(
      [
        [-0.42, 2.33],
        [-0.42, 3.0],
        [-1.2, 3.0],
        [-1.36, 2.84],
        [-1.36, 2.33],
      ],
      0.86,
      COLOR.body,
    ),
    brick([0.52, 0.88, 0.34], [-0.82, 0, 2.66], COLOR.dark),
    brick([0.5, 0.14, 0.36], [-0.86, -0.5, 2.45], COLOR.cream),
    brick([0.145, 0.7, 0.16], [-0.3475, 0, 2.6], COLOR.frame),
  ]);

export const farFan = (): Mesh => brick([0.06, 0.4, 0.4], [0, 0, 0], COLOR.dark);

export const farBattery = (): Mesh =>
  merge([
    slab(
      [
        [0.5, 0.0],
        [0.5, 0.58],
        [0.4, 0.68],
        [-0.4, 0.68],
        [-0.5, 0.58],
        [-0.5, 0.0],
      ],
      0.96,
      COLOR.cream,
    ),
    ...SIDES.flatMap((s) => hazard(s, lod)),
  ]);

export function farGrapple(): Mesh {
  const [, , top] = HANGER;
  const claw = SIDES.map((s) =>
    slab(
      (
        [
          [0.08, 1.78],
          [0.34, 1.78],
          [0.47, 1.2],
          [0.4, 0.86],
          [0.0, 0.77],
          [0.0, 0.8],
          [0.35, 0.93],
          [0.38, 1.16],
        ] as const
      ).map(([y, z]): Vec2 => [s * y, z]),
      0.14,
      COLOR.body,
      0,
      'yz',
    ),
  );
  return merge([
    ...claw,
    brick([0.2, 0.2, 0.36], [0, 0, top - 0.12], COLOR.dark),
    brick([0.26, 0.38, 0.38], [0, 0, top - 0.48], COLOR.frame),
  ]);
}

export const farLogs = (): Mesh =>
  merge(
    LOGS_AT.flatMap((o) => {
      const at: Vec3 = [o.ahead, o.y, o.z];
      const round = (profile: readonly Vec2[], caps: boolean): Mesh =>
        lathe({ profile, segments: 5, axis: 'x', caps, at, color: [1, 1, 1] });
      const bark = round(
        [
          [o.r * 1.02, -o.long / 2],
          [o.r * 1.02, o.long / 2],
        ],
        false,
      );
      const cut = [-1, 1].map((s) =>
        round(
          s > 0
            ? [
                [o.r * 1.02, o.long / 2],
                [0, o.long / 2 + 0.001],
              ]
            : [
                [0, -o.long / 2 - 0.001],
                [o.r * 1.02, -o.long / 2],
              ],
          false,
        ),
      );
      return [
        coat(bark, { color: [1, 1, 1], lod, board: BARK, spread: 2, hardAngle: 70 }),
        coat(merge(cut), { color: [0.8, 0.78, 0.74], lod, board: LOG_END }),
      ];
    }),
  );

/** Thigh and shin in their own spaces, as leg.ts builds them. */
export const farThigh = (): Mesh =>
  slab(
    [
      [0.15, 0.15],
      [0.28, -0.12],
      [0.27, -0.32],
      [0.12, -0.55],
      [0.14, -LEG.thigh - 0.13],
      [-0.14, -LEG.thigh - 0.13],
      [-0.13, -0.85],
      [-0.25, -0.64],
      [-0.17, -0.3],
      [-0.17, 0.15],
    ],
    0.25,
    COLOR.body,
  );

export const farShin = (): Mesh =>
  slab(
    [
      [0.13, 0.13],
      [0.12, -0.25],
      [0.23, -0.45],
      [0.09, -0.74],
      [0.11, -LEG.shin - 0.1],
      [-0.11, -LEG.shin - 0.1],
      [-0.08, -0.74],
      [-0.22, -0.37],
      [-0.14, 0.13],
    ],
    0.36,
    COLOR.body,
  );

export const farAnkle = (): Mesh =>
  merge([
    slab(
      [
        [0.11, 0.1],
        [0.21, -0.15],
        [-0.21, -0.15],
        [-0.34, -0.06],
        [-0.32, 0.06],
        [-0.11, 0.1],
      ],
      0.2,
      COLOR.frame,
    ),
    brick([0.42, 0.42, 0.05], [0, 0, -0.18], COLOR.frame),
  ]);

/** What the near feet average to. */
const MUDDY = { color: COLOR.frame, lod, dirt: () => 0.35 } as const;

export function farSole(): Mesh {
  const wide = FOOT.inner + FOOT.outer;
  const middle = (FOOT.outer - FOOT.inner) / 2;
  const low = -LEG.ankle;
  return merge([
    ...SIDES.map((s) =>
      block([0.32, wide, 0.06], [s * (FOOT.front - 0.16), middle, low + 0.03], MUDDY),
    ),
    block([0.62, 0.9, 0.08], [0, -0.28, low + 0.095], MUDDY),
  ]);
}

const stick = (r: number, from: number, to: number, color: Vec3): Mesh =>
  coat(
    lathe({
      profile: [
        [r, from],
        [r, to],
      ],
      segments: 4,
      axis: 'x',
      caps: true,
      color: [1, 1, 1],
    }),
    { color, lod, hardAngle: 60 },
  );
export const farBarrel = (r: Ram): Mesh => stick(r.bore * 1.05, -r.bore, r.barrel, COLOR.dark);
/** The knee's rod ends in plain sight on the front of the shin: without its eye it was a spike there. */
export const farRod = (r: Ram, length: number): Mesh => {
  const steel = stick(r.rod * 1.15, -length, r.bore * 0.8, [0.7, 0.72, 0.75]);
  return r.name === 'knee_ram'
    ? merge([steel, brick([0.17, 0.11, 0.15], [0, 0, 0], COLOR.frame)])
    : steel;
};
