// Scots pine (Pinus sylvestris), old and open-grown: 22 m tall on a 0.9 m bole that is grey-brown and
// fissured below and flakes to orange-red above, bare to 13 m, under broken tiers of flat needle pads on
// crooked orange limbs. The plan (tree.ts) places the pads and grows the wood into them; every LOD draws
// that plan: LOD0 bent needle sprays on every shoot, LOD1 fewer and larger ones, LOD2 a few painted
// clumps (far-needles.ts) per pad. recipes/pine/README.md.

import {
  type BuildContext,
  defineAsset,
  dmath,
  hex,
  type Lod,
  type Mesh,
  merge,
  type Rng,
  scale,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { type BarkTube, barkTone, barkTube, farBark } from '../_lib/trees/bark.ts';
import { cellSpray } from '../_lib/trees/cards.ts';
import { type Floor, floorPatch, groundStrip } from '../_lib/trees/floor.ts';
import { foliage } from '../_lib/trees/foliage.ts';
import { rootedReal } from '../_lib/trees/real.ts';
import { limbLine } from '../_lib/trees/skeleton.ts';
import { limbWood, type WoodDetail } from '../_lib/trees/wood.ts';
import { farNeedles } from './far-needles.ts';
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
  { thinnest: 0.045, bend: 0.12, longest: 1.2, longFrom: 0.045, sides: (r) => (r > 0.12 ? 6 : 3) },
  // The leader with the sides of its bole, so that the two meet ring to ring.
  { thinnest: 0.12, bend: 0.6, longest: 9, sides: (r) => (r > 0.3 ? 6 : 3), openRoots: true },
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

/** Sides of the bole per LOD. */
const SIDES = [16, 10, 6] as const;

/** Roots and bole. The grey bark is its own thicker skin, ending in torn tongues over the orange. */
function bole(plan: Plan, lod: Lod, noise: (p: Vec3) => number): [Mesh, Mesh] {
  const run = (plan.tree.limbs()[0] ?? []).slice(0, plan.fork + 1);
  const at = run.map((id) => plan.tree.nodes[id] ?? { p: [0, 0, 0] as Vec3, r: 0 });
  const sides = SIDES[lod];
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
  /** The tube through bole rings `ids`; `thin` sets it back under the bark that lies over it, metres. */
  const tube = (ids: readonly number[], look: Partial<BarkTube>, thin = 0): Mesh =>
    barkTube({
      path: ids.map((i) => at[i]?.p ?? [0, 0, 0]),
      radii: ids.map((i) => (at[i]?.r ?? 0) - thin),
      sides,
      strip: 'bark_oak',
      color: old,
      swell: (angle, k) => swell(angle, ids[k] ?? 0),
      ...look,
    });
  if (lod === 2) {
    const [grey, orange] = [farBark('bark_oak', old), farBark('bark_pine', young)];
    const change = at[PLATES]?.p[2] ?? 0;
    const far: Partial<BarkTube> = {
      strip: 'plain',
      color: (p, n) => (p[2] < change ? grey : orange).color(p, n),
    };
    const ids = [0, FLARE_TOP, PLATES - 1, PLATES + 1, last];
    return [
      tube(ids, { ...far, span: [0, 1] }),
      tube(ids, { ...far, span: [1, ids.length - 1], caps: 'end' }),
    ];
  }
  const rings = at.map((_, i) => i);
  const grey = rings.slice(0, PLATES + 1);
  const plates = tube(grey, { atScale: true, span: [FLARE_TOP, PLATES] });
  const under = { strip: 'bark_pine', color: young, atScale: true, caps: 'both' } as const;
  return [
    tube(grey, { atScale: true, span: [0, FLARE_TOP] }),
    merge([tear(plates, at[PLATES]?.p ?? [0, 0, 0]), tube(rings.slice(PLATES - 3), under, 0.018)]),
  ];
}

/** Metres below the top of the grey bark that move with its torn edge: more than twice the longest tongue,
 * so no ring is pulled past the next. */
const TORN = 2.5;

/**
 * The top of the grey bark pulled up and down into tongues, its last ring tucked in under the orange, so
 * the old bark ends the way it flakes off and not in a painted line.
 */
function tear(m: Mesh, top: Vec3): Mesh {
  const positions = new Float32Array(m.positions);
  for (let i = 0; i < positions.length; i += 3) {
    const below = top[2] - (positions[i + 2] ?? 0);
    if (below > TORN) continue;
    const [x, y] = [(positions[i] ?? 0) - top[0], (positions[i + 1] ?? 0) - top[1]];
    const a = dmath.atan2(y, x);
    const tongue = (0.7 * dmath.sin(3 * a + 1) + 0.45 * dmath.sin(7 * a)) * (1 - below / TORN);
    const k = Math.abs(below) < 0.05 ? 1 - 0.03 / dmath.hypot(x, y) : 1;
    positions.set([top[0] + x * k, top[1] + y * k, (positions[i + 2] ?? 0) + tongue], i);
  }
  return { ...m, positions };
}

/**
 * Dead wood on the clear bole. An old pine sheds its lower limbs: most have snapped to a thick, blunt
 * knot a hand or two long; two that still hang on droop, turn up at the end and keep a few twigs.
 */
function deadWood(plan: Plan, lod: Lod, rng: Rng): Mesh {
  const bones = (plan.tree.limbs()[0] ?? []).slice(5, plan.fork);
  const at = (k: number): { p: Vec3; r: number } =>
    plan.tree.nodes[bones[k % bones.length] ?? 0] ?? { p: [0, 0, 8], r: 0.3 };
  const limb = (path: readonly Vec3[], radii: readonly number[], blunt: boolean): Mesh =>
    barkTube({
      path,
      radii,
      sides: lod === 0 ? 5 : 3,
      strip: 'wood_weathered',
      color: (p) => scale([0.8, 0.76, 0.7], 0.75 + 0.25 * Math.min(1, dmath.hypot(p[0], p[1]))),
      u: 'along',
      caps: blunt ? 'both' : 'start',
    });
  const out: Mesh[] = [];
  for (let k = 0; k < 6; k++) {
    const n = at(k);
    const r = rng.fork(`knot_${k}`);
    const thick = r.range(0.045, 0.075);
    const way = { yaw: 40 + k * 137.5, slope: r.range(-8, 25), rise: 0, steps: 2, crook: 6 };
    const line = limbLine({ from: n.p, ...way, metres: n.r + r.range(0.1, 0.26) }, r);
    out.push(limb([n.p, ...line], [thick * 1.5, thick * 1.1, thick], true));
  }
  for (const [k, yaw] of [
    [2, 235],
    [5, 20],
  ] as const) {
    const n = at(k);
    const r = rng.fork(`limb_${k}`);
    const metres = n.r + r.range(1.5, 1.9);
    const line = limbLine({ from: n.p, yaw, slope: -16, rise: 34, metres, steps: 6, crook: 16 }, r);
    const path = [n.p, ...line];
    out.push(
      limb(
        path,
        path.map((_, i) => 0.062 * (1 - i / (path.length - 1))),
        false,
      ),
    );
    for (const [j, hand] of [
      [3, 1],
      [4, -1],
      [5, 1],
    ] as const) {
      const from = path[j] ?? n.p;
      const twig = limbLine(
        {
          from,
          yaw: yaw + hand * 55,
          slope: 5,
          rise: 25,
          metres: 0.7 - 0.08 * j,
          steps: 3,
          crook: 18,
        },
        r,
      );
      out.push(limb([from, ...twig], [0.022, 0.016, 0.01, 0], false));
    }
  }
  return merge(out);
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
    if (lod < 2) ctx.part('stubs', deadWood(plan, lod, rng.fork('snags')));
    ctx.group('crown', {
      at: pivot,
      motion: { kind: 'sway', axis: [1, 0, 0], degrees: 2, hz: 0.4 },
      clearOf: ['trunk', 'roots'],
    });
    const limbs = barkTone(
      { low: [1, 1, 1], high: [0.95, 0.95, 0.95], z0: 13, z1: 21, noise },
      pivot,
    );
    ctx.part(
      'branches',
      limbWood(tree, fork, WOOD[lod], {
        ...(lod === 2 ? farBark('bark_pine', limbs) : { strip: 'bark_pine', color: limbs }),
        origin: pivot,
        bole: SIDES[lod],
      }),
      { parent: 'crown' },
    );
    const leaves =
      lod === 2
        ? farNeedles(masses, LIGHT, rng.fork('far'), pivot)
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
