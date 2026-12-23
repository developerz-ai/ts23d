// Measures for tests: whether the woods of a terrain tile are still woods on its far mesh, and its meadows open.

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

/** Side of a square of ground looked at for a meadow, m, and how many of them along a tile's side. */
const PLOT = 20;

/** Of the plots within 160 m of the `river` with no tree of `near` on them or beside them, how many there are
 * and on how many `far` stands. */
export function meadowLost(near: Mesh, far: Mesh, river: Mesh): { open: number; lost: number } {
  const box = [near, far, river].map(boundsOf);
  const [x0, y0] = [0, 1].map((c) => Math.min(...box.map((b) => b.min[c] ?? 0))) as [
    number,
    number,
  ];
  const [x1, y1] = [0, 1].map((c) => Math.max(...box.map((b) => b.max[c] ?? 0))) as [
    number,
    number,
  ];
  const [nx, ny] = [Math.ceil((x1 - x0) / PLOT) + 1, Math.ceil((y1 - y0) / PLOT) + 1];
  const plots = (m: Mesh, looks: number): Uint8Array => {
    const on = new Uint8Array(nx * ny);
    const at = (k: number, c: number): number => m.positions[(m.indices[k] ?? 0) * 3 + c] ?? 0;
    for (let t = 0; t < m.indices.length; t += 3)
      for (let i = 0; i <= looks; i++)
        for (let j = 0; i + j <= looks; j++) {
          const [x, y] = [0, 1].map(
            (c) =>
              at(t, c) +
              ((at(t + 1, c) - at(t, c)) * i + (at(t + 2, c) - at(t, c)) * j) / Math.max(1, looks),
          ) as [number, number];
          on[Math.floor((y - y0) / PLOT) * nx + Math.floor((x - x0) / PLOT)] = 1;
        }
    return on;
  };
  const [trees, wood, water] = [plots(near, 0), plots(far, 12), plots(river, 12)];
  const about = (on: Uint8Array, i: number, j: number, r: number): boolean => {
    for (let b = Math.max(0, j - r); b <= Math.min(ny - 1, j + r); b++)
      for (let a = Math.max(0, i - r); a <= Math.min(nx - 1, i + r); a++)
        if (on[b * nx + a]) return true;
    return false;
  };
  let [open, lost] = [0, 0];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (about(water, i, j, 0) || !about(water, i, j, 8) || about(trees, i, j, 1)) continue;
      open++;
      lost += wood[j * nx + i] ?? 0;
    }
  return { open, lost };
}
