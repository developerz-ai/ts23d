// Paint that has stood in the weather, for hulls that work outdoors (dropship, tank): cloudy where the
// sun faded it, with thin dirty runs where rain dried on its way down. It is in the strip and not in
// the vertices, because a hull's triangles are metres long and drew the same tones as sawteeth. Clean
// enamel (a restored engine, a container shell) is `HULL_ENAMEL`.

import type { StripId } from '@developerz.ai/ts23d';
import { smooth, Tile } from '../surface/noise.ts';
import { sheetRow } from '../surface/sheet-row.ts';

/** Metres of height after which the painting starts again: it repeats upwards, so rain runs down in
 *  every band (the clean enamel mirrors every other one). */
export const RAIN_BAND = 1.6;
const tile = new Tile(12.8, RAIN_BAND);

/**
 * How dirty the paint is at a spot, 0..1: runs about `every` metres apart, each starting at its own
 * height, narrow and dark at the top, wider and fainter down to nothing. `y` is up.
 */
function runs(x: number, y: number, every: number, seed: number): number {
  const sway = 0.006 * tile.fbm(x, y, 0.4, 0.4, seed + 9, 2);
  return tile.stamps(x + sway, y, every, RAIN_BAND, seed, (dx, dy, r) => {
    if (r[0] > 0.7) return 0;
    const long = 0.35 + 0.75 * r[1];
    // 0 where the run starts, 1 where it has dried up.
    const t = (long / 2 - dy) / long;
    if (t <= 0 || t >= 1) return 0;
    const half = (0.006 + 0.012 * r[2]) * (0.7 + 0.9 * t);
    const across = 1 - smooth(half * 0.4, half * 1.5, Math.abs(dx));
    return across * smooth(0, 0.06, t) * (1 - t) * (0.55 + 0.45 * r[2]);
  });
}

export const HULL_RAINED: StripId = sheetRow({
  id: 'hull_rained',
  row: 0,
  span: tile.u,
  band: RAIN_BAND,
  depth: 0.0005,
  ramp: [
    [0, '#a19f9b'],
    [0.5, '#dddbd7'],
    [1, '#fbfaf7'],
  ],
  stains: ['#3b342b', '#a58d6e'],
  description: 'Weathered enamel (vertex colour = paint): sun-faded clouds, rain runs downwards',
  at: (x, y) => {
    const cloud = tile.fbm(x, y, 1.6, 0.8, 11, 3);
    const mottle = tile.fbm(x, y, 0.27, 0.2, 12, 2);
    const dirt = Math.max(runs(x, y, 0.21, 20), 0.75 * runs(x, y, 0.13, 40));
    // Dirt gathers where the plate is already dull; clean areas stay clean.
    const share = 0.35 + 0.65 * smooth(-0.35, 0.45, tile.fbm(x, y, 1.1, 0.8, 13, 2));
    const film = smooth(0.1, 0.8, tile.fbm(x, y, 0.8, 0.53, 14, 3));
    return {
      h: 0.6 + 0.08 * mottle,
      tone: 0.64 + 0.46 * cloud + 0.12 * mottle,
      a: 0.85 * dirt * share,
      b: 0.2 * film,
      rough: 0.44 + 0.1 * cloud + 0.05 * mottle + 0.3 * dirt * share + 0.12 * film,
    };
  },
});
