// The Merced's course over the survey: the least-cost path along the valley floor between the
// valley's lowest border points, swung into bends where the floor is flat (the survey's 15.6 m
// grid is too coarse to show the channel itself), and its water level, which only ever falls.

import { fbm, gradientNoise2, type Rng, sampler, type TerrainGrid } from '@developerz.ai/ts23d';
import { alongRiver, meander, smoothPath, valleyPath } from '../_lib/terrain/river.ts';
import type { River } from '../_lib/terrain/water.ts';

export function merced(rng: Rng, g: TerrainGrid): River {
  const at = sampler(g);
  const low = Math.min(...g.z);
  const path = meander(smoothPath(valleyPath(g, 2000), 3), {
    amplitude: (x, y) => 60 * Math.max(0, Math.min(1, (low + 35 - at(x, y)) / 20)),
    wavelength: 620,
    step: 30,
  });
  // The river runs in the lowest ground within ~25 m of its line, and never climbs.
  let level = Infinity;
  const levels = path.map(([x, y]) => {
    let ground = Infinity;
    for (const [a, b] of [
      [0, 0],
      [25, 0],
      [-25, 0],
      [0, 25],
      [0, -25],
    ] as const)
      ground = Math.min(ground, at(x + a, y + b));
    level = Math.min(level, ground);
    return level;
  });
  const pools = fbm(gradientNoise2(rng.fork('river')), { scale: 320, octaves: 2 });
  return { path, width: (x, y) => 38 * (1 + 0.35 * pools(x, y)), level: alongRiver(path, levels) };
}
