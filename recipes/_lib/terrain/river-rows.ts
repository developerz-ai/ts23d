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

/** A point of the course and the distance run to it. */
interface Stop {
  readonly at: Point;
  readonly run: number;
}

/** Stops every `step` m along the course and at its last point, and at the bends between two of them that
 * the straight way from one to the next would leave out of the water: a river that turns away over the
 * tile's edge and comes back was drawn as a bridge across the tile. */
function resample({ path, width }: River, step: number): Stop[] {
  const out: Stop[] = [];
  const bends: Stop[] = [];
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
    bends.push({ at: [b[0], b[1]], run });
  }
  // A course may end between two steps, on the tile's very edge.
  const end = path[path.length - 1];
  if (end && run - (out[out.length - 1]?.run ?? 0) > 1e-6) out.push({ at: end, run });
  /** The bends to keep between two stops: the one furthest off the straight way, and so on either side. Of
   * those numbered `from` up to `to`: they lie in the order of the course, and so do the stops. */
  const kept = (first: Stop, last: Stop, start: number, end: number): Stop[] => {
    const found: Stop[] = [];
    // (Work still to do, the next on top: calling itself, it ran out of stack on a course of tight turns.)
    const open = [{ p: first, q: last, from: start, to: end }];
    for (let job = open.pop(); job; job = open.pop()) {
      const { p, q, from, to } = job;
      let [far, most, n] = [undefined as Stop | undefined, 0, 0];
      for (let k = from; k < to; k++) {
        const b = bends[k];
        if (!b || b.run <= p.run + 1e-6 || b.run >= q.run - 1e-6) continue;
        // Off the water that the straight way from p to q would show, as wide as it is there.
        const { off: away, t } = offLine(b.at, p.at, q.at);
        const off = away - (width(...p.at) * (1 - t) + width(...q.at) * t) / 2;
        if (off > most) [far, most, n] = [b, off, k];
      }
      // Nothing between p and q is off the way: q is next. (The last stop is the caller's.)
      if (!far) {
        if (q !== last) found.push(q);
        continue;
      }
      open.push({ p: far, q, from: n + 1, to }, { p, q: far, from, to: n });
    }
    return found;
  };
  let from = 0;
  return out.flatMap((p, i) => {
    const q = out[i + 1];
    if (!q) return [p];
    let to = from;
    while (to < bends.length && (bends[to]?.run ?? 0) < q.run) to++;
    const between = kept(p, q, from, to);
    from = to;
    return [p, ...between];
  });
}

/** Distance of a point from the stretch `a`–`b`, and how far along it (0..1) it is nearest. */
function offLine(p: Point, a: Point, b: Point): { readonly off: number; readonly t: number } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const long = dx * dx + dy * dy;
  const t = long === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long;
  const k = Math.min(1, Math.max(0, t));
  return { off: dmath.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k), t: k };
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

/** Whether there is any water between two rows. */
const wet = (p: Row, q: Row): boolean =>
  q.plan.some((b, c) => {
    // (Both triangles between them: at a source of no width the first has no area.)
    const [a, ...third] = [p.plan[c], p.plan[c + 1] ?? p.plan[c - 1], q.plan[c + 1]];
    return third.some(
      (d) => a !== undefined && d !== undefined && Math.abs(facing(a, b, d)) > 1e-6,
    );
  });

/** `q` with what lies behind `p` drawn up onto it: a river wider than its last reach is long turns about
 * its inner bank. */
function pinched(p: Row, q: Row): Row {
  const [right, left] = [p.plan[0], p.plan[p.plan.length - 1]];
  if (!right || !left) return q;
  return {
    ...q,
    plan: q.plan.map((at, c) => (facing(right, at, left) < 0 ? (p.plan[c] ?? at) : at)),
  };
}

/** A row at a sharp bend reaches at most this much further than half the width: a right angle's. */
const MITRE = Math.SQRT2;

/**
 * The river's rows, each on the mitre between the reach before it and the one after. Where two would
 * cross on the inside of a bend, the one where the course turns less gives way.
 */
export function riverRows(r: River, step: number): Row[] {
  const points = resample(r, step);
  const heading = (i: number): Point | undefined => {
    const [a, b] = [points[i]?.at, points[i + 1]?.at];
    if (!a || !b) return undefined;
    const l = dmath.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const across = ({ at, run }: Stop, dir: Point, wider: number, turn: number): Row => {
    const half = (r.width(at[0], at[1]) / 2) * wider;
    return {
      at,
      run,
      plan: ACROSS.map((t): Point => [at[0] - dir[1] * half * t, at[1] + dir[0] * half * t]),
      turn,
    };
  };
  const out: Row[] = [];
  points.forEach((stop, i) => {
    const [before, after] = [heading(i - 1), heading(i)];
    const u: Point = before ?? after ?? [1, 0];
    const v: Point = after ?? u;
    const both = dmath.hypot(u[0] + v[0], u[1] + v[1]);
    const dir: Point = both > 1e-6 ? [(u[0] + v[0]) / both, (u[1] + v[1]) / both] : u;
    const row = across(
      stop,
      dir,
      Math.min(MITRE, 2 / Math.max(both, 1e-6)),
      before && after ? 2 - both : Infinity,
    );
    let last = out[out.length - 1];
    const aside: Row[] = [];
    while (last && last.turn < row.turn && folds(last, row)) {
      aside.push(last);
      out.pop();
      last = out[out.length - 1];
    }
    // The river's end always stays, or a short one was no river at all.
    const end = last && !after && folds(last, row) ? pinched(last, row) : row;
    const placed = !last || (!folds(last, end) && wet(last, end));
    // A row that finds no place leaves those it pushed aside where they were.
    for (const back of placed ? [end] : aside.reverse()) out.push(back);
  });
  // A course that turns back on itself before it is clear of its first row is that first reach alone.
  const [first, bend, way] = [out[0], points[1], heading(0)];
  return out.length === 1 && first && bend && way ? [first, across(bend, way, 1, Infinity)] : out;
}
