// Cloth as materials of its own, for the busts' garments: carded wool (a coarse 2/2 twill, matte
// and fuzzy), silk (a fine tight weave, smooth, the asset adds a sheen finish) and linen (a plain
// weave of uneven thread, slubs and washing creases). Each is the library's `weave` painter with
// its own thread pitch, relief and roughness on a near-white ground: the garment's dye is its
// vertex colour, so one strip serves every colour of that cloth (no dividing a dye by the strip's
// own colour, as tinting the natural `canvas` strip needed).
//
// Custom rows are per asset (docs/architecture/materials.md): these hold rows 2, 7, 10 and 11,
// clear of the skin strips (12, 13) and the hair card strip (1) a bust also maps onto. `HIDE` is
// a vest's leather (the library's leather painter) on the same near-white ground.

import { defineMaterial } from '@developerz.ai/ts23d';

const SOURCES = ['https://physicallybased.info'];

/** Metres of cloth one row of these strips holds. A row is 32 texels tall: over a metre of cloth each was
 *  31 mm, no thread across it could be drawn, and every wool and linen came out as corduroy. */
const FINE = 0.06;

/** Carded wool cloth: cloaks, mantles, tunics. Thread 3 mm, deep relief, almost no gloss. */
export const WOOL = defineMaterial({
  id: 'bust_wool',
  row: 10,
  kind: 'weave',
  scaleMetres: FINE,
  spanMetres: 2,
  roughness: 0.94,
  albedo: '#f2efe9',
  albedo2: '#c9c3b8',
  params: { pitch: 0.004, folds: 0, stains: 0, relief: 1, cavity: 0.55, cavityRough: 0.04 },
  description: 'Carded wool cloth: coarse twill, matte, dyed by vertex colour.',
  sources: SOURCES,
});

/** Silk: a fine tight weave whose thread barely shows; smooth enough to carry a sheen finish. */
export const SILK = defineMaterial({
  id: 'bust_silk',
  row: 11,
  kind: 'weave',
  scaleMetres: 1,
  roughness: 0.42,
  albedo: '#f6f4f0',
  albedo2: '#e2ded6',
  params: { pitch: 0.0012, folds: 0.5, stains: 0, relief: 0.35, cavity: 0.2, cavityRough: 0.02 },
  description: 'Silk: fine tight weave, low relief, smooth; dyed by vertex colour.',
  sources: SOURCES,
});

/** Linen: plain weave of uneven thread, creased by washing, water-marked. */
export const LINEN = defineMaterial({
  id: 'bust_linen',
  row: 7,
  kind: 'weave',
  scaleMetres: FINE,
  spanMetres: 2,
  roughness: 0.82,
  albedo: '#f3f0e8',
  albedo2: '#cfc8b8',
  params: { pitch: 0.0038, folds: 0, stains: 0, relief: 0.35, cavity: 0.35, cavityRough: 0.05 },
  description: 'Linen: plain weave, slubby thread, washing creases; dyed by vertex colour.',
  sources: SOURCES,
});

/** Hide for a vest or a strap: the leather painter's pebble grain and fine creases on a near-white
 *  ground, dyed by vertex colour, with none of the library leather's creases or burnished patches. A
 *  garment's strip is laid per triangle (cloth-tone.ts), and those 30 cm patches, read at a
 *  different offset on each projection plane, broke a vest into a patchwork of pale and dark
 *  triangles; its wear is the garment's own, from its causes (drape/tailor.ts `dyed`). Row 2 (the
 *  library's `fur`, which no bust wears): clear of the skin strips' rows (0, 3, 5, 6, 8, 9, 12,
 *  13), the hair's (1, 4) and the cloth's. */
export const HIDE = defineMaterial({
  id: 'bust_hide',
  row: 2,
  kind: 'leather',
  scaleMetres: 0.5,
  roughness: 0.6,
  albedo: '#f0ebe4',
  albedo2: '#bdb2a4',
  params: { pebble: 0.003, creases: 0, wear: 0, relief: 0.55, cavity: 0.3, cavityRough: 0.1 },
  description: 'Hide: pebble grain and fine creases, no broad wear; dyed by vertex colour.',
  sources: SOURCES,
});
