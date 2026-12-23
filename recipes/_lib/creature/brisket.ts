// A chest that ends where the animal's does: the point of the shoulder a hand before the forelegs, and from there
// down and back to between them. The kind's ribcage is one egg, and its low front end hung before the legs of a
// wolf and a fox as a round bag. For `options.body`.

import type { Bones, SculptEdit } from '@developerz.ai/ts23d';

export interface Brisket {
  /** How far before the shoulder joint the chest reaches at its point and at the elbow, ÷ shoulder height. */
  readonly point: number;
  readonly elbow: number;
  /** The heights of those two, ÷ shoulder height. */
  readonly heights: readonly [number, number];
  /** Blend of the cut, ÷ shoulder height. */
  readonly soft?: number;
}

/** Takes off what stands before the line from the point of the shoulder down to the front of the elbow. */
export function brisket(b: Bones, o: Brisket): SculptEdit[] {
  const H = b.height;
  const shoulder = b.legs.find((l) => l.name === 'fore')?.joints[0];
  if (!shoulder) return [];
  const [high, low] = o.heights;
  const slope = (o.point - o.elbow) / (high - low);
  /** The chest's front at a height. */
  const front = (z: number): number => {
    const t = Math.min(high, Math.max(low, z / H));
    return shoulder[0] + H * (o.elbow + slope * (t - low));
  };
  const scale = 1 / Math.sqrt(1 + slope * slope);
  const x = shoulder[0];
  return [
    {
      op: 'subtract',
      // Up the neck nothing goes: over the point the line leaves forward.
      field: (p) => Math.max((front(p[2]) - p[0]) * scale, (p[2] - (high + 0.02) * H) * 0.8),
      bounds: [
        [x - 0.1 * H, -0.5 * H, 0.1 * H],
        [x + 0.8 * H, 0.5 * H, (high + 0.1) * H],
      ],
      blend: (o.soft ?? 0.06) * H,
    },
  ];
}
