// A measure for tests: whether the woods of a terrain tile are still woods on its far mesh.

import { boundsOf, type Mesh } from '@developerz.ai/ts23d';

/** Cells along the tile's side. */
const CELLS = 20;
/** Sample points along a cell's side. */
const SAMPLES = 5;

/**
 * Share (0..1) of the ground that `far` covers, seen from above, in the cells of the tile where `near`
 * is wood: where it has more than half as many triangles as in its densest cells.
 */
export function woodedShare(near: Mesh, far: Mesh): number {
  const { min, max } = boundsOf(near);
  const [w, h] = [(max[0] - min[0]) / CELLS, (max[1] - min[1]) / CELLS];
  const count = new Float64Array(CELLS * CELLS);
  const corners = (m: Mesh, t: number): [number, number][] =>
    [0, 1, 2].map((k) => {
      const v = (m.indices[t + k] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0];
    });
  const cell = (v: number, lo: number, size: number): number =>
    Math.min(CELLS - 1, Math.max(0, Math.floor((v - lo) / size)));
  for (let t = 0; t < near.indices.length; t += 3) {
    const [x, y] = corners(near, t)[0] ?? [0, 0];
    const k = cell(y, min[1], h) * CELLS + cell(x, min[0], w);
    count[k] = (count[k] ?? 0) + 1;
  }
  const dense = [...count].sort((a, b) => b - a)[Math.floor(CELLS * CELLS * 0.05)] ?? 0;
  const side = CELLS * SAMPLES;
  const under = new Uint8Array(side * side);
  for (let t = 0; t < far.indices.length; t += 3) {
    const [a, b, c] = corners(far, t);
    if (!a || !b || !c) continue;
    const turn = (p: readonly number[], q: readonly number[], x: number, y: number): number =>
      ((q[0] ?? 0) - (p[0] ?? 0)) * (y - (p[1] ?? 0)) -
      ((q[1] ?? 0) - (p[1] ?? 0)) * (x - (p[0] ?? 0));
    const spot = (v: number, lo: number, size: number): number => ((v - lo) / size) * SAMPLES;
    const [xs, ys] = [
      [a[0], b[0], c[0]],
      [a[1], b[1], c[1]],
    ];
    for (let j = Math.max(0, Math.floor(spot(Math.min(...ys), min[1], h))); j < side; j++) {
      const y = min[1] + ((j + 0.5) * h) / SAMPLES;
      if (y > Math.max(...ys)) break;
      for (let i = Math.max(0, Math.floor(spot(Math.min(...xs), min[0], w))); i < side; i++) {
        const x = min[0] + ((i + 0.5) * w) / SAMPLES;
        if (x > Math.max(...xs)) break;
        if (turn(a, b, x, y) >= 0 && turn(b, c, x, y) >= 0 && turn(c, a, x, y) >= 0)
          under[j * side + i] = 1;
      }
    }
  }
  let [covered, all] = [0, 0];
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const k = Math.floor(j / SAMPLES) * CELLS + Math.floor(i / SAMPLES);
      if ((count[k] ?? 0) <= dense / 2) continue;
      all++;
      covered += under[j * side + i] ?? 0;
    }
  return covered / all;
}
