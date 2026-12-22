// Scots pine (Pinus sylvestris), old and open-grown: 22 m tall on a 0.9 m bole that is grey-brown and
// fissured below and flakes to orange-red above, bare to 13 m, under broken tiers of flat needle pads on
// crooked orange limbs. The plan (tree.ts) places the pads and grows the wood into them; every LOD draws
// that plan: LOD0 bent needle sprays on every shoot, LOD1 fewer and larger ones, LOD2 a few sprays per
// pad. recipes/pine/README.md.

import {
  type BuildContext,
  defineAsset,
  dmath,
  hex,
  type Lod,
  type Mesh,
  merge,
  type Rng,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { barkTone, barkTube } from '../_lib/trees/bark.ts';
import { cellSpray } from '../_lib/trees/cards.ts';
import { farCrown } from '../_lib/trees/far.ts';
import { type Floor, floorPatch, groundStrip } from '../_lib/trees/floor.ts';
import { foliage } from '../_lib/trees/foliage.ts';
import { rootedReal } from '../_lib/trees/real.ts';
import { limbLine } from '../_lib/trees/skeleton.ts';
import { limbWood, type WoodDetail } from '../_lib/trees/wood.ts';
import { LIGHT, type Plan, planPine, SIZE } from './tree.ts';

/** Skeleton and pad seed. */
const SEED = 1;

const LEAF = {
  // The bushy upper part of the painted needle spray; its bare stalks would leave gaps.
  uv: cellSpray('foliage_needles', [0.02, 0.98, 0.26, 0.88]),
  size: [0.95, 1.25],
  sprays: 7,
  fan: 0.9,
  rise: 0.45,
  bend: 0.1,
  vary: 0.12,
  along: 0.03,
} as const;

const WOOD: readonly [WoodDetail, WoodDetail, WoodDetail] = [
  {
    thinnest: 0,
    bend: 0.04,
    longest: 1.2,
    sides: (r) => (r > 0.12 ? 8 : r > 0.05 ? 5 : 3),
  },
  { thinnest: 0.045, bend: 0.12, longest: 2.4, sides: (r) => (r > 0.12 ? 6 : 3) },
  { thinnest: 0.12, bend: 0.8, longest: 9, sides: () => 3 },
];

/** Needle litter: rust-brown, thinning to dry heath at the rim. */
const FLOOR: Floor = {
  radius: 3.4,
  sides: [28, 16, 8],
  ground: groundStrip('pine_litter', 4, {
    tones: ['#664c34', '#7b5d41', '#90714f'],
    bits: { tone: '#54402d', share: 0.3 },
    painted: 1.2,
  }),
  mix: [hex('#b8a890'), hex('#e4d8c4'), hex('#ffffff')],
  rim: hex('#dfe0c0'),
  wobble: 0.18,
};

const FLARE = [1.55, 1.25, 1.07] as const;
/** Bole ring (tree.ts BOLE) where the flare ends: breast height is just above it. */
const FLARE_TOP = 3;
/** Rings between which the grey plates of the old bark give way to the orange flakes. */
const PLATES = 8;

/** Roots and bole. The grey bark is its own thicker skin, ending in torn tongues over the orange. */
function bole(plan: Plan, lod: Lod, noise: (p: Vec3) => number): [Mesh, Mesh] {
  const run = (plan.tree.limbs()[0] ?? []).slice(0, plan.fork + 1);
  const at = run.map((id) => plan.tree.nodes[id] ?? { p: [0, 0, 0] as Vec3, r: 0 });
  const sides = [16, 10, 6][lod] ?? 6;
  const swell = (angle: number, ring: number): number => {
    const f = (FLARE[ring] ?? 1) - 1;
    return 1 + f * (0.7 + 0.5 * dmath.cos(4 * angle + 0.6) * (0.6 + 0.4 * dmath.cos(angle)));
  };
  const old = barkTone({
    low: [1, 1, 1],
    high: [1, 0.92, 0.84],
    z0: 1,
    z1: 7,
    moss: 0.5,
    lichen: 0.5,
    noise,
  });
  const young = barkTone({ low: [0.5, 0.72, 0.95], high: [1, 1, 1], z0: 5.5, z1: 11.5, noise });
  const last = at.length - 1;
  const rings = (from: number, to: number): number[] =>
    lod === 2 ? [from, to] : at.map((_, i) => i).slice(from, to + 1);
  /** `thin` sets a tube back under the bark that lies over it, metres. */
  const tube = (
    ids: readonly number[],
    strip: 'bark_oak' | 'bark_pine',
    color: (p: Vec3, n: Vec3) => Vec3,
    thin = 0,
  ): Mesh =>
    barkTube({
      path: ids.map((i) => at[i]?.p ?? [0, 0, 0]),
      radii: ids.map((i) => (at[i]?.r ?? 0) - thin),
      sides,
      strip,
      color,
      swell: (angle, k) => swell(angle, ids[k] ?? 0),
      caps: ids.includes(last) ? 'both' : 'none',
    });
  const roots = tube(rings(0, FLARE_TOP), 'bark_oak', old);
  const plates = tube(rings(FLARE_TOP, PLATES), 'bark_oak', old);
  if (lod === 2) return [roots, merge([plates, tube([PLATES, last], 'bark_pine', young)])];
  const upper = tube(rings(PLATES - 3, last), 'bark_pine', young, 0.018);
  return [roots, merge([tear(plates, at[PLATES]?.p ?? [0, 0, 0]), upper])];
}

/**
 * The top ring of the grey bark pulled up and down into tongues and tucked in under the orange, so the
 * old bark ends the way it flakes off and not in a painted line.
 */
function tear(m: Mesh, top: Vec3): Mesh {
  const positions = new Float32Array(m.positions);
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs((positions[i + 2] ?? 0) - top[2]) > 0.05) continue;
    const [x, y] = [(positions[i] ?? 0) - top[0], (positions[i + 1] ?? 0) - top[1]];
    const a = dmath.atan2(y, x);
    const k = 1 - 0.03 / dmath.hypot(x, y);
    const tongue = 0.7 * dmath.sin(3 * a + 1) + 0.45 * dmath.sin(7 * a);
    positions.set([top[0] + x * k, top[1] + y * k, top[2] + tongue], i);
  }
  return { ...m, positions };
}

/** What is left of limbs the bole shed: thin, crooked, barkless, weathered silver, ending in points. */
function snags(plan: Plan, lod: Lod, rng: Rng): Mesh {
  const bones = (plan.tree.limbs()[0] ?? []).slice(6, plan.fork - 1);
  return merge(
    [0, 1, 2, 3, 4].map((k) => {
      const n = plan.tree.nodes[bones[k] ?? 0] ?? { p: [0, 0, 8] as Vec3, r: 0.3 };
      const metres = n.r + rng.range(0.5, 1.5);
      const line = limbLine(
        {
          from: n.p,
          yaw: 200 + k * 137.5,
          slope: rng.range(-12, 14),
          rise: -10,
          metres,
          steps: 4,
          crook: 13,
        },
        rng,
      );
      return barkTube({
        path: [n.p, ...line],
        radii: [0.055, 0.05, 0.036, 0.022, 0],
        sides: lod === 0 ? 5 : 3,
        strip: 'wood_weathered',
        color: () => [0.92, 0.9, 0.86],
        u: 'along',
        caps: 'start',
      });
    }),
  );
}

export const pine = defineAsset({
  name: 'pine',
  kind: 'vegetation',
  tags: ['vegetation', 'tree', 'pine'],
  description:
    'Scots pine (Pinus sylvestris), mature: tall bare bole, orange upper bark, high flat-topped crown of clumped needle pads',
  sources: [
    'https://en.wikipedia.org/wiki/Pinus_sylvestris (up to 35 m tall, trunk up to 1 m diameter; orange upper bark; cones 3–7.5 cm)',
    'https://www.woodlandtrust.org.uk/trees-woods-and-wildlife/british-trees/a-z-of-british-trees/scots-pine/ (mature 35 m; flat-topped crown in age)',
    'https://bbr.nefu.edu.cn/EN/Y2006/V26/I4/490 (P. sylvestris var. mongolica crown: branch angle ≈ 45–50°, smaller in the upper crown; ~3.8 primary branches per whorl)',
  ],
  real: rootedReal({ ...SIZE, source: 'recipes/pine/README.md' }),
  // Low, so the underside of the pads and their orange limbs face the lens.
  hero: { elDeg: 4 },
  budget: { triangles: [40000, 8000, 400] },
  build(ctx: BuildContext) {
    const lod = ctx.lod;
    const rng = ctx.rng.fork(`pine_${SEED}`);
    const plan = planPine(rng);
    const { tree, masses, fork } = plan;
    const noise = valueNoise(ctx.rng.fork('bark'), { scale: 0.7, octaves: 2 });
    const pivot: Vec3 = tree.nodes[fork]?.p ?? [0, 0, 13];
    const [roots, trunk] = bole(plan, lod, noise);
    ctx.part('roots', roots);
    ctx.part('trunk', trunk);
    if (lod < 2) ctx.part('snags', snags(plan, lod, rng.fork('snags')));
    ctx.group('crown', {
      at: pivot,
      motion: { kind: 'sway', axis: [1, 0, 0], degrees: 2, hz: 0.4 },
      clearOf: ['trunk', 'roots'],
    });
    ctx.part(
      'branches',
      limbWood(tree, fork, WOOD[lod], {
        strip: 'bark_pine',
        color: barkTone({ low: [1, 1, 1], high: [0.95, 0.95, 0.95], z0: 13, z1: 21, noise }, pivot),
        origin: pivot,
      }),
      { parent: 'crown' },
    );
    const leaves =
      lod === 2
        ? farCrown(masses, LIGHT, { uv: LEAF.uv, round: 6, grow: 1.28 }, rng, pivot)
        : foliage(
            tree,
            masses,
            LIGHT,
            LEAF,
            lod === 0
              ? { sprays: LEAF.sprays, grow: 1, flat: false }
              : { sprays: 3, grow: 1.5, flat: true },
            rng.fork('leaves'),
            pivot,
          );
    ctx.part('leaves', leaves, {
      parent: 'crown',
      surface: 'cutout',
      connect: { as: 'rest', why: 'needle sprays grow from a point on a shoot' },
    });
    const ground = valueNoise(ctx.rng.fork('ground'), { scale: 1.1, octaves: 2 });
    ctx.part('ground', floorPatch(FLOOR, lod, ground));
  },
});
