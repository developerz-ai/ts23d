// The plants' own painted strips, colour and alpha (use on `surface: 'cutout'` parts). A strip row is
// 48 usable texels tall and 4096 long, so everything here lies along U: one grass blade, one fern
// pinna, half a fern frond (rachis at the bottom edge, pinna tips at the top), one dogwood leaf.
// Each strip holds several cells (_lib/surface/cells.ts paints them and maps onto them).

import { defineMaterial, dmath, hex } from '@developerz.ai/ts23d';
import { type CellPaint, cellPainter, clamp, mix, scale, smooth } from '../_lib/surface/cells.ts';

// ── Grass ────────────────────────────────────────────────────────────────────────────────────────
export const BLADE_CELLS = 8;
const G = {
  sheath: hex('#c9cf9a'),
  green: hex('#86a94a'),
  deep: hex('#5c8536'),
  straw: hex('#c2ae72'),
  brown: hex('#8d6f43'),
} as const;

/** Orchard-grass blade: pale sheath, keeled midrib, fine parallel veins, the tip going to straw. */
export const blade: CellPaint = (a, v, n, cell) => {
  const b = Math.abs(v - 0.5) * 2;
  const veins = 0.5 + 0.5 * dmath.cos(b * Math.PI * 7);
  const keel = 1 - smooth(0.02, 0.12, b);
  let c = mix(G.green, G.deep, 0.35 * n.cell(1) + 0.3 * smooth(0.2, 0.7, a) * (1 - b));
  c = scale(c, 0.9 + 0.16 * veins + 0.1 * n.fine);
  c = mix(c, G.sheath, 0.75 * (1 - smooth(0.02, 0.22, a)) + 0.3 * keel);
  // Two cells of eight are last year's blades: straw all the way.
  const dead = cell >= BLADE_CELLS - 2 ? 1 : 0;
  const tip = smooth(0.72 + 0.2 * n.cell(2), 1.02, a + 0.06 * n.broad);
  c = mix(c, scale(G.straw, 0.9 + 0.15 * n.fine), Math.max(0.85 * tip, 0.94 * dead));
  c = mix(c, G.brown, 0.6 * smooth(0.93, 1, a) + 0.25 * dead * smooth(0.1, 0.5, n.broad));
  return { color: c, inside: 1, relief: 0.35 * veins + 0.65 * (1 - keel), rough: 0.52 };
};
export const BLADE = defineMaterial({
  id: 'gc_grass_blade',
  row: 6,
  kind: 'flat',
  scaleMetres: 0.008,
  spanMetres: 4,
  roughness: 0.52,
  paint: cellPainter(BLADE_CELLS, blade),
  description: 'Orchard-grass blades lying along U: pale sheath, keel, veins, straw tips.',
  sources: ['https://static1.kew.org/data/grasses-db/www/imp02702.htm'],
});

// ── Fern ─────────────────────────────────────────────────────────────────────────────────────────
export const PINNA_CELLS = 8;
const F = {
  green: hex('#5f9a35'),
  deep: hex('#3f7427'),
  young: hex('#8cbb4a'),
  rib: hex('#a9b567'),
  stalk: hex('#8a6a3c'),
  dead: hex('#96683a'),
  rot: hex('#57391f'),
} as const;
/** The last two cells: a pinna browning from its tip, and one of last year's, dry all through. */
export const PINNA_BROWNED = PINNA_CELLS - 2;
export const PINNA_DEAD = PINNA_CELLS - 1;

/** One male-fern pinna: a thin midrib and blunt, slightly toothed lobes cut nearly to it. */
export const pinna: CellPaint = (a, v, n, cell) => {
  const b = Math.abs(v - 0.5) * 2;
  const pairs = 15;
  const reach = 0.97 * dmath.pow(clamp(1 - a), 0.62) * (0.9 + 0.1 * smooth(0, 0.08, a));
  // Lobes lean toward the tip; the two sides are half a lobe out of step.
  const u = a * pairs - 0.8 * b + (v < 0.5 ? 0.45 : 0);
  const c = (u - Math.floor(u) - 0.5) * 2;
  const round = Math.sqrt(Math.max(0, 1 - dmath.pow(Math.abs(c) / 0.93, 3)));
  const tooth = 0.03 * dmath.cos(c * Math.PI * 5);
  // Dry lobes roll up: narrower, and torn off here and there.
  const curl = cell === PINNA_DEAD ? 0.62 - 0.35 * smooth(0.45, 0.75, n.broad) : 1;
  const lobe = curl * reach * (0.24 + 0.76 * round) + tooth * reach - b;
  const rib = 0.05 + 0.03 * (1 - a) - b;
  const vein = 1 - smooth(0.04, 0.2, Math.abs(c));
  let col = mix(F.green, F.deep, 0.5 * n.cell(1) + 0.25 * (1 - smooth(0, 0.5, b)));
  col = mix(col, F.young, 0.35 * smooth(0.3, 0.9, a));
  col = scale(col, 0.92 + 0.14 * vein + 0.12 * n.fine);
  col = mix(col, F.rib, 0.7 * smooth(-0.03, 0.03, rib));
  const dry =
    cell === PINNA_DEAD
      ? 1
      : cell === PINNA_BROWNED
        ? smooth(0.3, 0.55, a + 0.3 * (n.broad - 0.5))
        : 0;
  col = mix(col, scale(mix(F.dead, F.rot, 0.7 * n.broad), 0.85 + 0.3 * n.fine), 0.95 * dry);
  return {
    color: col,
    inside: Math.max(lobe, rib) * 0.5,
    relief: 0.45 * round + 0.35 * vein + 0.3 * smooth(-0.03, 0.03, rib),
    rough: 0.55,
  };
};
export const PINNA = defineMaterial({
  id: 'gc_fern_pinna',
  row: 7,
  kind: 'flat',
  scaleMetres: 0.045,
  spanMetres: 1,
  roughness: 0.55,
  paint: cellPainter(PINNA_CELLS, pinna),
  description: 'Male-fern pinnae lying along U, lobed nearly to the midrib, alpha cut.',
  sources: ['https://en.wikipedia.org/wiki/Dryopteris_filix-mas'],
});

/** Half-width of a male-fern blade at `a` (0 at its lowest pinna, 1 at the tip), 0..1. */
export const frondOutline = (a: number): number =>
  dmath.pow(dmath.sin(Math.PI * dmath.pow(clamp(0.13 + 0.87 * a), 1.25)), 0.75);

/** Pinnae a side in each cell: the grown fern's count and the young one's, two cells of each. */
export const FROND_PAIRS = [24, 24, 20, 20] as const;
export const FROND_CELLS = FROND_PAIRS.length;
/** Half a frond for the lower LODs: its pinnae stand off the rachis, their lobes only hinted. */
export const frond: CellPaint = (a, v, n, cell) => {
  const pairs = FROND_PAIRS[cell] ?? 24;
  const reach = frondOutline(a) * 0.98;
  // The pinnae lean forward, as the cut ones do.
  const u = a * pairs - 1.9 * v;
  const c = Math.abs(u - Math.floor(u) - 0.5) * 2;
  const along = v / Math.max(0.05, reach);
  const lobes = 0.08 * dmath.cos(v * 60);
  const half = (0.93 + lobes) * dmath.pow(clamp(1 - along), 0.32);
  const edge = Math.min((half - c) * 0.35, (reach - v) * 0.6);
  const rachis = 0.035 * (1.2 - a) - v;
  let col = mix(F.green, F.deep, 0.35 + 0.35 * n.cell(1) * n.broad + 0.25 * smooth(0.5, 1, c));
  col = mix(col, F.young, 0.35 * smooth(0.5, 1, a));
  col = mix(
    scale(col, 0.95 + 0.12 * n.fine),
    F.rib,
    0.3 * (1 - smooth(0.02, 0.14, c)) * (1 - along),
  );
  // Near, the stalk is green but for its foot, and the pinnae's ribs are threads.
  col = mix(col, F.stalk, 0.7 * smooth(-0.02, 0.02, rachis) * (1 - smooth(0.05, 0.3, a)));
  return { color: col, inside: Math.max(edge, rachis), relief: 1 - c, rough: 0.55 };
};
export const FROND = defineMaterial({
  id: 'gc_fern_frond',
  row: 8,
  kind: 'flat',
  scaleMetres: 0.2,
  spanMetres: 4,
  roughness: 0.55,
  paint: cellPainter(FROND_CELLS, frond),
  description: 'Half a male-fern frond along U for the lower LODs, alpha cut.',
  sources: ['https://en.wikipedia.org/wiki/Dryopteris_filix-mas'],
});

// ── Dogwood ──────────────────────────────────────────────────────────────────────────────────────
export const LEAF_CELLS = 8;
const L = {
  green: hex('#6da342'),
  deep: hex('#467a31'),
  young: hex('#94b858'),
  vein: hex('#b9cc86'),
  red: hex('#a24a4c'),
  spot: hex('#6d4a34'),
} as const;

/** What a leaf beetle has eaten out of the last cell: place along and across (-1..1), and radius. */
const HOLES: readonly (readonly [number, number, number])[] = [
  [0.36, 0.42, 0.075],
  [0.47, -0.36, 0.1],
  [0.6, 0.3, 0.06],
  [0.68, -0.28, 0.05],
  [0.27, -0.5, 0.055],
];
/** How far inside the nearest hole's rim a point is, in leaf widths (negative: outside all). A cell is
 *  about twice as long as it is wide. */
const eaten = (t: number, y: number): number =>
  Math.max(...HOLES.map(([at, side, r]) => r * 2 - dmath.hypot((t - at) * 4, y - side)));
/** The one before it: a caterpillar's bites, scalloped out of one margin. */
const bitten = (t: number, y: number): number =>
  Math.max(...[0.42, 0.53, 0.63].map((at) => 0.26 - dmath.hypot((t - at) * 3.4, y - 0.95)));

/** Red-osier leaf: ovate with a drawn-out tip, side veins curving forward along the margin. */
export const leaf: CellPaint = (a, v, n, cell) => {
  const b = Math.abs(v - 0.5) * 2;
  const stalk = 0.07;
  const t = clamp((a - stalk) / (1 - stalk));
  const body = dmath.pow(dmath.sin(Math.PI * dmath.pow(t, 0.78)), 0.8);
  const half = 0.97 * body * (1 - 0.35 * smooth(0.78, 1, t));
  const q = b / Math.max(0.04, half);
  const line = t * 6.5 - 2.3 * dmath.pow(clamp(q), 1.7);
  const side = Math.abs(line - Math.round(line));
  const vein = (1 - smooth(0.03, 0.13, side)) * smooth(0.02, 0.1, t) * (1 - smooth(0.75, 1, q));
  const mid = 1 - smooth(0.02, 0.07, b);
  const age = n.cell(1);
  let col = mix(L.green, L.deep, 0.25 + 0.5 * age);
  if (cell === 0) col = mix(col, L.young, 0.55);
  // Blades cup between the veins: darker in the valleys, a paler rim.
  col = scale(col, 0.86 + 0.24 * smooth(0.05, 0.5, side) + 0.1 * n.fine + 0.08 * n.broad);
  col = mix(col, L.vein, Math.max(0.42 * vein, 0.62 * mid));
  if (cell >= LEAF_CELLS - 2)
    col = mix(col, L.spot, 0.75 * smooth(0.35, 0.5, n.broad + 0.25 * n.fine));
  const gone =
    cell === LEAF_CELLS - 1
      ? eaten(t, (v - 0.5) * 2)
      : cell === LEAF_CELLS - 2
        ? bitten(t, (v - 0.5) * 2)
        : -1;
  // Round a hole the leaf dies back to a brown rim.
  col = mix(col, L.spot, 0.85 * smooth(-0.12, -0.02, gone));
  col = mix(col, L.red, a < stalk + 0.02 ? 0.85 : 0.25 * mid * (1 - t));
  const cut = Math.min(
    Math.max((half - b) * 0.5, a < stalk + 0.03 ? (0.07 - b) * 0.5 : -1),
    Math.max(-gone * 0.5, 0.045 - b),
  );
  return {
    color: col,
    inside: cut,
    relief: 0.5 * smooth(0.02, 0.5, side) + 0.3 * mid,
    rough: 0.48 + 0.06 * n.broad,
  };
};
export const LEAF = defineMaterial({
  id: 'gc_dogwood_leaf',
  row: 9,
  kind: 'flat',
  scaleMetres: 0.075,
  spanMetres: 1,
  roughness: 0.48,
  paint: cellPainter(LEAF_CELLS, leaf),
  description: 'Red-osier dogwood leaves along U: ovate, veins arching to the tip, alpha cut.',
  sources: ['https://en.wikipedia.org/wiki/Cornus_sericea'],
});

export const BERRY_CELLS = 10;
const B = {
  white: hex('#f4f6f3'),
  shade: hex('#b9c2bd'),
  stalk: hex('#8f3a34'),
  gap: hex('#5d6d45'),
} as const;

/** A head of the dogwood's fruit seen from above, one round cluster to a cell: berries packed on a
 * spiral, each a small ball lit from the top, its rim scalloped by them and not cut by a circle. */
const berryHead: CellPaint = (a, v, n, cell) => {
  const [x, y] = [2 * a - 1, 2 * v - 1];
  const count = 19;
  const size = 0.2;
  let [near, lit] = [9, 0];
  for (let k = 0; k < count; k++) {
    const r = 0.76 * Math.sqrt((k + 0.4) / count);
    const t = k * 2.399963 + cell * 1.7;
    const [bx, by] = [x - r * dmath.cos(t), y - r * dmath.sin(t)];
    const d = dmath.hypot(bx, by) / size;
    if (d < near) [near, lit] = [d, clamp(0.72 - 0.25 * d * d + (0.3 * (by - bx * 0.4)) / size)];
  }
  const ball = near < 1;
  const col = ball ? mix(B.shade, B.white, lit) : mix(B.gap, B.stalk, n.fine);
  // Gaps inside the head stay closed; outside, the last berries' own edges cut it.
  const cut = Math.max((1 - near) * size * 0.5, (0.62 - dmath.hypot(x, y)) * 0.5);
  return { color: col, inside: cut, relief: ball ? 1 - 0.6 * near * near : 0, rough: 0.45 };
};
export const BERRY_HEAD = defineMaterial({
  id: 'gc_dogwood_berries',
  row: 10,
  kind: 'flat',
  scaleMetres: 0.075,
  // Square cells: a row's usable part is three quarters of it.
  spanMetres: 0.5625,
  roughness: 0.45,
  paint: cellPainter(BERRY_CELLS, berryHead),
  description: 'Heads of white dogwood berries from above, one to a cell, alpha cut.',
  sources: ['https://en.wikipedia.org/wiki/Cornus_sericea'],
});
