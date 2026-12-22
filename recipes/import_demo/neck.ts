// The scan's neck as measured on its mesh where it crosses the collar plane: what the collar is
// sized to, so it sits on the skin all round.

import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { SEAM_Z } from './scan-head.ts';

/** The scan's neck where it crosses the collar plane: centre and half-axes, from the mesh, and
 *  its outline as a radius per angle about the centre (the largest in each of 48 sectors, gaps
 *  filled from their neighbours, lightly smoothed). */
export function neckAtSeam(m: Mesh): {
  centre: Vec3;
  rx: number;
  ry: number;
  outline: (a: number) => number;
} {
  const pts: Vec3[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
    if (Math.abs(p[2] + 0.3 * p[0] - SEAM_Z) < 0.004) pts.push(p);
  }
  const lo = (k: 0 | 1): number => Math.min(...pts.map((p) => p[k]));
  const hi = (k: 0 | 1): number => Math.max(...pts.map((p) => p[k]));
  const cx = (lo(0) + hi(0)) / 2;
  const cy = (lo(1) + hi(1)) / 2;
  const N = 48;
  const r = new Float64Array(N);
  for (const p of pts) {
    const a = dmath.atan2(p[1] - cy, p[0] - cx);
    const k = ((Math.round((a / (Math.PI * 2)) * N) % N) + N) % N;
    r[k] = Math.max(r[k] ?? 0, dmath.hypot(p[0] - cx, p[1] - cy));
  }
  for (let pass = 0; pass < N; pass++)
    for (let k = 0; k < N; k++)
      if (!r[k]) r[k] = Math.max(r[(k + 1) % N] ?? 0, r[(k + N - 1) % N] ?? 0);
  for (let pass = 0; pass < 2; pass++) {
    const prev = Float64Array.from(r);
    for (let k = 0; k < N; k++)
      r[k] = ((prev[(k + N - 1) % N] ?? 0) + 2 * (prev[k] ?? 0) + (prev[(k + 1) % N] ?? 0)) / 4;
  }
  const outline = (a: number): number => {
    const f = (((a / (Math.PI * 2)) % 1) + 1) % 1;
    const k = Math.floor(f * N);
    const t = f * N - k;
    return (r[k % N] ?? 0) * (1 - t) + (r[(k + 1) % N] ?? 0) * t;
  };
  return {
    centre: [cx, cy, SEAM_Z - 0.3 * cx],
    rx: (hi(0) - lo(0)) / 2,
    ry: (hi(1) - lo(1)) / 2,
    outline,
  };
}
