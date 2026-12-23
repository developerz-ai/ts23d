// Where in a depth view a slit between two different parts can be, so that only there surface is
// drawn and lines are read. A slit pixel has a rim of either part on its row or its column, no
// farther off than the widest slit; so it lies in both parts' boxes grown by that much, and the
// two boxes come within a step of each other along the view. Outside such a region there is
// nothing to find, and inside it the picture is the whole view's, bit for bit.

import type { Bounds, Mesh } from '../core/index.ts';
import type { DepthView } from './depth-views.ts';
import { meshBounds } from './geometry-cache.ts';
import type { SlitOptions } from './slits.ts';

/** Pixels x0 … x1 by y0 … y1, both ends in. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** More regions than this are drawn as the one box round them all. */
const MOST = 12;

const meet = (a: Rect, b: Rect): boolean =>
  a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
const holds = (a: Rect, b: Rect): boolean =>
  a.x0 <= b.x0 && a.y0 <= b.y0 && a.x1 >= b.x1 && a.y1 >= b.y1;
const around = (a: Rect, b: Rect): Rect => ({
  x0: Math.min(a.x0, b.x0),
  y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1),
  y1: Math.max(a.y1, b.y1),
});

/** Adds `r`, joined with every region it meets: they stay apart, and a line read in one never
 *  runs through another. */
function add(regions: readonly Rect[], r: Rect): Rect[] {
  let grown = r;
  let rest = [...regions];
  for (;;) {
    const apart = rest.filter((o) => !meet(o, grown));
    if (apart.length === rest.length) break;
    grown = rest.filter((o) => meet(o, grown)).reduce(around, grown);
    rest = apart;
  }
  const out = [...rest, grown];
  return out.length > MOST ? [out.reduce(around)] : out;
}

/** Columns the picture is cut into to find boxes near each other. */
const COLUMNS = 256;
/** A box over more columns than this is asked with every other: a floor under a whole scene. */
const BROAD = 16;

/** For each box, the later ones that meet it, in order, without asking the thousands that stand in
 *  other columns of the picture. */
function laterMet(
  boxes: readonly (Rect | undefined)[],
  width: number,
): (i: number) => readonly number[] {
  const at = (x: number): number =>
    Math.min(COLUMNS - 1, Math.max(0, Math.floor((x * COLUMNS) / width)));
  const isBroad = (b: Rect): boolean => at(b.x1) - at(b.x0) >= BROAD;
  const columns = Array.from({ length: COLUMNS }, (): number[] => []);
  const broad: number[] = [];
  boxes.forEach((b, i) => {
    if (b && isBroad(b)) broad.push(i);
    else if (b) for (let c = at(b.x0); c <= at(b.x1); c++) columns[c]?.push(i);
  });
  const all = boxes.map((_, i) => i);
  return (i) => {
    const b = boxes[i];
    if (!b) return [];
    const met = new Set<number>();
    const ask = (list: readonly number[]): void => {
      for (const j of list) {
        const other = j > i ? boxes[j] : undefined;
        if (other && meet(b, other)) met.add(j);
      }
    };
    if (isBroad(b)) ask(all);
    else {
      ask(broad);
      for (let c = at(b.x0); c <= at(b.x1); c++) ask(columns[c] ?? []);
    }
    return [...met].sort((x, y) => x - y);
  };
}

/** The regions of `view` to draw and read for slits between parts i and j that are `wanted`. */
export function slitRegions(
  view: Pick<DepthView, 'axis' | 'u' | 'v' | 'width' | 'height' | 'px' | 'min'>,
  meshes: readonly Mesh[],
  o: SlitOptions,
  wanted: (i: number, j: number) => boolean,
): Rect[] {
  const { axis, u, v, width, height, px, min } = view;
  const span = Math.max(1, Math.round(o.rimSpan / px));
  // A slit needs a rim of `span` pixels on both sides of it, on one line of the picture.
  const least = 2 * span + Math.floor(o.minWidth / px);
  if (width < least && height < least) return [];
  // The widest slit in pixels, and what a line is read beyond it: the rims.
  const wide = Math.ceil(o.maxWidth / px) + 2;
  const more = wide + span + 2;
  const box = (b: Bounds): Rect => ({
    x0: Math.floor((b.min[u] - min[u]) / px) - wide,
    x1: Math.ceil((b.max[u] - min[u]) / px) + wide,
    y0: Math.floor((b.min[v] - min[v]) / px) - wide,
    y1: Math.ceil((b.max[v] - min[v]) / px) + wide,
  });
  const bounds = meshes.map((m) => (m.indices.length > 0 ? meshBounds(m) : undefined));
  const boxes = bounds.map((b) => b && box(b));
  const later = laterMet(boxes, width);
  let out: Rect[] = [];
  for (let i = 0; i < boxes.length; i++)
    for (const j of later(i)) {
      const [a, b, ra, rb] = [bounds[i], bounds[j], boxes[i], boxes[j]];
      if (!a || !b || !ra || !rb) continue;
      const step = Math.max(a.min[axis] - b.max[axis], b.min[axis] - a.max[axis]);
      if (step > o.maxStep + 1e-6) continue;
      const region: Rect = {
        x0: Math.max(0, Math.max(ra.x0, rb.x0) - more),
        y0: Math.max(0, Math.max(ra.y0, rb.y0) - more),
        x1: Math.min(width - 1, Math.min(ra.x1, rb.x1) + more),
        y1: Math.min(height - 1, Math.min(ra.y1, rb.y1) + more),
      };
      // Asked last, and only where it matters: it reads the asset's declarations.
      if (out.some((r) => holds(r, region)) || !wanted(i, j)) continue;
      out = add(out, region);
      const [all] = out;
      // All of the view already: no pair can add to it.
      if (all && all.x0 === 0 && all.y0 === 0 && all.x1 === width - 1 && all.y1 === height - 1)
        return out;
    }
  return out;
}
