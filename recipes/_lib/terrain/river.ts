// A river's plan course for the terrain tiles. `meander` swings a course into bends where the floor
// is wide enough to wander; `valleyPath` finds one over a height grid that no map gives a course
// for; `alongRiver` reads a value kept at the course's points (its water level) at any plan point.

import { dmath, type TerrainGrid } from '@developerz.ai/ts23d';
import { MinHeap } from './heap.ts';

/**
 * A river's meanders over a plan path: resampled every `step` m and pushed sideways by
 * `amplitude(x, y)` m along a wave of `wavelength` m (plus a 0.43× harmonic so no two bends
 * match). `amplitude` says where the floor leaves room to wander (0 in a gorge). The ends stay put.
 */
export function meander(
  path: readonly [number, number][],
  o: {
    readonly amplitude: (x: number, y: number) => number;
    readonly wavelength: number;
    readonly step: number;
  },
): [number, number][] {
  const run = [0];
  for (let i = 1; i < path.length; i++) {
    const a: readonly [number, number] = path[i - 1] ?? [0, 0];
    const b: readonly [number, number] = path[i] ?? [0, 0];
    run.push((run[i - 1] ?? 0) + dmath.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = run[run.length - 1] ?? 0;
  /** Point and unit direction at distance `d` along the path. */
  const at = (d: number): [number, number, number, number] => {
    let i = 1;
    while (i < path.length - 1 && (run[i] ?? 0) < d) i++;
    const a: readonly [number, number] = path[i - 1] ?? [0, 0];
    const b: readonly [number, number] = path[i] ?? [0, 0];
    const len = Math.max(1e-9, (run[i] ?? 0) - (run[i - 1] ?? 0));
    const t = Math.min(1, Math.max(0, (d - (run[i - 1] ?? 0)) / len));
    return [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      (b[0] - a[0]) / len,
      (b[1] - a[1]) / len,
    ];
  };
  const n = Math.max(1, Math.round(total / o.step));
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    const [x, y, ux, uy] = at(d);
    // Fade the swing in and out over a wavelength at each end, so the river leaves the tile
    // where the valley does.
    const ends = Math.min(1, d / o.wavelength, (total - d) / o.wavelength);
    const w = (2 * Math.PI * d) / o.wavelength;
    const side = o.amplitude(x, y) * ends * (dmath.sin(w) + 0.35 * dmath.sin(0.43 * w + 1.3));
    out.push([x - uy * side, y + ux * side]);
  }
  return out;
}

/** The value of the course point nearest to (x, y), read straight between points. */
export function alongRiver(
  path: readonly (readonly [number, number])[],
  value: readonly number[],
): (x: number, y: number) => number {
  return (x, y) => {
    let best = Infinity;
    let out = value[0] ?? 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i] ?? [0, 0], path[i + 1] ?? [0, 0]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));
      const [ex, ey] = [x - a[0] - dx * t, y - a[1] - dy * t];
      const d = ex * ex + ey * ey;
      if (d < best) {
        best = d;
        out = (value[i] ?? 0) + ((value[i + 1] ?? 0) - (value[i] ?? 0)) * t;
      }
    }
    return out;
  };
}

/**
 * The valley's stream: the cheapest path over the grid between the lowest border point and the
 * lowest border point at least `apart` metres from it, where a step costs its length × (height
 * above the tile's lowest point + 1)² — so it keeps to the floor of the valley that joins them.
 * Plan points (x, y), downstream (the lowest end) last.
 */
export function valleyPath(g: TerrainGrid, apart: number): [number, number][] {
  const [x0, y0, x1, y1] = g.rect;
  const sx = (x1 - x0) / (g.nx - 1);
  const sy = (y1 - y0) / (g.ny - 1);
  const xy = (q: number): [number, number] => [
    x0 + (q % g.nx) * sx,
    y0 + Math.floor(q / g.nx) * sy,
  ];
  const border: number[] = [];
  for (let j = 0; j < g.ny; j++)
    for (let i = 0; i < g.nx; i++)
      if (i === 0 || j === 0 || i === g.nx - 1 || j === g.ny - 1) border.push(j * g.nx + i);
  const low = (qs: readonly number[]): number =>
    qs.reduce((b, q) => ((g.z[q] ?? 0) < (g.z[b] ?? 0) ? q : b), qs[0] ?? 0);
  const mouth = low(border);
  const [mx, my] = xy(mouth);
  const far = border.filter((q) => dmath.hypot(xy(q)[0] - mx, xy(q)[1] - my) >= apart);
  if (far.length === 0)
    throw new RangeError(
      `valleyPath: no border point is ${apart} m from the lowest one, at (${mx}, ${my}); ` +
        `ask for less than the tile is wide`,
    );
  const source = low(far);
  let zMin = Infinity;
  for (const z of g.z) zMin = Math.min(zMin, z);
  // Dijkstra from the source.
  const n = g.nx * g.ny;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new MinHeap();
  dist[source] = 0;
  heap.push(0, source);
  for (let top = heap.pop(); top; top = heap.pop()) {
    const [d, k] = top;
    if (k === mouth) break;
    if (d > (dist[k] ?? 0)) continue;
    const i = k % g.nx;
    const j = Math.floor(k / g.nx);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = i + di;
        const b = j + dj;
        if ((di === 0 && dj === 0) || a < 0 || b < 0 || a >= g.nx || b >= g.ny) continue;
        const q = b * g.nx + a;
        const h = (g.z[q] ?? 0) - zMin + 1;
        const nd = d + dmath.hypot(di * sx, dj * sy) * h * h;
        if (nd < (dist[q] ?? 0)) {
          dist[q] = nd;
          prev[q] = k;
          heap.push(nd, q);
        }
      }
  }
  const out: [number, number][] = [];
  for (let q = mouth; q >= 0; q = prev[q] ?? -1) out.push(xy(q));
  return out.reverse();
}

/**
 * Smooth a plan polyline (moving average) and keep every `every`-th point, and its two ends where they
 * are: the average narrows towards them, or a river would start short of the tile's edge.
 */
export function smoothPath(p: readonly [number, number][], every: number): [number, number][] {
  const out: [number, number][] = [];
  const end = p.length - 1;
  for (let i = 0; i <= end; i += every) {
    const wide = Math.min(3, i, end - i);
    let [sx, sy] = [0, 0];
    for (let k = i - wide; k <= i + wide; k++) {
      sx += p[k]?.[0] ?? 0;
      sy += p[k]?.[1] ?? 0;
    }
    out.push([sx / (2 * wide + 1), sy / (2 * wide + 1)]);
  }
  const last = p[end];
  if (last && end % every !== 0) out.push(last);
  return out;
}
