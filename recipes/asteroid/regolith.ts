// The asteroid's three materials. Regolith: near-white (vertex colour sets the carbonaceous tone) rubble of
// cobbles in a fine dusty matrix, with bright nickel-iron flecks — what close-up images of
// rubble-pile asteroids (Itokawa, Bennu, Ryugu) show: boulders and cobbles at every scale, no
// tiled gravel pattern. Square 1.6 cm texels (a 1 m band, 64 m of U) carry cobbles and clusters
// of grains; isotropic and low-contrast, so the projection's axis switches do not show.

import { defineMaterial, tex } from '@developerz.ai/ts23d';

/** Cobbles and pebbles lying in the dust, two sizes, each its own shade. */
const cobbles = tex.scatter({
  size: 0.42,
  density: 0.3,
  radius: 0.42,
  jitter: 1,
  rotate: true,
  aspect: 1.3,
  seed: 61,
});
const pebbles = tex.scatter({
  size: 0.16,
  density: 0.4,
  radius: 0.4,
  jitter: 1,
  rotate: true,
  aspect: 1.2,
  seed: 62,
});
/** Nickel-iron grains: sparse bright specks. */
const metal = tex.cells({ size: 0.5, jitter: 1, out: 'f1', seed: 63 }).smoothstep(0.1, 0.03);
const dust = tex.noise({ size: 0.9, octaves: 4, seed: 64 });
const grit = tex.noise({ size: 0.1, octaves: 2, seed: 65 });
const height = dust
  .mul(0.4)
  .add(cobbles.height.mul(0.35))
  .add(pebbles.height.mul(0.15))
  .add(grit.mul(0.1))
  .clamp();

export const REGOLITH = defineMaterial({
  id: 'asteroid_regolith',
  // Square texels: a strip row is 64 texels tall, so a 1 m band (V mirrored band to band, so
  // no seam) holds 64 a metre up the rock, and 64 m of U holds 64 a metre across. A 4 m band
  // over 8 m of U held 16 a metre up and 512 across: every feature smeared into horizontal
  // streaks (terrace banding).
  scaleMetres: 1,
  spanMetres: 64,
  roughness: 0.92,
  row: 5,
  graph: tex.material({
    height,
    depth: 0.05,
    // Low contrast on purpose: box-projected SDF UVs switch axis triangle by triangle, and any
    // strong feature would show the switch as a jagged outline. Tone lives in vertex colour. No
    // edge network either: cracks round every cobble read as crazed mud.
    albedo: dust
      .remap(0.84, 1)
      .mul(cobbles.id.remap(0.8, 1.1).mul(cobbles.mask).add(cobbles.mask.invert()))
      .mul(pebbles.id.remap(0.86, 1.1).mul(pebbles.mask).add(pebbles.mask.invert()))
      .mul(grit.remap(0.94, 1.03))
      .add(metal.mul(0.25))
      .clamp(0, 1),
    // Metal grains are smoother and glint under a raking sun.
    roughness: metal.remap(0.95, 0.3),
  }),
  description:
    'Rubble-pile regolith: angular cobbles in a dusty matrix with nickel-iron flecks; near-white so vertex colour tints it.',
  sources: [
    'https://en.wikipedia.org/wiki/25143_Itokawa',
    'https://en.wikipedia.org/wiki/101955_Bennu',
  ],
});

/** Native metal in stony gangue: hackly, torn metal with dark stone between its shreds. */
const shreds = tex.ridged({ size: 0.12, octaves: 4, gain: 0.6, seed: 71 });
const native = tex.noise({ size: 0.16, octaves: 3, seed: 72 }).smoothstep(0.36, 0.52);

/** Ore: near-white, tinted by vertex colour; metal and gangue mixed. */
export const ORE = defineMaterial({
  id: 'asteroid_ore',
  row: 6,
  scaleMetres: 0.5,
  spanMetres: 16,
  roughness: 0.4,
  metalness: 1,
  graph: tex.material({
    height: shreds.mul(0.6).add(native.mul(0.4)).clamp(),
    depth: 0.03,
    albedo: shreds.remap(0.6, 1.05).mul(native.remap(0.4, 1)).clamp(0, 1),
    roughness: native.remap(0.62, 0.3),
    metalness: native,
  }),
  description: 'Nickel-iron ore: hackly metal shreds in stony gangue; near-white, tinted.',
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
