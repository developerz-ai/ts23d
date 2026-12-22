// What grew: corded leather, ash, pine planks, painted hide, rawhide, each painted at its own scale. No
// arm uses them all, so some share a row of the sheet with a metal another arm uses. Colours:
// Gokstad's yellow and black for the shield, the rest from the photos in README.md.

import { dmath } from '@developerz.ai/ts23d';
import { many, one } from '../_lib/surface/board.ts';
import { hash, smooth, Tile, toCrack } from '../_lib/surface/noise.ts';
import type { Spot } from '../_lib/surface/sheet-row.ts';

const leatherTile = new Tile(2.2, 0.03);
/** Thin vegetable-tanned leather, black with hands, rubbed back to brown where it stands proud. */
export const LEATHER = one(0.03, {
  id: 'arms_leather',
  row: 5,
  span: 2.2,
  band: 0.03,
  depth: 0.0005,
  ramp: [
    [0, '#2c1c12'],
    [0.5, '#6b4327'],
    [1, '#ad7644'],
  ],
  stains: ['#8a5530', '#150d08'],
  description: 'grip leather, dark with use',
  at: (x, y) => {
    const t = leatherTile;
    const pebble = t.fbm(x, y, 0.0035, 0.003, 321, 2);
    const crease = 1 - smooth(0, 0.16, Math.abs(t.fbm(x, y, 0.03, 0.0075, 322, 2)));
    const cloudy = t.fbm(x, y, 0.05, 0.015, 323, 2);
    return {
      h: 0.6 + 0.25 * pebble - 0.35 * crease,
      tone: 0.5 + 0.12 * pebble + 0.22 * cloudy - 0.2 * crease,
      a: smooth(0.35, 0.9, cloudy) * 0.45,
      b: crease * 0.4,
      rough: 0.5 + 0.1 * pebble + 0.12 * crease - 0.08 * cloudy,
    };
  },
});

/** Long straight grain: rings as lines, pores as dashes, `ring` metres apart. */
function woodAt(t: Tile, x: number, y: number, ring: number, seed: number): Spot {
  const rings = Math.max(1, Math.round(t.v / ring));
  const drift =
    0.004 * t.fbm(x, y, 0.4, t.v / 2, seed) +
    0.0009 * t.fbm(x, y, 0.09, 0.012, seed + 1) +
    // Wet years and dry ones: no two rings are the same width.
    0.6 * ring * t.fbm(0, y, 1, ring * 2.4, seed + 6);
  const r = ((y + drift) / t.v) * rings;
  const f = r - Math.floor(r);
  const late =
    f * f * (1 - smooth(0.88, 1, f)) * (0.5 + 0.5 * hash(Math.floor(r) % rings, 1, seed));
  const fibre = t.fbm(x, y, 0.05, 0.0026, seed + 2, 2);
  const broad = t.fbm(x, y, 0.5, t.v / 2, seed + 3, 2);
  // Vessels cut lengthwise: hair-fine dashes that fade out at both ends.
  const pore = t.stamps(x, y, 0.018, 0.0022, seed + 4, (dx, dy, k) =>
    k[0] < 0.6
      ? k[2] * (1 - smooth(0.2, 1, dmath.hypot(dx / (0.003 + 0.006 * k[1]), dy / 0.00045)))
      : 0,
  );
  return {
    h: 0.6 + 0.14 * fibre - 0.22 * late - 0.2 * pore,
    tone: 0.66 + 0.22 * broad + 0.1 * fibre - 0.36 * late,
    a: 0.35 * pore,
    b: 0,
    rough: 0.56 + 0.08 * fibre + 0.08 * late,
  };
}

const ashTile = new Tile(1.41, 0.0495);
/** The haft: ash, split along the grain, oiled and handled for years. */
export const ASH = many(3, {
  id: 'arms_ash',
  row: 6,
  span: 1.41,
  band: 0.0165,
  depth: 0.0004,
  ramp: [
    [0, '#402b18'],
    [0.5, '#8d673d'],
    [1, '#c49a62'],
  ],
  stains: ['#3d2714', '#120b06'],
  description: 'ash haft, straight grain',
  at: (x, y) => woodAt(ashTile, x, y, 0.0041, 331),
});

const pineTile = new Tile(3, 0.124);
/** The back of the shield: planed pine, wide soft rings, never painted. */
export const PINE = many(3, {
  id: 'arms_pine',
  row: 6,
  span: 3,
  band: 0.124 / 3,
  depth: 0.0008,
  ramp: [
    [0, '#7a532c'],
    [0.5, '#b98d59'],
    [1, '#dfba84'],
  ],
  stains: ['#5a3416', '#1a1008'],
  description: 'planed pine planks',
  at: (x, y) => woodAt(pineTile, x, y, 0.0103, 341),
});

const hideTile = new Tile(2.4, 0.12);
/** Pigment in oil on thin hide: brushed on, crazed where the hide flexed, gone where it was hit. */
const paintAt =
  (flake: number) =>
  (x: number, y: number): Spot => {
    const t = hideTile;
    const brush = t.fbm(x, y, 0.11, 0.003, 351, 2);
    const cloudy = t.fbm(x, y, 0.16, 0.12, 352, 4);
    const fine = t.fbm(x, y, 0.013, 0.012, 353, 2);
    const hit = cloudy * 0.75 + fine * 0.5 + flake;
    const lost = smooth(0.38, 0.47, hit);
    const thin = smooth(0.05, 0.4, hit);
    const crazed = (1 - smooth(0.0003, 0.0011, toCrack(t, x, y, 0.017, 354))) * thin * (1 - lost);
    return {
      h: 0.6 + 0.1 * brush - 0.3 * lost - 0.25 * crazed + 0.06 * fine,
      tone: 0.56 + 0.16 * brush + 0.2 * cloudy + 0.08 * fine,
      a: Math.max(lost * 0.94, thin * 0.14),
      b: Math.max(crazed * 0.5, lost * (0.1 + 0.2 * fine)),
      rough: 0.58 + 0.16 * lost + 0.08 * fine,
    };
  };

export const YELLOW = many(3, {
  id: 'arms_yellow',
  row: 0,
  span: 2.4,
  band: 0.04,
  depth: 0.0007,
  ramp: [
    [0, '#b98423'],
    [0.5, '#e6b046'],
    [1, '#f4d07c'],
  ],
  stains: ['#c4a67e', '#4a3620'],
  description: 'orpiment yellow on hide, worn through to the skin',
  at: paintAt(0.03),
});

export const BLACK = many(3, {
  id: 'arms_black',
  row: 3,
  span: 2.4,
  band: 0.04,
  depth: 0.0007,
  ramp: [
    [0, '#16181b'],
    [0.5, '#2a2e33'],
    [1, '#474d52'],
  ],
  stains: ['#b89a74', '#141210'],
  description: 'charcoal black on hide, worn through to the skin',
  at: paintAt(0),
});

const rawTile = new Tile(2.4, 0.036);
/** Untanned skin, dried hard: horn-yellow, translucent at the folds, dirty in the creases. */
export const RAWHIDE = one(0.036, {
  id: 'arms_rawhide',
  row: 9,
  span: 2.4,
  band: 0.036,
  depth: 0.0009,
  ramp: [
    [0, '#5b4226'],
    [0.5, '#a58658'],
    [1, '#d6bd8c'],
  ],
  stains: ['#6d4a26', '#23170c'],
  description: 'rawhide edging',
  at: (x, y) => {
    const t = rawTile;
    const cloudy = t.fbm(x, y, 0.06, 0.018, 361, 3);
    const fold = 1 - smooth(0, 0.14, Math.abs(t.fbm(x, y, 0.024, 0.036, 362, 2)));
    const fine = t.fbm(x, y, 0.006, 0.005, 363, 2);
    return {
      h: 0.6 + 0.2 * cloudy + 0.12 * fine - 0.3 * fold,
      tone: 0.56 + 0.3 * cloudy + 0.08 * fine,
      a: smooth(0.2, 0.9, -cloudy) * 0.5,
      b: fold * 0.35,
      rough: 0.55 + 0.1 * fine + 0.1 * fold,
    };
  },
});
