// Real valley: 4 × 4 km of Yosemite Valley's east end at true scale — Half Dome, Glacier Point,
// Tenaya Canyon and the Merced canyon above Happy Isles — meshed from a pinned USGS 3DEP elevation
// model (public domain, via AWS Terrain Tiles), not from noise. Dossier, sources, attribution and
// the photo comparison: README.md.
//
// Pipeline: data/dem-yosemite_valley.json (257² heights, ≈ 15.6 m spacing, sha256-verified on
// decode) → the survey as measured (no synthetic erosion), with only the Merced's bed cut a few
// metres into the valley floor so its water lies in it → colour by slope, height and drainage
// (cover.ts) → heightfield, conifers, the river, and cut sides that show the granite and the fill
// under the meadows (rock.ts). Wikidata (CC0) supplies Half Dome's summit altitude: it sets
// `real.height` and must match the DEM.

import { type BuildContext, defineAsset, heightfield, hex, sampler } from '@developerz.ai/ts23d';
import {
  citeWikidata,
  decodeDem,
  quantity,
  readDem,
  readWikidata,
} from '@developerz.ai/ts23d/data';
import { canopy } from '../_lib/terrain/canopy.ts';
import { cragged } from '../_lib/terrain/crags.ts';
import { conifers, drawnHeight, groundUV } from '../_lib/terrain/ground.ts';
import { cellSize, coverAt } from '../_lib/terrain/maps.ts';
import { riverShows } from '../_lib/terrain/river-shows.ts';
import { cutBlock } from '../_lib/terrain/strata.ts';
import { cutBed, waterSurface } from '../_lib/terrain/water.ts';
import { valleyCover } from './cover.ts';
import demJson from './data/dem-yosemite_valley.json';
import halfDomeJson from './data/wikidata-Q925252.json';
import { merced } from './merced.ts';
import { yosemite } from './rock.ts';

export const DEM = readDem(demJson, 'data/dem-yosemite_valley.json');
export const HALF_DOME = readWikidata(halfDomeJson, 'data/wikidata-Q925252.json');

/** Depth of the block below the lowest surveyed point (the Merced at the tile's west edge), m:
 * enough to show the valley's fill and the rock under it. */
const BASE = 340;
/** Altitude of z = 0. */
export const DATUM = Math.floor(DEM.min - BASE);
/** Height of the valley floor over z = 0, m. */
const FLOOR = DEM.min - DATUM;

const CONIFER = hex('#2a3d24');
/** The Merced runs clear and green over pale sand; darker where it is deep. */
const DEEP = hex('#3f6e66');
const SHALLOW = hex('#5f8772');

/** Cells and wall columns per contact, by LOD (LOD2 inside the 4 k terrain band). */
const CELLS = [240, 120, 32] as const;
const STRIDE = [4, 4, 2] as const;

function build(ctx: BuildContext): void {
  const rng = ctx.rng;
  const dem = decodeDem(DEM);
  const survey = { ...dem, z: dem.z.map((a) => a - DATUM) };
  const river = merced(rng, survey);
  const { grid, distance } = cutBed(survey, river, { depth: 2.5, bank: 0.06, reach: 45 });
  const height = sampler(grid);
  const cover = valleyCover(rng, grid, {
    floor: FLOOR,
    domes: 2420 - DATUM,
    river: distance,
    halfWidth: river.width(0, 0) / 2,
  });
  const cells = CELLS[ctx.lod];
  const radius = Math.floor((grid.rect[2] - grid.rect[0]) / cells / cellSize(grid)[0] / 2);
  const surface = groundUV(
    heightfield({
      rect: grid.rect,
      cells: [cells, cells],
      height,
      color: coverAt(grid, cover, radius, ctx.lod === 2 ? CONIFER : undefined),
    }),
    [cells, cells],
    grid.rect,
  );
  const drawn = drawnHeight(surface, [cells, cells], grid.rect);
  const off = sampler(grid, distance);
  ctx.part(
    'terrain',
    cutBlock(surface, [cells, cells], yosemite(rng, survey, FLOOR), {
      stride: STRIDE[ctx.lod],
      far: ctx.lod === 2,
      dress: (m) => cragged(m, rng.fork('crags'), ctx.lod === 2),
    }),
  );
  ctx.part(
    'forest',
    ctx.lod === 2
      ? canopy({
          grid,
          ground: drawn,
          forest: sampler(grid, cover.forest),
          banks: (x, y) => off(x, y) - river.width(x, y) / 2,
          triangles: 1200,
          tall: [26, 78],
          color: CONIFER,
          rng: rng.fork('trees'),
        })
      : conifers(
          grid,
          drawn,
          sampler(grid, cover.forest),
          ctx.lod === 0 ? 7600 : 2280,
          { height: [28, 52], radius: ctx.lod === 0 ? 7 : 10 },
          CONIFER,
          rng.fork('trees'),
        ),
    { connect: { as: 'rest', why: 'impostor spires stand in the ground on their base ring' } },
  );
  ctx.part(
    'river',
    waterSurface(river, {
      rect: grid.rect,
      step: ctx.pick([20, 40, 110]),
      lift: ctx.pick([0, 1, 5]),
      ground: drawn,
      deep: DEEP,
      shallow: SHALLOW,
    }),
    {
      connect: { as: 'rest', why: 'the water lies in the bed cut for it, its edges in the banks' },
    },
  );
}

export const real_valley = defineAsset({
  name: 'real_valley',
  kind: 'terrain',
  description:
    'Yosemite Valley east end, 4 × 4 km at true scale from USGS 3DEP elevation: Half Dome, Glacier Point, Tenaya Canyon and the Merced canyon.',
  tags: ['terrain', 'landscape', 'real-data', 'dem', 'yosemite', 'map'],
  sources: [
    `${DEM.source.name} ${DEM.source.url} (z${DEM.zoom}, fetched ${DEM.source.fetched}); ${DEM.license}`,
    DEM.attribution,
    citeWikidata(HALF_DOME),
  ],
  copyright: DEM.attribution,
  real: {
    length: DEM.size[0],
    width: DEM.size[1],
    height: quantity(HALF_DOME, 'elevation') - DATUM,
    measures: [
      {
        label: 'Half Dome summit above the datum (Wikidata elevation)',
        axis: 'z',
        value: quantity(HALF_DOME, 'elevation') - DATUM,
        parts: ['terrain'],
        tolerance: 0.02,
        source: citeWikidata(HALF_DOME),
      },
    ],
  },
  budget: { triangles: [150000, 40000, 4000] },
  checks: [riverShows('river', 'terrain')],
  // From the west up the valley, as in "Half Dome with Eastern Yosemite Valley": Half Dome stands
  // central with its sheared north-west face to the lens, Tenaya Canyon to its left, the Merced
  // meandering through the meadows in the foreground.
  hero: { azDeg: 200, elDeg: 30 },
  build,
});
