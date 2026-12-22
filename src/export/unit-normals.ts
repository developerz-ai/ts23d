// Unit normals for the GLB: glTF requires them, the validator calls anything else an error, and a
// zero normal shades black in every engine. A length lost to blending or interpolation is restored;
// a vertex with no direction at all takes the area-weighted direction of its own triangles.

import { dmath, type Mesh } from '../core/index.ts';

/** Normals this near length 1 are left as they are: engines renormalise per pixel anyway. */
const UNIT = 1e-3;

export function unitNormals(m: Mesh): Mesh {
  const length = (n: Float32Array, i: number): number =>
    dmath.hypot(n[i] ?? 0, n[i + 1] ?? 0, n[i + 2] ?? 0);
  let normals: Float32Array | undefined;
  let faces: Float32Array | undefined;
  for (let i = 0; i < m.normals.length; i += 3) {
    let l = length(m.normals, i);
    if (Math.abs(l - 1) <= UNIT) continue;
    normals ??= Float32Array.from(m.normals);
    let from = m.normals;
    if (l < 1e-3) {
      from = faces ??= faceNormals(m);
      l = length(from, i);
    }
    // An unused vertex, or one whose triangles cancel out: straight up is as good as any.
    const up = l < 1e-20;
    for (let k = 0; k < 3; k++) normals[i + k] = up ? (k === 2 ? 1 : 0) : (from[i + k] ?? 0) / l;
  }
  return normals ? { ...m, normals } : m;
}

/** Per vertex, the summed cross products of its triangles (length = twice their area). */
function faceNormals(m: Mesh): Float32Array {
  const out = new Float32Array(m.normals.length);
  const p = (v: number, k: number): number => m.positions[v * 3 + k] ?? 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const [ux, uy, uz] = [p(b, 0) - p(a, 0), p(b, 1) - p(a, 1), p(b, 2) - p(a, 2)];
    const [vx, vy, vz] = [p(c, 0) - p(a, 0), p(c, 1) - p(a, 1), p(c, 2) - p(a, 2)];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c])
      for (let k = 0; k < 3; k++) out[v * 3 + k] = (out[v * 3 + k] ?? 0) + (n[k] ?? 0);
  }
  return out;
}
