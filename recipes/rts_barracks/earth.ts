// The yard's earth as one strip that runs round the hall: trodden dark by the wall, crumbling to pale
// dust and small stones at its rim. It is laid round the hall, never across it, so no sheet row ends in
// the yard and nothing has to be cut. Near white: the vertex colour is the soil.

import type { StripId } from '@developerz.ai/ts23d';
import { smooth, Tile } from '../_lib/surface/noise.ts';
import { sheetRow } from '../_lib/surface/sheet-row.ts';

/** Metres round the hall before it repeats, and the width the painting is made for. */
export const ROUND = 9;
const WIDE = 2;
const tile = new Tile(ROUND, WIDE);

export const YARD_EARTH: StripId = sheetRow({
  id: 'yard_earth',
  row: 12,
  span: ROUND,
  band: WIDE,
  depth: 0.012,
  ramp: [
    [0, '#8f8577'],
    [0.5, '#cfc7ba'],
    [1, '#fffdf8'],
  ],
  stains: ['#5b4a38', '#f4efe4'],
  description:
    'Trodden yard earth from the wall (bottom) to its dusty rim (vertex colour = the soil)',
  at: (x, y) => {
    const out = y / WIDE;
    const broad = tile.fbm(x, y, 1.3, 0.7, 3, 2);
    const clods = tile.fbm(x, y, 0.24, 0.22, 5, 3);
    const crumb = tile.fbm(x, y, 0.06, 0.09, 7, 1);
    // Dust creeps in from the rim in tongues.
    const dust = smooth(0.45, 0.95, out + 0.22 * broad + 0.12 * clods);
    // Damp where feet turn the soil: broad soft patches, never spots.
    const damp = smooth(0.15, 0.75, 0.5 * broad + 0.55 * clods) * (1 - dust);
    const stones = tile.stamps(x, y, 0.3, 0.3, 11, (dx, dy, r) => {
      if (r[0] > 0.18 + 0.45 * out) return 0;
      const d = Math.sqrt(dx * dx + dy * dy) / (0.03 + 0.05 * r[1]);
      return 1 - smooth(0.6, 1.1, d);
    });
    return {
      h: 0.4 + 0.2 * clods + 0.4 * stones,
      tone: 0.5 + 0.34 * dust + 0.12 * clods + 0.08 * crumb + 0.1 * broad,
      a: 0.4 * damp,
      b: 0.5 * stones,
      rough: 0.92,
    };
  },
});
