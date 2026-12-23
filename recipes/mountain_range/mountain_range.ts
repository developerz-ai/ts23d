// Mountain range: a 2 × 2 km alpine map tile. Numbers and their caveats: README.md (dossier).
//
// Pipeline, all seeded from ctx.rng (three variants = three seeds, rocks, valleys and windows):
//   1. field (field.ts) — massifs either side of a flat-floored valley, rising while running water
//      cuts them: gullies that join and drain to the river, spurs and arêtes between them, cliffs
//      where the rock is hard (geology.ts), scree under the cliffs. One 256² grid for every LOD.
//   2. river — a meandering course on the valley floor, its bed cut into the grid, its surface level
//      from bank to bank (_lib/terrain/water.ts).
//   3. cover (cover.ts, snow.ts) — rock in its unit's colour, scree, forest, meadow, gravel, snow.
//   4. mesh — heightfield at 240 / 120 / 32 cells, each vertex the mean colour of the ground it
//      stands for; cut sides as a geological section (_lib/terrain/strata.ts); conifers.

import {
  type BuildContext,
  defineFamily,
  dmath,
  fbm,
  gradientNoise2,
  heightfield,
  hex,
  sampler,
} from '@developerz.ai/ts23d';
import { canopy } from '../_lib/terrain/canopy.ts';
import { cragged } from '../_lib/terrain/crags.ts';
import { conifers, drawnHeight, groundUV } from '../_lib/terrain/ground.ts';
import { cellSize, coverAt, ramp } from '../_lib/terrain/maps.ts';
import { meander } from '../_lib/terrain/river.ts';
import { riverShows } from '../_lib/terrain/river-shows.ts';
import { cutBlock } from '../_lib/terrain/strata.ts';
import { cutBed, type River, waterSurface } from '../_lib/terrain/water.ts';
import { groundCover } from './cover.ts';
import { farBeds } from './far-beds.ts';
import {
  DATUM,
  type FieldParams,
  FLOOR,
  RECT,
  riverLevel,
  tileField,
  valleyFrame,
  valleyPoint,
} from './field.ts';
import { DOLOMITE, GNEISS, geology, LIMESTONE } from './geology.ts';
import { type SnowOptions, snowCover } from './snow.ts';

const CONIFER = hex('#2a3f24');
/** Glacier water: rock flour turns it a milky green-blue. */
const DEEP = hex('#4b8084');
const SHALLOW = hex('#6f9c95');

interface Params extends FieldParams {
  readonly treeline: number;
  readonly snowline: number;
  /** River width at the tile's middle, m. */
  readonly river: number;
  /** Distance from one bend to the next but one, m. */
  readonly bend: number;
  /** 0..1: how much of the valley floor is grazed open. */
  readonly pasture: number;
  /** Snow-cover shape overrides (snow.ts). */
  readonly snow?: Pick<SnowOptions, 'slope' | 'edge' | 'ragged' | 'fill'>;
}

/** Shift (m of altitude) applied to north-facing slopes: lower snow line in shade. */
const NORTH_SHIFT = 220;
/** The far woods leave the river's meadow open this far from the bank, m, and stand only where the near ones
 * are closer than this share more: a canopy is solid, and spires let the grass between them be seen. */
const MEADOW_STRIP = 22;
const THIN = 0.15;

/** How steeply the ground lies about a place, rise ÷ run, over the width of a far wood's crown. */
export function steepness(ground: (x: number, y: number) => number, x: number, y: number): number {
  const d = 30;
  const [ex, ey] = [ground(x + d, y) - ground(x - d, y), ground(x, y + d) - ground(x, y - d)];
  return dmath.hypot(ex, ey) / (2 * d);
}
/** Mesh cells per side, and the wall columns per contact, by LOD. */
const CELLS = [240, 120, 32] as const;
const STRIDE = [4, 4, 2] as const;

function build(ctx: BuildContext, p: Readonly<Params>): void {
  const rng = ctx.rng;
  const frame = valleyFrame(rng, p);
  const level = riverLevel(p);
  const raw = tileField(rng, p);
  // The river: the valley's centre line, swung into bends that stay on the flat floor.
  const wide = fbm(gradientNoise2(rng.fork('width')), { scale: 260, octaves: 2 });
  const centre = valleyPoint(rng, p);
  const middle = p.offset[0] * p.valley[0] + p.offset[1] * p.valley[1];
  const river: River = {
    path: meander(
      Array.from({ length: 61 }, (_, i) => centre(middle - 1800 + i * 60)),
      {
        amplitude: (x, y) => FLOOR * (0.34 + 0.5 * wide(x * 0.6 + 700, y * 0.6)),
        wavelength: p.bend,
        step: 15,
      },
    ),
    width: (x, y) => p.river * (1 + 0.35 * wide(x, y)),
    level,
  };
  const { grid, distance } = cutBed(raw, river, { depth: 3, bank: 0.05, reach: 60 });
  const height = sampler(grid);
  // Bedrock under the floor: the trough the ice cut, filled with gravel since.
  const rock = geology(rng, p.rock, 0, (x, y) => {
    const t = frame(x, y)[1] / (FLOOR * 1.9);
    return Math.abs(t) < 1 ? level(x, y) + 40 - 190 * (1 - t * t) : Infinity;
  });
  const jitter = fbm(gradientNoise2(rng.fork('jitter')), { scale: 120, octaves: 3 });
  const snow = snowCover(grid, {
    datum: DATUM,
    snowline: p.snowline,
    northShift: NORTH_SHIFT,
    jitter: (x, y) => 70 * jitter(x, y) + 45 * jitter(x * 2.3, y * 2.3),
    ...p.snow,
  });
  const cover = groundCover(rng, {
    grid,
    geology: rock,
    datum: DATUM,
    treeline: p.treeline,
    snow,
    river: distance,
    halfWidth: (x, y) => river.width(x, y) / 2,
    pasture: p.pasture,
  });
  const cells = CELLS[ctx.lod];
  const radius = Math.floor((RECT[2] - RECT[0]) / cells / cellSize(grid)[0] / 2);
  const surface = groundUV(
    heightfield({
      rect: RECT,
      cells: [cells, cells],
      height,
      color: coverAt(grid, cover, radius, ctx.lod === 2 ? CONIFER : undefined),
    }),
    [cells, cells],
    RECT,
  );
  const drawn = drawnHeight(surface, [cells, cells], grid.rect);
  const shown =
    ctx.lod === 2 ? farBeds(surface, { grid, geology: rock, ...cover, height, cells }) : surface;
  const off = sampler(grid, distance);
  const wooded = sampler(grid, cover.forest);
  ctx.part(
    'terrain',
    cutBlock(shown, [cells, cells], rock, {
      stride: STRIDE[ctx.lod],
      far: ctx.lod === 2,
      dress: (m) => cragged(m, rng.fork('crags'), ctx.lod === 2),
    }),
  );
  // Static like the ground, so they share its one draw; each spire and the water rest on it.
  ctx.part(
    'forest',
    ctx.lod === 2
      ? canopy({
          grid,
          ground: drawn,
          // As the ground is drawn: a mat over a wall stood on it as a green pyramid, rock through its top.
          forest: (x, y) => wooded(x, y) - THIN - ramp(1.02, 1.15, steepness(drawn, x, y)),
          banks: (x, y) => off(x, y) - river.width(x, y) / 2 - MEADOW_STRIP,
          triangles: 820,
          tall: [14, 42],
          color: CONIFER,
          rng: rng.fork('trees'),
        })
      : conifers(
          grid,
          drawn,
          sampler(grid, cover.forest),
          ctx.lod === 0 ? 5200 : 2200,
          { height: [16, 30], radius: ctx.lod === 0 ? 4.2 : 6 },
          CONIFER,
          rng.fork('trees'),
        ),
    { connect: { as: 'rest', why: 'impostor spires stand in the ground on their base ring' } },
  );
  ctx.part(
    'river',
    waterSurface(river, {
      rect: RECT,
      step: ctx.pick([15, 30, 65]),
      lift: ctx.pick([0, 0.6, 3]),
      ground: drawn,
      deep: DEEP,
      shallow: SHALLOW,
    }),
    {
      connect: { as: 'rest', why: 'the water lies in the bed cut for it, its edges in the banks' },
    },
  );
}

export const mountainRange = defineFamily<Params>({
  kind: 'terrain',
  description:
    '2 × 2 km alpine map tile: water-cut ridges and gullies over a river valley, scree, forest, meadow, snow, and cut sides that show the rock.',
  tags: ['terrain', 'landscape', 'alpine', 'erosion', 'map'],
  // LOD2 inside the terrain band (≤ 4 k triangles).
  budget: { triangles: [140000, 40000, 4000] },
  checks: [riverShows('river', 'terrain')],
  // From the north-east, a little high: the snow lies on north faces, which the default
  // south-east 3/4 view only sees from behind.
  hero: { azDeg: 35, elDeg: 25 },
  defaults: {
    valley: [1, 0],
    floor: 1720,
    relief: 1500,
    offset: [0, 0],
    rock: LIMESTONE,
    treeline: 2000,
    snowline: 2150,
    river: 26,
    bend: 520,
    pasture: 0.15,
    snow: { slope: { from: 0.75, to: 1.25, caps: 0.4 }, edge: 0.05, ragged: 0.1 },
  },
  build,
});

/** The three tiles: seed, rock, valley heading and window. README.md: dossier. */
export const VARIANTS = {
  mountain_range: { seed: 1, params: { offset: [100, -300] } },
  mountain_range_b: {
    seed: 2,
    params: {
      valley: [0.8, 0.6],
      offset: [400, 500],
      rock: DOLOMITE,
      snowline: 1990,
      river: 32,
      bend: 640,
    },
  },
  mountain_range_c: {
    seed: 3,
    params: {
      valley: [0.6, -0.8],
      offset: [300, -400],
      rock: GNEISS,
      snowline: 1980,
      river: 22,
      bend: 410,
    },
  },
} as const satisfies Record<string, { seed: number; params: Partial<Params> }>;

export const mountain_range = mountainRange.variant({
  name: 'mountain_range',
  ...VARIANTS.mountain_range,
});
export const mountain_range_b = mountainRange.variant({
  name: 'mountain_range_b',
  ...VARIANTS.mountain_range_b,
  hero: { azDeg: 10, elDeg: 28 },
});
export const mountain_range_c = mountainRange.variant({
  name: 'mountain_range_c',
  ...VARIANTS.mountain_range_c,
  hero: { azDeg: 127, elDeg: 32 },
});
