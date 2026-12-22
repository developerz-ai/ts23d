// New York City street furniture, four separate assets: a Central Park settee, a Type B lamppost,
// a perforated street basket and an A.P. Smith hydrant. Each is built in its own module from the
// city's or the foundry's drawing; this file declares what they are, their real sizes and budgets.
// Dossier: ./README.md.

import { defineAsset, hex } from '@developerz.ai/ts23d';
import { BENCH, bench } from './bench.ts';
import { bin } from './bin.ts';
import { BIN } from './bin-parts.ts';
import { HYDRANT, hydrant } from './hydrant.ts';
import { LAMP, lamp } from './lamp.ts';

export const park_bench = defineAsset({
  name: 'park_bench',
  kind: 'prop',
  description:
    'Central Park settee, 6 ft: seven weathered cumaru slats bolted to two beaded cast-iron legs, tie rod, bolted feet. New York City, 1858 pattern still cast today.',
  tags: ['street-furniture', 'bench', 'cast-iron', 'park', 'usa'],
  license: 'CC0-1.0',
  sources: [
    'https://klynchandsons.com/content/updated%20documents%202024/6735-6-2024.pdf',
    'https://klynchandsons.com/central-park-settee/',
    'https://centralparknyc.org/articles/central-park-benches',
  ],
  real: {
    length: BENCH.depth,
    width: BENCH.length,
    height: BENCH.height,
    measures: [
      {
        label: 'length (6 ft)',
        axis: 'y',
        value: 1.829,
        parts: ['slat_0'],
        source: 'sheet 6735-6',
      },
      {
        label: 'overall depth (24 15/16 in)',
        axis: 'x',
        value: 0.633,
        parts: ['feet', 'legs'],
        source: 'sheet 6735-6',
      },
      {
        label: 'overall height (31 7/16 in)',
        axis: 'z',
        value: 0.799,
        parts: ['legs', 'slat_6'],
        source: 'sheet 6735-6',
      },
      {
        label: 'seat height (18 in)',
        axis: 'z',
        value: 0.457,
        parts: ['feet', 'slat_0'],
        source: 'sheet 6735-6',
      },
    ],
  },
  budget: { triangles: [5000, 1500, 300] },
  build: bench,
});

export const street_lamp = defineAsset({
  name: 'street_lamp',
  kind: 'prop',
  description:
    'New York City Type B lamppost with the Central Park luminaire: fluted cast-iron column on a panelled pedestal, frosted acorn globe in a branching cast basket, black dome and acorn finial.',
  tags: ['street-furniture', 'lamp', 'cast-iron', 'light', 'usa'],
  license: 'CC0-1.0',
  sources: [
    'https://www.nyc.gov/html/dot/downloads/pdf/nycdot-street-lighting-standard-drawings.pdf',
  ],
  real: {
    length: LAMP.width,
    width: LAMP.width,
    height: LAMP.height,
    measures: [
      {
        label: 'post to the cap top (108 1/4 in)',
        axis: 'z',
        value: 2.75,
        parts: ['post'],
        source: 'LP-022_1',
      },
      {
        label: 'overall height (134 1/4 in)',
        axis: 'z',
        value: 3.41,
        parts: ['post', 'lantern'],
        source: 'LP-022_1 + LUM-005_1',
      },
      {
        label: 'base (17 15/16 in)',
        axis: 'x',
        value: 0.4556,
        parts: ['post'],
        source: 'LP-022_1',
      },
      {
        label: 'luminaire over the arches (18 in)',
        axis: 'y',
        value: 0.4572,
        parts: ['lantern'],
        source: 'LUM-005_1',
      },
      { label: 'globe (14 in)', axis: 'x', value: 0.3556, parts: ['globe'], source: 'LUM-005_1' },
    ],
  },
  budget: { triangles: [5000, 1500, 300] },
  glow: [{ parts: ['globe'], color: hex('#ffe4bd'), strength: 0.7 }],
  build: lamp,
});

export const litter_bin = defineAsset({
  name: 'litter_bin',
  kind: 'prop',
  description:
    'New York City street litter basket: tapered perforated-steel drum you can see through, twelve flat straps, mid hoop, and a solid green band lettered Keep Our City Clean.',
  tags: ['street-furniture', 'litter-bin', 'trash-can', 'steel', 'usa'],
  license: 'CC0-1.0',
  sources: [
    'https://www.airdesigns.net/product/trash-can-perforated-n-y/',
    'https://commons.wikimedia.org/wiki/File:Trash_Can_DSNY.JPG',
  ],
  real: {
    length: 2 * BIN.top,
    width: 2 * BIN.top,
    height: BIN.height,
    measures: [
      {
        label: 'height (29 in)',
        axis: 'z',
        value: 0.7366,
        parts: ['frame'],
        source: 'Air Designs inventory',
      },
      {
        label: 'diameter (22 in)',
        axis: 'x',
        value: 0.5588,
        parts: ['frame'],
        source: 'Air Designs inventory',
      },
    ],
  },
  budget: { triangles: [5000, 1500, 300] },
  build: bin,
});

export const fire_hydrant = defineAsset({
  name: 'fire_hydrant',
  kind: 'prop',
  description:
    'New York City fire hydrant, A.P. Smith S-series pattern of 1902: fluted black barrel, wide-brimmed ribbed aluminium bonnet, one 4 1/2 in and one 2 1/2 in outlet with chained caps, pentagon nuts.',
  tags: ['street-furniture', 'hydrant', 'cast-iron', 'fire', 'usa'],
  license: 'CC0-1.0',
  sources: [
    'https://everythingprops.com/item/MkaEeOSpXt4Z1VtHLP4g',
    'https://www.nyc.gov/assets/ddc/downloads/publications/infrastructure/WATERMAINSTDDWG-20240919.pdf',
    'https://www.nyc.gov/assets/ddc/downloads/publications/infrastructure/SB_21-002_HYDRANTS_WITH%20ATTACHMENTS_SIGNED.pdf',
    'http://www.uspvh.com/sites/uspvh.com/files/uploads/s-series_hydrant_maintenance_repair_manual.pdf',
    'https://uspvh.com/products/legacy-products/fire-hydrants-us-pipe-smith/s-series-fire-hydrant/',
  ],
  real: {
    length: HYDRANT.steamer + HYDRANT.brim,
    width: HYDRANT.hose + HYDRANT.brim,
    height: HYDRANT.height,
    measures: [
      {
        label: 'overall height (31 in)',
        axis: 'z',
        value: 0.7874,
        parts: ['barrel', 'bonnet'],
        source: 'measured NYC hydrant',
      },
      {
        label: 'across the 4 1/2 in outlet (14 in)',
        axis: 'x',
        value: 0.3556,
        parts: ['bonnet', 'caps'],
        source: 'measured NYC hydrant',
      },
      {
        label: 'across the 2 1/2 in outlet (15 in)',
        axis: 'y',
        value: 0.381,
        parts: ['bonnet', 'caps'],
        source: 'measured NYC hydrant',
      },
      {
        label: 'stencil height (4 to 6 in)',
        axis: 'z',
        value: 0.127,
        parts: ['main_size'],
        tolerance: 0.2,
        why: 'SB 21-002 gives a 4 to 6 in range; 5 in is its middle',
        source: 'NYC DDC SB 21-002 62.12.3 (E)',
      },
    ],
  },
  budget: { triangles: [5000, 1500, 300] },
  build: hydrant,
});
