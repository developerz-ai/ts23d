// The plants' own painted strips, colour and alpha (use on `surface: 'cutout'` parts). A strip row is
// 48 usable texels tall and 4096 long, so everything here lies along U: one grass blade, one fern
// pinna, half a fern frond (rachis at the bottom edge, pinna tips at the top), one dogwood leaf.
// Each strip holds several cells; `cellUv` maps (cell, along, across) onto the sheet. Colour runs on
// past the cut edge, so filtering never pulls in a halo.

import {
  type CustomStripId,
  defineMaterial,
  dmath,
  hex,
  type MaterialPainter,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';

const PAD = 1 / 8;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

/** One texel of a cell: linear colour, signed distance to the cut edge (cell heights, + inside),
 *  relief 0..1 and roughness. */
interface Texel {
  readonly color: Vec3;
  readonly inside: number;
  readonly relief: number;
  readonly rough: number;
}
interface Noise {
  readonly fine: number;
  readonly broad: number;
  /** A fixed number in 0..1 per cell, by salt. */
  readonly cell: (salt: number) => number;
}
/** `along` 0..1 root to tip, `across` 0..1 up the strip. */
type CellPaint = (along: number, across: number, n: Noise, cell: number) => Texel;

/** Lay `cells` cells end to end along U, each painted by `paint`. */
function cellPainter(cells: number, paint: CellPaint): MaterialPainter {
  return (s, kit) => {
    const rgba = new Uint8Array(s.w * s.h * 4);
    const rows = s.h * (1 - 2 * PAD);
    kit.each((i, xm, ym) => {
      const x = (xm / s.metresU) * cells;
      const cell = Math.min(cells - 1, Math.floor(x));
      const across = clamp((ym / s.metresV - PAD) / (1 - 2 * PAD));
      const t = paint(
        x - cell,
        across,
        {
          fine: kit.noise(xm, ym, s.metresU / cells / 60, s.metresV / 14, 1, 2),
          broad: kit.noise(xm, ym, s.metresU / cells / 4, s.metresV / 2, 2, 2),
          cell: (salt) => kit.hash(cell, salt),
        },
        cell,
      );
      const a = clamp(t.inside * rows + 0.5);
      for (let k = 0; k < 3; k++)
        rgba[i * 4 + k] = Math.round(255 * dmath.pow(clamp(t.color[k] ?? 0), 1 / 2.2));
      rgba[i * 4 + 3] = Math.round(255 * a);
      s.height[i] = 0.0007 * t.relief;
      s.rough[i] = t.rough;
      s.metal[i] = 0;
    });
    s.rgba = rgba;
  };
}

/** Sheet UV of a point in a cell. */
export function cellUv(
  strip: CustomStripId,
  cells: number,
): (cell: number, along: number, across: number) => readonly [number, number] {
  const r = stripRect(strip);
  const wide = (r.u1 - r.u0) / cells;
  return (cell, along, across) => [
    r.u0 + ((cell % cells) + 0.004 + 0.992 * clamp(along)) * wide,
    r.v0 + (PAD + (1 - 2 * PAD) * (0.01 + 0.98 * clamp(across))) * (r.v1 - r.v0),
  ];
}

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
const blade: CellPaint = (a, v, n, cell) => {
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
} as const;

/** One male-fern pinna: a thin midrib and blunt, slightly toothed lobes cut nearly to it. */
const pinna: CellPaint = (a, v, n) => {
  const b = Math.abs(v - 0.5) * 2;
  const pairs = 15;
  const reach = 0.97 * dmath.pow(clamp(1 - a), 0.62) * (0.9 + 0.1 * smooth(0, 0.08, a));
  // Lobes lean toward the tip; the two sides are half a lobe out of step.
  const u = a * pairs - 0.8 * b + (v < 0.5 ? 0.45 : 0);
  const c = (u - Math.floor(u) - 0.5) * 2;
  const round = Math.sqrt(Math.max(0, 1 - dmath.pow(Math.abs(c) / 0.93, 3)));
  const tooth = 0.03 * dmath.cos(c * Math.PI * 5);
  const lobe = reach * (0.24 + 0.76 * round) + tooth * reach - b;
  const rib = 0.05 + 0.03 * (1 - a) - b;
  const vein = 1 - smooth(0.04, 0.2, Math.abs(c));
  let col = mix(F.green, F.deep, 0.5 * n.cell(1) + 0.25 * (1 - smooth(0, 0.5, b)));
  col = mix(col, F.young, 0.35 * smooth(0.3, 0.9, a));
  col = scale(col, 0.92 + 0.14 * vein + 0.12 * n.fine);
  col = mix(col, F.rib, 0.7 * smooth(-0.03, 0.03, rib));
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

export const FROND_CELLS = 4;
/** Half-width of a male-fern blade at `a` (0 at its lowest pinna, 1 at the tip), 0..1. */
export const frondOutline = (a: number): number =>
  dmath.pow(dmath.sin(Math.PI * dmath.pow(clamp(0.13 + 0.87 * a), 1.25)), 0.75);

/** Pinnae a side in each cell: the grown fern's count and the young one's, two cells of each. */
export const FROND_PAIRS = [24, 24, 20, 20] as const;
/** Half a frond for the lower LODs: its pinnae stand off the rachis, their lobes only hinted. */
export const frond: CellPaint = (a, v, n, cell) => {
  const pairs = FROND_PAIRS[cell] ?? 24;
  const reach = frondOutline(a) * 0.98;
  const u = a * pairs - 1.1 * v;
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
    0.6 * (1 - smooth(0.02, 0.14, c)) * (1 - along),
  );
  col = mix(col, F.stalk, 0.7 * smooth(-0.02, 0.02, rachis));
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

/** Red-osier leaf: ovate with a drawn-out tip, side veins curving forward along the margin. */
const leaf: CellPaint = (a, v, n, cell) => {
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
  col = mix(col, L.red, a < stalk + 0.02 ? 0.85 : 0.25 * mid * (1 - t));
  const cut = Math.max((half - b) * 0.5, a < stalk + 0.03 ? (0.07 - b) * 0.5 : -1);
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
