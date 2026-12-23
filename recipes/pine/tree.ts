// The Scots pine's plan: flat needle pads in broken tiers round the top of a long bole, a crooked limb
// laid to each, and the finer wood grown into them. One plan per seed, shared by every LOD.

import { dmath, length, type Rng, sub, type Vec3 } from '@developerz.ai/ts23d';
import { buds, type CrownLight, type Mass } from '../_lib/trees/crown.ts';
import { limbLine, Skeleton } from '../_lib/trees/skeleton.ts';

export const SIZE = { height: 22, spread: 11.5, dbh: 0.9 } as const;

/**
 * Pads: compass (degrees), distance out, height, radius (metres). Three broken tiers with sky between
 * them, a flat top, and the lowest pads on two sides only: old pines shed the shaded limbs first.
 */
const PADS: readonly (readonly [number, number, number, number])[] = [
  [350, 0.7, 20.2, 1.7],
  [130, 2, 19.9, 1.7],
  [245, 2.1, 19.7, 1.8],
  [20, 3.2, 18.9, 1.9],
  [92, 2.9, 18.8, 1.9],
  [168, 3.4, 19, 1.8],
  [232, 3.2, 18.5, 1.9],
  [305, 3.2, 19, 1.9],
  [62, 3.4, 16.8, 1.8],
  [140, 3.5, 16.4, 1.9],
  [278, 3.4, 16.5, 2],
  [345, 3.5, 17, 1.7],
  [203, 3.7, 14.7, 1.7],
  [312, 3.4, 14.2, 1.6],
];
const FLAT = 0.44;

export const LIGHT: CrownLight = {
  sunny: [1, 1, 0.86],
  shady: [0.7, 0.75, 0.74],
  heart: [0, 0, 16.5],
  reach: [6, 6, 6],
};

export interface Plan {
  readonly tree: Skeleton;
  readonly masses: readonly Mass[];
  /** Trunk node the crown starts from. */
  readonly fork: number;
}

/** The bole in the XZ plane (its width across Y is the breast-height diameter), leaning a little. */
const BOLE: readonly Vec3[] = [0.25, 0.6, 1.2, 2.6, 4.2, 5.6, 6.6, 7.6, 9, 10.4, 11.8, 13].map(
  (z) => [0.16 * dmath.sin(z * 0.33), 0, z],
);

export function planPine(rng: Rng): Plan {
  const shake = rng.fork('masses');
  const masses = PADS.map(([yaw, out, z, r]): Mass => {
    const a = ((yaw + shake.range(-8, 8)) * Math.PI) / 180;
    const o = out * shake.range(0.94, 1.03);
    return {
      c: [o * dmath.cos(a), o * dmath.sin(a), z + shake.range(-0.15, 0.15)],
      r: [r * shake.range(0.95, 1.1), r * shake.range(0.95, 1.1), r * FLAT],
    };
  });
  const tree = new Skeleton([0, 0, 0]);
  const bole = tree.limb(0, BOLE);
  const fork = bole[bole.length - 1] ?? 0;
  const way = rng.fork('limbs');
  const top = tree.nodes[fork]?.p ?? [0, 0, 13];
  const leader = tree.limb(
    fork,
    limbLine({ from: top, yaw: 40, slope: 86, rise: 0, metres: 7, steps: 10, crook: 9 }, way),
  );
  for (const m of masses.slice(1)) {
    // Each limb leaves the leader well below its pad and climbs into it from underneath.
    const low = m.c[2] - way.range(1.1, 2.1);
    const at =
      [fork, ...leader].find((id) => (tree.nodes[id]?.p[2] ?? 0) >= low) ?? leader[9] ?? fork;
    const from = tree.nodes[at]?.p ?? top;
    const to = sub(m.c, from);
    const flat = dmath.hypot(to[0], to[1]);
    tree.limb(
      at,
      limbLine(
        {
          from,
          yaw: (dmath.atan2(to[1], to[0]) * 180) / Math.PI,
          slope: (dmath.atan2(to[2], flat) * 180) / Math.PI - 7,
          rise: 14,
          metres: 0.72 * length(to),
          steps: 5,
          crook: 20,
        },
        way,
      ),
    );
  }
  tree.reach(
    {
      buds: buds(masses, 0.42, rng.fork('buds')),
      step: 0.4,
      stop: 0.5,
      wander: 0.3,
      lift: 0.08,
      from: fork,
    },
    rng.fork('reach'),
  );
  tree.relax(1, fork + 1);
  tree.girth(SIZE.dbh / 2, 2.35);
  return { tree, masses, fork };
}
