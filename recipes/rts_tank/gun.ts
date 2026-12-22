// The Brinehound's turret front, in the gun's own frame (trunnion at the origin, bore along +X).
// Fixed to the turret: a cast housing whose two shoulders run out of the sloped nose and hold the
// trunnions under bolted caps. Between them a cast rotor turns about its own axis, so elevation
// never opens a gap; its snout blends from a square root to the round flange of the recoil sleeve,
// and the tube slides out of the sleeve's gland on a bright recoil length.

import {
  dmath,
  type Lod,
  lathe,
  loft,
  type Mesh,
  merge,
  place,
  prism,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { BONE, BONE_DARK, BRASS, IRON, RUBBER, SEG, SLATE, tube } from '../_lib/rts/style.ts';
import { boltSide, boltUp, hexBolt } from './bolt.ts';

/** Muzzle, metres ahead of the trunnion. */
export const MUZZLE = 2.1;
/** The rotor: a barrel of cast armour lying across the turret, radius and half width. */
export const ROTOR_R = 0.28;
export const ROTOR_HALF = 0.385;
/** The housing round it: running clearance 1.5 cm, 4 cm of lip, shoulders outside the rotor. */
const BED_R = ROTOR_R + 0.015;
const CAST_R = ROTOR_R + 0.055;
const BED_HALF = 0.4;
const SHOULDER = 0.61;
/** Where the housing's top and bottom run into the turret nose, metres behind the trunnion. */
const ROOT_TOP = -0.8;
const ROOT_FOOT = -0.6;

const onArc = (r: number, degrees: number): Vec2 => {
  const a = (degrees * Math.PI) / 180;
  return [r * dmath.cos(a), r * dmath.sin(a)];
};

/** A shoulder in side view: round nose about the trunnion, running back into the turret. */
function shoulderSide(steps: number): Vec2[] {
  return [
    [ROOT_FOOT, -CAST_R],
    ...Array.from({ length: steps + 1 }, (_, i) => onArc(CAST_R, -90 + (180 * i) / steps)),
    [ROOT_TOP, CAST_R],
  ];
}

/** The fixed casting: two shoulders, and between them the bed the rotor turns in. */
export function housing(lod: Lod): Mesh {
  if (lod === 2)
    // Far: one block, its nose three flats round the rotor's place.
    return prism({ profile: shoulderSide(3), depth: 2 * SHOULDER, plane: 'xz', color: BONE });
  const steps = lod === 0 ? 12 : 5;
  const side = shoulderSide(steps);
  // The outer edge is rolled over, as a sand casting's is: each ring drawn in toward the trunnion.
  const rolled: readonly Vec2[] =
    lod === 0
      ? [
          [BED_HALF, 1],
          [SHOULDER - 0.07, 1],
          [SHOULDER - 0.03, 0.965],
          [SHOULDER - 0.008, 0.9],
          [SHOULDER, 0.82],
        ]
      : [
          [BED_HALF, 1],
          [SHOULDER - 0.05, 1],
          [SHOULDER, 0.85],
        ];
  const parts: Mesh[] = [];
  for (const s of [1, -1]) {
    const rings = rolled.map(([y, k]) => side.map(([x, z]): Vec3 => [x * k, s * y, z * k]));
    parts.push(loft({ rings, color: BONE, capStart: true, capEnd: true, uv: 'row' }));
    // Trunnion cap, bolted on from outside.
    const cap = lathe({
      profile: [
        [0.15, -0.02],
        [0.15, 0.02],
        [0.135, 0.032],
        [0.05, 0.036],
        [0, 0.036],
      ],
      segments: SEG(lod, 18, 8, 6),
      axis: 'x',
      color: BONE_DARK,
    });
    const face = { at: [0, s * SHOULDER, 0] as Vec3, yaw: (s * Math.PI) / 2 };
    parts.push(place(cap, face));
    if (lod === 0)
      for (let i = 0; i < 6; i++) {
        const [u, v] = onArc(0.105, i * 60 + 30);
        parts.push(boltSide([u, s * (SHOULDER + 0.034), v], s, 0.017, 0.012));
      }
  }
  // Drawn round the clearance circle, not inside it: its chords must not cut into the rotor.
  const bedR = BED_R / dmath.cos((102 / steps / 180) * Math.PI);
  const bed: Vec2[] = [
    onArc(CAST_R, 76),
    [0, CAST_R],
    [ROOT_TOP, CAST_R],
    [ROOT_FOOT, -CAST_R],
    [0, -CAST_R],
    onArc(CAST_R, -76),
    ...Array.from({ length: steps + 1 }, (_, i) => onArc(bedR, 282 - (204 * i) / steps)),
  ];
  parts.push(prism({ profile: bed, depth: 2 * BED_HALF + 0.01, plane: 'xz', color: BONE }));
  if (lod === 0)
    // The roof strap over the rotor.
    for (const y of [-0.45, -0.27, -0.09, 0.09, 0.27, 0.45])
      parts.push(boltUp([-0.1, y, CAST_R], 0.021, 0.018));
  return merge(parts);
}

/** A rounded-square section across the bore at `x`; `p` 2 is an ellipse, more is squarer. */
function section(x: number, half: Vec2, p: number, n: number): Vec3[] {
  return Array.from({ length: n }, (_, i): Vec3 => {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    const bow = (v: number): number => (v < 0 ? -1 : 1) * dmath.pow(Math.abs(v), 2 / p);
    return [x, half[0] * bow(c), half[1] * bow(s)];
  });
}

/** Rotor, snout, bolted recoil sleeve, tube and brass brake: everything that elevates. */
export function gun(lod: Lod): Mesh {
  const turned = (profile: Vec2[], segments: number, color: Vec3): Mesh =>
    lathe({ profile, segments, axis: 'x', color });
  if (lod === 2)
    return merge([
      loft({
        rings: [section(0.29, [0.28, 0.23], 2, 4), section(1.02, [0.19, 0.19], 2, 4)],
        color: BONE_DARK,
        capEnd: true,
      }),
      // Four sides each, a corner of the tube against a flat of the brake: laid alike they stood 3 cm apart.
      loft({
        rings: [section(0.9, [0.09, 0.09], 2, 4), section(1.82, [0.083, 0.083], 2, 4)],
        color: SLATE,
      }),
      tube(lod, [1.8, 0, 0], [MUZZLE, 0, 0], 0.114, 0.114, BRASS),
    ]);
  const round = SEG(lod, 16, 8, 6);
  const edge: Vec2[] = [
    [ROTOR_R * 0.7, ROTOR_HALF],
    ...(lod === 0 ? ([[ROTOR_R * 0.94, ROTOR_HALF - 0.02]] as const) : []),
    [ROTOR_R, ROTOR_HALF - 0.07],
  ];
  const rotor = lathe({
    profile: [
      // The trunnions, one at each end, a hair into the shoulders.
      [0.09, -BED_HALF - 0.004],
      [0.09, -ROTOR_HALF],
      ...edge.map(([r, y]): Vec2 => [r, -y]),
      ...[...edge].reverse(),
      [0.09, ROTOR_HALF],
      [0.09, BED_HALF + 0.004],
    ],
    segments: SEG(lod, 24, 12, 8),
    axis: 'y',
    color: BONE_DARK,
  });
  const n = SEG(lod, 20, 8, 4);
  const snout = loft({
    rings:
      lod === 0
        ? [
            section(0.17, [0.235, 0.215], 3.6, n),
            section(0.32, [0.225, 0.205], 3.4, n),
            section(0.42, [0.2, 0.19], 3, n),
            section(0.5, [0.172, 0.172], 2.4, n),
            section(0.56, [0.165, 0.165], 2, n),
          ]
        : [section(0.2, [0.25, 0.23], 2.6, n), section(0.56, [0.17, 0.17], 2, n)],
    color: BONE_DARK,
    uv: 'row',
  });
  const sleeve: Vec2[] =
    lod === 0
      ? [
          [0.1, 0.545],
          [0.212, 0.545],
          [0.212, 0.585],
          [0.15, 0.59],
          [0.134, 0.615],
          [0.134, 0.8],
          [0.146, 0.806],
          [0.146, 0.85],
          [0.134, 0.856],
          [0.128, 1.0],
        ]
      : [
          [0.14, 0.545],
          [0.212, 0.545],
          [0.212, 0.585],
          [0.136, 0.6],
          [0.128, 1.0],
        ];
  const parts = [
    rotor,
    snout,
    turned(sleeve, round, BONE_DARK),
    // The gland nut the tube slides through.
    turned(
      lod === 0
        ? [
            [0.12, 0.985],
            [0.152, 0.985],
            [0.152, 1.05],
            [0.128, 1.066],
            [0.08, 1.066],
          ]
        : [
            // Each length starts inside the one before it, or a slit runs round the barrel.
            [0.12, 0.99],
            [0.152, 0.99],
            [0.152, 1.06],
            [0.08, 1.066],
          ],
      round,
      IRON,
    ),
    // Recoil length: bright where it runs through the gland, up to the tube's shoulder.
    turned(
      [
        [0.082, 1.05],
        [0.082, 1.19],
      ],
      round,
      IRON,
    ),
    turned(
      lod === 0
        ? [
            [0.078, 1.18],
            [0.097, 1.18],
            [0.097, 1.25],
            [0.088, 1.27],
            [0.07, 1.82],
          ]
        : [
            [0.078, 1.18],
            [0.092, 1.18],
            [0.07, 1.82],
          ],
      round,
      SLATE,
    ),
    // Two-chamber brake: three baffles on a waist, the bore open.
    turned(
      lod === 0
        ? [
            [0.066, 1.8],
            [0.1, 1.8],
            [0.1, 1.855],
            [0.08, 1.865],
            [0.08, 1.9],
            [0.114, 1.91],
            [0.114, 1.955],
            [0.08, 1.965],
            [0.08, 2.01],
            [0.114, 2.02],
            [0.114, 2.085],
            [0.1, MUZZLE],
            [0.046, MUZZLE],
            [0.046, MUZZLE - 0.12],
          ]
        : [
            [0.066, 1.8],
            [0.1, 1.8],
            [0.08, 1.92],
            [0.114, 2.0],
            [0.114, MUZZLE],
            [0, MUZZLE],
          ],
      round,
      BRASS,
    ),
  ];
  if (lod > 0) return merge(parts);
  parts.push(
    turned(
      [
        [0.048, MUZZLE - 0.115],
        [0, MUZZLE - 0.115],
      ],
      round,
      RUBBER,
    ),
    // Coaxial machine gun (right): a boss on the rotor and its short barrel.
    translate(
      turned(
        [
          [0.046, 0.2],
          [0.046, 0.3],
          [0.03, 0.312],
          [0.022, 0.312],
          [0.022, 0.44],
          [0, 0.44],
        ],
        12,
        IRON,
      ),
      [0, -0.3, 0.03],
    ),
    // Gunner's sight (left): a hooded slot in the same rotor.
    translate(
      prism({
        profile: [
          [0.2, 0.005],
          [0.27, 0.005],
          [0.27, 0.065],
          [0.325, 0.075],
          [0.315, 0.095],
          [0.2, 0.105],
        ],
        depth: 0.1,
        plane: 'xz',
        color: BONE_DARK,
      }),
      [0, 0.3, 0],
    ),
    place(
      turned(
        [
          [0.026, 0],
          [0.026, 0.004],
          [0, 0.004],
        ],
        10,
        RUBBER,
      ),
      { at: [0.268, 0.3, 0.037] },
    ),
  );
  for (let i = 0; i < 10; i++) {
    const [y, z] = onArc(0.182, i * 36 + 18);
    parts.push(place(hexBolt(0.018, 0.018), { at: [0.585, y, z] }));
  }
  return merge(parts);
}
