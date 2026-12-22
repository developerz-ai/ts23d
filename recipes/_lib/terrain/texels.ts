// How sharp a painted surface is up close: the texels of the exported sheet that a metre of it gets, in
// whichever direction it gets fewest. A strip enlarged past its scale and one drawn out down a slope
// both lose them, and both look blurred and waxy; a test asks here instead of an eye. How much finer the
// other direction is tells of a strip squeezed one way, which combs a surface with fine lines.

import { dmath, type Mesh } from '@developerz.ai/ts23d';

/** Edge of the exported sheet, texels. */
const SHEET = 2048;

interface Face {
  /** Texels per metre in the coarser and in the finer direction. */
  readonly low: number;
  readonly high: number;
  readonly area: number;
}

function densities(m: Mesh): Face[] {
  const faces: Face[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const edge = (from: number, to: number): readonly [number, number, number] => [
      (m.positions[to * 3] ?? 0) - (m.positions[from * 3] ?? 0),
      (m.positions[to * 3 + 1] ?? 0) - (m.positions[from * 3 + 1] ?? 0),
      (m.positions[to * 3 + 2] ?? 0) - (m.positions[from * 3 + 2] ?? 0),
    ];
    const run = (from: number, to: number, k: number): number =>
      SHEET * ((m.uvs[to * 2 + k] ?? 0) - (m.uvs[from * 2 + k] ?? 0));
    const [p, q] = [edge(a, b), edge(a, c)];
    // The face's own axes: x along its first edge.
    const x1 = dmath.hypot(...p);
    if (x1 < 1e-9) continue;
    const x2 = (p[0] * q[0] + p[1] * q[1] + p[2] * q[2]) / x1;
    const y2 = Math.sqrt(Math.max(0, q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - x2 * x2));
    if (y2 < 1e-9) continue;
    // Texels per metre along x and y, for U and V; then the smaller singular value of that map.
    const [ux, vx] = [run(a, b, 0) / x1, run(a, b, 1) / x1];
    const [uy, vy] = [(run(a, c, 0) - ux * x2) / y2, (run(a, c, 1) - vx * x2) / y2];
    const sum = ux * ux + uy * uy + vx * vx + vy * vy;
    const det = Math.abs(ux * vy - uy * vx);
    const root = Math.sqrt(Math.max(0, sum * sum - 4 * det * det));
    const [low, high] = [Math.sqrt(Math.max(0, (sum - root) / 2)), Math.sqrt((sum + root) / 2)];
    faces.push({ low, high, area: (x1 * y2) / 2 });
  }
  return faces;
}

/** The value of `of` that `share` of the faces' area stays under. */
function quantile(faces: readonly Face[], share: number, of: (f: Face) => number): number {
  const sorted = [...faces].sort((f, g) => of(f) - of(g));
  const part = share * sorted.reduce((s, f) => s + f.area, 0);
  let below = 0;
  for (const f of sorted) {
    below += f.area;
    if (below >= part) return of(f);
  }
  return 0;
}

/**
 * Texels per metre of `m` in its coarser direction: what `share` of its area stays under (the median
 * by default).
 */
export const texelsPerMetre = (m: Mesh, share = 0.5): number =>
  quantile(densities(m), share, (f) => f.low);

/** How many times finer the strip lies one way than the other: 1 where texels are square (median). */
export const squeeze = (m: Mesh): number =>
  quantile(densities(m), 0.5, (f) => f.high / Math.max(1e-9, f.low));
