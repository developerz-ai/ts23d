// The cab: low in front of the bridge, glass down to the operator's boots so both feet and the load are in
// sight. A falling-branch guard on the roof, door on the left, steps under it. Asset space, standing.

import { box, dmath, type Mesh, merge, place, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { outside, roofGuard } from './cab-outside.ts';
import { hose } from './fittings.ts';
import { block, COLOR, type Corner, cutout, grimy, plate, turned } from './kit.ts';
import type { Lod } from './plan.ts';

/** Half the width between the side walls' middles, and their thickness. */
const DIRT = grimy(0, 3.2, 0.35);
const HALF = 0.5;
const SKIN = 0.045;
/** Side of the cab, front to the right: sill, chin, brow, roof. */
const SIDE: Corner[] = [
  [0.64, 1.8, 0.03],
  [1.3, 1.8, 0.05],
  [1.62, 2.3, 0.05],
  [1.44, 3.28, 0.06],
  [0.64, 3.32, 0.04],
];
/** The door's hinge line, down the middle of its pins, and the door leaf in the side's plane. */
export const HINGE: Vec3 = [0.686, HALF + 0.034, 2.5];
const LEAF: Corner[] = [
  [0.705, 1.87, 0.02],
  [1.225, 1.87, 0.03],
  [1.3, 1.99, 0.03],
  [1.3, 3.2, 0.04],
  [0.705, 3.235, 0.04],
];
const grown = (c: readonly Corner[], by: number): Corner[] => {
  const [mx, mz] = [1.0, 2.55];
  return c.map(([x, z, r]) => [x + Math.sign(x - mx) * by, z + Math.sign(z - mz) * by, r ?? 0]);
};
const LEAF_WINDOWS: readonly Corner[][] = [
  [
    [0.765, 2.36, 0.03],
    [1.24, 2.36, 0.03],
    [1.24, 3.14, 0.04],
    [0.765, 3.17, 0.04],
  ],
  [
    [0.765, 1.95, 0.03],
    [1.19, 1.95, 0.03],
    [1.24, 2.04, 0.03],
    [1.24, 2.22, 0.03],
    [0.765, 2.22, 0.03],
  ],
];
const QUARTER: Corner[] = [
  [1.36, 2.34, 0.02],
  [1.545, 2.34, 0.03],
  [1.405, 3.17, 0.03],
  [1.36, 3.17, 0.02],
];
const RIGHT_WINDOWS: readonly Corner[][] = [
  [
    [0.73, 2.36, 0.03],
    [1.545, 2.36, 0.03],
    [1.4, 3.17, 0.04],
    [0.73, 3.21, 0.04],
  ],
  [
    [0.8, 1.92, 0.03],
    [1.24, 1.92, 0.03],
    [1.42, 2.2, 0.03],
    [0.8, 2.2, 0.03],
  ],
];

export function cabShell(lod: Lod): Mesh {
  const paint = { color: COLOR.body, lod, dirt: DIRT };
  const frame = { color: COLOR.frame, lod, dirt: DIRT };
  const walls = [
    plate({
      ...paint,
      outline: SIDE,
      thick: SKIN,
      y: HALF,
      windows: [grown(LEAF, 0.008), QUARTER],
    }),
    plate({ ...paint, outline: SIDE, thick: SKIN, y: -HALF, windows: RIGHT_WINDOWS }),
  ];
  const wide = HALF * 2 - SKIN;
  const across = (x: number, z: number, w: number, h: number, tilt: number): Mesh =>
    place(block([w, wide, h], [0, 0, 0], paint), { pitch: tilt, at: [x, 0, z] });
  const shell = [
    ...walls,
    // The rubber the door shuts against: it overlaps leaf and wall, no light gets by.
    ...(lod === 2
      ? []
      : [
          plate({
            ...frame,
            color: COLOR.dark,
            outline: grown(LEAF, 0.025),
            windows: [grown(LEAF, -0.03)],
            thick: 0.012,
            y: HALF - SKIN / 2 + 0.002,
          }),
        ]),
    // Sill, chin bar and brow: the cross members the side walls are welded to.
    across(1.29, 1.835, 0.07, 0.07, 0),
    across(1.588, 2.305, 0.07, 0.07, 0.2),
    across(1.415, 3.235, 0.07, 0.09, 0.18),
    block([0.7, wide, 0.05], [0.96, 0, 1.83], { ...frame }),
    block([0.045, wide, 0.56], [0.665, 0, 2.1], paint),
    block([0.045, wide, 0.09], [0.665, 0, 3.26], paint),
    ...[1, -1].map((s) => block([0.045, 0.09, 0.85], [0.665, s * (wide / 2 - 0.045), 2.8], paint)),
    block([0.9, HALF * 2 + 0.1, 0.05], [1.05, 0, 3.335], {
      ...paint,
      color: COLOR.cream,
      bevel: 0.014,
    }),
  ];
  if (lod === 2) return merge(shell);
  return merge([...shell, ...roofGuard(lod), ...outside(HALF, SKIN, lod)]);
}

const PANE: Vec3 = [0.72, 0.8, 0.82];

/** An outline drawn anticlockwise with every edge moved outwards by `by`. */
function outset(outline: readonly Corner[], by: number): Corner[] {
  const n = outline.length;
  /** Outward normal of the edge that leaves corner `i`. */
  const out = (i: number): Vec2 => {
    const [a, b] = [outline[(i + n) % n] ?? [0, 0], outline[(i + 1) % n] ?? [0, 0]];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const long = dmath.hypot(dx, dz);
    return [dz / long, -dx / long];
  };
  return outline.map(([x, z, r = 0], i) => {
    const [p, q] = [out(i - 1), out(i)];
    const k = by / (1 + p[0] * q[0] + p[1] * q[1]);
    return [x + (p[0] + q[0]) * k, z + (p[1] + q[1]) * k, r];
  });
}

/** A flat pane in a side wall, a finger wider than its hole so no light gets round it. */
function pane(outline: readonly Corner[], y: number, lod: Lod): Mesh {
  return cutout({
    outline: outset(outline, 0.008),
    thick: 0.008,
    y,
    bevel: 0,
    lod,
    color: PANE,
    strip: 'glass',
  });
}

/** A pane across the cab between two heights of the profile: [x, z] below, [x, z] above. */
function screen(low: Vec2, high: Vec2, half: number): Mesh {
  const [dx, dz] = [high[0] - low[0], high[1] - low[1]];
  return place(box({ size: [0.008, half * 2, dmath.hypot(dx, dz)], color: PANE, strip: 'glass' }), {
    pitch: dmath.atan2(dx, dz),
    at: [low[0], 0, low[1]],
  });
}

/** The fixed panes: right side, quarter light, windscreen, chin and rear. */
export function cabGlass(lod: Lod): Mesh {
  // Into the side walls, not up to them.
  const half = HALF - SKIN / 2 + 0.003;
  return merge([
    pane(QUARTER, HALF, lod),
    ...RIGHT_WINDOWS.map((o) => pane(o, -HALF, lod)),
    screen([1.604, 2.33], [1.437, 3.21], half),
    screen([1.316, 1.85], [1.586, 2.29], half),
    screen([0.665, 2.36], [0.665, 3.23], half - 0.075),
  ]);
}

export function door(lod: Lod): Mesh {
  const leaf = plate({
    color: COLOR.body,
    lod,
    outline: LEAF,
    thick: 0.04,
    y: HALF + 0.002,
    windows: LEAF_WINDOWS,
  });
  if (lod === 2) return leaf;
  const steel = { color: COLOR.dark, lod };
  const hinges = [2.05, 3.02].map((z) =>
    turned(
      [
        [0.015, z - 0.05],
        [0.015, z + 0.05],
      ],
      [HINGE[0], HINGE[1], 0],
      { ...steel, axis: 'z', segments: [12, 6, 4] },
    ),
  );
  const straps = [2.05, 3.02].map((z) =>
    block([0.07, 0.008, 0.05], [HINGE[0] + 0.044, HALF + 0.026, z], { ...steel, bevel: 0.002 }),
  );
  const handle = [
    block([0.085, 0.01, 0.11], [1.225, HALF + 0.026, 2.29], { ...steel, bevel: 0.003 }),
    ...hose(
      [
        [1.2, HALF + 0.025, 2.325],
        [1.2, HALF + 0.055, 2.32],
        [1.25, HALF + 0.055, 2.32],
        [1.25, HALF + 0.03, 2.325],
      ],
      0.008,
      lod,
      { pipe: true },
    ),
  ];
  return merge([leaf, ...hinges, ...straps, ...handle]);
}

export const doorGlass = (lod: Lod): Mesh =>
  merge(LEAF_WINDOWS.map((o) => pane(o, HALF + 0.002, lod)));
