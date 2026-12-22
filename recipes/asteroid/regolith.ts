// The asteroid's three materials. Regolith: near-white (vertex colour sets the carbonaceous tone)
// rubble as close-up images of rubble-pile asteroids (Itokawa, Bennu, Ryugu) show it: stones and
// gravel in dust, bright nickel-iron flecks. It is painted at life size: one row stands for half a
// metre, a texel for 1.5 cm. (A row of one metre held 22 blurred texels of it: smooth clay.) Anything
// larger than a hand is geometry or vertex colour, so ribbons of it can lie anywhere (ribbon-uv.ts).

import { defineMaterial, tex } from '@developerz.ai/ts23d';

/** Metres of rock one row of regolith stands for. */
export const GRAIN = 0.5;

/** Stones lying in the dust, hand-size down to gravel: sparse, turned every way, each its own shade. */
const stones = tex.scatter({
  size: 0.17,
  density: 0.42,
  radius: 0.36,
  shape: 'flat',
  aspect: 1.5,
  rotate: true,
  jitter: 1,
  seed: 61,
});
const gravel = tex.scatter({
  size: 0.062,
  density: 0.5,
  radius: 0.4,
  aspect: 1.4,
  rotate: true,
  jitter: 1,
  seed: 62,
});
const dust = tex.noise({ size: 0.13, octaves: 4, seed: 64 });
/** Nickel-iron grains: sparse bright specks. */
const metal = tex.cells({ size: 0.24, jitter: 1, out: 'f1', seed: 63 }).smoothstep(0.09, 0.03);
const grit = tex.noise({ size: 0.028, octaves: 2, seed: 65 });
const height = dust
  .mul(0.35)
  .add(stones.height.mul(0.4))
  .add(gravel.height.mul(0.15))
  .add(grit.mul(0.1))
  .clamp();

export const REGOLITH = defineMaterial({
  id: 'asteroid_regolith',
  // Square texels: a row is 64 texels tall and 4096 long.
  scaleMetres: GRAIN,
  spanMetres: 64 * GRAIN,
  roughness: 0.92,
  row: 5,
  graph: tex.material({
    height,
    depth: 0.01,
    albedo: dust
      .remap(0.76, 0.98)
      .mul(stones.id.remap(0.72, 1.16).mul(stones.mask).add(stones.mask.invert()))
      .mul(gravel.id.remap(0.78, 1.12).mul(gravel.mask).add(gravel.mask.invert()))
      .mul(grit.remap(0.8, 1.1))
      .add(metal.mul(0.3))
      .clamp(0, 1),
    // Metal grains are smoother and glint under a raking sun.
    roughness: metal.remap(0.95, 0.3),
  }),
  description:
    'Rubble-pile regolith at life size: stones and gravel in dust, nickel-iron flecks; near-white so vertex colour tints it.',
  sources: [
    'https://en.wikipedia.org/wiki/25143_Itokawa',
    'https://en.wikipedia.org/wiki/101955_Bennu',
  ],
});

/** Native metal in stony gangue: grains and stringers of metal, dark stone between them. */
const native = tex.noise({ size: 0.07, octaves: 3, seed: 72 }).smoothstep(0.42, 0.56);
const stringers = tex.ridged({ size: 0.11, octaves: 3, seed: 71 }).smoothstep(0.62, 0.8);
const lode = native.mul(0.75).add(stringers).clamp();

/** Ore: near-white, tinted by vertex colour; metal and gangue mixed. */
export const ORE = defineMaterial({
  id: 'asteroid_ore',
  row: 6,
  scaleMetres: 0.3,
  spanMetres: 19.2,
  roughness: 0.5,
  metalness: 1,
  graph: tex.material({
    height: lode.mul(0.7).add(grit.mul(0.3)),
    depth: 0.006,
    albedo: lode.remap(0.2, 0.95).mul(grit.remap(0.8, 1.08)).clamp(0, 1),
    // Torn metal scatters what it mirrors: smoother, it shone like foil.
    roughness: lode.remap(0.85, 0.46),
    metalness: lode,
  }),
  description: 'Nickel-iron ore: metal grains and stringers in stony gangue; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Native_metal'],
});

/** Growth lines across a crystal's faces, nearly smooth. */
const growth = tex.noise({ size: 0.05, sizeV: 0.6, octaves: 2, seed: 81 });

/** Crystal faces: near-white, tinted; glassy, so facets mirror the sky apart from each other. */
export const CRYSTAL = defineMaterial({
  id: 'asteroid_crystal',
  row: 7,
  scaleMetres: 0.4,
  spanMetres: 4,
  roughness: 0.14,
  graph: tex.material({
    height: growth,
    depth: 0.0006,
    albedo: growth.remap(0.95, 1),
    roughness: growth.remap(0.2, 0.1),
  }),
  description: 'Crystal faces with faint growth lines, glassy; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Crystal_habit'],
});
