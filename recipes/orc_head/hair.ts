// Card hair of the orc (`orcCardHair`): strand cards over the scalp lock combed into the knot
// (topknot.ts), a full beard on chin and jaw over a hair-painted chin (build.ts `scalp` paint), and
// coarse brows. The beard gathers into points: each card is combed toward the middle of its lock,
// longest there, with paler strands over a dark base.

import type { Field, Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import type { Surface, V } from '../_lib/bust/kit.ts';
import { browLayers, withBrowComb } from '../_lib/face/brows.ts';
import type { CardHairStyle } from '../_lib/face/hair-cards.ts';
import { C } from './palette.ts';
import { H, SK } from './spec.ts';
import { KNOT } from './topknot.ts';
import { tuskExit } from './tusks.ts';

/** Where the left tusk leaves the lower lip (the beard parts round it). */
const TUSK_EXIT = tuskExit();

const mix = (a: V, b: V, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Scalp lock: the crown patch the knot gathers (the rest of the head is shaved). */
export const scalpLock: Field = (p) =>
  dmath.hypot((p[0] + 0.045) / 1.25, p[1] / 0.95, Math.min(0, p[2] - 0.555)) - 0.05;

/** Beard: chin and jaw from under the lower lip to the jaw angle and a little under the jaw,
 *  in front of the ears, parted round the tusks' bases (a 2.4 cm clearing round where each
 *  leaves the lip) — never on the lips or swallowing the tusk roots. */
export const beardRegion: Field = (p) =>
  Math.max(
    p[2] - (SK.cheilion[2] - 0.018) - Math.max(0, SK.cheilion[0] - 0.02 - p[0]) * 0.9,
    SK.tragion[0] + 0.045 - p[0],
    SK.menton[2] - 0.025 - p[2],
    0.024 - dmath.hypot(p[0] - TUSK_EXIT[0], Math.abs(p[1]) - TUSK_EXIT[1], p[2] - TUSK_EXIT[2]),
  );

/** Coarse brows on the brow shelf (it stands 3 cm proud of the base's brow line). */
const BROWS = {
  thick: 0.007,
  length: 0.016,
  density: 300000,
  tone: [0.45, 0.8],
  reach: 0.035,
} as const;

/** How far round the jaw `p` is from the middle of its beard lock, in half locks (−1 … 1). */
function inLock(p: Vec3): number {
  const turn = dmath.atan2(p[1], p[0] - SK.tragion[0]) / LOCK;
  return 2 * (turn - Math.round(turn));
}
/** One beard lock's width round the jaw, radians: some eleven of them from ear to ear. */
const LOCK = 0.27;

/** Card hair for `cardHair` on the orc: `skull` is the stage-2 skin surface (build.ts `body`). A
 *  dense base of short flat clumps hides the painted chin, coarse locks hang from it in clumps
 *  and wiry strays break the outline; the brows are coarse cards on the brow shelf. */
export function orcCardHair(skull: Surface): CardHairStyle {
  /** Down and a little forward, in toward the lock's middle: strands meet in a point. */
  const gathered = (p: Vec3, n: Vec3): Vec3 => {
    const [x, y] = [p[0] - SK.tragion[0], p[1]];
    const r = dmath.hypot(x, y) || 1;
    const pull = -0.55 * inLock(p);
    return [0.3 + 0.2 * n[0] - (y / r) * pull, (x / r) * pull, -1];
  };
  /** Long in the lock's middle, a third shorter between two. */
  const points =
    (long: number) =>
    (p: Vec3): number =>
      long * (1 - 0.4 * dmath.pow(Math.abs(inLock(p)), 1.5));
  const comb = (p: Vec3, n: Vec3): Vec3 =>
    beardRegion(p) < 0.01
      ? gathered(p, n)
      : [KNOT[0] - p[0], KNOT[1] - p[1], KNOT[2] + 0.02 - p[2]];
  const beard = { kind: 'beard', region: beardRegion, fold: 0.4, tint: [1.1, 1.02, 0.9] } as const;
  return {
    field: skull.field,
    bounds: [
      [-0.16, -0.14, 0.24],
      [0.2, 0.14, 0.62],
    ],
    cell: 0.004,
    comb: withBrowComb(comb, SK, H, BROWS),
    color: mix(C.hairRoot, C.hairTip, 0.3),
    // The lock style (D461): the scalp lock and the beard on its coarse cells, narrower and denser.
    locks: {},
    layers: [
      {
        name: 'scalp_lock',
        kind: 'beard',
        region: scalpLock,
        density: 7000,
        length: 0.06,
        width: 0.012,
        lift: 0.1,
        bend: 0.8,
        droop: 0,
        clump: 5,
      },
      {
        ...beard,
        name: 'beard_base',
        density: 9500,
        length: 0.028,
        width: 0.014,
        lift: 0.08,
        bend: 0.85,
        droop: 0.4,
        hug: 1,
        tone: [0.45, 0.75],
      },
      {
        ...beard,
        name: 'beard',
        density: 9500,
        length: points(0.07),
        width: 0.011,
        lift: 0.22,
        bend: 0.6,
        droop: 0.65,
        clump: 3,
        tone: [0.6, 1.3],
        hug: 0.6,
      },
      {
        // The paler strands down each lock's middle: one tone was one dark fringe.
        ...beard,
        name: 'beard_light',
        region: (p) => Math.max(beardRegion(p), (Math.abs(inLock(p)) - 0.4) * 0.02),
        density: 6000,
        length: points(0.075),
        width: 0.007,
        lift: 0.3,
        bend: 0.6,
        droop: 0.6,
        clump: 3,
        tint: [1.5, 1.32, 1.1],
        tone: [0.8, 1.9],
        hug: 0.5,
      },
      {
        ...beard,
        name: 'beard_wisp',
        kind: 'wisp',
        density: 2500,
        length: 0.05,
        width: 0.006,
        lift: 0.35,
        bend: 0.5,
        droop: 0.5,
        fold: 0,
        tone: [0.8, 1.2],
      },
      ...browLayers(SK, H, BROWS),
    ],
  };
}
