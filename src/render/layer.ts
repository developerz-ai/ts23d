// The depth picture of the contact sheet's rasterisers, and who wins a pixel. The nearer surface
// does, but for a sheet built with two sides: two triangles in one place, one turned. An engine
// culls the turned one, so of such a pair the front wins, whichever came first and however their
// depths were rounded. That they lie in one plane is part of the test: along the outline of a solid
// a front and a back meet at one depth too, and there the nearer is right. How near is one place is
// one distance for the whole picture: were it each part's own, the last one drawn would decide.

import { ONE_PLACE } from './facing.ts';
import type { Camera } from './raster.ts';

export interface Layer {
  readonly depth: Float32Array;
  /** Depths closer than this are one (`tieOf`). */
  readonly tie: number;
  /** Per pixel the triangle it shows, as its number in `planes` from 1; 0: none known. */
  readonly face: Int32Array;
  /** Three numbers a triangle: how its depth grows along x and along y, a pixel; 1 for a back. */
  readonly planes: number[];
  /** The see-through surfaces of the picture, drawn before the opaque ones: the opaque reverse of a
   *  pane is left out, for the eye looks through the pane at what stands behind both. */
  readonly panes?: Layer;
}

/** A layer over `depth`, which may hold something already. */
export const layerOf = (depth: Float32Array, tie: number, panes?: Layer): Layer => ({
  depth,
  tie,
  face: new Int32Array(depth.length),
  planes: [],
  ...(panes ? { panes } : {}),
});

/**
 * Depths `cam` gives the `meshes` that are closer than this are one: they carry the rounding of the
 * positions and their own. (Depths are measured from the middle of the picture, so those of a board
 * seen head on may all be 0, and no share of them tells one place from two.) The camera is affine:
 * no vertex is farther than the corners of the box round them all.
 */
export function tieOf(
  cam: Camera,
  meshes: readonly { readonly positions: ArrayLike<number> }[],
): number {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of meshes)
    for (let i = 0; i < positions.length; i++) {
      const k = (i % 3) as 0 | 1 | 2;
      const v = positions[i] ?? 0;
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  if (!(lo[0] <= hi[0])) return 0;
  let far = 0;
  for (const x of [lo[0], hi[0]])
    for (const y of [lo[1], hi[1]])
      for (const z of [lo[2], hi[2]])
        for (const v of [x, y, z, cam.project([x, y, z])[2]]) far = Math.max(far, Math.abs(v));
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
): boolean {
  const { tie, panes } = l;
  const gap = z - (l.depth[k] ?? Infinity);
  // Asked for every pixel of every triangle: the rare tie stands apart, so that this stays short.
  if (gap >= tie) return false;
  if (panes && back && Math.abs(z - (panes.depth[k] ?? Infinity)) < tie)
    if (otherSide(panes, k, gx, gy, back)) return false;
  return gap <= -tie || (otherSide(l, k, gx, gy, back) ? !back : gap < 0);
}

/** Pixel `k` shows the other side of the same sheet. */
function otherSide(l: Layer, k: number, gx: number, gy: number, back: boolean): boolean {
  const o = ((l.face[k] ?? 0) - 1) * 3;
  return (
    o >= 0 &&
    (l.planes[o + 2] === 1) !== back &&
    Math.abs((l.planes[o] ?? 0) - gx) <= l.tie &&
    Math.abs((l.planes[o + 1] ?? 0) - gy) <= l.tie
  );
}
