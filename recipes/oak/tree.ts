// The oak's plan: where its leaf masses and its heavy limbs are, and the wood grown between the two.
// One plan per seed, shared by every LOD.

import { dmath, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { buds, type CrownLight, type Mass } from '../_lib/trees/crown.ts';
import { limbLine, Skeleton } from '../_lib/trees/skeleton.ts';

export const SIZE = { height: 20, spread: 24, dbh: 1.3 } as const;

/** Rings of leaf masses from the skirt to the top: how many, how far out, how high, how big. */
const RINGS = [
  { count: 9, out: 8.9, z: 6.5, r: 3, flat: 0.72 },
  { count: 9, out: 8, z: 10.7, r: 3.1, flat: 0.76 },
  { count: 7, out: 5.8, z: 14.1, r: 3, flat: 0.78 },
  { count: 3, out: 2.1, z: 16.6, r: 3, flat: 0.78 },
] as const;

export const LIGHT: CrownLight = {
  sunny: [0.92, 0.88, 0.74],
  shady: [0.46, 0.52, 0.56],
  heart: [0, 0, 9.5],
  reach: [12, 12, 10.5],
};

export interface Plan {
  readonly tree: Skeleton;
  readonly masses: readonly Mass[];
  /** Trunk node the crown forks from. */
  readonly fork: number;
}

function leafMasses(rng: Rng): Mass[] {
  return RINGS.flatMap((ring, k) => {
    const turn = rng.range(0, 360);
    return Array.from({ length: ring.count }, (_, i): Mass => {
      const yaw = ((turn + (360 * (i + rng.range(-0.22, 0.22))) / ring.count) * Math.PI) / 180;
      const out = ring.out * rng.range(0.9, 1.04);
      const r = ring.r * rng.range(0.82, 1.1);
      const z = ring.z + rng.range(-0.9, 0.9) * (k === 3 ? 0.3 : 1);
      return {
        c: [out * dmath.cos(yaw), out * dmath.sin(yaw), z],
        r: [r, r * rng.range(0.9, 1.1), r * ring.flat],
      };
    });
  });
}

/** The bole in the XZ plane, so its width across Y is the breast-height diameter. */
const BOLE: readonly Vec3[] = [
  [0.01, 0, 0.3],
  [0.02, 0, 0.7],
  [0.03, 0, 1.2],
  [0.04, 0, 1.9],
  [0.03, 0, 2.6],
  [0, 0, 3.3],
  [-0.03, 0, 4],
];

export function planOak(rng: Rng): Plan {
  const masses = leafMasses(rng.fork('masses'));
  const tree = new Skeleton([0, 0, 0]);
  const bole = tree.limb(0, BOLE);
  const fork = bole[bole.length - 1] ?? 0;
  const way = rng.fork('limbs');
  // Low limbs: long, heavy, almost level, turning up at the ends.
  for (let k = 0; k < 7; k++) {
    const at = bole[bole.length - 1 - (k % 3)] ?? fork;
    const from = tree.nodes[at]?.p ?? [0, 0, 4];
    tree.limb(
      at,
      limbLine(
        {
          from,
          yaw: 20 + k * 137.5,
          slope: way.range(12, 34),
          rise: way.range(5, 25),
          metres: way.range(4.4, 6),
          steps: 7,
          crook: 24,
        },
        way,
      ),
    );
  }
  // The leader wanders up through the crown and throws the upper limbs.
  const leader = tree.limb(
    fork,
    limbLine(
      { from: [-0.03, 0, 4], yaw: 60, slope: 78, rise: 0, metres: 8, steps: 10, crook: 16 },
      way,
    ),
  );
  for (let k = 0; k < 6; k++) {
    const at = leader[2 + k] ?? fork;
    tree.limb(
      at,
      limbLine(
        {
          from: tree.nodes[at]?.p ?? [0, 0, 6],
          yaw: 75 + k * 137.5,
          slope: way.range(28, 50),
          rise: 10,
          metres: way.range(2.4, 3.6),
          steps: 5,
          crook: 22,
        },
        way,
      ),
    );
  }
  tree.reach(
    {
      buds: buds(masses, 1.15, rng.fork('buds')),
      step: 0.62,
      stop: 0.8,
      wander: 0.28,
      lift: 0.05,
      from: fork,
    },
    rng.fork('reach'),
  );
  tree.relax(2, fork + 1);
  tree.girth(SIZE.dbh / 2, 2.25);
  return { tree, masses, fork };
}
