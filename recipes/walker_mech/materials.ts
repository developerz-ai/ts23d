// The walker's own sheet rows: sprayed paint that takes its colour from the vertices, dark worked steel,
// checker plate, spruce bark and sawn log ends. Everything else it uses (chrome, rubber, glass,
// leather) is in the library.

import { dmath } from '@developerz.ai/ts23d';
import { many, one } from '../_lib/surface/board.ts';
import { hash, smooth, Tile, toCrack } from '../_lib/surface/noise.ts';

const paintTile = new Tile(20.5, 0.48);
/**
 * Near white: the colour is the vertex colour. A texel is 5 mm here, so nothing in it is smaller than
 * a few centimetres: chips and scratches that fine would only be blurred squares. Bare edges are
 * vertex colour (kit.ts).
 */
export const PAINT = many(2, {
  id: 'walker_paint',
  row: 0,
  span: 20.5,
  band: 0.24,
  depth: 0.0006,
  ramp: [
    [0, '#a9a7a2'],
    [0.5, '#dedcd8'],
    [1, '#f6f5f2'],
  ],
  stains: ['#8f7d69', '#6d675f'],
  description: 'sprayed machine paint, sun-faded, tinted by vertex colour',
  at: (x, y) => {
    const t = paintTile;
    const cloudy = t.fbm(x, y, 0.55, 0.24, 501, 3);
    const mottled = t.fbm(x, y, 0.13, 0.096, 502, 2);
    const dust = smooth(0.1, 0.9, t.fbm(x, y, 0.3, 0.16, 503, 3));
    const rubbed = smooth(0.35, 0.8, t.fbm(x, y, 0.4, 0.06, 504, 2));
    return {
      h: 0.6 + 0.04 * mottled,
      tone: 0.6 + 0.22 * cloudy + 0.07 * mottled + 0.1 * rubbed,
      a: dust * 0.2,
      b: smooth(0.3, 0.9, -mottled - 0.4 * cloudy) * 0.25,
      rough: 0.42 + 0.1 * cloudy + 0.06 * mottled + 0.16 * dust + 0.14 * rubbed,
    };
  },
});

const steelTile = new Tile(8.5, 0.1);
/** Bare worked steel: pins, cleats, claws. Dark in the hollows, bright where it rubs. */
export const STEEL = one(0.1, {
  id: 'walker_steel',
  row: 3,
  span: 8.5,
  band: 0.1,
  depth: 0.0008,
  ramp: [
    [0, '#4a4744'],
    [0.5, '#7d7a76'],
    [1, '#b6b2ac'],
  ],
  stains: ['#6b4a30', '#2a2522'],
  description: 'bare forged steel, oily, a little rust',
  at: (x, y) => {
    const t = steelTile;
    const mill = t.fbm(x, y, 0.09, 0.006, 511, 2);
    const cloudy = t.fbm(x, y, 0.16, 0.05, 512, 3);
    const fine = t.fbm(x, y, 0.012, 0.01, 513, 2);
    const rust = smooth(0.25, 0.8, cloudy + 0.35 * fine);
    return {
      h: 0.6 + 0.12 * mill + 0.1 * fine,
      tone: 0.5 + 0.16 * mill + 0.2 * cloudy + 0.12 * fine,
      a: rust * 0.5,
      b: smooth(0.4, 0.9, -cloudy) * 0.4,
      rough: 0.42 + 0.08 * fine + 0.25 * rust,
      metal: rust > 0.7 ? 0 : 1,
    };
  },
});

const checkerTile = new Tile(8.5, 0.1);
/** Tear plate: raised lozenges in two directions, so a boot grips on a wet step. */
export const CHECKER = one(0.1, {
  id: 'walker_checker',
  row: 4,
  span: 8.5,
  band: 0.1,
  depth: 0.0022,
  ramp: [
    [0, '#5a5855'],
    [0.6, '#8f8c87'],
    [1, '#cfccc6'],
  ],
  stains: ['#5b4a38', '#2c2723'],
  description: 'steel checker plate',
  at: (x, y) => {
    const t = checkerTile;
    const [i, j] = [Math.floor(x / 0.025), Math.floor(y / 0.025)];
    const [u, v] = [x / 0.025 - i - 0.5, y / 0.025 - j - 0.5];
    const way = (i + j) % 2 === 0 ? 1 : -1;
    const [p, q] = [(u + way * v) * Math.SQRT1_2, (v - way * u) * Math.SQRT1_2];
    const bar = 1 - smooth(0.8, 1.1, dmath.hypot(p / 0.42, q / 0.13));
    const cloudy = t.fbm(x, y, 0.12, 0.05, 521, 3);
    return {
      h: 0.3 + 0.6 * bar,
      tone: 0.35 + 0.42 * bar + 0.16 * cloudy,
      a: (1 - bar) * smooth(-0.2, 0.7, cloudy) * 0.6,
      b: (1 - bar) * 0.25,
      rough: 0.55 - 0.2 * bar + 0.1 * cloudy,
      metal: bar > 0.5 ? 1 : 0,
    };
  },
});

const barkTile = new Tile(10.2, 0.36);
/** Spruce: small thin scales, grey over brown, darker where the trunk weathered. */
export const BARK = many(3, {
  id: 'walker_bark',
  row: 5,
  span: 10.2,
  band: 0.12,
  depth: 0.005,
  ramp: [
    [0, '#2a211b'],
    [0.5, '#6b5a4c'],
    [1, '#a3968a'],
  ],
  stains: ['#7d8571', '#7a4e36'],
  description: 'spruce bark in small scales, lichen on one side',
  at: (x, y) => {
    const t = barkTile;
    const warpX = x + 0.018 * t.fbm(x, y, 0.05, 0.036, 531, 3);
    const warpY = y + 0.014 * t.fbm(x, y, 0.05, 0.036, 532, 3);
    const edge = Math.min(
      toCrack(t, warpX, warpY, 0.03, 533),
      0.0016 + toCrack(t, warpX + 0.01, warpY, 0.017, 534),
    );
    const fine = t.fbm(x, y, 0.011, 0.007, 535, 3);
    const rough = t.fbm(x, y, 0.03, 0.02, 538, 3);
    const cloudy = t.fbm(x, y, 0.5, 0.18, 536, 3);
    const scale = smooth(-0.001, 0.0055, edge + 0.0012 * fine);
    return {
      h: 0.2 + 0.45 * scale + 0.18 * fine + 0.17 * rough,
      tone: 0.3 + 0.24 * scale + 0.18 * fine + 0.2 * rough + 0.18 * cloudy,
      a: smooth(0.15, 0.8, cloudy + 0.4 * fine) * 0.5,
      b: smooth(0.2, 0.7, rough - cloudy * 0.5) * 0.4,
      rough: 0.92,
    };
  },
});

const endTile = new Tile(15.3, 0.18);
/** A sawn end, mapped with the rings along the row: `y` is the distance from the pith. */
export const LOG_END = one(0.18, {
  id: 'walker_log_end',
  row: 8,
  span: 15.3,
  band: 0.18,
  depth: 0.0015,
  ramp: [
    [0, '#8a5f35'],
    [0.5, '#cfa269'],
    [1, '#efd3a2'],
  ],
  stains: ['#5a3a20', '#3a2717'],
  description: 'fresh sawn spruce end grain, rings from the pith',
  at: (x, y) => {
    const t = endTile;
    const ring = (y + 0.0022 * t.fbm(x, y, 0.3, 0.09, 541, 2)) / 0.0062;
    const f = ring - Math.floor(ring);
    const late = f * f * (0.5 + 0.5 * hash(Math.floor(ring), 3, 542));
    const saw = t.fbm(x, y, 0.02, 0.011, 543, 2);
    const heart = 1 - smooth(0.05, 0.075, y + 0.006 * t.fbm(x, y, 0.2, 0.09, 544, 2));
    const check = t.stamps(x, y, 0.16, 0.18, 545, (dx, _dy, r) =>
      r[0] < 0.5 ? 1 - smooth(0.0008, 0.0035, Math.abs(dx)) : 0,
    );
    return {
      h: 0.6 + 0.08 * saw - 0.1 * late - 0.4 * check,
      tone: 0.72 + 0.1 * saw - 0.34 * late - 0.12 * heart,
      a: heart * 0.12,
      b: check * 0.75 + smooth(0.166, 0.176, y) * 0.7,
      rough: 0.78,
    };
  },
});
