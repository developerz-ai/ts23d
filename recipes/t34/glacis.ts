// What stands on the T-34's 60° glacis: the driver's hatch with its two armoured periscope hoods
// and splash bar, the hull machine gun in its cast ball mount, tow hooks, headlight, a pair of
// spare links hung horns out, and the round nose beam the front plates are welded to
// (Commons, T-34-76 RB5). LOD2 keeps the hatch and the links as two blocks.

import {
  beam,
  box,
  cylinder,
  type Lod,
  lathe,
  type Mesh,
  merge,
  place,
  planar,
  prism,
  translate,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  black,
  cable,
  glacisX,
  greenDark,
  LINK_T,
  lens,
  NOSE,
  onGlacis,
  spareRust,
  steel,
  weldDark,
} from './plan.ts';
import { trackLink } from './track.ts';

const HATCH_Y = 0.24;
const HATCH_Z = 1.2;
const MG_Y = -0.52;
const MG_Z = 1.2;

/** Hatch plan in the glacis' own frame (x downslope): square at the hinge, round at the foot. */
function hatchPlan(grow: number): Vec2[] {
  const [top, foot, half, r] = [-0.25 - grow, 0.27 + grow, 0.275 + grow, 0.09];
  return [
    [top, -half],
    [foot - r, -half],
    [foot - r * 0.3, -half + r * 0.3],
    [foot, -half + r],
    [foot, half - r],
    [foot - r * 0.3, half - r * 0.3],
    [foot - r, half],
    [top, half],
  ];
}

/** The glacis round the driver's hatch, hull frame: where boots stand on the way in and out. */
export function hatchRing(grow: number): Vec3[] {
  const { positions } = onGlacis(
    planar({ points: hatchPlan(grow).map(([x, y]): Vec3 => [x, y, 0]), color: black }),
    HATCH_Y,
    HATCH_Z,
  );
  return Array.from({ length: positions.length / 3 }, (_, i) => [
    positions[i * 3] ?? 0,
    positions[i * 3 + 1] ?? 0,
    positions[i * 3 + 2] ?? 0,
  ]);
}

function driversHatch(lod: Lod, paint: Vec3): Mesh {
  const plate = (grow: number, depth: number, color: Vec3): Mesh =>
    prism({ profile: hatchPlan(grow), depth, plane: 'xy', centred: false, color });
  const parts = [plate(0, 0.05, paint)];
  if (lod === 0) parts.push(plate(0.018, 0.012, weldDark));
  for (const s of [1, -1]) {
    // A periscope hood: a cast block with its slit looking downslope.
    parts.push(
      box({
        size: [0.13, 0.2, 0.085],
        at: [-0.17, s * 0.118, 0.045],
        color: paint,
        ...(lod === 0 ? { bevel: 0.022 } : {}),
      }),
    );
    if (lod > 0) continue;
    parts.push(
      box({ size: [0.006, 0.15, 0.022], at: [-0.106, s * 0.118, 0.08], color: black }),
      // Hinge barrels at the head, pivot plugs at the foot.
      cylinder({
        radius: 0.022,
        length: 0.12,
        segments: 8,
        axis: 'y',
        at: [-0.265, s * 0.16, 0.035],
        color: paint,
      }),
      lathe({
        profile: [
          [0.034, 0.05],
          [0.03, 0.064],
          [0, 0.066],
        ],
        segments: 10,
        at: [0.17, s * 0.17, 0],
        color: greenDark,
        caps: false,
      }),
    );
  }
  // Splash bar below the hatch: rain and splinters run off to the sides.
  parts.push(box({ size: [0.02, 0.8, 0.035], at: [0.35, 0, 0], color: paint }));
  return onGlacis(merge(parts), HATCH_Y, HATCH_Z);
}

function machineGun(lod: Lod, segments: number, paint: Vec3): Mesh {
  const foot = onGlacis(
    merge([
      place(
        lathe({
          profile: [
            [0.24, 0],
            [0.228, 0.05],
            [0.195, 0.1],
            [0.162, 0.128],
            [0.14, 0.13],
            [0.134, 0.11],
          ],
          segments,
          color: paint,
          caps: false,
        }),
        { scale: [1.08, 1, 1] },
      ),
      // The ball, sunk in the collar.
      lathe({
        profile: [
          [0.136, 0.105],
          [0.13, 0.155],
          [0.1, 0.205],
          [0.05, 0.236],
          [0, 0.242],
        ],
        segments,
        color: paint,
        caps: false,
      }),
    ]),
    MG_Y,
    MG_Z,
  );
  // Level, out of the ball: an armoured sleeve and the DT's barrel in it.
  const at = (reach: number): Vec3 => [glacisX(MG_Z) + reach, MG_Y, MG_Z + 0.12];
  const parts = [
    foot,
    beam({
      from: at(0.05),
      to: at(0.31),
      width: 0.075,
      segments: lod === 0 ? 10 : 6,
      color: paint,
    }),
  ];
  if (lod === 0)
    parts.push(beam({ from: at(0.29), to: at(0.45), width: 0.028, segments: 8, color: steel }));
  return merge(parts);
}

/** A forged tow hook on its bolted plate, standing on the lower glacis. */
const towHook = (y: number, paint: Vec3): Mesh =>
  onGlacis(
    merge([
      box({ size: [0.2, 0.14, 0.018], color: paint }),
      cable(
        [
          [0.075, 0, 0.005],
          [0.085, 0, 0.06],
          [0.05, 0, 0.11],
          [-0.005, 0, 0.12],
          [-0.05, 0, 0.09],
          [-0.055, 0, 0.055],
        ],
        0.042,
        steel,
        6,
      ),
      ...[-1, 1].flatMap((i) =>
        [-1, 1].map((j) =>
          cylinder({
            radius: 0.013,
            length: 0.016,
            segments: 6,
            at: [i * 0.078, j * 0.05, 0.024],
            color: greenDark,
          }),
        ),
      ),
    ]),
    y,
    0.92,
  );

/** Everything on the glacis, hull frame. */
export function glacisKit(lod: Lod, segments: number, paint: Vec3): Mesh {
  if (lod === 2)
    // The hatch and the links as blocks, so the far tank keeps its face.
    return merge([
      onGlacis(
        box({ size: [0.52, 0.55, 0.05], at: [0, 0, -0.01], color: greenDark, omit: ['bottom'] }),
        HATCH_Y,
        HATCH_Z,
      ),
      onGlacis(
        box({ size: [0.18, 1.1, 0.05], at: [0, 0, -0.01], color: spareRust, omit: ['bottom'] }),
        0,
        0.91,
      ),
    ]);
  const parts = [
    driversHatch(lod, paint),
    machineGun(lod, segments, paint),
    // Headlight on a stalk: its back sunk 3 cm into the plate.
    lathe({
      profile: [
        [0.03, 0],
        [0.06, 0.03],
        [0.07, 0.11],
        [0.064, 0.12],
      ],
      segments: lod === 0 ? 14 : 8,
      axis: 'x',
      at: [glacisX(1.24) - 0.05, 0.92, 1.24],
      color: paint,
    }),
    lathe({
      profile: [
        [0.063, 0.115],
        [0.04, 0.128],
        [0, 0.132],
      ],
      segments: lod === 0 ? 14 : 8,
      axis: 'x',
      at: [glacisX(1.24) - 0.05, 0.92, 1.24],
      color: lens,
      caps: false,
    }),
    // The rounded nose beam the glacis and the lower nose plate are welded to.
    cylinder({
      radius: 0.085,
      length: 1.84,
      segments: lod === 0 ? 14 : 8,
      axis: 'y',
      at: [NOSE[0] - 0.055, 0, NOSE[1] - 0.012],
      color: paint,
    }),
  ];
  if (lod === 0) {
    const spare = place(trackLink(0.172, true, true), { pitch: Math.PI });
    for (const s of [1, -1])
      parts.push(
        // Hung face down with the horns out, on a bolt through each end.
        onGlacis(translate(spare, [0, s * 0.279, LINK_T * 0.5]), 0, 0.91),
        towHook(s * 0.72, paint),
      );
  } else {
    parts.push(
      onGlacis(
        box({ size: [0.17, 1.1, 0.05], at: [0, 0, -0.01], color: spareRust, omit: ['bottom'] }),
        0,
        0.91,
      ),
    );
  }
  return merge(parts);
}
