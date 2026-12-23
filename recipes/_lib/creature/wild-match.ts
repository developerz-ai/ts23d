// Brings a far LOD back to the colour LOD0 has. Near, thousands of cards shade each other and the hide;
// a far mesh has a few hundred, or none on a leg, and the same paint renders paler or flatter there. The
// answer is one measured factor per body region: a ramp up each pair of legs, one up the trunk, the head
// and the tail on their own. The numbers are LOD0's mean colour over the far LOD's from the same cameras;
// lod-drift.ts holds them to it.

import type { Bones, Mesh, Vec3 } from '@developerz.ai/ts23d';
import { sleevesOf } from './far-limbs.ts';
import { mix, nearChain, smooth } from './wild-paint.ts';

/** Four factors (linear RGB) up a ramp, ground → back. */
type Ramp = readonly [Vec3, Vec3, Vec3, Vec3];

export interface Match {
  /** On paw, pastern, shank and the upper leg: the forelegs, then the hind ones to over the thigh. */
  readonly fore: Ramp;
  readonly hind: Ramp;
  /** On the belly's fringe, the lower and the upper flank, the back. */
  readonly trunk: Ramp;
  readonly head: Vec3;
  readonly tail: Vec3;
  /** On the cards over all of that (default 1): a far lock hangs under the belly or stands on the back
   *  alone, unlit by its neighbours, and drew a dark fringe round the animal. */
  readonly cards?: number;
}

/** The heights those factors hold at, × the shoulder height. */
export const RAMPS = {
  fore: [0.045, 0.14, 0.24, 0.38],
  hind: [0.045, 0.14, 0.26, 0.46],
  trunk: [0.44, 0.56, 0.72, 0.92],
} as const;

/** Where a leg ends and the trunk begins, × the shoulder height: the thigh stands out of the flank. */
const TOP = { fore: [0.6, 0.5], hind: [0.66, 0.54] } as const;

/** What a match reads of a skeleton (`Bones`, or a recipe's own landmarks). */
export type MatchFrame = Pick<Bones, 'height' | 'limbR' | 'tailRoot'> & {
  readonly head: Pick<Bones['head'], 'atlas'>;
  readonly legs: readonly Pick<Bones['legs'][number], 'name' | 'joints' | 'radii' | 'foot'>[];
};

/** 0..1 on the fore or the hind legs, both sides: in the flesh of one, under the trunk's coat. */
export function legShare(b: MatchFrame, name: 'fore' | 'hind'): (p: Vec3) => number {
  const l = b.legs.find((q) => q.name === name);
  if (!l) return () => 0;
  const flesh = nearChain([...l.joints, l.foot], (l.radii[1] ?? b.limbR) * 1.8);
  const [over, under] = TOP[name];
  return (p) => smooth(over, under, p[2] / b.height) * flesh(p);
}

function up(ramp: Ramp, heights: readonly number[], z: number): Vec3 {
  let k = 1;
  while (k < ramp.length - 1 && z > (heights[k] ?? 1)) k++;
  const [z0, z1] = [heights[k - 1] ?? 0, heights[k] ?? 1];
  const t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
  return mix(ramp[k - 1] ?? ramp[0], ramp[k] ?? ramp[3], t);
}

/** The factor at a point: each region hands over to the next across a hand's width, so none has an
 *  edge. */
export function matched(m: Match, b: MatchFrame): (p: Vec3) => Vec3 {
  const H = b.height;
  const [tail, head] = [b.tailRoot[0], b.head.atlas[0]];
  const [fore, hind] = [legShare(b, 'fore'), legShare(b, 'hind')];
  return (p) => {
    const z = p[2] / H;
    const legs = mix(up(m.trunk, RAMPS.trunk, z), up(m.fore, RAMPS.fore, z), fore(p));
    const body = mix(legs, up(m.hind, RAMPS.hind, z), hind(p));
    const back = smooth(tail + H * 0.04, tail - H * 0.06, p[0]) * smooth(0.25, 0.35, z);
    const front = smooth(head - H * 0.06, head + H * 0.04, p[0]) * smooth(0.45, 0.6, z);
    return mix(mix(body, m.tail, back), m.head, front);
  };
}

/** A far body's colours evened out over its trunk: each vertex the mean of its neighbours and itself,
 *  `rounds` times. The kind paints hair by hair, and a cell of 5 cm that lands on one dark hair is a dark
 *  chip on the flank; the mean is the colour the near coat has from afar. The legs keep theirs. */
export function evened(body: Mesh, rounds: number): Mesh {
  const end = sleevesOf(body)[0]?.first ?? body.positions.length / 3;
  let colors = new Float32Array(body.colors);
  for (let r = 0; r < rounds; r++) {
    const sum = new Float64Array(colors);
    const n = new Uint16Array(colors.length / 3).fill(1);
    for (let t = 0; t < body.indices.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const i = body.indices[t + k] ?? 0;
        const j = body.indices[t + ((k + 1) % 3)] ?? 0;
        if (i >= end) continue;
        n[i] = (n[i] ?? 0) + 1;
        for (let c = 0; c < 3; c++)
          sum[i * 3 + c] = (sum[i * 3 + c] ?? 0) + (colors[j * 3 + c] ?? 0);
      }
    colors = new Float32Array(colors.length);
    for (let i = 0; i < sum.length; i++) colors[i] = (sum[i] ?? 0) / (n[Math.floor(i / 3)] ?? 1);
  }
  return { ...body, colors };
}
