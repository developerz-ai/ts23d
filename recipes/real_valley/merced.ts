// The Merced's course over the survey: the least-cost path along the valley floor between the
// valley's lowest border points, swung into bends where the floor is flat (the survey's 15.6 m
// grid is too coarse to show the channel itself), and its water level, which only ever falls.

import { fbm, gradientNoise2, type Rng, sampler, type TerrainGrid } from '@developerz.ai/ts23d';
import { alongRiver, meander, smoothPath, valleyPath } from '../_lib/terrain/river.ts';
import type { River } from '../_lib/terrain/water.ts';

/** Straight out over the tile's nearest edge: the river is cut off there, on both its banks. */
function beyond(g: TerrainGrid, [x, y]: readonly [number, number]): [number, number] {
  const [x0, y0, x1, y1] = g.rect;
  const near = Math.min(x - x0, x1 - x, y - y0, y1 - y);
  if (near === x - x0) return [x0 - PAST, y];
  if (near === x1 - x) return [x1 + PAST, y];
  return [x, near === y - y0 ? y0 - PAST : y1 + PAST];
}
/** How far the course goes on past the edge, m: over half its greatest width, whatever its slant. */
const PAST = 90;

export function merced(rng: Rng, g: TerrainGrid): River {
  const at = sampler(g);
  // A loop, not Math.min(...): a tile has more heights than a call takes arguments in a browser.
  let low = Number.POSITIVE_INFINITY;
  for (const z of g.z) low = Math.min(low, z);
  const course = smoothPath(valleyPath(g, 2000), 3);
  const [first, last] = [course[0], course[course.length - 1]];
  if (!first || !last) throw new RangeError('merced: no way down the valley was found in the DEM');
  const path = meander([beyond(g, first), ...course, beyond(g, last)], {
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
