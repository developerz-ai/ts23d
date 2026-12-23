// The boulders' two materials, both near-white (vertex colour sets the tone) and isotropic, so that ribbons
// of them can lie anywhere (ribbon-uv.ts). Granite here is only the stone's own fine grain, a texel to a
// crystal: a ribbon is a hand wide and lies anywhere on the row, so whatever on it one can follow with the eye
// is cut off straight where the next begins. The crystals one sees lie on the stone (crystals.ts); lichen,
// stains, washes, pits and breaks are vertex colour or geometry. Grus: the coarse sand granite rots into, with
// its own pebbles. (The library's `sand` strip is wind ripples and read as planks; its `soil` is loam, far
// darker than granite ground.)

import { defineMaterial, tex } from '@developerz.ai/ts23d';

/** Metres of rock one row of granite stands for: a texel is 1 cm. */
export const GRAIN = 0.32;

/** Grains, each one mineral and one texel: the darkest tenth mica, the next third quartz, the rest feldspar. */
const crystal = tex.cells({ size: 0.011, jitter: 1, out: 'id', seed: 43 });
const mica = crystal.smoothstep(0.13, 0.05);
const quartz = crystal.smoothstep(0.42, 0.36);

export const GRANITE = defineMaterial({
  id: 'boulder_granite',
  row: 4,
  // Square texels: a row is 64 texels tall and 4096 long.
  scaleMetres: GRAIN,
  spanMetres: 64 * GRAIN,
  roughness: 0.8,
  graph: tex.material({
    height: crystal,
    depth: 0.0025,
    albedo: mica
      .remap(1, 0.86)
      .mul(quartz.remap(1, 0.95))
      .mul(crystal.remap(0.93, 1.03))
      .clamp(0, 1),
    // Quartz glints a little smoother than the weathered feldspar.
    roughness: quartz.remap(0.86, 0.6),
  }),
  description:
    'Weathered granite: the fine grain of mica, quartz and feldspar; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Granite'],
});

const grit = tex.scatter({
  size: 0.03,
  density: 0.6,
  radius: 0.42,
  jitter: 1,
  rotate: true,
  aspect: 1.3,
  seed: 51,
});
const stones = tex.scatter({
  size: 0.11,
  density: 0.3,
  radius: 0.36,
  jitter: 1,
  rotate: true,
  aspect: 1.3,
  seed: 52,
});
const crumb = tex.noise({ size: 0.14, octaves: 4, seed: 53 });

/** One row = half a metre of ground. */
export const GRUS = defineMaterial({
  id: 'boulder_grus',
  row: 5,
  scaleMetres: 0.5,
  spanMetres: 8,
  roughness: 0.94,
  graph: tex.material({
    height: crumb.mul(0.45).add(grit.height.mul(0.2)).add(stones.height.mul(0.35)).clamp(),
    depth: 0.016,
    albedo: crumb
      .remap(0.62, 1)
      .mul(grit.id.remap(0.62, 1.2).mul(grit.mask).add(grit.mask.invert()))
      .mul(stones.id.remap(0.7, 1.35).mul(stones.mask).add(stones.mask.invert()))
      .clamp(0, 1),
    roughness: crumb.remap(0.98, 0.9),
  }),
  description: 'Grus: rotted granite, coarse sand and stones in loam; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Grus_(geology)'],
});
