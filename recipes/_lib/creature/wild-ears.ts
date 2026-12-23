// The hair in a mammal's ear. The kind builds the cup as thin bare skin, and up close it was a clean grey
// scoop (D1422): a fox's, a wolf's and a bear's are half filled with long pale hair, rooted along the
// inside and lying up across the opening, thinning out toward the tip. Head-local, like wild-head.ts.

import { type CreatureInfo, inCup, type Lod, strandCells, type Vec3 } from '@developerz.ai/ts23d';
import { grizzle, smooth } from './wild-paint.ts';
import type { GroomLayer } from './wild-parts.ts';

export interface EarFur {
  /** The hair's own colour: paler than the coat. */
  readonly colour: Vec3;
  /** Its length, × the ear's height (default 0.34). */
  readonly long?: number;
  /** Cards in one ear at LOD0 (default 150); LOD1 grows a quarter of them, twice as wide. */
  readonly count?: number;
}

/** The layer of a groom that fills the ears; none at LOD2, nor for an animal without ears. */
export function earFur(info: CreatureInfo, lod: Lod, o: EarFur): GroomLayer[] {
  const ear = info.bare.ear;
  if (lod === 2 || !ear) return [];
  const axis: Vec3 = [ear.tip[0] - ear.root[0], ear.tip[1] - ear.root[1], ear.tip[2] - ear.root[2]];
  const tall2 = axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2];
  const tall = Math.sqrt(tall2);
  /** Height share up the ear: 0 root … 1 tip. */
  const up = (p: Vec3): number =>
    ((p[0] - ear.root[0]) * axis[0] +
      (Math.abs(p[1]) - ear.root[1]) * axis[1] +
      (p[2] - ear.root[2]) * axis[2]) /
    tall2;
  // (The cup is about as wide as the ear is half tall, and wraps: its skin is a little under that square.)
  const area = tall * ear.half * 1.7;
  const share = lod === 0 ? 1 : 0.25;
  const grain = grizzle(0.18, 7);
  return [
    {
      name: 'ear-fur',
      density: (p, n) =>
        inCup(info.bare, p, n)
          ? (((o.count ?? 150) * share) / area) * smooth(0.95, 0.45, up(p))
          : 0,
      length: (p) => tall * (o.long ?? 0.34) * (0.55 + 0.45 * smooth(0.8, 0.3, up(p))),
      width: (lod === 0 ? 0.045 : 0.09) * tall,
      segments: lod === 0 ? 2 : 1,
      // Off the wall and across the opening, not flat on the skin.
      lift: 0.75,
      bend: 0.5,
      droop: 0.05,
      roll: 0.8,
      sink: 0.001,
      cells: strandCells('fur_clumps', 'fur'),
      color: (p) => grain(p, o.colour),
      // (The cup is in its own shade: hair at its own value was grey wire there.)
      tone: [0.95, 1.35],
    },
  ];
}
