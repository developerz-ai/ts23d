// Under Yosemite: massive granite, joints and no beds. Three intrusions meet along steep contacts
// inside the tile (Half Dome Granodiorite pale and youngest, Sentinel Granodiorite darker), and
// the ice left a trough under the meadows, filled since with lake silt, sand and gravel (~300 m deep
// at the head of the valley, ~600 m at its deepest further west: Gutenberg, Buwalda & Sharp 1956).
// The contacts' plan positions are drawn, not surveyed: README.md.

import {
  fbm,
  gradientNoise2,
  hex,
  type Rng,
  sampler,
  type TerrainGrid,
} from '@developerz.ai/ts23d';
import { boxBlur } from '../_lib/terrain/maps.ts';
import type { Geology } from '../_lib/terrain/strata.ts';

/** Depth of the fill under the middle of the floor, m. */
const FILL_DEPTH = 280;

export function yosemite(rng: Rng, g: TerrainGrid, floor: number): Geology {
  const wave = fbm(gradientNoise2(rng.fork('contact')), { scale: 1500, octaves: 3 });
  const patch = fbm(gradientNoise2(rng.fork('soil')), { scale: 260, octaves: 2 });
  // The ground averaged over ±190 m: at floor height in the valley's middle, higher by its walls.
  const wide = sampler(g, boxBlur(boxBlur(g.z, g.nx, g.ny, 6), g.nx, g.ny, 6));
  return {
    base: 0,
    units: [
      { thickness: 1500, color: hex('#a5a19a'), rock: 'massive', stand: 9 },
      { thickness: 900, color: hex('#85827d'), rock: 'massive', stand: 9 },
      { thickness: 1200, color: hex('#b9b5ad'), rock: 'massive', stand: 9 },
    ],
    // Steep contacts dipping east.
    foot: (x, y) => 1.3 * x - 0.35 * y + 420 * wave(x, y) - 700,
    soil: (x, y, slope) =>
      4 + 16 * Math.max(0, Math.min(1, (0.9 - slope) / 0.6)) * (1 + 0.5 * patch(x, y)),
    soilColor: hex('#6e573d'),
    bedrock: (x, y) => {
      const rise = Math.max(0, wide(x, y) - floor);
      return rise < 170 ? floor - FILL_DEPTH * (1 - (rise / 170) * (rise / 170)) : Infinity;
    },
    fillColor: hex('#b3a07e'),
  };
}
