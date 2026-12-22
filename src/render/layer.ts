// The depth picture of the contact sheet's rasterisers, and who wins a pixel. The nearer surface
// does, but for a sheet built with two sides: two triangles in one place, one turned. An engine
// culls the turned one, so of such a pair the front wins, whichever came first and however their
// depths were rounded. That they lie in one plane is part of the test: along the outline of a solid
// a front and a back meet at one depth too, and there the nearer is right.

import { ONE_PLACE } from './facing.ts';

export interface Layer {
  readonly depth: Float32Array;
  /** Per pixel the triangle it shows, as its number in `planes` from 1; 0: none known. */
  readonly face: Int32Array;
  /** Three numbers a triangle: how its depth grows along x and along y, a pixel; 1 for a back. */
  readonly planes: number[];
}

/** A layer over `depth`, which may hold something already. */
export const layerOf = (depth: Float32Array): Layer => ({
  depth,
  face: new Int32Array(depth.length),
  planes: [],
});

/**
 * Depths of a mesh closer than this are one: they carry the rounding of its `positions` and their
 * own. (Depths are measured from the middle of the picture, so those of a board seen head on may
 * all be 0, and no share of them tells one place from two.)
 */
export function tieOf(Z: ArrayLike<number>, positions: ArrayLike<number>): number {
  let far = 0;
  for (const all of [Z, positions])
    for (let v = 0; v < all.length; v++) far = Math.max(far, Math.abs(all[v] ?? 0));
  return far * ONE_PLACE;
}

/** Does a triangle at depth `z` over pixel `k`, sloping by (`gx`, `gy`) a pixel, take the pixel? */
export function takes(
  l: Layer,
  k: number,
  z: number,
  gx: number,
  gy: number,
  back: boolean,
  tie: number,
): boolean {
  const gap = z - (l.depth[k] ?? Infinity);
  // Asked for every pixel of every triangle: the rare tie stands apart, so that this stays short.
  if (gap >= tie) return false;
  return gap <= -tie || (otherSide(l, k, gx, gy, back, tie) ? !back : gap < 0);
}

/** Pixel `k` shows the other side of the same sheet. */
function otherSide(
  l: Layer,
  k: number,
  gx: number,
  gy: number,
  back: boolean,
  tie: number,
): boolean {
  const o = ((l.face[k] ?? 0) - 1) * 3;
  return (
    o >= 0 &&
    (l.planes[o + 2] === 1) !== back &&
    Math.abs((l.planes[o] ?? 0) - gx) <= tie &&
    Math.abs((l.planes[o + 1] ?? 0) - gy) <= tie
  );
}
