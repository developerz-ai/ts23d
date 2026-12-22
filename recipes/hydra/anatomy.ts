// The hydra as a body plan: a low heavy trunk, a long tail, four weight-bearing legs and five necks,
// each neck carrying a head bone and a jaw bone. Every number is a design value scaled from the animals
// in README.md. Heads, jaws and feet are sculpted in `detail`, so head and jaw chains carry no swept skin.

import type { BodyPlanSpec, ChainSpec, IntendedCrease, Vec3 } from '@developerz.ai/ts23d';
import { aimed, rounded } from './aim.ts';
import { DESIGN, NECKS } from './design.ts';
import { headChain, jawChain, neckAimed } from './necks.ts';
import { bodyRelief, bodyTint, legRelief, legTint, tailRelief, tailTint } from './skin.ts';

/** A leg's dark side faces out and up; the left copy is authored, the right mirrors it. */
const OUTSIDE: Vec3 = [0, 0.75, 0.66];

const trunk: ChainSpec = {
  name: 'body',
  // The front end is the chest: it stays under the neck roots (x 0.83 to 0.9) and hangs a little.
  // Half a metre ahead of them it was a ball the necks grew round. It closes to a point under the
  // breastbone, because the scales fan out into a star on a flat end; the first step runs back
  // more than up, or the trunk's frame turns over and its spines grow from the belly.
  path: [
    [1.2, 0, 0.72],
    [1.12, 0, 0.78],
    [1.02, 0, 0.9],
    [0.86, 0, 1.0],
    [0.3, 0, 1.02],
    [-0.45, 0, 0.97],
    [-1.05, 0, 0.95],
    [-1.48, 0, 0.87],
  ],
  radius: [0.02, 0.2, 0.38, 0.48, 0.57, 0.55, 0.47, 0.28],
  links: 6,
  flatten: 0.92,
  // Scales are in the strip's normal map now, not the mesh: the rings only carry muscle and plates.
  detail: { rings: [10, 5, 2], sides: [72, 22, 12] },
  uvBands: 10,
  relief: bodyRelief,
  tint: bodyTint,
};

const tail: ChainSpec = {
  name: 'tail',
  parent: { chain: 'body', link: 5 },
  path: [
    [-1.32, 0, 0.9],
    [-2.0, 0.1, 0.62],
    [-2.72, 0.16, 0.42],
    [-3.38, 0.42, 0.24],
    [-3.92, 0.74, 0.11],
    [-4.26, 1.02, 0.07],
  ],
  radius: [0.29, 0.21, 0.145, 0.088, 0.042, 0.008],
  links: 12,
  bias: 1.15,
  flatten: 1.25,
  blend: 0.14,
  detail: { rings: [8, 3, 1], sides: [32, 12, 7] },
  uvBands: 5,
  relief: tailRelief,
  tint: tailTint,
};

const fore: ChainSpec = aimed(
  {
    name: 'fore',
    parent: { chain: 'body', link: 1 },
    repeat: { kind: 'mirror' },
    ...rounded(
      [
        [0.86, 0.14, 1.02],
        [0.84, 0.8, 0.72],
        [0.98, 0.9, 0.32],
        [1.3, 0.92, 0.08],
      ],
      [0.4, 0.27, 0.175, 0.118],
    ),
    links: 3,
    antiFold: true,
    blend: 0.16,
    detail: { rings: [11, 5, 2], sides: [34, 12, 7] },
    uvBands: 5,
    relief: legRelief,
    tint: legTint,
  },
  OUTSIDE,
).chain;

const hind: ChainSpec = aimed(
  {
    name: 'hind',
    parent: { chain: 'body', link: 4 },
    repeat: { kind: 'mirror' },
    ...rounded(
      [
        [-1.02, 0.27, 0.98],
        [-0.92, 0.9, 0.68],
        [-1.02, 1.04, 0.32],
        [-0.84, 1.07, 0.085],
      ],
      [0.47, 0.23, 0.165, 0.118],
    ),
    links: 3,
    antiFold: true,
    blend: 0.18,
    detail: { rings: [11, 5, 2], sides: [34, 12, 7] },
    uvBands: 5,
    relief: legRelief,
    tint: legTint,
  },
  OUTSIDE,
).chain;

export const HYDRA_SPEC: BodyPlanSpec = {
  name: 'hydra',
  length: DESIGN.trunk + DESIGN.tail,
  chains: [
    trunk,
    tail,
    fore,
    hind,
    ...Array.from({ length: NECKS }, (_, k) => neckAimed(k).chain),
    ...Array.from({ length: NECKS }, (_, k) => headChain(k)),
    ...Array.from({ length: NECKS }, (_, k) => jawChain(k)),
  ],
};

export const LEG_FEET = ['fore_l', 'fore_r', 'hind_l', 'hind_r'] as const;

/** Folds of the body that are meant: behind each bent hind knee, and where a neck's first bend
 *  leaves the shoulder. Each is one fold, in a region a fraction of the limb it sits on. */
export const BODY_CREASES: readonly IntendedCrease[] = [
  ...([1, -1] as const).flatMap((side) => [
    {
      name: `knee_back_${side > 0 ? 'l' : 'r'}`,
      part: 'body',
      at: [-1.04, side * 0.9, 0.53] as Vec3,
      radius: 0.14,
      why: 'the fold of skin behind a bent hind knee',
    },
    {
      name: `hock_${side > 0 ? 'l' : 'r'}`,
      part: 'body',
      at: [-0.88, side * 1.05, 0.45] as Vec3,
      radius: 0.14,
      why: 'the fold in front of the hock, where the heavy shin turns down into the foot',
    },
    {
      name: `elbow_${side > 0 ? 'l' : 'r'}`,
      part: 'body',
      at: [0.89, side * 0.71, 0.53] as Vec3,
      radius: 0.14,
      why: 'the fold of skin inside a bent elbow, under the thick upper arm',
    },
  ]),
  {
    name: 'hip_top',
    part: 'body',
    at: [-1.29, 0.37, 1.23],
    radius: 0.09,
    why: 'the shallow groove where the thigh muscle meets the back',
  },
  ...(
    [
      ['neck_fold_1', [1.07, -0.38, 1.65], 0.1],
      ['neck_fold_2', [1.07, -0.04, 1.6], 0.1],
      ['neck_fold_3', [1.1, 0.41, 1.61], 0.1],
      ['neck_fold_4', [1.1, 0.57, 1.26], 0.13],
    ] as const
  ).map(([name, at, radius]) => ({
    name,
    part: 'body',
    at: at as unknown as Vec3,
    radius,
    why: 'the fold on the inside of the first bend, where this neck leaves the shoulder',
  })),
];
