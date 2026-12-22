// Ridges and gullies that drain downhill: stream-power incision (Braun & Willett 2013, the implicit
// O(n) scheme) on a terrain grid. Noise has bumps, not drainage: its hollows lead nowhere and its
// slopes are smooth sweeps. Here every point sends its water to its steepest lower neighbour, the
// drained area adds up downstream, and the ground is cut in proportion to √area × slope, so gullies
// join into torrents, spurs stand between them and every one of them reaches the river. A slope
// limit per point (rock that stands steep, rock that crumbles) then lays the hillsides back to the
// angle their rock holds, which is what makes arêtes sharp and faces planar.
// `talus` lays the debris shed by the cliffs on the slopes below them: scree aprons.

import { dmath, type TerrainGrid } from '@developerz.ai/ts23d';
import { MinHeap } from './heap.ts';
import { cellSize } from './maps.ts';

/** The eight neighbours as [dx, dy]. */
const D8 = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

export interface FluvialOptions {
  /** Passes: more passes carve deeper and longer gullies. */
  readonly steps: number;
  /** Incision per pass: metres of cut per metre of √area at slope 1, before the implicit damping;
   * one for the whole grid, or one per point (crushed rock is cut faster than sound rock). */
  readonly incision: number | Float64Array;
  /** Ground raised per pass at each point, m: 0 lets the massif wear down, more keeps its relief. */
  readonly uplift: Float64Array;
  /** Steepest slope (rise over run) the rock at grid point `k`, height `z`, stands at. */
  readonly stand: (k: number, z: number) => number;
  /** 1 at points that keep their height and take the water: the river's floor. The border always
   * does. */
  readonly fixed: Uint8Array;
}

/** 0.7..1.3 per point and direction: rock is never uniform, so water does not run dead straight
 * down the grid's own axes. */
function grain(k: number, d: number): number {
  let h = Math.imul(k + 1, 0x9e3779b1) ^ Math.imul(d + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return 0.7 + (0.6 * ((h ^ (h >>> 15)) >>> 0)) / 4294967296;
}

/**
 * The drainage of a height map: each point's receiver (its steepest lower neighbour, give or take
 * the rock's grain; itself at a sink), the run to it, and an order that lists every receiver before
 * the points draining to it.
 */
export interface Drainage {
  readonly receiver: Int32Array;
  readonly run: Float64Array;
  readonly order: Int32Array;
}

export function drainage(
  z: Float64Array,
  nx: number,
  ny: number,
  cell: readonly [number, number],
  sink?: Uint8Array,
): Drainage {
  const n = nx * ny;
  const receiver = new Int32Array(n);
  const run = new Float64Array(n).fill(1);
  const runs = D8.map(([a, b]) => dmath.hypot(a * cell[0], b * cell[1]));
  const count = new Int32Array(n + 1);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      receiver[k] = k;
      if (sink?.[k]) continue;
      const h = z[k] ?? 0;
      let steep = 0;
      for (let d = 0; d < 8; d++) {
        const a = i + (D8[d]?.[0] ?? 0);
        const b = j + (D8[d]?.[1] ?? 0);
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const fall = h - (z[b * nx + a] ?? 0);
        if (fall <= 0) continue;
        const s = (fall / (runs[d] ?? 1)) * grain(k, d);
        if (s > steep) {
          steep = s;
          receiver[k] = b * nx + a;
          run[k] = runs[d] ?? 1;
        }
      }
    }
  // Donors as a compressed list, then depth first from the sinks: receivers come out first.
  for (let k = 0; k < n; k++)
    if (receiver[k] !== k) count[receiver[k] ?? 0] = (count[receiver[k] ?? 0] ?? 0) + 1;
  const first = new Int32Array(n + 1);
  for (let k = 0; k < n; k++) first[k + 1] = (first[k] ?? 0) + (count[k] ?? 0);
  const fill = Int32Array.from(first);
  const donors = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    const r = receiver[k] ?? k;
    if (r === k) continue;
    donors[fill[r] ?? 0] = k;
    fill[r] = (fill[r] ?? 0) + 1;
  }
  const order = new Int32Array(n);
  const stack = new Int32Array(n);
  let at = 0;
  for (let k = 0; k < n; k++) {
    if (receiver[k] !== k) continue;
    let top = 0;
    stack[top++] = k;
    while (top > 0) {
      const q = stack[--top] ?? 0;
      order[at++] = q;
      for (let e = first[q] ?? 0; e < (first[q + 1] ?? 0); e++) stack[top++] = donors[e] ?? 0;
    }
  }
  return { receiver, run, order };
}

/** Points drained through each point (itself included), by a drainage. */
export function drained(d: Drainage): Float64Array {
  const area = new Float64Array(d.order.length).fill(1);
  for (let e = d.order.length - 1; e >= 0; e--) {
    const k = d.order[e] ?? 0;
    const r = d.receiver[k] ?? k;
    if (r !== k) area[r] = (area[r] ?? 0) + (area[k] ?? 0);
  }
  return area;
}

/**
 * Hollows filled to their lowest rim and a hair more toward it, in place, so every point's water
 * finds a way to a `sink` (Barnes et al. 2014, priority-flood): from the sinks inward, each point
 * is at least a hair higher than the one it was reached from.
 */
function fillHollows(z: Float64Array, nx: number, ny: number, sink: Uint8Array): void {
  const HAIR = 1e-3;
  const heap = new MinHeap();
  const done = Uint8Array.from(sink);
  for (let k = 0; k < z.length; k++) if (sink[k]) heap.push(z[k] ?? 0, k);
  for (let top = heap.pop(); top; top = heap.pop()) {
    const [h, k] = top;
    const i = k % nx;
    const j = Math.floor(k / nx);
    for (const [a, b] of D8) {
      if (i + a < 0 || j + b < 0 || i + a >= nx || j + b >= ny) continue;
      const q = (j + b) * nx + i + a;
      if (done[q]) continue;
      done[q] = 1;
      z[q] = Math.max(z[q] ?? 0, h + HAIR);
      heap.push(z[q] ?? 0, q);
    }
  }
}

/** Passes between two fillings: rising ground closes off a new hollow now and then. */
const REFILL = 15;

/** `g` cut by running water for `steps` passes. */
export function carve(g: TerrainGrid, o: FluvialOptions): TerrainGrid {
  const { nx, ny } = g;
  const [sx, sy] = cellSize(g);
  const z = Float64Array.from(g.z);
  const n = z.length;
  const fixed = Uint8Array.from(o.fixed);
  for (let i = 0; i < nx; i++) fixed[i] = fixed[(ny - 1) * nx + i] = 1;
  for (let j = 0; j < ny; j++) fixed[j * nx] = fixed[j * nx + nx - 1] = 1;
  const cellArea = sx * sy;
  for (let step = 0; step < o.steps; step++) {
    for (let k = 0; k < n; k++) if (!fixed[k]) z[k] = (z[k] ?? 0) + (o.uplift[k] ?? 0);
    if (step % REFILL === 0) fillHollows(z, nx, ny, fixed);
    const d = drainage(z, nx, ny, [sx, sy], fixed);
    const area = drained(d);
    for (let e = 0; e < n; e++) {
      const k = d.order[e] ?? 0;
      if (fixed[k]) continue;
      const r = d.receiver[k] ?? k;
      const h = z[k] ?? 0;
      if (r === k) continue;
      const run = d.run[k] ?? 1;
      const base = z[r] ?? 0;
      const bite = typeof o.incision === 'number' ? o.incision : (o.incision[k] ?? 0);
      const f = (bite * Math.sqrt((area[k] ?? 1) * cellArea)) / run;
      const cut = (h + f * base) / (1 + f);
      z[k] = Math.min(cut, base + o.stand(k, h) * run);
    }
  }
  fillHollows(z, nx, ny, fixed);
  return { ...g, z };
}

export interface TalusOptions {
  /** Slope (rise over run) a face sheds debris from. */
  readonly cliff: number;
  /** Slope debris lies on (its angle of repose: 0.7 ≈ 35°). It thins out over the last of it and is
   * gone at `OVER` times this slope: stones wedge a little steeper than a loose heap stands. */
  readonly repose: number;
  /** Thickest apron, m. */
  readonly depth: number;
}

/** Metres of cliff that shed enough to cover one point of ground below. */
const SHED = 22;
/** The steepest ground that holds any debris, over the angle of repose. */
const OVER = 1.15;

/**
 * Debris shed by every face steeper than `cliff`, by its height, and spread downhill over all lower
 * neighbours. It comes to rest on the first ground gentle enough to hold it and runs out further
 * the more there is: the raised ground and the apron's cover, 0..1.
 */
export function talus(
  g: TerrainGrid,
  o: TalusOptions,
): { readonly grid: TerrainGrid; readonly cover: Float64Array } {
  const { nx, ny } = g;
  const [sx, sy] = cellSize(g);
  const n = nx * ny;
  // A point's own width, whichever way the cliff in it looks.
  const wide = Math.sqrt(sx * sy);
  const runs = D8.map(([a, b]) => dmath.hypot(a * sx, b * sy));
  const order = Array.from({ length: n }, (_, k) => k).sort(
    (a, b) => (g.z[b] ?? 0) - (g.z[a] ?? 0) || a - b,
  );
  const load = new Float64Array(n);
  const cover = new Float64Array(n);
  for (const k of order) {
    const i = k % nx;
    const j = Math.floor(k / nx);
    const h = g.z[k] ?? 0;
    let steep = 0;
    let sum = 0;
    const drop = [0, 0, 0, 0, 0, 0, 0, 0];
    D8.forEach(([a, b], d) => {
      if (i + a < 0 || j + b < 0 || i + a >= nx || j + b >= ny) return;
      const s = Math.max(0, (h - (g.z[(j + b) * nx + i + a] ?? 0)) / (runs[d] ?? 1));
      drop[d] = s;
      sum += s;
      steep = Math.max(steep, s);
    });
    const face = Math.max(0, Math.min(1, (steep - o.cliff) / 0.3));
    let q = (load[k] ?? 0) + (face * steep * wide) / SHED;
    // Under the repose angle the ground holds debris, more of it the gentler it is.
    const rest = Math.max(0, Math.min(1, (o.repose * OVER - steep) / (o.repose * 0.6)));
    const laid = steep < o.repose * OVER ? Math.min(q, 0.25 + 0.75 * rest) : 0;
    cover[k] = laid;
    q -= laid;
    if (sum > 0)
      D8.forEach(([a, b], d) => {
        const s = drop[d] ?? 0;
        if (s > 0) {
          const t = (j + b) * nx + i + a;
          load[t] = (load[t] ?? 0) + (q * s) / sum;
        }
      });
  }
  const z = g.z.map((h, k) => h + o.depth * (cover[k] ?? 0));
  return { grid: { ...g, z }, cover };
}
