// Which pixel centres a small triangle can cover, tighter than its bounding box rounded outward: on
// a dense mesh most triangles fall between the centres of a shadow or occlusion map, and a scan of
// the rounded-out box costs more than everything else about them.

/** Triangles wider or taller than this many pixels keep their rounded-out box. */
const SMALL = 8;
/** Twice the screen area under which edge functions are too imprecise to say a centre is outside. */
const THIN = 1e-4;
/** Far above the edge functions' rounding for a triangle neither SMALL nor THIN exclude. */
const MARGIN = 0.01;

/** Pixels x0…x1 × y0…y1 (ends included) that can pass; the box as given when unsure. */
export interface Span {
  x1: number;
  y0: number;
  y1: number;
}

/**
 * Narrow `s` (the rows and last column of the rounded-out box) to the centres inside the box
 * lx…hx × ly…hy; false when there is none. The first column stays the caller's: it steps its edge
 * functions from there, and another start would round differently.
 */
export function narrow(
  s: Span,
  lx: number,
  hx: number,
  ly: number,
  hy: number,
  area: number,
): boolean {
  if (hx - lx > SMALL || hy - ly > SMALL || Math.abs(area) < THIN) return true;
  const y0 = Math.ceil(ly - 0.5 - MARGIN);
  const y1 = Math.floor(hy - 0.5 + MARGIN);
  const x1 = Math.floor(hx - 0.5 + MARGIN);
  if (y0 > y1 || Math.ceil(lx - 0.5 - MARGIN) > x1) return false;
  if (y0 > s.y0) s.y0 = y0;
  if (y1 < s.y1) s.y1 = y1;
  if (x1 < s.x1) s.x1 = x1;
  return true;
}
