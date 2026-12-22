// The chest's own materials. A trim-sheet row is only 64 texels tall at 4096 px, so one row stretched
// over a 40 cm plank is a blur: the oak is painted as ONE board 0.225 m wide over five rows, every row
// at its true height, and `Board` says where a height on the surface lands on the sheet. Colours are
// read off the museum photos (README.md).

import { dmath } from '@developerz.ai/ts23d';
import { hash, smooth, Tile } from '../_lib/surface/noise.ts';
import type { Board } from '../_lib/surface/sheet-map.ts';
import { type Spot, sheetRow } from '../_lib/surface/sheet-row.ts';
import { painted } from './painting.ts';

// Texels come out square (1.8 mm at the 2048 px sheet, 0.9 at 4096): a strip that is much finer along
// the grain than across it only makes the renderer pick a blurrier mip.
const OAK_BAND = 0.045;
const OAK_ROWS = 5;
const oakTile = new Tile(3.6, OAK_BAND * OAK_ROWS);
const OAK_RAMP = [
  [0, '#3a2718'],
  [0.35, '#6e4c2a'],
  [0.65, '#987043'],
  [1, '#c49e68'],
] as const;

/** The oak board: rings along the grain, pores, ray flecks (the dark ticks of the photos), checks. */
export function oakAt(x: number, y: number): Spot {
  const t = oakTile;
  const wander =
    0.026 * t.fbm(x, y, 0.64, 0.125, 11) +
    0.007 * t.fbm(x, y, 0.2, 0.06, 12, 2) +
    0.0012 * t.fbm(x, y, 0.05, 0.02, 13);
  const rings = Math.round(t.v / 0.0083);
  const ring = (y + wander) / (t.v / rings);
  const f = ring - Math.floor(ring);
  const id = ((Math.floor(ring) % rings) + rings) % rings;
  // Latewood builds up slowly and stops short, which is what makes a ring read as a line.
  const late = f * f * f * (1 - smooth(0.93, 1, f)) * (0.45 + 0.55 * hash(id, 3, 5));
  const fibre = t.fbm(x, y, 0.05, 0.0034, 21, 2);
  const broad = t.fbm(x, y, 0.4, 0.125, 31, 2);
  const pore = t.stamps(x, y, 0.024, 0.0063, 41, (dx, dy, r) =>
    r[0] < 0.5 && Math.abs(dx) < 0.004 + 0.007 * r[1]
      ? (1 - smooth(0.0006, 0.0022, Math.abs(dy))) *
        (1 - smooth(0.6, 1, Math.abs(dx) / (0.004 + 0.007 * r[1])))
      : 0,
  );
  const fleck = t.stamps(x, y, 0.036, 0.018, 51, (dx, dy, r) => {
    if (r[0] > 0.6) return 0;
    const half = 0.006 + 0.009 * r[1];
    const u = dx / half;
    if (Math.abs(u) >= 1) return 0;
    const thick = (0.0017 + 0.0016 * r[2]) * (1 - u * u);
    const curve = dx * (r[1] - 0.5) * 0.45 + 0.0018 * u * u;
    return (1 - smooth(thick * 0.35, thick + 0.0012, Math.abs(dy - curve))) * (1 - u * u);
  });
  const flecked = fleck * smooth(-0.25, 0.3, t.fbm(x, y, 0.4, 0.083, 61));
  const check = t.stamps(x, y, 0.4, 0.083, 71, (dx, dy, r) => {
    const half = 0.05 + 0.13 * r[1];
    const u = dx / half;
    if (r[0] > 0.55 || Math.abs(u) >= 1) return 0;
    const off = dy - 0.0022 * dmath.sin(dx * 31 + r[2] * 6) - 0.0009 * dmath.sin(dx * 97);
    return (1 - smooth(0.0003, 0.0016 * (1 - u * u) + 0.0006, Math.abs(off))) * (1 - u * u * u * u);
  });
  return {
    h: 0.62 + 0.13 * fibre - 0.2 * late - 0.2 * pore - 0.16 * flecked - 0.55 * check,
    tone: 0.64 + 0.36 * broad + 0.13 * fibre - 0.4 * late,
    a: Math.max(0.4 * pore, 0.6 * flecked),
    b: check * 0.8,
    rough: 0.66 + 0.08 * fibre + 0.12 * flecked + 0.18 * check,
  };
}

/** Planed reeding along the edges: six grooves in 36 mm of the same oak. */
const REED_BAND = 0.036;
const reedTile = new Tile(2.4, REED_BAND);
function reedAt(x: number, y: number): Spot {
  const wood = oakAt((x * 3) / 2, y + 0.14);
  const depth = 0.75 + 0.25 * reedTile.fbm(x, y, 0.12, 0.036, 81);
  const c = 0.5 - 0.5 * dmath.cos((y / 0.006) * 2 * Math.PI);
  const groove = (1 - smooth(0.05, 0.6, c)) * depth;
  return {
    h: wood.h * 0.35 + 0.65 * (1 - groove),
    tone: wood.tone - 0.05 + 0.1 * c,
    a: Math.max(wood.a * 0.6, groove * 0.75),
    b: wood.b,
    rough: wood.rough + 0.1 * groove,
  };
}

const END_BAND = 0.11;
const endTile = new Tile(3, END_BAND);
/** Sawn end grain: arcs of the rings, crossed by rays and drying cracks, darker than the face. */
function endAt(x: number, y: number): Spot {
  const t = endTile;
  const r =
    (y + 0.05 * dmath.cos((x * 2 * Math.PI) / 1.5) + 0.002 * t.fbm(x, y, 0.05, 0.03, 91)) / 0.0068;
  const f = r - Math.floor(r);
  const late = f * f;
  const saw = t.fbm(x, y, 0.004, 0.02, 92, 2);
  const crack = t.stamps(x, y, 0.07, 0.055, 93, (dx, dy, k) => {
    const v = dy / (0.012 + 0.022 * k[1]);
    if (k[0] > 0.5 || Math.abs(v) >= 1) return 0;
    return (
      1 - smooth(0.0003, 0.0014 * (1 - v * v) + 0.0004, Math.abs(dx - dy * (k[2] - 0.5) * 0.6))
    );
  });
  return {
    h: 0.6 + 0.2 * saw - 0.2 * late - 0.6 * crack,
    tone: 0.42 - 0.24 * late + 0.14 * saw + 0.16 * t.fbm(x, y, 0.2, 0.055, 94),
    a: 0.15,
    b: crack,
    rough: 0.8,
  };
}

const IRON_BAND = 0.04;
const ironTile = new Tile(3, IRON_BAND);
/**
 * Hammered wrought iron, oiled and blackened: dark metal, not black paint. `rubbed` 0..1 is how much
 * hands have polished it: smoother and paler on the high spots. Rust, which is no metal, sits low.
 */
const ironAt =
  (rubbed: number) =>
  (x: number, y: number): Spot => {
    const t = ironTile;
    const facet = t.fbm(x, y, 0.016, 0.0133, 101, 2);
    const grain = t.fbm(x, y, 0.004, 0.004, 102, 2);
    const cloudy = t.fbm(x, y, 0.09, 0.04, 105, 2);
    const pit = t.stamps(x, y, 0.017, 0.0133, 103, (dx, dy, r) =>
      r[0] < 0.36 ? 1 - smooth(0.0006, 0.0018 + 0.0016 * r[1], dmath.hypot(dx, dy)) : 0,
    );
    const h = 0.55 + 0.32 * facet + 0.08 * grain - 0.35 * pit;
    const high = smooth(0.35, 0.95, h);
    const rust = smooth(0.35, 0.9, -0.55 * facet + 0.75 * cloudy + 0.35 * pit) * (1 - rubbed);
    return {
      h,
      tone:
        0.42 +
        0.14 * rubbed +
        0.1 * cloudy +
        0.1 * grain -
        0.25 * pit +
        (0.1 + 0.34 * rubbed) * high,
      a: rust * 0.8,
      b: 0,
      rough: 0.62 + 0.06 * grain + 0.22 * rust - (0.08 + 0.2 * rubbed) * high,
      metal: rust > 0.45 ? 0 : 1,
    };
  };
const IRON_RAMP = [
  [0, '#2b2724'],
  [0.5, '#5a544e'],
  [1, '#a39c93'],
] as const;
const IRON_STAINS = ['#4a3022', '#1a1512'] as const;

/** The oak board, continuous over five rows. */
export const OAK: Board = {
  band: OAK_BAND,
  rows: Array.from({ length: OAK_ROWS }, (_, i) =>
    sheetRow({
      id: `chest_oak_${i}`,
      row: i,
      span: oakTile.u,
      band: OAK_BAND,
      y0: i * OAK_BAND,
      depth: 0.0016,
      ramp: OAK_RAMP,
      stains: ['#3a2110', '#140c06'],
      description: `aged oak plank, row ${i + 1} of ${OAK_ROWS}`,
      at: oakAt,
    }),
  ),
};

export const REED: Board = {
  band: REED_BAND,
  rows: [
    sheetRow({
      id: 'chest_reed',
      row: 5,
      span: reedTile.u,
      band: REED_BAND,
      depth: 0.0022,
      ramp: OAK_RAMP,
      stains: ['#321c0d', '#140c06'],
      description: 'planed grooves along the edges of the planks',
      at: reedAt,
    }),
  ],
};

export const END: Board = {
  band: END_BAND,
  rows: [
    sheetRow({
      id: 'chest_end',
      row: 6,
      span: endTile.u,
      band: END_BAND,
      depth: 0.0018,
      ramp: OAK_RAMP,
      stains: ['#321c0d', '#120a05'],
      description: 'oak end grain with drying cracks',
      at: endAt,
    }),
  ],
};

const iron = (id: string, row: number, rubbed: number, description: string): Board => ({
  band: IRON_BAND,
  rows: [
    sheetRow({
      id,
      row,
      span: ironTile.u,
      band: IRON_BAND,
      depth: 0.0013,
      ramp: IRON_RAMP,
      stains: IRON_STAINS,
      description,
      at: ironAt(rubbed),
    }),
  ],
});

/** Straps, corner bands, nails. */
export const IRON = iron('chest_iron', 7, 0.15, 'hammered wrought iron, black oxide');
/** What hands touch: hasps, rings, staples, the lock plate. */
export const IRON_RUBBED = iron(
  'chest_iron_rubbed',
  8,
  0.75,
  'wrought iron rubbed bright by hands',
);

const PAINT_BAND = 0.072;
const PAINT_ROWS = 5;
/** The griffin and the lion inside the lid: a picture 0.9 × 0.36 m over five rows. */
export const PAINTING: Board = {
  band: PAINT_BAND,
  rows: Array.from({ length: PAINT_ROWS }, (_, i) =>
    sheetRow({
      id: `chest_painting_${i}`,
      row: 9 + i,
      span: 4,
      band: PAINT_BAND,
      y0: i * PAINT_BAND,
      depth: 0.0012,
      ramp: [
        [0, '#17120f'],
        [0.4, '#6d5a3c'],
        [0.75, '#a08d66'],
        [1, '#c9b98f'],
      ],
      stains: ['#7d2f1d', '#17110d'],
      description: `painted panel inside the lid, row ${i + 1} of ${PAINT_ROWS}`,
      at: (x, y) => painted(x, y, oakAt(x, y)),
    }),
  ),
};
