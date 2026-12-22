// The rows a river's surface is drawn on, one every so many metres down its course, each on the mitre
// between the reach before it and the one after. On the inside of a sharp bend rows square to the
// course cross each other, and the water between two that cross is folded over.

import { dmath } from '@developerz.ai/ts23d';

export interface River {
  /** Plan points of the centre line, downstream last; it may run past the tile's edge. */
  readonly path: readonly (readonly [number, number])[];
  /** Width at (x, y), m. */
  readonly width: (x: number, y: number) => number;
  /** Water level at (x, y), m. */
  readonly level: (x: number, y: number) => number;
}

export type Point = readonly [number, number];

/** Points every `step` m along a polyline and its last point, with the distance run to each. */
function resample(
  path: River['path'],
  step: number,
): { readonly at: Point; readonly run: number }[] {
  const out: { at: Point; run: number }[] = [];
  let run = 0;
  let next = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i] ?? [0, 0], path[i + 1] ?? [0, 0]];
    const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    for (; next <= run + len; next += step) {
      const t = (next - run) / len;
      out.push({ at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], run: next });
    }
    run += len;
  }
  // A course may end between two steps, on the tile's very edge.
  const end = path[path.length - 1];
  if (end && run - (out[out.length - 1]?.run ?? 0) > 1e-6) out.push({ at: end, run });
  return out;
}

/** The open water's half-width as a share of the whole; what lies further out is tucked. */
export const OPEN_WATER = 0.86;
/** Where each vertex of a row sits across the river (−1..1); the outer two go under the banks. */
export const ACROSS = [-1, -OPEN_WATER, 0, OPEN_WATER, 1] as const;

/** A row across the river: its points from the right bank to the left, and how sharply the course
 * turns there (0 straight on; its two ends count as the sharpest, they always stay). */
export interface Row {
  readonly at: Point;
  readonly run: number;
  readonly plan: readonly Point[];
  readonly turn: number;
}

/** Twice the signed plan area of a triangle: positive when it faces up. */
const facing = (a: Point, b: Point, c: Point): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Whether the water between two rows would be folded: they cross on the inside of a bend. */
const folds = (p: Row, q: Row): boolean =>
  ACROSS.slice(1).some((_, c) => {
    const [a, b, d, e] = [p.plan[c], q.plan[c], q.plan[c + 1], p.plan[c + 1]];
    return !a || !b || !d || !e || facing(a, b, d) < -1e-6 || facing(a, d, e) < -1e-6;
  });

/** A row at a sharp bend reaches at most this much further than half the width: a right angle's. */
const MITRE = Math.SQRT2;

/**
 * The river's rows, each on the mitre between the reach before it and the one after. Where two would
 * cross on the inside of a bend, the one where the course turns less gives way.
 */
export function riverRows(r: River, step: number): Row[] {
  const points = resample(r.path, step);
  const heading = (i: number): Point | undefined => {
    const [a, b] = [points[i]?.at, points[i + 1]?.at];
    if (!a || !b) return undefined;
    const l = dmath.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const out: Row[] = [];
  points.forEach(({ at, run }, i) => {
    const [before, after] = [heading(i - 1), heading(i)];
    const u: Point = before ?? after ?? [1, 0];
    const v: Point = after ?? u;
    const both = dmath.hypot(u[0] + v[0], u[1] + v[1]);
    const dir: Point = both > 1e-6 ? [(u[0] + v[0]) / both, (u[1] + v[1]) / both] : u;
    const half = (r.width(at[0], at[1]) / 2) * Math.min(MITRE, 2 / Math.max(both, 1e-6));
    const row: Row = {
      at,
      run,
      plan: ACROSS.map((t): Point => [at[0] - dir[1] * half * t, at[1] + dir[0] * half * t]),
      turn: before && after ? 2 - both : Infinity,
    };
    let last = out[out.length - 1];
    while (last && last.turn < row.turn && folds(last, row)) {
      out.pop();
      last = out[out.length - 1];
    }
    if (!last || !folds(last, row)) out.push(row);
  });
  return out;
}
