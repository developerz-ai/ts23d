// Far grass, painted: a card holds a spray of blades, or a culm's whole panicle, where LOD0 draws each
// blade and spikelet. (As single wide blades the far tuft was a handful of straps, and its heads fell
// apart into loose diamonds.) An engine's plain mips thin what is thinner than a texel, so the blades of a
// spray are one at the foot, cover over half the card to three quarters up, and only then run out.

import { type CustomStripId, defineMaterial, dmath, hex } from '@developerz.ai/ts23d';
import { type CellPaint, cellPainter, clamp, scale, smooth } from '../_lib/surface/cells.ts';
import { BLADE_CELLS, blade } from './strips.ts';

/** Blades on one card at LOD1 and at LOD2. */
export const SPRAY_BLADES = [5, 4] as const;
const [MID, FAR] = SPRAY_BLADES;
/** What each cell shows: this many blades, green or straw. The last two are a panicle and one stem. */
const SPRAYS = [
  { blades: MID, straw: false },
  { blades: MID, straw: false },
  { blades: MID, straw: true },
  { blades: FAR, straw: false },
  { blades: FAR, straw: false },
  { blades: FAR, straw: true },
] as const;
export const PANICLE_CELL = SPRAYS.length;
export const STEM_CELL = PANICLE_CELL + 1;
export const SPRAY_CELLS = STEM_CELL + 1;

/** The cell for a spray: `lod` 1 or 2, `pick` any whole number. */
export const sprayCell = (lod: number, straw: boolean, pick: number): number =>
  (lod === 1 ? 0 : 3) + (straw ? 2 : pick % 2);

/** A repeatable 0..1 for blade `k` of a cell. */
const chance = (cell: number, k: number, salt: number): number => {
  const x = dmath.sin((cell * 17 + k * 71 + salt * 31 + 5) * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};
/** How far up its card blade `k` of a cell reaches: one of them to the top, the others any length. */
const reach = (cell: number, k: number, blades: number): number =>
  k === (cell + 1) % blades ? 1 : 0.55 + 0.38 * chance(cell, k, 1);

/** Length of the panicle's card over its width. */
export const PANICLE_ASPECT = 3.4;
/** Clumps of the panicle, all in card widths: height of the foot, place across, length, breadth. */
const CLUMPS: readonly (readonly [number, number, number, number])[] = [
  [0.12, 0.2, 0.62, 0.17],
  [0.92, 0.68, 0.85, 0.2],
  [1.55, 0.4, 0.95, 0.22],
  [2.25, 0.52, 1.08, 0.2],
];
const STALK = hex('#8f8d55');
const SPIKELETS = 15;

/** Spikelets up both sides of each clump, small, pointed and with air between them. */
const panicle: CellPaint = (a, v, n, cell) => {
  const high = a * PANICLE_ASPECT;
  let inside = high < PANICLE_ASPECT - 0.4 ? 0.028 - Math.abs(v - 0.5) : -1;
  let col = scale(STALK, 0.9 + 0.2 * n.fine);
  let relief = 0.2;
  for (const [foot, side, long, broad] of CLUMPS) {
    // Off to the side the clump hangs on a stalk of its own.
    const from = foot - 0.4;
    const at = 0.5 + ((side - 0.5) * (high - from)) / (foot + 0.1 - from);
    if (high > from && high < foot + 0.1) inside = Math.max(inside, 0.024 - Math.abs(v - at));
    for (let k = 0; k < SPIKELETS; k++) {
      const up = k / (SPIKELETS - 1);
      // Left, right and middle by turns; the clump narrows to its top, where they stand upright.
      const out = [-1, 1, 0.1][k % 3] ?? 0;
      const off = out * broad * (1 - 0.7 * up) * (0.7 + 0.3 * chance(cell, k, 7));
      const turn = 0.62 * out * (1 - 0.6 * up);
      const [dx, dy] = [dmath.cos(turn), dmath.sin(turn)];
      const [x, y] = [high - foot - up * (long - 0.26), v - side - 0.6 * off];
      const t = (x * dx + y * dy) / (0.27 + 0.07 * chance(cell, k, 8));
      const half = 0.052 * dmath.pow(dmath.sin(Math.PI * dmath.pow(clamp(t), 0.7)), 1.1) - 0.004;
      // Where two overlap the later one is in front; in the gaps the nearest edge counts.
      const own = (t < 0 || t > 1 ? -0.02 : half) - Math.abs(y * dx - x * dy);
      if (own <= 0 && own <= inside) continue;
      inside = own;
      const look = blade(0.5, 0.5, n, BLADE_CELLS - 1).color;
      col = scale(look, 0.55 + 0.45 * chance(cell, k, 9) + 0.25 * smooth(0, 0.03, own));
      relief = clamp(0.3 + own * 12);
    }
  }
  return { color: col, inside, relief, rough: 0.6 };
};

export const spray: CellPaint = (a, v, n, cell) => {
  if (cell === PANICLE_CELL) return panicle(a, v, n, cell);
  const own = SPRAYS[cell];
  if (!own) return blade(a, v, n, 1);
  const pitch = 1 / own.blades;
  let best = { inside: -1, t: 0, y: 0, k: 0 };
  for (let k = 0; k < own.blades; k++) {
    const t = a / reach(cell, k, own.blades);
    // From its place at the foot to a place of its own at the top, in a bow: blades cross.
    const [from, to] = [(k + 0.5) * pitch, (k + 0.5 + 1.1 * (chance(cell, k, 3) - 0.5)) * pitch];
    const bow = 0.5 * (chance(cell, k, 5) - 0.5) * pitch * dmath.sin(Math.PI * clamp(t));
    const half =
      pitch *
      (0.56 - 0.2 * smooth(0.05, 0.4, t)) *
      dmath.pow(clamp(1 - t), own.blades === FAR ? 0.42 : 0.6);
    const middle = Math.min(1 - half, Math.max(half, from + (to - from) * t + bow));
    const inside = t > 1 ? -1 : half - Math.abs(v - middle);
    if (inside > best.inside) best = { inside, t, y: (v - middle) / Math.max(0.02, 2 * half), k };
  }
  const look = blade(clamp(best.t), clamp(best.y + 0.5), n, own.straw ? BLADE_CELLS - 1 : best.k);
  // Neighbours differ, and each is darker at its edge: one blade from the next where they touch.
  const tone = 0.86 + 0.22 * (((best.k * 3 + cell) % own.blades) / (own.blades - 1));
  const edge = 0.8 + 0.2 * smooth(0, 0.25, best.inside / pitch);
  return { ...look, color: scale(look.color, tone * edge), inside: best.inside };
};

export const SPRAY: CustomStripId = defineMaterial({
  id: 'gc_grass_spray',
  row: 11,
  kind: 'flat',
  scaleMetres: 0.06,
  spanMetres: 4,
  roughness: 0.55,
  paint: cellPainter(SPRAY_CELLS, spray),
  description: 'Sprays of four and five grass blades, a panicle and a stem, along U, alpha cut.',
  sources: ['https://static1.kew.org/data/grasses-db/www/imp02702.htm'],
});
