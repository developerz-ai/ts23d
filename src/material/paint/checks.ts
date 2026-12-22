// Drying checks: the hairline splits of weathered timber. Each runs along the grain inside one
// board, one to eight decimetres long, 2 to 9 mm open in its middle and closing to nothing at both
// ends. Rows of a strip are 9 to 19 mm tall, so a check is never drawn as a texel of its own: it
// darkens the one row it runs in by the share of the texel it fills. That is a fine line close up,
// next to nothing a mip or two further off, and the same darkness at every sheet size.

import type { Canvas } from './canvas.ts';
import type { Courses } from './courses.ts';
import { hash2 } from './noise.ts';

/** One place for a check per this many metres across the grain and along it. */
const LANE = 0.04;
const REACH = 0.9;
/** How many of those places hold one. */
const SHARE = 0.35;

/**
 * How much of each texel of row `y` checks fill, 0..1, into `out` (one value per column). `boards`
 * points at the course the row lies in: a check ends at its board's butt joint, as an end split.
 */
export function checksIn(
  c: Canvas,
  y: number,
  boards: Courses,
  seed: number,
  out: Float32Array,
): void {
  out.fill(0);
  const pu = c.metresU / c.w;
  const pv = c.metresV / c.h;
  const cells = Math.max(1, Math.round(c.metresU / REACH));
  const cell = c.metresU / cells;
  const last = Math.floor(((y + 1) * pv) / LANE);
  for (let lane = Math.floor((y * pv) / LANE); lane <= last; lane++)
    for (let i = 0; i < cells; i++) {
      if (hash2(i, lane, seed) >= SHARE) continue;
      const v = (lane + hash2(i, lane, seed + 1)) * LANE;
      if (Math.floor(v / pv) !== y) continue;
      // Mostly short hairlines, now and then a long one that gapes.
      const size = hash2(i, lane, seed + 2) * hash2(i, lane, seed + 4);
      const half = (0.08 + 0.36 * size) * cell;
      const mid = i * cell + half + (cell - 2 * half) * hash2(i, lane, seed + 3);
      const open = 0.002 + 0.007 * size;
      const board = boards.id[Math.min(c.w - 1, Math.floor(mid / pu))];
      const end = Math.min(c.w - 1, Math.floor((mid + half) / pu));
      for (let x = Math.max(0, Math.ceil((mid - half) / pu)); x <= end; x++) {
        if (boards.id[x] !== board) continue;
        const t = ((x + 0.5) * pu - mid) / half;
        out[x] = Math.min(1, (out[x] ?? 0) + (open * Math.max(0, 1 - t * t)) / pv);
      }
    }
}
