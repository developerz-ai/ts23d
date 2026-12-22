// The bridge: a box girder across the machine with a fork at each end for the hip, an arm behind each
// fork for the hip ram, and rails on top for the battery to roll on. Asset space, standing.

import { type Mesh, merge, place, prism, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { bolts, hose, pin } from './fittings.ts';
import { block, COLOR, type Corner, coat, grimy, plate, turned } from './kit.ts';
import { hipCap } from './leg.ts';
import { STEEL } from './materials.ts';
import { BRIDGE, HIP, type Lod, RAMS, SIDES, type Side } from './plan.ts';

const DIRT = grimy(0, 3.2, 0.3);
const FORK = { y: 0.178, thick: 0.032 } as const;
const MID = (BRIDGE.low + BRIDGE.top) / 2;
const RAM_PIN: Vec2 = RAMS[0]?.from ?? [0, 0];

function fork(s: Side, lod: Lod): Mesh[] {
  const paint = { color: COLOR.frame, lod, dirt: DIRT };
  const [rx, rz] = RAM_PIN;
  const outline: Corner[] = [
    [0.2, HIP.z - 0.19, 0.18],
    [0.23, 2.64, 0.12],
    [0.34, 2.8, 0.05],
    [0.34, BRIDGE.top, 0.02],
    [-0.36, BRIDGE.top, 0.06],
    [rx + 0.1, rz + 0.11, 0.1],
    [rx - 0.1, rz + 0.1, 0.09],
    [rx - 0.1, rz - 0.1, 0.09],
    [rx + 0.14, rz - 0.12, 0.12],
    [-0.25, 2.55, 0.12],
    [-0.2, HIP.z - 0.19, 0.18],
  ];
  const y = s * HIP.y;
  const plates = ([1, -1] as const).map((k) =>
    plate({
      ...paint,
      outline,
      thick: FORK.thick,
      y: y + k * FORK.y,
      windows: [
        [
          [-0.33, 2.86, 0.03],
          [-0.33, 2.69, 0.03],
          [-0.55, 2.7, 0.03],
          [-0.55, 2.79, 0.03],
        ],
      ],
    }),
  );
  const between = (FORK.y - FORK.thick / 2) * 2;
  const ties = [
    block([0.62, between, 0.024], [0, y, BRIDGE.top - 0.03], paint),
    block([0.024, between, 0.16], [0.3, y, 2.84], paint),
    ...(lod === 2 ? [] : [block([0.024, between, 0.12], [-0.31, y, 2.85], paint)]),
  ];
  // Spacers either side of the ram's eye.
  const spacers =
    lod === 2
      ? []
      : ([1, -1] as const).map((k) =>
          turned(
            [
              [0.05, 0],
              [0.05, between / 2 - 0.056],
            ],
            [rx, y + (k > 0 ? 0.056 : -between / 2), rz],
            { color: COLOR.frame, lod, segments: [18, 8, 6] },
          ),
        );
  const outer = FORK.y + FORK.thick / 2;
  const cap = place(merge(hipCap([0, 0, 0], lod)), {
    scale: [1, s, 1],
    at: [0, y + s * (outer + 0.02), HIP.z],
  });
  return [
    ...plates,
    ...ties,
    ...spacers,
    pin([0, y, HIP.z], 0.062, outer + 0.012, lod),
    pin([rx, y, rz], 0.034, outer + 0.01, lod),
    cap,
  ];
}

/** Girder: web box between two flanges, stiffened where the forks and the hanger pull on it. */
function girder(lod: Lod): Mesh[] {
  const paint = { color: COLOR.frame, lod, dirt: DIRT };
  const half = HIP.y - FORK.y - FORK.thick / 2;
  const body = block([0.5, half * 2, 0.38], [0, 0, MID], { ...paint, bevel: 0.012 });
  if (lod === 2) return [body];
  const flanges = [BRIDGE.top - 0.013, BRIDGE.low + 0.013].map((z) =>
    block([0.6, half * 2, 0.026], [0, 0, z], paint),
  );
  const ribs = [-0.74, -0.46, 0.46, 0.74].flatMap((y) =>
    [1, -1].map((k) => block([0.05, 0.02, 0.38], [k * 0.27, y, MID], paint)),
  );
  return [body, ...flanges, ...(lod === 0 ? ribs : [])];
}

/** Rails, the rack the battery climbs along, rubber stops and the conductor bar that feeds it. */
function track(lod: Lod): Mesh[] {
  const long = 2.36;
  const steel = { color: COLOR.steel, lod, board: STEEL };
  const rails = [0.24, -0.24].flatMap((x) => [
    block([0.085, long, 0.014], [x, 0, BRIDGE.top + 0.007], steel),
    block([0.036, long, 0.05], [x, 0, BRIDGE.top + 0.037], { ...steel, bevel: 0.005 }),
  ]);
  if (lod === 2) return rails.slice(1, 2);
  const stops = [0.24, -0.24].flatMap((x) =>
    [1, -1].flatMap((s) => [
      block([0.08, 0.03, 0.14], [x, s * 1.2, BRIDGE.top + 0.07], {
        color: COLOR.body,
        lod,
        dirt: DIRT,
      }),
      turned(
        [
          [0.032, 0],
          [0.026, 0.03],
        ],
        [x, s > 0 ? 1.155 : -1.185, BRIDGE.top + 0.1],
        { color: COLOR.dark, lod, segments: [14, 8, 6] },
      ),
    ]),
  );
  const rack = [block([0.05, 2.3, 0.026], [0, 0, BRIDGE.top + 0.013], steel)];
  if (lod === 0) {
    const n = 52;
    const z = BRIDGE.top + 0.026;
    const profile: Vec2[] = Array.from({ length: n }, (_, i) => {
      const y = -1.14 + (i / (n - 1)) * 2.28;
      return [
        [y - 0.016, z],
        [y - 0.007, z + 0.022],
        [y + 0.007, z + 0.022],
        [y + 0.016, z],
      ] as Vec2[];
    }).flat();
    const low: Vec2[] = [
      [1.155, z - 0.004],
      [-1.155, z - 0.004],
    ];
    rack.push(
      coat(
        prism({
          profile: [...low.reverse(), ...profile.reverse()].reverse(),
          depth: 0.044,
          plane: 'yz',
          color: [1, 1, 1],
        }),
        { ...steel, hardAngle: 20 },
      ),
    );
  }
  const clips =
    lod === 0
      ? [0.24, -0.24].flatMap((x) =>
          Array.from(
            { length: 16 },
            (_, i): Vec3 => [
              x + (i % 2 === 0 ? 0.031 : -0.031),
              -1.05 + Math.floor(i / 2) * 0.3,
              BRIDGE.top + 0.014,
            ],
          ),
        )
      : [];
  return [...rails, ...stops, ...rack, ...bolts(clips, 0.018, 'z', { lod })];
}

/** Two arms and a strut that carry the cab in front, and the yoke the grapple hangs from. */
function brackets(lod: Lod): Mesh[] {
  const paint = { color: COLOR.frame, lod, dirt: DIRT };
  const arms = [0.34, -0.34].map((y) =>
    plate({
      ...paint,
      y,
      thick: 0.03,
      outline: [
        [0.24, 2.88, 0.02],
        [0.66, 2.88, 0.02],
        [0.66, 2.3, 0.02],
        [0.5, 2.3, 0.04],
        [0.24, 2.54, 0.04],
      ],
      windows: [
        [
          [0.34, 2.8, 0.03],
          [0.54, 2.8, 0.03],
          [0.54, 2.5, 0.03],
          [0.34, 2.64, 0.03],
        ],
      ],
    }),
  );
  if (lod === 2) return arms;
  const yoke = [0.085, -0.085].map((y) =>
    plate({
      ...paint,
      y,
      thick: 0.026,
      outline: [
        [0.16, BRIDGE.low + 0.02, 0],
        [0.07, BRIDGE.low - 0.17, 0.06],
        [-0.07, BRIDGE.low - 0.17, 0.06],
        [-0.16, BRIDGE.low + 0.02, 0],
      ],
    }),
  );
  return [...arms, ...yoke, pin(HANGER, 0.03, 0.115, lod)];
}
/** The pin the grapple swings on. */
export const HANGER: Vec3 = [0, 0, BRIDGE.low - 0.1];

/** Pressure and return from the pump behind to the swivel in each hip. */
function plumbing(lod: Lod): Mesh[] {
  if (lod === 2) return [];
  return SIDES.flatMap((s) => {
    const end = s * (HIP.y - FORK.y - FORK.thick / 2);
    const lines = [0, 1, 2].flatMap((i) =>
      hose(
        [
          [-0.42, s * (0.2 + i * 0.045), 2.66],
          [-0.33 - i * 0.012, s * (0.24 + i * 0.045), 2.62 + i * 0.05],
          [-0.315, s * 0.42, 2.6 + i * 0.052],
          [-0.315, end - s * 0.05, 2.6 + i * 0.052],
          [-0.3, end + s * 0.01, 2.6 + i * 0.045],
        ],
        0.0155,
        lod,
      ),
    );
    const saddle =
      lod === 0
        ? [0.5, 0.72].map((y) =>
            block([0.03, 0.035, 0.18], [-0.318, s * y, 2.652], {
              color: COLOR.dark,
              lod,
              bevel: 0.004,
            }),
          )
        : [];
    return [...lines, ...saddle];
  });
}

export function bridge(lod: Lod): Mesh {
  const heads = SIDES.flatMap((s) =>
    bolts(
      [-0.24, -0.08, 0.08, 0.24].map(
        (x): Vec3 => [x, s * (HIP.y + FORK.y + FORK.thick / 2), 2.885],
      ),
      0.024,
      s > 0 ? 'y' : '-y',
      { lod },
    ),
  );
  return merge([
    ...girder(lod),
    ...SIDES.flatMap((s) => fork(s, lod)),
    ...track(lod),
    ...brackets(lod),
    ...plumbing(lod),
    ...heads,
  ]);
}
