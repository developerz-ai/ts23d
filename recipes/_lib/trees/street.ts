// Street trees at scene budgets: a London plane (broad, egg-shaped, maple-like leaves) or a honey
// locust (an airy vase of fine leaves), pruned to a clear bole. Grown like the hero trees from leaf
// masses and a skeleton, but with a handful of each: about 800 triangles near, 140 mid, 25 far.
// Build a few by seed, then place each many times, scaled from `STREET_SIZE`.

import {
  dmath,
  type Lod,
  type Mesh,
  merge,
  type Rng,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { barkTone, barkTube } from './bark.ts';
import { cellSpray } from './cards.ts';
import { buds, type CrownLight, type Mass } from './crown.ts';
import { farCrown } from './far.ts';
import { foliage, type Leafage } from './foliage.ts';
import { limbLine, Skeleton } from './skeleton.ts';
import { limbWood, type WoodDetail } from './wood.ts';

export type StreetSpecies = 'plane' | 'locust';

export interface StreetTree {
  /** Trunk and limbs: an opaque mesh standing on z = 0. */
  readonly wood: Mesh;
  /** Leaf cards: give the part `surface: 'cutout'`. */
  readonly leaves: Mesh;
}

/** Reach of the crown from the trunk and total height, metres, leaves included: what to scale from. */
export const STREET_SIZE = { radius: 3.4, height: 9.6 } as const;

/** Reach and height of the leaf masses the crown light is set by. */
const RADIUS = 2.8;
const HEIGHT = 9.5;
/** How far LOD0's sprays reach above and below their masses, metres. */
const PROUD = 0.4;
/** Clear bole over the sidewalk. */
const BOLE = 2.9;
/** Radius of the trunk at the ground and at the top of its bole, metres. */
const [FOOT, GIRTH] = [0.26, 0.17];

interface Habit {
  /** Leaf masses: how many, distance out, height, radius, flatness (metres). */
  readonly rings: readonly (readonly [number, number, number, number, number])[];
  readonly leaf: Leafage;
  readonly light: Pick<CrownLight, 'sunny' | 'shady'>;
  /** Tint that turns the fine-leaved cell into this species' green, for the lower LODs. */
  readonly far: Vec3;
  readonly bark: { readonly strip: 'bark_oak' | 'bark_birch'; readonly tint: Vec3 };
}

const LEAF = { sprays: 5, fan: 0.95, rise: 0.05, bend: 0, vary: 0.14, along: 0.03 } as const;
/** The finest-leaved cell: honey locust, and any tree far enough off that maple leaves look like stars. */
const FINE = cellSpray('foliage_birch', [0.12, 0.88, 0.24, 0.9]);

const HABITS: Readonly<Record<StreetSpecies, Habit>> = {
  plane: {
    rings: [
      [4, 1.45, 4.6, 1.35, 0.9],
      [3, 1.2, 6.6, 1.4, 0.9],
      [1, 0.2, 8.2, 1.3, 0.85],
    ],
    leaf: { ...LEAF, uv: cellSpray('foliage_maple', [0.08, 0.92, 0.28, 1]), size: [1.05, 1.15] },
    light: { sunny: [1, 0.96, 0.86], shady: [0.5, 0.55, 0.55] },
    far: [0.66, 0.8, 0.8],
    // Plane bark flakes to olive and cream.
    bark: { strip: 'bark_birch', tint: [0.46, 0.45, 0.34] },
  },
  locust: {
    rings: [
      [3, 1.6, 5.6, 1.2, 0.62],
      [4, 1.5, 7.2, 1.25, 0.6],
      [2, 0.7, 8.6, 1.15, 0.6],
    ],
    leaf: {
      ...LEAF,
      uv: FINE,
      size: [1.15, 0.95],
    },
    light: { sunny: [0.98, 0.96, 0.7], shady: [0.56, 0.62, 0.55] },
    far: [1, 1, 1],
    bark: { strip: 'bark_oak', tint: [1, 1, 1] },
  },
};

/** Sides of the trunk near and mid. */
const SIDES = [7, 4] as const;
const WOOD: Readonly<Record<0 | 1, WoodDetail>> = {
  0: { thinnest: 0, bend: 0.3, longest: 2.2, sides: (r) => (r > 0.07 ? 5 : 3) },
  1: { thinnest: 0.055, bend: 0.4, longest: 9, sides: () => 3 },
};

/** Far off two masses hold the outline: the lower and the upper half of the real ones, boxed. */
function halves(masses: readonly Mass[]): Mass[] {
  const up = [...masses].sort((a, b) => a.c[2] - b.c[2]);
  const n = Math.ceil(up.length / 2);
  return [up.slice(0, n), up.slice(n)].map((half): Mass => {
    const side = (k: 0 | 1 | 2): readonly [number, number] => {
      const lo = Math.min(...half.map((m) => m.c[k] - m.r[k]));
      const hi = Math.max(...half.map((m) => m.c[k] + m.r[k]));
      return [(lo + hi) / 2, (hi - lo) / 2];
    };
    const [x, y, z] = [side(0), side(1), side(2)];
    return { c: [x[0], y[0], z[0]], r: [x[1], y[1], z[1]] };
  });
}

export function streetTree(species: StreetSpecies, lod: Lod, rng: Rng): StreetTree {
  const habit = HABITS[species];
  const shake = rng.fork('masses');
  const masses = habit.rings.flatMap(([count, out, z, r, flat]): Mass[] => {
    const turn = shake.range(0, 2 * Math.PI);
    return Array.from({ length: count }, (_, i): Mass => {
      const a = turn + ((i + shake.range(-0.2, 0.2)) / count) * 2 * Math.PI;
      const o = out * shake.range(0.85, 1.1);
      const k = r * shake.range(0.85, 1.15);
      return {
        c: [o * dmath.cos(a), o * dmath.sin(a), z + shake.range(-0.35, 0.35)],
        r: [k, k, k * flat],
      };
    });
  });
  const light: CrownLight = {
    ...habit.light,
    heart: [0, 0, 0.62 * HEIGHT],
    reach: [RADIUS, RADIUS, 0.42 * HEIGHT],
  };
  const lean = shake.range(-0.12, 0.12);
  const noise = valueNoise(rng.fork('bark'), { scale: 0.5, octaves: 1 });
  const { strip, tint } = habit.bark;
  const color = barkTone({
    low: [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.8],
    high: tint,
    z0: 0,
    z1: 1.6,
    noise,
  });
  // Near, the sprays stand out past the masses they grow in; far cards have to be told to.
  const full = masses.map((m): Mass => ({ c: m.c, r: [m.r[0], m.r[1], m.r[2] + PROUD] }));
  if (lod === 2) {
    // A post and two clumps: nothing of the grown wood shows, so none is grown.
    const wood = barkTube({
      path: [
        [0, 0, 0],
        [lean, 0, BOLE],
        [0, 0, 6],
      ],
      radii: [FOOT, GIRTH, 0],
      sides: 3,
      strip,
      color,
    });
    const far = { uv: FINE, round: 3, grow: 1.05, tint: habit.far };
    return { wood, leaves: farCrown(halves(full), light, far, rng, [0, 0, 0]) };
  }
  const tree = new Skeleton([0, 0, 0]);
  const bole = tree.limb(0, [
    [0, 0, 0.25],
    [lean * 0.4, 0, 1.5],
    [lean, 0, BOLE],
  ]);
  const fork = bole[2] ?? 0;
  const way = rng.fork('limbs');
  tree.limb(
    fork,
    limbLine(
      { from: [lean, 0, BOLE], yaw: 0, slope: 86, rise: 0, metres: 4.2, steps: 5, crook: 11 },
      way,
    ),
  );
  tree.reach(
    {
      buds: buds(masses, 1.25, rng.fork('buds')),
      step: 0.5,
      stop: 0.6,
      wander: 0.2,
      lift: 0.12,
      from: fork,
    },
    rng.fork('reach'),
  );
  tree.relax(1, fork + 1);
  tree.girth(GIRTH, 2.2);
  const trunk = (tree.limbs()[0] ?? []).slice(0, fork + 1);
  const wood = merge([
    barkTube({
      path: trunk.map((id) => tree.nodes[id]?.p ?? [0, 0, 0]),
      radii: trunk.map((id, i) => (i === 0 ? FOOT : (tree.nodes[id]?.r ?? 0.15))),
      sides: SIDES[lod],
      strip,
      color,
      // What the leader stands in: seated inside an open rim, it would touch nothing.
      caps: 'end',
    }),
    limbWood(tree, fork, WOOD[lod], { strip, color, bole: SIDES[lod] }),
  ]);
  const leaves =
    lod === 0
      ? foliage(
          tree,
          masses,
          light,
          habit.leaf,
          { sprays: LEAF.sprays, grow: 1, flat: true },
          rng.fork('leaves'),
          [0, 0, 0],
        )
      : farCrown(full, light, { uv: FINE, round: 3, grow: 1.2, tint: habit.far }, rng, [0, 0, 0]);
  return { wood, leaves };
}
