// Mineable asteroid — a ~10 m rubble-pile rock for a mining game, in three seeded variants.
//   body.ts      the rock: lumps broken into blocks along one fracture network, chipped flat,
//                struck by craters with raised rims, opened into pockets
//   veins.ts     nickel-iron ore filling some of the fractures, cut as clean bands on the surface
//   crystals.ts  the mining points: faceted crystals growing out of pockets in the ore
//   regolith.ts  the materials
// This file colours the rock (each block its own shade, dark cracks, dust on up-facing ground, one
// fresh crater with bright ejecta), strews loose boulders and declares the variants. A free body:
// no flat cut — it rests on its own lowest point (sunk 3 cm). +X front, Z up, metres.
//
// Engine contract: `rock` (the collider-friendly mass), `ore_veins`, `ore_crystals` (glow),
// interact sockets `mine_point_*` at each crystal cluster, `dust` emitter for mining debris.

import {
  type Asset,
  type BuildContext,
  bakeAo,
  boundsOf,
  defineAsset,
  dmath,
  type Field,
  hex,
  type Mesh,
  merge,
  sdf,
  translate,
  type Vec3,
  valueNoise,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { sharpened } from '../_lib/terrain/sharpen.ts';
import { trueBand } from '../_lib/terrain/strip-inset.ts';
import { type Body, bodyOf, type Crater } from './body.ts';
import { looseBoulders } from './boulders.ts';
import { crossings } from './crossing.ts';
import { clusters } from './crystals.ts';
import { reined, rimmed } from './far-rims.ts';
import { farSeams } from './far-seams.ts';
import { planeTones } from './plane-tones.ts';
import { GRAIN, REGOLITH } from './regolith.ts';
import { dot, len, norm, step, type V } from './vec.ts';
import { veinBands } from './veins.ts';

// Over the near-white regolith strip: stony grey-brown (one step above carbonaceous black so the
// relief reads), some blocks redder or bluer, paler dust, dark cracks, bright fresh ejecta.
const ROCK = hex('#5b544d');
const RED = hex('#6b5647');
const BLUE = hex('#4a4b4e');
const DUST = hex('#8f8577');
const CRACK = hex('#1d1a18');
const EJECTA = hex('#ddd6c8');
/** Iron-stained rock along a vein. */
const STAIN = hex('#6d4a30');
const ORE_TINT = hex('#d9a659');
const ORE_PALE = hex('#ead2a2');
const GLOW = hex('#3fe0d0');

const mix = (a: Vec3, b: Vec3, t: number): V => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** The hero camera's line of sight (az −35°, el 18°). */
export const LENS: V = norm([0.78, -0.55, 0.31]);

/** Which of the body's craters is the youngest. */
const YOUNG = 3;

/** What shadows too small for LOD2 take off the rock's light. */
const UNLIT = 0.62;

function colourOf(ctx: BuildContext, b: Body): (p: Vec3, n: Vec3) => Vec3 {
  const far = ctx.lod === 2;
  const tone = valueNoise(ctx.rng.fork('tone'), { scale: 1.4, octaves: 3 });
  const rays = valueNoise(ctx.rng.fork('rays'), { scale: 0.6, octaves: 2 });
  // The youngest impact (body.ts puts it in view).
  const fresh = b.craters[YOUNG];
  return (p, n) => {
    b.cracks.seek(p);
    const { block, next, gap } = b.cracks;
    const shade = b.cracks.draw(block, 2);
    const hue = b.cracks.draw(block, 4);
    let c: V = hue < 0.3 ? mix(ROCK, RED, 0.7) : hue > 0.72 ? mix(ROCK, BLUE, 0.7) : [...ROCK];
    const k = 0.78 + 0.44 * shade + (far ? 0 : 0.16 * tone(p));
    c = [c[0] * k, c[1] * k, c[2] * k];
    c = mix(c, DUST, step(0.45, 0.85, n[2]) * (0.45 + (far ? 0 : 0.3 * tone(p))));
    if (b.cracks.filled(block, next))
      c = mix(c, STAIN, (far ? 0.35 : 0.75) * (1 - step(0.08, far ? 0.8 : 0.4, gap)));
    else c = mix(c, CRACK, (far ? 0.3 : 0.85) * (1 - step(0.03, far ? 0.5 : 0.16, gap)));
    for (const cr of b.craters) {
      const d = len(p[0] - cr.at[0], p[1] - cr.at[1], p[2] - cr.at[2]) / cr.r;
      if (d > 1.7) continue;
      // Dust and melt pool dark in the bowl; the rim is scoured pale.
      if (cr !== fresh) c = mix(c, CRACK, 0.5 * (1 - step(0.35, 0.85, d)));
      c = mix(c, DUST, 0.5 * Math.max(0, 1 - Math.abs(d - 1.02) / 0.2));
    }
    if (fresh) c = mix(c, EJECTA, ejecta(p, fresh, rays, far));
    for (const q of b.pockets) {
      const d = len(p[0] - q.at[0], p[1] - q.at[1], p[2] - q.at[2]);
      c = mix(c, CRACK, 0.65 * (1 - step(0.45, 0.95, d)));
    }
    // LOD2 carries no baked AO and none of the small shadows: darkened to LOD0's mean light as rendered from
    // four sides (within 5 %), so that the switch does not pop lighter.
    return far ? [c[0] * UNLIT, c[1] * UNLIT, c[2] * UNLIT] : c;
  };
}

/** Ejecta weight 0..1 round a fresh crater: a bright floor and blanket, thin rays out to ~4 r. */
function ejecta(p: Vec3, cr: Crater, rays: (p: Vec3) => number, far: boolean): number {
  const v: V = [p[0] - cr.at[0], p[1] - cr.at[1], p[2] - cr.at[2]];
  const d = len(v[0], v[1], v[2]) / cr.r;
  if (d > 4.5) return 0;
  const blanket = 0.92 * (1 - step(0.85, 1.5, d));
  if (far) return blanket;
  const t1 = norm(Math.abs(cr.n[2]) < 0.9 ? [-cr.n[1], cr.n[0], 0] : [1, 0, 0]);
  const t2: V = [
    cr.n[1] * t1[2] - cr.n[2] * t1[1],
    cr.n[2] * t1[0] - cr.n[0] * t1[2],
    cr.n[0] * t1[1] - cr.n[1] * t1[0],
  ];
  const ang = dmath.atan2(dot(v, t2), dot(v, t1));
  // Seven, each thin and as long as it happened to fly: twice to four times the crater's radius.
  const ray = Math.abs(dmath.cos(3.5 * ang + 0.5 * dmath.sin(2 * ang) + 0.3 * rays(p)));
  const flew = 3.2 + 1.3 * dmath.sin(3 * ang + 2);
  return Math.min(0.92, blanket + 0.9 * dmath.pow(ray, 6) * (1 - step(0.5 * flew, flew, d)));
}

/** Half-width (m) from which a vein near by shows its stained edges. */
const SPLIT = 0.09;

/** Half-width of a far seam, m: about what a near one has where it swells. */
const FAR_VEIN = 0.125;

/** Mesh cell per LOD, m: near ones follow a facet, far ones a lobe. */
const CELL = [0.243, 1, 1.49] as const;
/** Coarse cells cut every corner off the lump: the field is grown by what they shave off, m. */
const GROWTH = [0, 0.03, 0.2] as const;

/** How many craters, the biggest first, the far rock tries to keep. */
const FAR_CRATERS = 4;
/** Triangles of a whole far asteroid; the gold takes what the rock and the crystals leave. */
const FAR = 400;
/** The far crystals of a cluster: fewer than four, and it was a thorn or two and no bunch. */
const FAR_BUNCH = 4;
/** Triangles of the far crystals, of three sides each, in four clusters. */
const SPIKES = 4 * FAR_BUNCH * 3;

function build(ctx: BuildContext, size: V): void {
  const body = bodyOf(ctx, size, LENS);
  const [x, y, z] = body.extent;
  const grown: Field = (q) => body.field(q) - GROWTH[ctx.lod];
  const colour = colourOf(ctx, body);
  const raw = sdf({
    field: grown,
    bounds: [
      [-x, -y, -z],
      [x, y, z],
    ],
    resolution: CELL[ctx.lod],
    color: colour,
    // LOD2: flat paint, colour blocks only (the grain on 1.5 m faces smears into streaks).
    strip: ctx.lod === 2 ? 'plain' : REGOLITH,
  });
  // Broken rock has creases, not curves: the field's own normals round every one of them.
  // Far, every plane is metres wide and shades as one.
  const broken = sharpened(raw, grown, CELL[ctx.lod]);
  const big = [...body.craters].sort((a, b) => b.r - a.r).slice(0, FAR_CRATERS);
  const crater = body.craters[YOUNG];
  const young = crater && { crater, color: mix([0, 0, 0], EJECTA, UNLIT) };
  const bare = weightedNormals(
    ctx.lod === 2 ? reined(rimmed(broken, big, grown, colour), body.field, body.gradient) : broken,
    {
      hardAngle: ctx.pick([20, 20, 7]),
    },
  );
  const crossing = crossings(bare);
  const rock =
    ctx.lod === 2
      ? // Each plane in its tone, but lit as one skin over the shallow edges: with every edge hard it was a gem.
        weightedNormals(planeTones(bare, ctx.rng.fork('planes'), big, colour, young), {
          hardAngle: 20,
        })
      : ribbonUV(
          merge([bare, looseBoulders(ctx, body, bare, crossing)]),
          REGOLITH,
          trueBand(GRAIN),
          ctx.rng.fork('grain'),
        );
  // A free body resting on its own lowest vertex at this LOD, sunk 3 cm into the ground plane.
  const lift = -0.03 - boundsOf(bare).min[2];
  const up = (m: Mesh): Mesh => translate(m, [0, 0, lift]);
  ctx.part(
    'rock',
    ctx.lod < 2
      ? bakeAo(up(rock), {
          samples: ctx.pick([16, 8, 0]),
          radius: 1.2,
          strength: 0.6,
          ground: false,
        })
      : up(rock),
  );
  {
    const patch = valueNoise(ctx.rng.fork('ore'), { scale: 0.5, octaves: 2 });
    const tint = (p: Vec3, edge: number): V =>
      mix(mix(ORE_TINT, ORE_PALE, step(-0.2, 0.5, patch(p))), STAIN, 0.85 * step(0.35, 1, edge));
    const rng = ctx.rng.fork('veins');
    ctx.part(
      'ore_veins',
      up(
        ctx.lod === 2
          ? farSeams(bare, body.cracks, rng, {
              half: FAR_VEIN,
              lift: 0.012,
              most: FAR - SPIKES - rock.indices.length / 3,
              lens: LENS,
              tint: (p) => tint(p, 0.5),
            })
          : veinBands(bare, body.cracks, rng, {
              width: ctx.pick([0.1, 0.14, 0]),
              lift: 0.012,
              split: ctx.pick([SPLIT, Infinity, 0]),
              scrap: ctx.pick([1e-5, 1e-4, 0]),
              out: body.gradient,
              tint,
            }),
      ),
      { connect: { as: 'rest', why: 'the ore fills the crack it is drawn over, 12 mm proud' } },
    );
  }
  ctx.part(
    'ore_crystals',
    up(
      clusters(crossing, body.pockets, ctx.rng.fork('crystals'), {
        count: ctx.pick([11, 5, FAR_BUNCH]),
        sides: ctx.pick([6, 5, 3]),
        spread: ctx.pick([1, 1, 0.8]),
        root: ctx.pick([0.12, 0.3, 0.45]),
      }),
    ),
  );
  body.pockets.forEach((q, i) => {
    ctx.socket(`mine_point_${i}`, {
      kind: 'interact',
      at: [q.at[0] + q.n[0] * 0.8, q.at[1] + q.n[1] * 0.8, q.at[2] + q.n[2] * 0.8 + lift],
      dir: [-q.n[0], -q.n[1], -q.n[2]],
      data: { resource: 'crystal', yield: 120 },
    });
  });
  const top = body.surface([0, 0, 1]);
  ctx.emitter('dust', {
    kind: 'dust',
    at: [top[0], top[1], top[2] + lift + 0.2],
    rate: 30,
    life: 2.5,
    size: [0.2, 1.2],
    speed: 1.5,
    spreadDeg: 70,
    when: 'event',
  });
}

function asteroidVariant(
  name: string,
  seed: number,
  size: V,
  description: string,
  /** What the broken faces and the ore cost; README.md, `Budget why:`. */
  triangles: readonly [number, number, number],
): Asset {
  return defineAsset({
    name,
    kind: 'prop',
    description,
    tags: ['sci-fi', 'asteroid', 'rock', 'mining', 'sdf'],
    license: 'CC0-1.0',
    seed,
    sources: [
      'https://www.esa.int/Science_Exploration/Space_Science/Rosetta/Debris_of_the_Solar_System_Asteroids',
      'https://starlust.org/what-are-the-different-types-of-asteroids',
    ],
    budget: { triangles },
    // A faint light of their own; the facets carry the rest (0.8 drowned them in one flat cyan).
    glow: [{ parts: ['ore_crystals'], color: GLOW, strength: 0.1 }],
    build: (ctx) => build(ctx, size),
  });
}

export const asteroid = asteroidVariant(
  'asteroid',
  1,
  [5.0, 3.8, 3.0],
  'Mineable ~10 m asteroid: fractured blocks, rimmed craters, ore veins and faceted crystal clusters',
  [16100, 1500, FAR],
);
export const asteroid_b = asteroidVariant(
  'asteroid_b',
  2,
  [4.2, 4.0, 3.3],
  'Rounder asteroid variant (seed 2) with craters, ore veins and crystal clusters',
  [14700, 1500, FAR],
);
export const asteroid_c = asteroidVariant(
  'asteroid_c',
  3,
  [6.6, 3.0, 2.5],
  'Elongated asteroid shard variant (seed 3) with craters, ore veins and crystal clusters',
  [16000, 1500, FAR],
);
