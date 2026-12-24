// Ground cover to scatter by the hundred: orchard-grass tufts, male ferns and red-osier dogwood
// bushes, each a family whose variants differ by seed and a few measured parameters. Every plant
// is one cutout mesh (the bush adds its stems), stands on z = 0 at every LOD and is grown in its own
// module; this file holds the families, sizes, sources and budgets. Dossier: ./README.md.

import { defineFamily, type RealDimensions, type Vec3 } from '@developerz.ai/ts23d';
import { type BushParams, bush } from './bush.ts';
import { fern } from './fern.ts';
import type { FernParams } from './frond.ts';
import { type GrassParams, grass } from './grass.ts';

const size = (s: Vec3, source: string, parts: readonly string[]): RealDimensions => ({
  length: s[0],
  width: s[1],
  height: s[2],
  measures: [
    {
      label: 'height',
      axis: 'z',
      value: s[2],
      parts,
      source,
    },
  ],
});

const KEW = 'https://static1.kew.org/data/grasses-db/www/imp02702.htm';
const TUFT: GrassParams = {
  size: [0.47, 0.47, 0.35],
  blades: 96,
  blade: 0.42,
  droop: 78,
  straw: 0.1,
  heads: 0,
  farCards: 10,
};
const grasses = defineFamily<GrassParams>({
  kind: 'vegetation',
  tags: ['ground-cover', 'grass', 'plant', 'scatter', 'foliage'],
  license: 'CC0-1.0',
  sources: [KEW, 'https://mdc.mo.gov/discover-nature/field-guide/orchard-grass'],
  budget: { triangles: [1800, 260, 40] },
  defaults: TUFT,
  build: grass,
});

export const grass_tuft = grasses.variant({
  name: 'grass_tuft',
  description:
    'Orchard-grass tuft, 35 cm: 96 keeled blades fanning from one crown, straw at the foot.',
  real: size(TUFT.size, KEW, ['blades']),
  seed: 3,
});
const SEEDING: Partial<GrassParams> & { readonly size: Vec3 } = {
  size: [0.47, 0.5, 0.68],
  blades: 78,
  heads: 6,
  farCards: 11,
  droop: 70,
};
export const grass_tuft_seeding = grasses.variant({
  name: 'grass_tuft_seeding',
  description:
    'Orchard-grass tuft in seed, 68 cm: leafy crown under six stiff culms with clustered heads.',
  params: SEEDING,
  real: size(SEEDING.size, KEW, ['blades']),
  seed: 11,
});
const DRY: Partial<GrassParams> & { readonly size: Vec3 } = {
  size: [0.52, 0.5, 0.2],
  blades: 80,
  droop: 104,
  straw: 0.95,
  farCards: 12,
};
export const grass_tuft_dry = grasses.variant({
  name: 'grass_tuft_dry',
  description: 'Orchard-grass tuft gone to straw, 20 cm: blades fallen outward, a few still green.',
  params: DRY,
  // Fallen flat, it needs more cards than the green tuft to reach its size on every side.
  budget: { triangles: [1800, 260, 48] },
  real: size(DRY.size, KEW, ['blades']),
  seed: 5,
});

const FNA = 'https://biokic4.rc.asu.edu/sandbox/dev/taxa/index.php?tid=1788';
const CROWN: FernParams = {
  size: [1.1, 1.18, 0.56],
  fronds: 13,
  frond: 0.78,
  width: 0.23,
  pairs: 24,
  arch: 72,
  croziers: 2,
};
const ferns = defineFamily<FernParams>({
  kind: 'vegetation',
  tags: ['ground-cover', 'fern', 'plant', 'scatter', 'foliage', 'woodland'],
  license: 'CC0-1.0',
  sources: [
    FNA,
    'https://uwgb.edu/biodiversity-old/herbarium/pteridophytes/dryfil01.htm',
    'https://en.wikipedia.org/wiki/Dryopteris_filix-mas',
  ],
  budget: { triangles: [3200, 240, 40] },
  defaults: CROWN,
  build: fern,
});

export const fern_male = ferns.variant({
  name: 'fern_male',
  description: 'Male fern, 56 cm: thirteen arching fronds of lobed pinnae in a shuttlecock crown.',
  real: size(CROWN.size, FNA, ['fronds']),
  seed: 4,
});
const YOUNG: Partial<FernParams> & { readonly size: Vec3 } = {
  size: [0.62, 0.74, 0.4],
  fronds: 8,
  frond: 0.52,
  width: 0.16,
  pairs: 20,
  arch: 40,
  croziers: 3,
};
export const fern_male_young = ferns.variant({
  name: 'fern_male_young',
  description: 'Young male fern, 40 cm: eight upright fronds round three unrolling croziers.',
  params: YOUNG,
  real: size(YOUNG.size, FNA, ['fronds']),
  seed: 9,
});

const USFS = 'https://fs.usda.gov/wildflowers/plant-of-the-week/cornus_sericea.shtml';
const THICKET: BushParams = {
  size: [1.75, 1.7, 1.35],
  stems: 14,
  shoots: 5,
  pairs: 5,
  leaf: 0.108,
  fruit: 0,
};
const bushes = defineFamily<BushParams>({
  kind: 'vegetation',
  tags: ['ground-cover', 'bush', 'shrub', 'plant', 'scatter', 'foliage'],
  license: 'CC0-1.0',
  sources: [
    USFS,
    'https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=207',
    'https://snr.unl.edu/data/trees/identification/basictree.aspx?sid=32',
  ],
  budget: { triangles: [9600, 560, 64] },
  defaults: THICKET,
  build: bush,
});

export const bush_dogwood = bushes.variant({
  name: 'bush_dogwood',
  description:
    'Red-osier dogwood, 1.35 m: a leafy thicket on arching red stems, leaves in opposite pairs.',
  real: size(THICKET.size, USFS, ['leaves', 'stems']),
  seed: 2,
});
const FRUITING: Partial<BushParams> & { readonly size: Vec3 } = {
  size: [1.3, 1.26, 1],
  stems: 11,
  leaf: 0.095,
  fruit: 11,
};
export const bush_dogwood_fruiting = bushes.variant({
  name: 'bush_dogwood_fruiting',
  description:
    'Red-osier dogwood in fruit, 1 m: lower and wider, with flat heads of white berries.',
  params: FRUITING,
  real: size(FRUITING.size, USFS, ['leaves', 'stems']),
  seed: 8,
});
