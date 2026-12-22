// The Warden's plates on arms and legs: tassets hung over the thighs, knee cops, greaves with the
// leather ties that hold them, elbow cops and gauntlets, each on its own limb's surface.

import {
  applyAffine,
  cross,
  frame,
  type Lod,
  lathe,
  type Mesh,
  merge,
  normalize,
  scale,
  sub,
  add as sum,
} from '@developerz.ai/ts23d';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import { between, type Surface } from '../_lib/rts/limb.ts';
import { hoop, panel } from '../_lib/rts/panel.ts';
import { plate } from '../_lib/rts/plate.ts';
import type { Arm } from '../_lib/rts/skeleton.ts';
import { BONE, BONE_DARK, LEATHER, SEG } from '../_lib/rts/style.ts';
import type { Add, Cut } from './armour.ts';

/** A round cop on the point of the elbow: opposite the way the arm bends. */
function elbowCop(lod: Lod, arm: Arm): Mesh {
  const out = normalize(sub(arm.elbow, between(arm.shoulder, arm.wrist, 0.5)));
  const side = normalize(cross(out, sub(arm.wrist, arm.shoulder)));
  const boss = lathe({
    profile:
      lod === 0
        ? [
            [0.054, -0.032],
            [0.049, 0],
            [0.04, 0.008],
            [0.022, 0.0245],
            [0, 0.027],
          ]
        : [
            [0.052, -0.032],
            [0.044, 0.007],
            [0.026, 0.022],
            [0, 0.0255],
          ],
    segments: SEG(lod, 12, 8, 8),
    color: BONE,
  });
  return applyAffine(boss, frame(side, cross(out, side), out, sum(arm.elbow, scale(out, 0.046))));
}

/** A sheet with a face on its other side too, a tenth of a millimetre under the first: on the same spot
 *  the two striped each other wherever both sides are drawn, and further apart one looks in between. */
const backed = (m: Mesh): Mesh =>
  merge([
    m,
    {
      ...m,
      positions: m.positions.map((p, i) => p - 0.0001 * (m.normals[i] ?? 0)),
      normals: m.normals.map((n) => -n),
      indices: m.indices.map((_, i, all) => all[i - 2 * (i % 3) + 2] ?? 0),
    },
  ]);

/** One side's tasset, knee cop, greave, elbow cop and gauntlet. */
export function limbPlates(add: Add, lod: Lod, p: FigurePoints, k: 'l' | 'r'): void {
  const leg = p.on.legs[k];
  const cut = (o: Cut): Mesh =>
    plate({
      lod,
      on: leg,
      rows: 1,
      cols: lod === 2 ? 1 : 2,
      color: BONE,
      moulded: lod === 2 ? 0 : 0.35,
      ...o,
    });
  // Two hinged lames over the front and outside of the thigh, the lower tucked under the upper.
  const thigh = { centre: 0.72, keel: 0.014 } as const;
  add(
    `tasset_${k}`,
    lod === 0
      ? merge([
          cut({ ...thigh, from: 0.03, to: 0.15, half: [0.8, 0.86], lift: [0.026, 0.036] }),
          cut({
            ...thigh,
            from: 0.135,
            to: 0.25,
            half: [0.84, 0.6],
            lift: [0.022, 0.032],
            color: BONE_DARK,
          }),
        ])
      : lod === 1
        ? cut({ ...thigh, from: 0.035, to: 0.245, half: [0.85, 0.66], lift: [0.026, 0.036] })
        : // Far away it is one flat quad, clear of the round of the thigh, and has a back: from across
          // the other leg one saw through it.
          backed(
            cut({ ...thigh, from: 0.035, to: 0.245, half: [0.85, 0.66], lift: [0.044, 0.052] }),
          ),
  );
  if (lod === 2) return;
  /** A leather band behind the limb: what holds the plate on. */
  const tie = (on: Surface, along: number, lift: number): Mesh =>
    panel({
      lod: 2,
      on,
      from: along,
      to: along + 0.022,
      half: [2.1, 2.1],
      centre: Math.PI,
      lift,
      rows: 1,
      cols: 7,
      color: LEATHER,
    });
  add(
    `greave_${k}`,
    merge([
      // The knee cop comes to a point where he kneels.
      cut({
        from: 0.395,
        to: 0.53,
        half: [0.72, 0.86],
        centre: 0.08,
        lift: [0.012, 0.016],
        keel: 0.03,
        peak: 0.5,
        rows: 2,
      }),
      // The shin guard starts under the cop and stops over the blouse; its keel is the shin's.
      cut({
        from: 0.518,
        to: 0.715,
        half: [0.98, 0.58],
        centre: 0.08,
        lift: [0.01, 0.014],
        keel: 0.02,
        rows: 1,
        color: BONE_DARK,
      }),
      ...(lod === 0 ? [tie(leg, 0.46, 0.006), tie(leg, 0.62, -0.002)] : []),
    ]),
  );
  add(`elbow_${k}`, elbowCop(lod, p.arms[k]));
  // Gauntlet: a flared cuff over the last third of the forearm and a keeled plate on its back.
  const fore = p.on.arms[k];
  add(
    `gauntlet_${k}`,
    merge([
      hoop({
        lod,
        on: fore,
        from: 0.5,
        to: 0.6,
        lift: [0.015, 0.008],
        segments: SEG(lod, 8, 6, 4),
        color: BONE_DARK,
      }),
      ...(lod === 0
        ? [
            plate({
              lod,
              on: fore,
              from: 0.42,
              to: 0.585,
              half: [0.95, 0.8],
              centre: Math.PI / 2,
              lift: [0.016, 0.018],
              keel: 0.012,
              rows: 1,
              cols: 4,
              color: BONE,
              moulded: 0.6,
            }),
          ]
        : []),
    ]),
  );
}
