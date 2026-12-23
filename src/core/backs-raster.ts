// The two depth pictures behind the back-face count (backs.ts): the nearest front and the nearest
// back at every pixel centre of an orthographic view. A back only counts where it is the nearest
// surface of all, so the fronts are drawn first and a back triangle that lies behind them all over
// its box is dropped before its pixels are walked: on a closed body that is nearly every one.
// This is the one place that says which surface a pixel belongs to: the nearest front, or a back
// that stands before it. Of several backs there it is the nearest of those that count, then of the
// excused ones: an engine draws neither, and the eye looks through both.

import type { Mesh } from './mesh.ts';

/** A mesh as the eye sees it: x right and y down in pixels, z metres away from the eye. */
export interface Seen {
  readonly X: Float64Array;
  readonly Y: Float64Array;
  readonly Z: Float64Array;
  readonly indices: Mesh['indices'];
}

export interface BackDepths {
  readonly width: number;
  readonly height: number;
  /** Depth of the nearest front; Infinity where none is. */
  readonly front: Float32Array;
  /** Depth of the pixel's back where one is nearer than every front by `tie`; else Infinity. */
  readonly back: Float32Array;
  /** Index of the mesh that back belongs to; read it only where `back` is finite. */
  readonly owner: Int32Array;
  /** Some back is the nearest surface somewhere. */
  any: boolean;
}

/** Rows wider than this are first cut to the pixels the triangle can cover. */
const WIDE = 8;

/** Edge of a tile of the coarse picture, as a shift: 8 pixels. */
const TILE = 3;

/** The farthest front of every tile: what lies behind that is seen nowhere in it. */
function farthest(front: Float32Array, width: number, height: number): Float32Array {
  const wide = (width >> TILE) + 1;
  const out = new Float32Array(wide * ((height >> TILE) + 1)).fill(-Infinity);
  for (let y = 0, k = 0; y < height; y++)
    for (let x = 0; x < width; x++, k++) {
      const t = (y >> TILE) * wide + (x >> TILE);
      const z = front[k] ?? 0;
      if (z > (out[t] ?? 0)) out[t] = z;
    }
  return out;
}

/** Draw the triangles of `m` that turn their front (`want` −1) or their back (1) to the eye. */
function draw(
  f: BackDepths,
  m: Seen,
  want: 1 | -1,
  hidden: Float32Array | undefined,
  tie: number,
  mesh: number,
  plain: number,
): void {
  const { X, Y, Z, indices: I } = m;
  const { width, height, front, back, owner } = f;
  const wide = (width >> TILE) + 1;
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
    // Rows run down, so a face wound counter-clockwise to the eye (a front) has negative area.
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!(area * want > 1e-9)) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (x0 > x1 || y0 > y1) continue;
    const az = Z[a] ?? 0;
    const bz = Z[b] ?? 0;
    const cz = Z[c] ?? 0;
    if (hidden) {
      const near = Math.min(az, bz, cz) + tie;
      let open = false;
      for (let ty = y0 >> TILE; ty <= y1 >> TILE && !open; ty++)
        for (let tx = x0 >> TILE; tx <= x1 >> TILE && !open; tx++)
          open = near < (hidden[ty * wide + tx] ?? 0);
      if (!open) continue;
    }
    const stepA = (by - cy) / area;
    const stepB = (cy - ay) / area;
    const stepZ = stepA * (az - cz) + stepB * (bz - cz);
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      const qx = x0 + 0.5;
      const rowA = ((bx - qx) * (cy - py) - (by - py) * (cx - qx)) / area;
      const rowB = ((cx - qx) * (ay - py) - (cy - py) * (ax - qx)) / area;
      const rowZ = rowA * az + rowB * bz + (1 - rowA - rowB) * cz;
      let from = 0;
      let to = x1 - x0;
      if (to > WIDE) {
        // Where each weight crosses zero, a pixel to spare: the test below decides.
        const stepC = -stepA - stepB;
        const rowC = 1 - rowA - rowB;
        const [a0, b0, c0] = [-rowA / stepA, -rowB / stepB, -rowC / stepC];
        if (stepA > 0) from = Math.max(from, Math.floor(a0) - 1);
        else if (stepA < 0) to = Math.min(to, Math.ceil(a0) + 1);
        if (stepB > 0) from = Math.max(from, Math.floor(b0) - 1);
        else if (stepB < 0) to = Math.min(to, Math.ceil(b0) + 1);
        if (stepC > 0) from = Math.max(from, Math.floor(c0) - 1);
        else if (stepC < 0) to = Math.min(to, Math.ceil(c0) + 1);
      }
      for (let i = from, k = y * width + x0 + from; i <= to; i++, k++) {
        const wa = rowA + i * stepA;
        const wb = rowB + i * stepB;
        if (wa < 0 || wb < 0 || wa + wb > 1) continue;
        // As the picture keeps it: of two in one place the first drawn stays.
        const z = Math.fround(rowZ + i * stepZ);
        if (hidden) {
          if (z >= (back[k] ?? 0) || z + tie >= (front[k] ?? 0)) continue;
          if (mesh >= plain && (back[k] ?? 0) < Infinity && (owner[k] ?? 0) < plain) continue;
          back[k] = z;
          owner[k] = mesh;
          f.any = true;
        } else if (z < (front[k] ?? 0)) front[k] = z;
      }
    }
  }
}

/** Fronts and backs of `meshes` over `width` × `height` pixels. The backs of the first `plain`
 *  meshes count, those of the others are excused. */
export function backDepths(
  meshes: readonly Seen[],
  width: number,
  height: number,
  tie: number,
  plain: number,
): BackDepths {
  const f: BackDepths = {
    width,
    height,
    front: new Float32Array(width * height).fill(Infinity),
    back: new Float32Array(width * height).fill(Infinity),
    owner: new Int32Array(width * height),
    any: false,
  };
  for (const m of meshes) draw(f, m, -1, undefined, tie, 0, plain);
  const hidden = farthest(f.front, width, height);
  meshes.forEach((m, i) => {
    draw(f, m, 1, hidden, tie, i, plain);
  });
  return f;
}
