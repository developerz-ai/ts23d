// The deposit's two rocks at their real grain, near-white so the vertex colour sets the tone. Salt:
// the crust of a dried flat, white bloom over silt with a buckled ridge here and there. Basalt: dense and dark, with the small round holes gas left in it. (Both used the library's
// cast concrete, a row of it drawn out over slabs a metre and a half across: blurred streaks.)

import { defineMaterial, tex } from '@developerz.ai/ts23d';
import { crystalInside } from '../_lib/surface/crystal.ts';

/** Metres of rock one row stands for: a texel is 1.4 cm. */
export const GRAIN = 0.45;

const SQUARE = { scaleMetres: GRAIN, spanMetres: 64 * GRAIN } as const;

// Not plates: a slab a metre and a half across held dozens of outlined cells, which read as crazy
// paving. Salt that dries is patchy: white bloom over buff silt, in blots of every size, with a raised
// pale ridge here and there where it buckled, never closing into a net.
const blot = tex.noise({ size: 0.3, octaves: 4, seed: 81 });
const bloom = blot.smoothstep(0.38, 0.6);
const sugar = tex.noise({ size: 0.035, octaves: 2, seed: 82 });
const dirt = tex.noise({ size: 0.17, octaves: 3, seed: 83 });
const ridge = tex
  .cells({ size: 0.36, jitter: 1, out: 'edge', seed: 84 })
  .warp(dirt, 0.12)
  .smoothstep(0.09, 0.01)
  .mul(tex.noise({ size: 0.26, octaves: 2, seed: 88 }).smoothstep(0.45, 0.62));

export const SALT_CRUST = defineMaterial({
  id: 'sunstone_salt',
  row: 4,
  ...SQUARE,
  roughness: 0.85,
  graph: tex.material({
    height: bloom.mul(0.3).add(sugar.mul(0.25)).add(ridge.mul(0.45)).clamp(),
    depth: 0.012,
    albedo: bloom
      .remap(0.62, 0.98)
      .mul(dirt.remap(0.84, 1.08))
      .mul(sugar.remap(0.84, 1.1))
      .add(ridge.mul(0.16))
      .clamp(0, 1),
    roughness: sugar.remap(0.92, 0.72),
  }),
  description:
    'Salt crust: white bloom in blots over buff silt, buckled ridges; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Salt_pan_(geology)'],
});

const hole = tex.cells({ size: 0.075, jitter: 1, out: 'f1', seed: 85 }).smoothstep(0.3, 0.14);
const chip = tex.noise({ size: 0.12, octaves: 3, seed: 86 });
const grit = tex.noise({ size: 0.032, octaves: 2, seed: 87 });

export const BASALT_FACE = defineMaterial({
  id: 'sunstone_basalt',
  row: 5,
  ...SQUARE,
  roughness: 0.82,
  graph: tex.material({
    height: chip.mul(0.55).add(grit.mul(0.2)).add(hole.invert().mul(0.25)).clamp(),
    depth: 0.01,
    albedo: chip.remap(0.7, 1.05).mul(grit.remap(0.78, 1.12)).mul(hole.remap(1, 0.6)).clamp(0, 1),
    roughness: chip.remap(0.9, 0.74),
  }),
  description: 'Broken basalt: chipped faces with gas holes; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Basalt'],
});

/** Sunstone's faces, U along the crystal; a row is as wide as the widest face. */
export const SUNSTONE_FACE = defineMaterial({
  id: 'sunstone_crystal',
  row: 7, // 6 is `hull_enamel`'s, which stands beside it in rts_faction
  scaleMetres: 0.6,
  spanMetres: 4.8,
  roughness: 0.12,
  graph: crystalInside(91),
  description:
    'Crystal: milky veils, healed fractures, growth lines, glassy faces; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Crystal_habit'],
});
