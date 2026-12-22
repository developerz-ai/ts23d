// The boulders' two materials, both near-white (vertex colour sets the tone) and isotropic, so the
// projection's switch between axes cannot show. Granite: speckled with biotite, quartz and feldspar
// at 3–8 cm, coarser than life, since the crystals of real granite are under a texel at boulder
// distance. Grus: the coarse sand granite rots into, with its own pebbles. (The library's `sand`
// strip is wind ripples and read as planks; its `soil` is loam, far darker than granite ground.)

import { defineMaterial, tex } from '@developerz.ai/ts23d';

/** Biotite: dark flecks. */
const mica = tex.cells({ size: 0.085, jitter: 1, out: 'f1', seed: 41 }).smoothstep(0.05, 0.24);
/** Quartz: pale glassy patches. */
const quartz = tex.cells({ size: 0.16, jitter: 1, out: 'f1', seed: 42 }).smoothstep(0.12, 0.38);
/** Feldspar: crystals each their own shade. */
const spar = tex.cells({ size: 0.07, jitter: 1, out: 'id', seed: 43 });
const blotch = tex.noise({ size: 0.9, octaves: 3, seed: 44 });
const grain = tex.noise({ size: 0.05, octaves: 2, seed: 45 });
const height = grain.mul(0.35).add(spar.mul(0.25)).add(blotch.mul(0.4)).clamp();

/** One row = 1.2 m of rock: a texel every 2–4 cm. */
export const GRANITE = defineMaterial({
  id: 'boulder_granite',
  row: 4,
  scaleMetres: 1.2,
  spanMetres: 9.6,
  roughness: 0.78,
  graph: tex.material({
    height,
    depth: 0.014,
    albedo: mica
      .remap(0.62, 1)
      .mul(quartz.remap(1.08, 0.94))
      .mul(spar.remap(0.86, 1.03))
      .mul(blotch.remap(0.86, 1.04))
      .clamp(0, 1),
    // Quartz glints a little smoother than the weathered feldspar.
    roughness: quartz.remap(0.6, 0.84),
  }),
  description: 'Weathered granite: biotite flecks, quartz and feldspar; near-white, tinted.',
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
      .mul(grit.id.remap(0.8, 1.1).mul(grit.mask).add(grit.mask.invert()))
      .mul(stones.id.remap(0.9, 1.25).mul(stones.mask).add(stones.mask.invert()))
      .clamp(0, 1),
    roughness: crumb.remap(0.98, 0.9),
  }),
  description: 'Grus: rotted granite, coarse sand and stones in loam; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Grus_(geology)'],
});
