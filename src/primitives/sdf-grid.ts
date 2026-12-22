// Samples a signed-distance field on a cubic grid for the meshers, asking it only near the surface
// (sdf-sparse.ts). The field is clipped to the bounds box (max with the box's own distance), and
// the grid has a one-cell positive border, so every surface comes out closed.
// `detail` boxes add finer grids inside (sdf-detail.ts), meshed by surface-nets-detail.ts.

import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { invalid } from './check.ts';
import { type DetailGrid, type DetailRegion, sampleDetail, snapDetail } from './sdf-detail.ts';
import type { Field } from './sdf-ops.ts';
import { sampleSparse } from './sdf-sparse.ts';

export interface Grid {
  /** Points per axis. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Position of point (0, 0, 0) and the cell edge, metres. */
  readonly origin: Vec3;
  readonly h: number;
  readonly values: Float32Array;
  /** The clipped field the grid sampled (normals take its gradient). */
  readonly field: Field;
  /** Finer grids over the detail boxes (empty without `detail`). */
  readonly detail: readonly DetailGrid[];
}

/** Grid points above this are refused (≈ 80 MB of samples). */
export const MAX_POINTS = 1 << 24;

export function sampleGrid(
  raw: Field,
  bounds: readonly [Vec3, Vec3],
  h: number,
  lipschitz: number,
  symmetricY = false,
  detail: readonly DetailRegion[] = [],
): Grid {
  const [lo0, hi0] = bounds;
  if (!Number.isFinite(h) || h <= 0)
    invalid(
      `sdf resolution is ${h}`,
      'pass the cell edge in metres, e.g. ctx.pick([0.004, 0.012, 0.03])',
    );
  if (
    ![0, 1, 2].every((k) => Number.isFinite(lo0[k] ?? Number.NaN) && (hi0[k] ?? 0) > (lo0[k] ?? 0))
  )
    invalid(
      `sdf bounds [${lo0.join(', ')}] → [${hi0.join(', ')}] are empty or inverted`,
      'give bounds as [min, max] corners with max > min on every axis, in metres',
    );
  // Mirror-symmetric shapes: bounds ±m cells in y, so y = 0 is a grid plane and every sample
  // has its mirror twin at exactly (j − m − 1) · h — the mesh comes out symmetric.
  const m = Math.ceil(Math.max(Math.abs(lo0[1]), Math.abs(hi0[1])) / h);
  const lo: Vec3 = symmetricY ? [lo0[0], -m * h, lo0[2]] : lo0;
  const hi: Vec3 = symmetricY ? [hi0[0], m * h, hi0[2]] : hi0;
  const size = (k: number): number => Math.ceil(((hi[k] ?? 0) - (lo[k] ?? 0)) / h) + 3;
  const [nx, ny, nz] = [size(0), symmetricY ? 2 * m + 3 : size(1), size(2)];
  const yAt = (j: number): number => (symmetricY ? (j - m - 1) * h : lo[1] - h + j * h);
  if (nx * ny * nz > MAX_POINTS) {
    const vol = [0, 1, 2].reduce((v, k) => v * ((hi[k] ?? 0) - (lo[k] ?? 0)), 1);
    invalid(
      `sdf grid ${nx}×${ny}×${nz} exceeds ${MAX_POINTS} points at ${h} m cells`,
      `use cells ≥ ${dmath.cbrt(vol / MAX_POINTS).toPrecision(2)} m, or tighten the bounds`,
    );
  }
  const cx = (lo[0] + hi[0]) / 2;
  const cy = (lo[1] + hi[1]) / 2;
  const cz = (lo[2] + hi[2]) / 2;
  const [bx, by, bz] = [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2];
  const field: Field = (p) => {
    const qx = Math.abs(p[0] - cx) - bx;
    const qy = Math.abs(p[1] - cy) - by;
    const qz = Math.abs(p[2] - cz) - bz;
    // sqrt, not Math.hypot: this runs per field evaluation (hypot is ~8× slower).
    const mx = Math.max(qx, 0);
    const my = Math.max(qy, 0);
    const mz = Math.max(qz, 0);
    const box = Math.sqrt(mx * mx + my * my + mz * mz) + Math.min(Math.max(qx, qy, qz), 0);
    const f = raw(p);
    if (Number.isNaN(f))
      invalid(
        `sdf field returned NaN at [${p.join(', ')}]`,
        'make the field return a finite distance everywhere in bounds',
      );
    return Math.max(f, box);
  };
  const origin: Vec3 = [lo[0] - h, symmetricY ? -(m + 1) * h : lo[1] - h, lo[2] - h];
  const values = new Float32Array(nx * ny * nz);
  const done = new Uint8Array(nx * ny * nz);
  // Inside a detail box the finer grid is meshed instead: the coarse points strictly inside it are
  // never read, so they are not sampled (the box's own faces are: both levels meet there).
  const boxes = snapDetail({ nx, ny, nz, origin, h }, detail);
  for (const { at, end } of boxes)
    for (let z = at[2] + 1; z < end[2]; z++)
      for (let y = at[1] + 1; y < end[1]; y++)
        done.fill(1, at[0] + 1 + nx * (y + ny * z), end[0] + nx * (y + ny * z));
  const p: [number, number, number] = [0, 0, 0];
  const at = (i: number, j: number, k: number): typeof p => {
    p[0] = origin[0] + i * h;
    p[1] = yAt(j);
    p[2] = origin[2] + k * h;
    return p;
  };
  sampleSparse({ nx, ny, nz, h, at, values, done, inner: false }, field, lipschitz);
  const coarse0 = { nx, ny, nz, origin, h, values, field };
  if (boxes.length === 0) return { ...coarse0, detail: [] };
  const yZero = symmetricY ? (f: number): number => f * (m + 1) : null;
  return { ...coarse0, detail: sampleDetail(coarse0, boxes, lipschitz, MAX_POINTS, yZero) };
}
