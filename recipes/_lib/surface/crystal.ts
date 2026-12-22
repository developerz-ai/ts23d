// The inside of a crystal, painted. A see-through surface shows it only where a renderer refracts:
// anywhere else (the contact sheet, an engine that falls back to alpha) it is a pale ghost without its
// colour. Opaque and of one tone it is moulded plastic. So the crystal stays opaque and its strip carries
// what the eye looks for in one: milky veils deep in it, bright healed fractures across it, growth
// lines along its faces, and faces nearly as smooth as a mirror.

import { tex } from '@developerz.ai/ts23d';

/** The strip graph of a crystal's faces, U along its length; `seed` tells two crystals' insides apart. */
export function crystalInside(seed: number): ReturnType<typeof tex.material> {
  const growth = tex.noise({ size: 0.05, sizeV: 0.6, octaves: 2, seed });
  const veil = tex.noise({ size: 0.34, sizeV: 0.16, octaves: 4, seed: seed + 1 });
  const bend = tex.noise({ size: 0.3, octaves: 2, seed: seed + 2 });
  const healed = tex
    .ridged({ size: 0.42, sizeV: 0.3, octaves: 2, seed: seed + 3 })
    .warp(bend, 0.05)
    .smoothstep(0.86, 0.98)
    .mul(veil.smoothstep(0.35, 0.6));
  return tex.material({
    height: growth,
    depth: 0.0006,
    albedo: veil
      .smoothstep(0.3, 0.72)
      .remap(0.5, 0.92)
      .mul(growth.remap(0.9, 1.04))
      .add(healed.mul(0.32))
      .clamp(0, 1),
    roughness: growth.remap(0.16, 0.07),
  });
}
