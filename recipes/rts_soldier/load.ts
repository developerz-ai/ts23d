// What the Warden carries over the armour: belt and pouches, shoulder straps, and the power pack
// with its bedroll, antenna and team flap.

import {
  box,
  cylinder,
  type Lod,
  type Mesh,
  merge,
  type PartOptions,
  place,
  prism,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { CORNER, farBelt, farCloth, TORSO_SIDES, without } from '../_lib/rts/far-marks.ts';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import { hoop, spotOn, strap } from '../_lib/rts/panel.ts';
import {
  BRASS,
  CLOTH,
  IRON,
  LEATHER,
  mirrorY,
  pebble,
  SEG,
  SLATE,
  TEAM,
  tube,
} from '../_lib/rts/style.ts';
import { type Add, up } from './armour.ts';

const TEAMED: PartOptions = { paint: 'team' };

/** Belt, pouches, shoulder straps. */
export function webbing(add: Add, lod: Lod, p: FigurePoints): void {
  const torso = p.on.torso;
  if (lod === 2) {
    // A dark belt, and the straps down either side of the breast: without them he was one pale slab.
    const side = farCloth({
      on: torso,
      sides: TORSO_SIDES,
      rows: [
        { along: up(1.03), angles: [CORNER, 0.68] },
        { along: up(1.31), angles: [CORNER + 0.03, 0.76] },
        { along: up(1.45), angles: [0.8, 1.04] },
      ],
      lift: 0.007,
      color: LEATHER,
    });
    add('belt', farBelt(torso, 0.002, 0.05, 0.012, LEATHER));
    add('webbing', merge([side, mirrorY(side)]));
    return;
  }
  const belt = hoop({
    lod,
    on: torso,
    from: 0.004,
    to: 0.048,
    lift: [0.018, 0.018],
    segments: SEG(lod, 18, 12, 6),
    color: LEATHER,
  });
  const worn = (a: number, along: number, lift: number, m: Mesh): Mesh => {
    const s = spotOn(torso, along, a, lift);
    return place(m, { at: s.at, yaw: s.yaw });
  };
  const pouch = pebble(lod === 0 ? 0 : 2, [0.045, 0.075, 0.095], [0, 0, -0.075], LEATHER);
  const flap = box({ size: [0.05, 0.079, 0.03], at: [0, 0, -0.006], color: LEATHER });
  const stud = box({ size: [0.006, 0.014, 0.014], at: [0.027, 0, -0.004], color: BRASS });
  const carried = lod === 0 ? merge([pouch, flap, stud]) : pouch;
  add(
    'belt',
    merge([
      belt,
      worn(0, 0.026, 0.018, box({ size: [0.016, 0.06, 0.05], at: [0, 0, -0.025], color: BRASS })),
      ...[0.52, 1.02, -0.52, -1.02].map((a) => worn(a, 0.026, 0.034, carried)),
    ]),
  );
  // Over each shoulder: from the belt behind, across the trapezius, down the breast to the belt.
  const run = strap({
    on: torso,
    path: [
      [up(1.05), 2.6],
      [up(1.24), 2.52],
      [up(1.38), 2.32],
      [up(1.45), 1.95],
      [up(1.468), 1.4],
      [up(1.44), 0.98],
      [up(1.36), 0.64],
      [up(1.2), 0.5],
      [up(1.04), 0.44],
    ],
    width: 0.034,
    thick: 0.024,
    color: LEATHER,
  });
  add('webbing', merge([run, mirrorY(run)]));
}

/** The power pack on the shoulder blades: shell, vents, bedroll and a whip antenna raked back. */
export function pack(add: Add, lod: Lod, back: Vec3): void {
  const x = back[0] - 0.05;
  // Side profile: hollowed for the back, its lid sloping down behind.
  const shell = prism({
    profile: [
      [x + 0.075, 1.07],
      [x + 0.075, 1.37],
      [x - 0.075, 1.35],
      // Its lower back corner is cut off near; far away that is two pixels.
      ...((lod < 2
        ? [
            [x - 0.09, 1.12],
            [x - 0.06, 1.07],
          ]
        : [[x - 0.085, 1.08]]) satisfies Vec2[]),
    ],
    depth: 0.27,
    plane: 'xz',
    color: SLATE,
  });
  // Far away the faces on his back and under the flap are left off, here and below: nobody sees them.
  const body: Mesh[] = [lod === 2 ? without(shell, ({ n }) => n[0] > 0.9 || n[2] > 0.9) : shell];
  if (lod < 2)
    body.push(
      cylinder({
        radius: 0.055,
        length: 0.34,
        segments: SEG(lod, 12, 8, 4),
        axis: 'y',
        at: [x - 0.005, 0, 1.025],
        color: CLOTH,
      }),
      tube(1, [x - 0.03, 0.1, 1.36], [x - 0.09, 0.1, 1.9], 0.007, 0.003, IRON),
    );
  if (lod === 0) {
    for (const y of [-0.09, 0.09])
      body.push(
        cylinder({
          radius: 0.058,
          length: 0.022,
          segments: 12,
          axis: 'y',
          at: [x - 0.005, y, 1.025],
          color: LEATHER,
        }),
      );
    for (let i = 0; i < 4; i++)
      body.push(
        box({
          size: [0.014, 0.18, 0.018],
          at: [x - 0.086 + i * 0.003, 0, 1.16 + i * 0.042],
          color: IRON,
        }),
      );
  }
  add('pack', merge(body));
  const flap = prism({
    profile: [
      [x + 0.085, 1.355],
      [x + 0.085, 1.395],
      [x - 0.095, 1.372],
      [x - 0.095, 1.315],
    ],
    depth: 0.3,
    plane: 'xz',
    color: TEAM,
  });
  add('pack_flap', lod === 2 ? without(flap, ({ n }) => n[0] > 0.9) : flap, TEAMED);
}
