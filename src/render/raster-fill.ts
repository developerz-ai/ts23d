// Scan conversion shared by the contact sheet's per-pixel rasterisers (opaque and see-through):
// project a part's vertices once, walk each triangle's covered pixel centres in a fixed order,
// z-test, and hand the visitor the pixel's barycentric weights. Every camera here is affine
// (orthographic, or the blueprint's oblique projection), so screen-space barycentrics ARE the
// perspective-correct attribute weights: no 1/w divide is needed.

import { narrow, type Span } from './coverage.ts';
import { type Layer, takes, tieOf } from './layer.ts';
import type { Camera } from './raster.ts';

/** Screen x, y and depth per vertex, as the camera projects them. */
export interface Projected {
  readonly X: Float64Array;
  readonly Y: Float64Array;
  readonly Z: Float64Array;
  /** Depths closer than this are one (layer.ts). */
  readonly tie: number;
}

export function projectAll(cam: Camera, positions: Float32Array): Projected {
  const n = positions.length / 3;
  const X = new Float64Array(n);
  const Y = new Float64Array(n);
  const Z = new Float64Array(n);
  for (let v = 0; v < n; v++) {
    const p = cam.project([
      positions[v * 3] ?? 0,
      positions[v * 3 + 1] ?? 0,
      positions[v * 3 + 2] ?? 0,
    ]);
    X[v] = p[0] ?? 0;
    Y[v] = p[1] ?? 0;
    Z[v] = p[2] ?? 0;
  }
  return { X, Y, Z, tie: tieOf(Z, positions) };
}

/**
 * Called per covered pixel `k` the triangle takes, with the weights of vertices a, b, c. Returns
 * true when it wrote the pixel; the fill then stores its depth and whose it is.
 */
export type Visit = (k: number, w0: number, w1: number, w2: number) => boolean;

const span: Span = { x1: 0, y0: 0, y1: 0 };

/** Rasterise triangle (a, b, c) of `p` into a `width` × `height` layer. */
export function fill(
  layer: Layer,
  width: number,
  height: number,
  p: Projected,
  a: number,
  b: number,
  c: number,
  visit: Visit,
): void {
  const ax = p.X[a] ?? 0;
  const ay = p.Y[a] ?? 0;
  const bx = p.X[b] ?? 0;
  const by = p.Y[b] ?? 0;
  const cx = p.X[c] ?? 0;
  const cy = p.Y[c] ?? 0;
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (Math.abs(area) < 1e-9) return;
  const lx = Math.min(ax, bx, cx);
  const hx = Math.max(ax, bx, cx);
  const ly = Math.min(ay, by, cy);
  const hy = Math.max(ay, by, cy);
  span.x1 = Math.min(width - 1, Math.ceil(hx));
  span.y0 = Math.max(0, Math.floor(ly));
  span.y1 = Math.min(height - 1, Math.ceil(hy));
  if (!narrow(span, lx, hx, ly, hy, area)) return;
  const { x1: maxX, y0: minY, y1: maxY } = span;
  const minX = Math.max(0, Math.floor(lx));
  const az = p.Z[a] ?? 0;
  const bz = p.Z[b] ?? 0;
  const cz = p.Z[c] ?? 0;
  /** The winding: a weight is negative when its numerator has the other sign (no divide needed). */
  const wind = area > 0 ? 1 : -1;
  // Every camera puts y down: a front (counter-clockwise to the eye) has negative area.
  const back = area > 0;
  const gx = ((by - cy) * az + (cy - ay) * bz + (ay - by) * cz) / area;
  const gy = ((cx - bx) * az + (ax - cx) * bz + (bx - ax) * cz) / area;
  const { depth, face, planes } = layer;
  /** The triangle's number in the layer, once it has a pixel. */
  let mine = 0;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const n0 = (bx - px) * (cy - py) - (by - py) * (cx - px);
      if (n0 * wind < 0) continue;
      const n1 = (cx - px) * (ay - py) - (cy - py) * (ax - px);
      if (n1 * wind < 0) continue;
      const w0 = n0 / area;
      const w1 = n1 / area;
      const w2 = 1 - w0 - w1;
      if (w2 < 0) continue;
      const z = w0 * az + w1 * bz + w2 * cz;
      const k = y * width + x;
      if (!takes(layer, k, z, gx, gy, back, p.tie) || !visit(k, w0, w1, w2)) continue;
      if (mine === 0) mine = planes.push(gx, gy, back ? 1 : 0) / 3;
      depth[k] = z;
      face[k] = mine;
    }
  }
}
