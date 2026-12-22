// Level lines for a form's chart (form.ts). Each column of the chart is cut into even steps of its
// own length, and columns differ: one crosses a collarbone, the next starts a finger higher on the
// neck. So a line of constant t kinks from column to column, and a neckline or a cord laid along it
// ripples. Here every row is relaxed by sliding its points up or down their own columns: the
// surface stays where it was, the lines on it run fair.

import { dmath } from '@developerz.ai/ts23d';
import { add, lerp, mul, sub, type V } from '../kit.ts';

/** One column: its points from the neck's root down, and the length from its top to each. */
export interface Column {
  readonly points: readonly V[];
  readonly run: readonly number[];
}

const PASSES = 100;

export function column(points: readonly V[]): Column {
  const run = [0];
  points.forEach((p, j) => {
    const before = points[j - 1];
    if (before) run.push((run[j - 1] ?? 0) + dmath.norm(sub(p, before)));
  });
  return { points, run };
}

/** The column's point `s` metres down it. */
function down(c: Column, s: number): V {
  const last = c.points.length - 1;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((c.run[mid] ?? 0) <= s) lo = mid;
    else hi = mid;
  }
  const [a, b] = [c.run[lo] ?? 0, c.run[hi] ?? 0];
  const f = Math.min(1, Math.max(0, (s - a) / Math.max(1e-9, b - a)));
  return lerp(c.points[lo] ?? [0, 0, 0], c.points[hi] ?? [0, 0, 0], f);
}

/** `rows` points down each column of a closed ring of columns, the rows running fair round it. */
export function level(ring: readonly Column[], rows: number): V[][] {
  const total = ring.map((c) => c.run[c.run.length - 1] ?? 0);
  let runs = total.map((l) => Array.from({ length: rows }, (_, k) => (l * k) / (rows - 1)));
  const n = ring.length;
  const placed = (): V[][] => ring.map((c, i) => (runs[i] ?? []).map((s) => down(c, s)));
  let at = placed();
  for (let pass = 0; pass < PASSES; pass++) {
    runs = runs.map((col, i) => {
      const here = at[i] ?? [];
      const [left, right] = [at[(i + n - 1) % n] ?? [], at[(i + 1) % n] ?? []];
      const out = col.map((s, k) => {
        // (The last row is the socle's rim: level already.)
        if (k === rows - 1) return s;
        const [p, a, b] = [here[k], left[k], right[k]];
        const [up, low] = [here[Math.max(0, k - 1)], here[k + 1]];
        if (!p || !a || !b || !up || !low) return s;
        const along = sub(low, up);
        const len = dmath.norm(along);
        if (len < 1e-9) return s;
        const pull = sub(mul(add(a, b), 0.5), p);
        const slide = (pull[0] * along[0] + pull[1] * along[1] + pull[2] * along[2]) / len;
        return Math.max(0, s + 0.5 * slide);
      });
      // Rows never cross.
      const least = (0.2 * (total[i] ?? 0)) / rows;
      for (let k = rows - 2; k >= 0; k--) out[k] = Math.min(out[k] ?? 0, (out[k + 1] ?? 0) - least);
      return out.map((s) => Math.max(0, s));
    });
    at = placed();
  }
  return at;
}
