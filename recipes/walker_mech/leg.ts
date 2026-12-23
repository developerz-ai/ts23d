// Thigh and shin of the left leg, each in its own space: upper pin at the origin, the bone hanging down
// −Z, front +X, the outside of the machine +Y. Two plates on a box, open where a ram has its pin.
// The thigh runs inside the hip fork and the shin's fork, so nothing passes through anything.

import { dmath, type Mesh, merge, type Vec3 } from '@developerz.ai/ts23d';
import { bolts, circleY, pin } from './fittings.ts';
import { block, COLOR, type Corner, grimy, plate, turned } from './kit.ts';
import { shinLines, thighLines } from './leg-lines.ts';
import { STEEL } from './materials.ts';
import { HIP, LEG, type Lod } from './plan.ts';
import { scratches, weep } from './use.ts';

/** Plate centres from the leg's middle plane, and plate thickness. */
export const THIGH = { y: 0.112, thick: 0.026 } as const;
export const SHIN = { y: 0.168, thick: 0.026 } as const;

/** Ram pins on the two bones, as (down the bone, towards the front). */
const KNEE_RAM_ON_THIGH = [0.24, 0.19] as const;
const HIP_RAM_ON_THIGH = [0.62, -0.17] as const;
const KNEE_RAM_ON_SHIN = [0.52, 0.16] as const;
const ANKLE_RAM_ON_SHIN = [LEG.shin - 0.8, -0.15] as const;

const BOTH = [1, -1] as const;

/** A turned boss on both sides of a joint: housing, seal groove, bolted cover. */
function cover(at: Vec3, r: number, half: number, lod: Lod): Mesh[] {
  const c = { color: COLOR.frame, lod };
  const drum = turned(
    lod === 0
      ? [
          [r, -half],
          [r, half - 0.018],
          [r * 0.95, half - 0.014],
          [r * 0.95, half - 0.008],
          [r * 0.99, half - 0.004],
          [r * 0.94, half],
        ]
      : [
          [r, -half],
          [r, half],
        ],
    at,
    { ...c, segments: [32, 14, 8] },
  );
  const ring = circleY([at[0], at[1] + half, at[2]], r * 0.76, 8, 0.2);
  return [drum, ...bolts(ring, r * 0.17, 'y', { lod })];
}

export function thigh(lod: Lod): Mesh {
  const L = LEG.thigh;
  const [kz, kx] = [-KNEE_RAM_ON_THIGH[0], KNEE_RAM_ON_THIGH[1]];
  const [hz, hx] = [-HIP_RAM_ON_THIGH[0], HIP_RAM_ON_THIGH[1]];
  const outline: Corner[] = [
    [0.13, 0.19, 0.16],
    [kx + 0.085, kz + 0.17, 0.12],
    [kx + 0.085, kz - 0.085, 0.09],
    [0.125, -0.52, 0.2],
    [0.115, -L + 0.2, 0.3],
    [0.15, -L - 0.15, 0.14],
    [-0.15, -L - 0.15, 0.14],
    [-0.12, -L + 0.22, 0.3],
    [hx - 0.085, hz - 0.12, 0.09],
    [hx - 0.085, hz + 0.1, 0.09],
    [-0.15, -0.3, 0.25],
    [-0.19, 0.19, 0.17],
  ];
  const paint = { color: COLOR.body, lod, dirt: grimy(HIP.z, 1.5, 0.9) };
  const sides = BOTH.map((s) =>
    plate({
      ...paint,
      outline,
      thick: THIGH.thick,
      y: s * THIGH.y,
      windows: [
        [
          [0.04, -0.66, 0.04],
          [0.05, -0.92, 0.04],
          [-0.05, -0.92, 0.04],
          [-0.05, -0.66, 0.04],
        ],
      ],
    }),
  );
  const inner = THIGH.y - THIGH.thick / 2;
  // The box between the plates: closed front and back, stopping short of both ram pins.
  const web = [
    block([0.022, inner * 2, 0.5], [0.082, 0, -0.71], paint),
    block([0.022, inner * 2, 0.3], [-0.082, 0, -0.86], paint),
    ...(lod === 0
      ? [
          block([0.14, inner * 2, 0.02], [0, 0, -0.6], paint),
          block([0.16, inner * 2, 0.02], [0, 0, -0.985], paint),
          block([0.02, inner * 2, 0.2], [-0.07, 0, -0.2], { ...paint, color: COLOR.frame }),
        ]
      : []),
  ];
  const dark = { color: COLOR.frame, lod };
  const joints = [
    turned(
      [
        [0.15, -0.142],
        [0.15, 0.142],
      ],
      [0, 0, 0],
      { ...dark, segments: [32, 14, 8] },
    ),
    turned(
      [
        [0.125, -0.142],
        [0.125, 0.142],
      ],
      [0, 0, -L],
      { ...dark, segments: [28, 12, 8] },
    ),
  ];
  // Boss plates round the ram pins: the pin bears on 45 mm of steel, not on 26.
  const bosses = (
    [
      [kx, kz],
      [hx, hz],
    ] as const
  ).flatMap(([x, z]) => [
    ...(lod === 2
      ? []
      : BOTH.map((s) =>
          turned(
            [
              [0.066, 0],
              [0.066, 0.018],
              [0.06, 0.022],
            ],
            [x, s > 0 ? THIGH.y + THIGH.thick / 2 - 0.002 : -THIGH.y - THIGH.thick / 2 - 0.02, z],
            { ...paint, segments: [20, 10, 6] },
          ),
        )),
    pin([x, 0, z], 0.032, 0.148, lod),
  ]);
  const face = THIGH.y + THIGH.thick / 2;
  const bone = merge([
    ...sides,
    ...web,
    ...joints,
    ...bosses,
    ...bolts(
      [-0.6, -0.985].flatMap((z) => [-0.055, 0.055].map((x): Vec3 => [x, face, z])),
      0.02,
      'y',
      { lod },
    ),
    ...thighLines(face, lod),
  ]);
  if (lod > 0) return bone;
  const on = { bone, y: face };
  return merge([
    bone,
    ...scratches(on, { x: [-0.14, 0.16], z: [-L, -0.3], count: 70 }, 71),
    weep(on, [kx - 0.012, kz - 0.062], [0.176, -0.43], 0.034, 72),
    weep(on, [hx + 0.012, hz - 0.062], [-0.078, -0.83], 0.03, 73),
  ]);
}

export function shin(lod: Lod): Mesh {
  const L = LEG.shin;
  const [kz, kx] = [-KNEE_RAM_ON_SHIN[0], KNEE_RAM_ON_SHIN[1]];
  const [az, ax] = [-ANKLE_RAM_ON_SHIN[0], ANKLE_RAM_ON_SHIN[1]];
  const outline: Corner[] = [
    [0.15, 0.15, 0.14],
    [0.115, -0.24, 0.2],
    [kx + 0.08, kz + 0.13, 0.08],
    [kx + 0.08, kz - 0.09, 0.08],
    [0.085, -0.74, 0.2],
    [0.12, -L - 0.12, 0.11],
    [-0.12, -L - 0.12, 0.11],
    [-0.08, -0.78, 0.2],
    [ax - 0.075, az - 0.11, 0.08],
    [ax - 0.075, az + 0.09, 0.08],
    [-0.15, 0.15, 0.14],
  ];
  // Straight below the knee is close enough for how high the mud reaches.
  const paint = { color: COLOR.body, lod, dirt: grimy(HIP.z - 1.03, 1.0, 1.1) };
  const sides = BOTH.map((s) =>
    plate({
      ...paint,
      outline,
      thick: SHIN.thick,
      y: s * SHIN.y,
      windows: [
        [
          [0.035, -0.66, 0.03],
          [0.035, -0.9, 0.03],
          [-0.03, -0.9, 0.03],
          [-0.03, -0.66, 0.03],
        ],
      ],
    }),
  );
  const inner = SHIN.y - SHIN.thick / 2;
  const web = [
    block([0.02, inner * 2, 0.4], [0.052, 0, -0.78], paint),
    block([0.02, inner * 2, 0.52], [-0.052, 0, -0.72], paint),
    ...(lod === 0
      ? [
          block([0.09, inner * 2, 0.018], [0, 0, -0.47], paint),
          block([0.09, inner * 2, 0.018], [0, 0, -0.975], paint),
        ]
      : []),
  ];
  const knee = [
    pin([0, 0, 0], 0.055, SHIN.y + SHIN.thick / 2 + 0.03, lod),
    ...BOTH.map((s) =>
      turned(
        [
          [0.098, 0],
          [0.098, 0.026],
          [0.088, 0.032],
        ],
        [0, s > 0 ? SHIN.y + SHIN.thick / 2 - 0.002 : -SHIN.y - SHIN.thick / 2 - 0.03, 0],
        { color: COLOR.frame, lod, segments: [24, 12, 6] },
      ),
    ),
  ];
  const pins = [pin([kx, 0, kz], 0.034, 0.2, lod), pin([ax, 0, az], 0.026, 0.2, lod)];
  // Spacers centre the ram's eye between plates that stand further apart than the ram is wide.
  const spacers =
    lod === 2
      ? []
      : (
          [
            [kx, kz, 0.052, 0.072],
            [ax, az, 0.042, 0.052],
          ] as const
        ).flatMap(([x, z, r, from]) =>
          BOTH.map((s) =>
            turned(
              [
                [r, 0],
                [r, inner - from],
              ],
              [x, s > 0 ? from : -inner, z],
              { color: COLOR.frame, lod, segments: [18, 8, 6] },
            ),
          ),
        );
  const face = SHIN.y + SHIN.thick / 2;
  const bone = merge([...sides, ...web, ...knee, ...pins, ...spacers, ...shinLines(face, lod)]);
  if (lod > 0) return bone;
  const on = { bone, y: face };
  return merge([
    bone,
    ...scratches(on, { x: [-0.12, 0.2], z: [-L - 0.1, -0.15], count: 170 }, 74),
    weep(on, [kx - 0.012, kz - 0.036], [0.088, -0.7], 0.03, 75),
    weep(on, [ax + 0.008, az - 0.03], [-0.156, -0.56], 0.026, 76),
  ]);
}

/** Hip and knee hub caps on the outside of the left leg, in the thigh's space. */
export const hipCap = (at: Vec3, lod: Lod): Mesh[] => cover(at, 0.135, 0.032, lod);

/** Steel sleeve in an eye, used by rams too. */
export const sleeve = (at: Vec3, r: number, half: number, lod: Lod): Mesh =>
  turned(
    [
      [r, -half],
      [r, half],
    ],
    at,
    { color: COLOR.steel, lod, board: STEEL, segments: [18, 8, 6] },
  );

export const angleOf = (v: readonly [number, number]): number => dmath.atan2(-v[1], v[0]);
