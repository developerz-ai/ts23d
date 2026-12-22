// Axis-aligned orthographic depth views for QA: a z-buffer per side of the asset (±X, ±Y, ±Z) that
// also records WHICH part owns each pixel. The `gaps` gate reads slits off these maps; the overlay
// draws them. Pure CPU, deterministic (fixed triangle order, strict depth test).

import type { Bounds, Mesh, Vec3 } from '../core/index.ts';
import type { Rect } from './slit-regions.ts';

/** One side of the asset: looking along −sign·axis (sign +1 = the viewer sits on the + side). */
export interface DepthView {
  readonly axis: 0 | 1 | 2;
  readonly sign: 1 | -1;
  /** Image axes: column = world[u], row = world[v] (row 0 = smallest v). */
  readonly u: 0 | 1 | 2;
  readonly v: 0 | 1 | 2;
  readonly width: number;
  readonly height: number;
  /** Metres per pixel. */
  readonly px: number;
  readonly min: Vec3;
  readonly max: Vec3;
  /** Distance from the viewer's bounding plane; Infinity where nothing was drawn. */
  readonly depth: Float32Array;
  /** Index into the part list passed in; −1 where nothing was drawn. */
  readonly part: Int32Array;
}

const OTHER = [
  [1, 2],
  [0, 2],
  [0, 1],
] as const;

export const VIEW_NAMES = ['-X', '+X', '-Y', '+Y', '-Z', '+Z'] as const;
export const viewName = (v: Pick<DepthView, 'axis' | 'sign'>): string =>
  `${v.sign > 0 ? '+' : '-'}${'XYZ'[v.axis]}`;

/** World point of pixel (col, row) at `depth` in view `v`. */
export function pixelToWorld(v: DepthView, col: number, row: number, depth: number): Vec3 {
  const p: [number, number, number] = [0, 0, 0];
  p[v.u] = v.min[v.u] + (col + 0.5) * v.px;
  p[v.v] = v.min[v.v] + (row + 0.5) * v.px;
  p[v.axis] = v.sign > 0 ? v.max[v.axis] - depth : v.min[v.axis] + depth;
  return p;
}

/** A weight this far under 0 is still inside: two triangles sharing an edge leave no crack at
 *  their seam. */
const EDGE = -1e-7;
/** Rows wider than this are first cut to the pixels the triangle can cover. */
const WIDE = 8;
/** Steps before a weight that starts at `w` and grows by `slope` can be inside, one to spare. A
 *  slope under `flat` bounds nothing: rounding could outgrow the spare step. */
const firstInside = (w: number, slope: number, flat: number): number =>
  slope > flat ? Math.max(0, Math.floor((EDGE - w) / slope) - 1) : 0;
/** Steps after which a weight that starts at `w` and shrinks by `slope` is outside for good. */
const lastInside = (w: number, slope: number, flat: number): number =>
  slope < -flat ? Math.ceil((EDGE - w) / slope) + 1 : Infinity;

/** A view without its pixels. */
function frame(bounds: Bounds, axis: 0 | 1 | 2, sign: 1 | -1, px: number): DepthView {
  const [u, v] = OTHER[axis];
  const width = Math.max(1, Math.ceil((bounds.max[u] - bounds.min[u]) / px));
  const height = Math.max(1, Math.ceil((bounds.max[v] - bounds.min[v]) / px));
  const [depth, part] = [new Float32Array(0), new Int32Array(0)];
  return { axis, sign, u, v, width, height, px, min: bounds.min, max: bounds.max, depth, part };
}

/** The view with its pixels, nothing drawn yet. */
const blank = (view: DepthView): DepthView => ({
  ...view,
  depth: new Float32Array(view.width * view.height).fill(Infinity),
  part: new Int32Array(view.width * view.height).fill(-1),
});

/** Draws mesh number `pi` into `view` and, in the same pass, into `other`: the view from the
 *  opposite side, which sees the same pixels of every triangle. Only the pixels of `clip`, and
 *  those to the last bit as the whole view has them. */
function draw(
  m: Mesh,
  pi: number,
  view: DepthView,
  other: DepthView | undefined,
  clip: Rect,
): void {
  const { axis, u, v, width, px, min, max } = view;
  const { x0: left, x1: right, y0: top, y1: bottom } = clip;
  const P = m.positions;
  const I = m.indices;
  const n = P.length / 3;
  // Pixel-space coordinates (centres at +0.5) of each vertex, and its depth from either side.
  const X = new Float64Array(n);
  const Y = new Float64Array(n);
  const D = new Float64Array(n);
  const E = new Float64Array(n);
  const from = (side: DepthView, i: number): number =>
    side.sign * ((side.sign > 0 ? max[axis] : min[axis]) - (P[i * 3 + axis] ?? 0));
  for (let i = 0; i < n; i++) {
    X[i] = ((P[i * 3 + u] ?? 0) - min[u]) / px;
    Y[i] = ((P[i * 3 + v] ?? 0) - min[v]) / px;
    D[i] = from(view, i);
    if (other) E[i] = from(other, i);
  }
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] ?? 0;
    const b = I[t + 1] ?? 0;
    const c = I[t + 2] ?? 0;
    const ax = X[a] ?? 0;
    const ay = Y[a] ?? 0;
    const bx = X[b] ?? 0;
    const by = Y[b] ?? 0;
    const cx = X[c] ?? 0;
    const cy = Y[c] ?? 0;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue; // edge-on: covers no pixel centre
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(top, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(bottom, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x1 < left || x0 > right) continue;
    // Edge functions are affine in (x, y): step them per pixel instead of re-deriving.
    const inv = 1 / area;
    const a0 = -(cy - by) * inv;
    const a1 = -(ay - cy) * inv;
    const a2 = -a0 - a1;
    for (let y = y0; y <= y1; y++) {
      const sx = x0 + 0.5;
      const sy = y + 0.5;
      let w0 = ((bx - sx) * (cy - sy) - (by - sy) * (cx - sx)) * inv;
      let w1 = ((cx - sx) * (ay - sy) - (cy - sy) * (ax - sx)) * inv;
      let x = x0;
      let end = x1;
      if (x1 - x0 > WIDE) {
        const w2 = 1 - w0 - w1;
        // Twice what rounding can add up to over the row: a sliver's weights run to millions.
        const n = x1 - x0;
        const flat =
          1e-15 * n * (1 + Math.abs(w0) + Math.abs(w1) + n * (Math.abs(a0) + Math.abs(a1)));
        const skip = Math.max(
          firstInside(w0, a0, flat),
          firstInside(w1, a1, flat),
          firstInside(w2, a2, flat),
        );
        const last = Math.min(
          lastInside(w0, a0, flat),
          lastInside(w1, a1, flat),
          lastInside(w2, a2, flat),
        );
        end = Math.min(x1, x0 + last);
        if (x0 + skip > end) continue;
        // Stepped, not multiplied: a pixel's weights never depend on what the cut skipped.
        for (; x < x0 + skip; x++) {
          w0 += a0;
          w1 += a1;
        }
      }
      if (end > right) end = right;
      for (; x < left; x++) {
        w0 += a0;
        w1 += a1;
      }
      const row = y * width;
      for (; x <= end; x++, w0 += a0, w1 += a1) {
        const w2 = 1 - w0 - w1;
        if (w0 < EDGE || w1 < EDGE || w2 < EDGE) continue;
        const k = row + x;
        const d = w0 * (D[a] ?? 0) + w1 * (D[b] ?? 0) + w2 * (D[c] ?? 0);
        if (d < (view.depth[k] ?? Infinity)) {
          view.depth[k] = d;
          view.part[k] = pi;
        }
        if (!other) continue;
        const e = w0 * (E[a] ?? 0) + w1 * (E[b] ?? 0) + w2 * (E[c] ?? 0);
        if (e < (other.depth[k] ?? Infinity)) {
          other.depth[k] = e;
          other.part[k] = pi;
        }
      }
    }
  }
}

export function depthView(
  meshes: readonly Mesh[],
  bounds: Bounds,
  axis: 0 | 1 | 2,
  sign: 1 | -1,
  px: number,
): DepthView {
  const view = blank(frame(bounds, axis, sign, px));
  meshes.forEach((m, pi) => {
    draw(m, pi, view, undefined, whole(view));
  });
  return view;
}

const whole = ({ width, height }: DepthView): Rect => ({
  x0: 0,
  y0: 0,
  x1: width - 1,
  y1: height - 1,
});

/** The sides named (default all six), in VIEW_NAMES order; with `regions`, only what it says of each
 *  axis is drawn; a view it wants nothing of has no pixels. */
export const depthViews = (
  meshes: readonly Mesh[],
  bounds: Bounds,
  px: number,
  sides: readonly string[] = VIEW_NAMES,
  regions: (view: DepthView) => readonly Rect[] = (view) => [whole(view)],
): DepthView[] =>
  ([0, 1, 2] as const).flatMap((axis) => {
    const pair = ([-1, 1] as const)
      .filter((sign) => sides.includes(viewName({ axis, sign })))
      .map((sign) => frame(bounds, axis, sign, px));
    const near = pair[0] ? regions(pair[0]) : [];
    if (near.length === 0) return pair;
    const drawn = pair.map(blank);
    const [view, other] = drawn;
    if (view)
      for (const clip of near)
        meshes.forEach((m, pi) => {
          draw(m, pi, view, other, clip);
        });
    return drawn;
  });
