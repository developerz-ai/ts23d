// The deposit's two rocks at their real grain, near-white so the vertex colour sets the tone. Salt:
// the crust of a dried flat, broken into plates a hand wide by raised, dirty seams, sugary between
// them. Basalt: dense and dark, with the small round holes gas left in it. (Both used the library's
// cast concrete, a row of it drawn out over slabs a metre and a half across: blurred streaks.)

import { defineMaterial, tex } from '@developerz.ai/ts23d';

/** Metres of rock one row stands for: a texel is 1.4 cm. */
export const GRAIN = 0.45;

const SQUARE = { scaleMetres: GRAIN, spanMetres: 64 * GRAIN } as const;

const seam = tex.cells({ size: 0.2, jitter: 0.9, out: 'edge', seed: 81 }).smoothstep(0.14, 0.02);
const plate = tex.cells({ size: 0.2, jitter: 0.9, out: 'id', seed: 81 });
const sugar = tex.noise({ size: 0.035, octaves: 2, seed: 82 });
const dirt = tex.noise({ size: 0.17, octaves: 3, seed: 83 });

export const SALT_CRUST = defineMaterial({
  id: 'sunstone_salt',
  row: 4,
  ...SQUARE,
  roughness: 0.85,
  graph: tex.material({
    height: dirt.mul(0.4).add(sugar.mul(0.25)).add(seam.mul(0.35)).clamp(),
    depth: 0.008,
    albedo: dirt
      .remap(0.8, 1.02)
      .mul(plate.remap(0.88, 1.04))
      .mul(sugar.remap(0.86, 1.08))
      .mul(seam.remap(1, 0.66))
      .clamp(0, 1),
    roughness: sugar.remap(0.92, 0.72),
  }),
  description: 'Salt crust: hand-sized plates between dirty raised seams; near-white, tinted.',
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
