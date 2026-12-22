// The F-34 and its mount, in the gun's own frame (trunnion at the origin, bore along +X): the
// rolled strip that elevates between the turret's two cast cheeks, the bolted recoil housing on it
// and the plain, slightly tapered L/41.5 tube (Commons, T-34-76 RB2, RB5; Sevastopol G1).

import {
  cylinder,
  type Lod,
  lathe,
  type Mesh,
  merge,
  prism,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { black, greenDark } from './plan.ts';

/** Half width of the elevating strip; the cheeks start a finger's width outside it. */
export const STRIP_HALF = 0.255;
/** Radius of the cheeks about the trunnion line; the strip stands 1.5 cm proud of them. */
export const CHEEK_R = 0.27;
const STRIP_R = CHEEK_R + 0.015;
const HOUSING_HALF = 0.2;
/** Muzzle, metres ahead of the trunnion. */
export const MUZZLE = 2.37;
const LENGTH = 3.162;
const BORE = 0.0381;

/** Side view of the housing: deep at the strip, its nose cut back above the tube. */
const housing = (grow: number): Vec2[] => [
  [0.16, -0.17 - grow],
  [0.6 + grow, -0.13 - grow],
  [0.6 + grow, 0.03 + grow],
  [0.47, 0.19 + grow],
  [0.16, 0.19 + grow],
];

/** Domed bolt heads down each side plate, x and z. */
const BOLTS: readonly Vec2[] = [
  [0.3, 0.155],
  [0.42, 0.155],
  [0.545, 0.07],
  [0.3, -0.125],
  [0.42, -0.115],
  [0.55, -0.1],
];

export function mantlet(lod: Lod, paint: Vec3): Mesh {
  const face: Vec2[] = [
    [STRIP_R, -STRIP_HALF],
    [STRIP_R, STRIP_HALF],
  ];
  const strip = lathe({
    // Far, the cheeks hide its ends.
    profile: lod === 2 ? face : [[0, -STRIP_HALF], ...face, [0, STRIP_HALF]],
    segments: ([32, 16, 8] as const)[lod],
    axis: 'y',
    color: paint,
    caps: false,
  });
  const box = prism({ profile: housing(0), depth: 2 * HOUSING_HALF, plane: 'xz', color: paint });
  if (lod === 2) return merge([strip, box]);
  const parts = [strip, box];
  for (const s of [1, -1]) {
    // The armoured side plates overlap the housing's edge all round by a centimetre.
    parts.push(
      translate(prism({ profile: housing(0.01), depth: 0.022, plane: 'xz', color: paint }), [
        0,
        s * (HOUSING_HALF + 0.004),
        0,
      ]),
    );
    if (lod > 0) continue;
    for (const [x, z] of BOLTS)
      parts.push(
        translate(
          lathe({
            profile:
              s > 0
                ? [
                    [0.019, 0],
                    [0.017, 0.012],
                    [0, 0.016],
                  ]
                : [
                    [0, -0.016],
                    [0.017, -0.012],
                    [0.019, 0],
                  ],
            segments: 8,
            axis: 'y',
            color: greenDark,
            caps: false,
          }),
          [x, s * (HOUSING_HALF + 0.014), z],
        ),
      );
  }
  if (lod === 0)
    // Gunner's sight (left) and the coaxial DT (right): two bores through the strip.
    for (const [y, z, r] of [
      [0.232, 0.05, 0.015],
      [0.232, -0.02, 0.011],
      [-0.232, 0.03, 0.016],
    ] as const)
      parts.push(
        cylinder({
          radius: r,
          length: 0.02,
          segments: 8,
          axis: 'x',
          at: [Math.sqrt(STRIP_R * STRIP_R - z * z) - 0.006, y, z],
          color: black,
        }),
      );
  return merge(parts);
}

/** The tube, breech to muzzle: 3.162 m, the bore open at LOD0. */
export function barrel(lod: Lod, paint: Vec3): Mesh {
  const breech = MUZZLE - LENGTH;
  const profile: Vec2[] =
    lod === 0
      ? [
          [0.1, breech],
          [0.1, 0.1],
          [0.082, 0.5],
          [0.074, 0.62],
          [0.068, 1.3],
          [0.058, MUZZLE - 0.07],
          [0.062, MUZZLE - 0.062],
          [0.062, MUZZLE - 0.004],
          [0.058, MUZZLE],
          [BORE, MUZZLE],
          [BORE, MUZZLE - 0.25],
        ]
      : lod === 1
        ? [
            [0.1, breech],
            [0.1, 0.1],
            [0.074, 0.62],
            [0.058, MUZZLE],
          ]
        : [
            [0.08, breech],
            [0.06, MUZZLE],
            [0, MUZZLE],
          ];
  const tube = lathe({
    profile,
    segments: ([18, 10, 6] as const)[lod],
    axis: 'x',
    color: paint,
    caps: lod < 2,
  });
  if (lod > 0) return tube;
  // The bore ends in the dark.
  return merge([
    tube,
    cylinder({
      radius: BORE + 0.004,
      length: 0.01,
      segments: 10,
      axis: 'x',
      at: [MUZZLE - 0.25, 0, 0],
      color: black,
    }),
  ]);
}
