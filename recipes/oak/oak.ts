// English oak (Quercus robur), open-grown, about 150 years old: 20 m tall, 24 m across, a 1.3 m bole
// that breaks at 3–4 m into heavy, crooked, near-level limbs under a lumpy dome of foliage.
// The plan (tree.ts) places leaf masses where photos of field oaks show them and grows the wood to
// reach every one, so leaves sit all over the outside of the crown and no limb ends in the open. Every
// LOD draws that one plan: LOD0 six bent leaf sprays per twig, LOD1 fewer and larger ones on the
// thicker limbs, LOD2 one painted clump per leaf mass. recipes/oak/README.md.

import {
  type BuildContext,
  defineAsset,
  hex,
  type Lod,
  type Mesh,
  merge,
  type Rng,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { barkTone, barkTube, farBark } from '../_lib/trees/bark.ts';
import { cellSpray } from '../_lib/trees/cards.ts';
import { farCrown } from '../_lib/trees/far.ts';
import { type Floor, floorPatch, groundStrip } from '../_lib/trees/floor.ts';
import { foliage } from '../_lib/trees/foliage.ts';
import { farShed, type Litter, litter, reachOf } from '../_lib/trees/litter.ts';
import { rootedReal } from '../_lib/trees/real.ts';
import { scar } from '../_lib/trees/scar.ts';
import { limbLine } from '../_lib/trees/skeleton.ts';
import { limbWood, type WoodDetail } from '../_lib/trees/wood.ts';
import { LIGHT, type Plan, planOak, SIZE } from './tree.ts';

/** Skeleton and leaf-mass seed. */
const SEED = 1;

const LEAF = {
  // The leafy part of the painted twig (its bare stem would leave a third of every card empty). The
  // birch cell: at this card size its leaves come out about 13 cm long, an oak's; the broadleaf cell's
  // are twice that. Its light green is tinted down to oak in LIGHT.
  uv: cellSpray('foliage_birch', [0.12, 0.88, 0.24, 0.9]),
  size: [1.1, 1.1],
  sprays: 6,
  fan: 0.95,
  rise: 0.1,
  bend: 0.12,
  vary: 0.14,
  along: 0.05,
} as const;

/** Far, a card is a whole leaf mass, six metres across: this cell's leaves are 20 cm long on it, where
 * the birch twig's came out 70. */
const FAR_UV = cellSpray('foliage_spray', [0.07, 0.93, 0.1, 0.92]);

/** Over the crown's light: the far sprays hide more sky and take more of each other's shade. */
const FAR_TINT: Vec3 = [1.25, 1.2, 1.3];

const WOOD: readonly [WoodDetail, WoodDetail, WoodDetail] = [
  {
    thinnest: 0,
    bend: 0.07,
    longest: 1.3,
    sides: (r) => (r > 0.2 ? 10 : r > 0.09 ? 7 : r > 0.045 ? 5 : 3),
  },
  { thinnest: 0.055, bend: 0.2, longest: 1.45, longFrom: 0.055, sides: (r) => (r > 0.15 ? 6 : 3) },
  // The leader with the sides of its bole, so that the two meet ring to ring.
  { thinnest: 0.21, bend: 1.5, longest: 9, sides: (r) => (r > 0.4 ? 6 : 3), openRoots: true },
];

/** Grazed turf, worn to bare soil and leaf mould round the bole where cattle and people stand. */
const FLOOR: Floor = {
  radius: 8,
  sides: [36, 20, 10],
  ground: groundStrip('oak_turf', 4, {
    tones: ['#46562b', '#586a35', '#6c7c44'],
    bits: { tone: '#7f7446', share: 0.2 },
    painted: 1.1,
  }),
  mix: [hex('#c0a184'), hex('#d8cdae'), hex('#eef2dc'), hex('#ffffff')],
  rim: hex('#f4f8e6'),
  wobble: 0.16,
};

/** Where a low limb was sawn off long ago: at a grown person's height, towards the hero's lens. */
const SCAR = { yaw: -0.8, z: 1.95, half: [0.24, 0.42], radius: 0.72 } as const;

/** In the grass: a limb the wind brought down, twigs, and longer tufts where the cattle leave it. */
const LITTER: Omit<Litter, 'reach' | 'lod'> = {
  clear: 1.3,
  shed: [[[2.4, -4.6], 0.9, 2.6]],
  twigs: 34,
  cones: 0,
  grass: [16, 13],
  blade: [hex('#3f4f22'), hex('#8a9448')],
};

/** The dead limb: up the bole, which way it stands out (degrees), and how long it still is, metres. */
const DEAD = { ring: 4, yaw: -118, metres: 3.3 } as const;

/** Sides of the bole per LOD. */
const SIDES = [20, 12, 6] as const;
/** Bole rings below this index flare into the roots; from it up the trunk is at its DBH. */
const FLARE_TOP = 3;
const FLARE = [1.62, 1.3, 1.1, 1] as const;

function bole(plan: Plan, lod: 0 | 1 | 2, tone: (p: Vec3, n: Vec3) => Vec3): [Mesh, Mesh] {
  const run = (plan.tree.limbs()[0] ?? []).slice(0, plan.fork + 1);
  const at = run.map((id) => plan.tree.nodes[id]);
  const lobes = [0.3, 1.5, 2.45, 3.8, 5.2];
  /** Buttress roots: ridges at five uneven angles, dying out up the bole. */
  const swell = (angle: number, ring: number): number => {
    const f = (FLARE[ring] ?? 1) - 1;
    const ridge = Math.max(
      ...lobes.map((a) => {
        const d = Math.abs(((angle - a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        return Math.max(0, 1 - d / 0.55);
      }),
    );
    return 1 + f * (0.55 + 0.9 * ridge * ridge);
  };
  const last = at.length - 1;
  const rings = lod === 2 ? [0, 1, FLARE_TOP, last] : at.map((_, i) => i);
  const joint = rings.indexOf(FLARE_TOP);
  const tube = (span: readonly [number, number], caps: 'end' | 'none'): Mesh =>
    barkTube({
      path: rings.map((i) => at[i]?.p ?? [0, 0, 0]),
      radii: rings.map((i) => at[i]?.r ?? 0),
      sides: SIDES[lod],
      ...(lod === 2 ? farBark('bark_oak', tone) : { strip: 'bark_oak', color: tone }),
      swell: (angle, k) => swell(angle, rings[k] ?? 0),
      span,
      caps,
    });
  return [tube([0, joint], 'none'), tube([joint, rings.length - 1], 'end')];
}

/** A low limb that died in the shade of the crown: barkless, grey, snapped, with stumps of its branches. */
function deadLimb(plan: Plan, lod: Lod, rng: Rng): Mesh {
  const bones = plan.tree.limbs()[0] ?? [];
  const from = plan.tree.nodes[bones[DEAD.ring] ?? 0]?.p ?? [0, 0, 2.6];
  const wood = (path: readonly Vec3[], thick: number, end: number): Mesh =>
    barkTube({
      path,
      radii: path.map((_, i) => thick + ((end - thick) * i) / (path.length - 1)),
      sides: lod === 0 ? 7 : 3,
      strip: 'wood_weathered',
      color: () => [0.86, 0.81, 0.74],
      u: 'along',
      caps: 'both',
    });
  const line = limbLine(
    { from, yaw: DEAD.yaw, slope: 14, rise: 12, metres: DEAD.metres, steps: 9, crook: 22 },
    rng,
  );
  const near = [from, ...line];
  const parts = [wood(lod === 0 ? near : near.filter((_, i) => i % 3 === 0), 0.17, 0.055)];
  if (lod > 0) return merge(parts);
  for (const [k, hand, metres] of [
    [4, 1, 0.8],
    [6, -1, 1.1],
    [7, 1, 0.55],
    [8, -1, 0.7],
  ] as const) {
    const root = line[k] ?? from;
    const way = { yaw: DEAD.yaw + hand * 52, slope: 22, rise: 14, steps: 4, crook: 20 };
    parts.push(wood([root, ...limbLine({ from: root, ...way, metres }, rng)], 0.045, 0.014));
  }
  return merge(parts);
}

export const oak = defineAsset({
  name: 'oak',
  kind: 'vegetation',
  tags: ['vegetation', 'tree', 'oak'],
  description:
    'English oak (Quercus robur), mature open-grown: broad domed crown on a short thick bole',
  sources: [
    'https://en.wikipedia.org/wiki/Quercus_robur (20–40 m; trunk girth 4–12 m)',
    'https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/british-trees/a-z-of-british-trees/english-oak/ (mature height 20–40 m, broad spreading crown)',
  ],
  real: rootedReal({ ...SIZE, source: 'recipes/oak/README.md' }),
  hero: { elDeg: 8 },
  budget: { triangles: [40000, 8000, 400] },
  build(ctx: BuildContext) {
    const lod = ctx.lod;
    const rng = ctx.rng.fork(`oak_${SEED}`);
    const plan = planOak(rng);
    const { tree, masses, fork } = plan;
    const noise = valueNoise(ctx.rng.fork('bark'), { scale: 0.6, octaves: 2 });
    const pivot: Vec3 = tree.nodes[fork]?.p ?? [0, 0, 4];
    const tone = (origin: Vec3): ((p: Vec3, n: Vec3) => Vec3) =>
      barkTone(
        { low: [1, 1, 1], high: [1, 1, 1], z0: 0, z1: 1, moss: 1, lichen: 0.8, noise },
        origin,
      );
    const [roots, trunk] = bole(plan, lod, tone([0, 0, 0]));
    ctx.part('roots', lod === 0 ? merge([roots, scar(merge([roots, trunk]), SCAR)]) : roots);
    ctx.part('trunk', trunk);
    if (lod < 2) ctx.part('snag', deadLimb(plan, lod, rng.fork('snag')));
    ctx.group('crown', {
      at: pivot,
      motion: { kind: 'sway', axis: [1, 0, 0], degrees: 2, hz: 0.4 },
      clearOf: ['trunk', 'roots'],
    });
    ctx.part(
      'branches',
      limbWood(tree, fork, WOOD[lod], {
        ...(lod === 2
          ? farBark('bark_oak', tone(pivot))
          : { strip: 'bark_oak', color: tone(pivot) }),
        origin: pivot,
        bole: SIDES[lod],
      }),
      { parent: 'crown' },
    );
    const leaves =
      lod === 2
        ? farCrown(
            masses,
            LIGHT,
            { uv: FAR_UV, round: 4, grow: 1.08, fold: 0.16, roll: 0.35, tint: FAR_TINT },
            rng,
            pivot,
          )
        : foliage(
            tree,
            masses,
            LIGHT,
            LEAF,
            lod === 0
              ? { sprays: LEAF.sprays, grow: 1, flat: false }
              : { sprays: 2, grow: 1.6, flat: true },
            rng.fork('leaves'),
            pivot,
          );
    ctx.part('leaves', leaves, {
      parent: 'crown',
      surface: 'cutout',
      connect: { as: 'rest', why: 'leaf sprays grow from a point on a twig' },
    });
    const ground = valueNoise(ctx.rng.fork('ground'), { scale: 2.2, octaves: 2 });
    const patch = floorPatch(FLOOR, lod, ground);
    ctx.part(
      'ground',
      lod === 2
        ? merge([patch, farShed(LITTER.shed)])
        : merge([patch, litter({ ...LITTER, reach: reachOf(patch), lod }, rng.fork('litter'))]),
    );
  },
});
