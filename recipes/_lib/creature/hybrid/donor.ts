// Where a healed place takes its skin from: the whole texel nearest to each step off it, found in a
// grid of the skin the steps can reach. A scar asks this a few hundred thousand times.

import type { Vec3 } from '@developerz.ai/ts23d';
import { each } from './paint.ts';
import { type Box, boxOf, cellKey, point, type Surface } from './surface.ts';

/** Metres across one cell of the look-up grid, how many cells off a step may land at all, and
 *  the distance that counts as landing on the skin. */
const CELL = 0.01;
const RINGS = 6;
const LANDED = 0.012;
const SIDE = 2 * RINGS + 1;

/** The whole skin each of `texels` copies: the first step that lands, else the nearest miss; -1 if
 *  none. A texel marked 1 in `skip` is not whole. */
export function donors(
  s: Surface,
  texels: readonly number[],
  skip: Uint8Array,
  steps: readonly Vec3[],
): Int32Array {
  if (texels.length === 0 || steps.length === 0) return new Int32Array(texels.length).fill(-1);
  const grid = new SkinGrid(s, skip, reached(s, texels, steps));
  // The texel before mostly lay beside this one, so what it found is nearly the nearest here too.
  const before = steps.map(() => -1);
  return Int32Array.from(texels, (t) => {
    const [x, y, z] = point(s, t);
    let [best, found] = [Number.POSITIVE_INFINITY, -1];
    for (const [k, step] of steps.entries()) {
      const [u, v, w] = [x + step[0], y + step[1], z + step[2]];
      const at = grid.nearest(u, v, w, guessed(s, before[k] ?? -1, u, v, w));
      before[k] = at;
      const off = Math.sqrt(grid.squared);
      if (off < best) [best, found] = [off, at];
      if (off < LANDED) break;
    }
    return found;
  });
}

/** The box of all places the steps lead to, and as far round it as they may still land, in whole cells. */
function reached(s: Surface, texels: readonly number[], steps: readonly Vec3[]): Box {
  const { lo, hi } = boxOf(s, texels);
  const least = (k: 0 | 1 | 2) =>
    (cellOf(Math.min(...steps.map((d) => lo[k] + d[k]))) - RINGS) * CELL;
  const most = (k: 0 | 1 | 2) =>
    (cellOf(Math.max(...steps.map((d) => hi[k] + d[k]))) + RINGS + 1) * CELL;
  return { lo: [least(0), least(1), least(2)], hi: [most(0), most(1), most(2)] };
}

/** One filled cell: its three indices and its texels in the map's order. */
interface Cell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly texels: number[];
}

/** The filled cells of one X: the first Y, and for each Y from there on (one more ends the last)
 *  where its cells start. */
interface Row {
  readonly from: number;
  readonly start: Int32Array;
}

/** The whole texels of a box by cell. The filled cells lie sorted by X, Y and Z, and only an X that has
 *  one has a row: two steps may lead a long way apart, with no skin in between. */
class SkinGrid {
  /** The squared distance to what `nearest` found last. */
  squared = Number.POSITIVE_INFINITY;
  readonly #cells: readonly Cell[];
  readonly #rows = new Map<number, Row>();
  /** Per cell: where its texels start in `#at`, and the box they fill, 6 numbers. */
  readonly #start: Int32Array;
  readonly #bounds: Float32Array;
  readonly #at: Float32Array;

  constructor(s: Surface, skip: Uint8Array, box: Box) {
    const cells = filled(s, skip, box).sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z);
    this.#cells = cells;
    for (let first = 0; first < cells.length; ) {
      const { x, y: from } = cells[first] ?? { x: 0, y: 0 };
      let end = first;
      while (cells[end]?.x === x) end++;
      const start = new Int32Array((cells[end - 1]?.y ?? from) - from + 2);
      for (let k = 0, c = first; k < start.length; k++) {
        while (c < end && (cells[c]?.y ?? 0) < from + k) c++;
        start[k] = c;
      }
      this.#rows.set(x, { from, start });
      first = end;
    }
    this.#start = new Int32Array(this.#cells.length + 1);
    this.#bounds = new Float32Array(this.#cells.length * 6);
    this.#at = new Float32Array(this.#cells.reduce((n, c) => n + c.texels.length, 0) * 3);
    let n = 0;
    for (const [c, { texels }] of this.#cells.entries()) {
      for (const t of texels) this.#at.set(point(s, t), n++ * 3);
      this.#start[c + 1] = n;
      const { lo, hi } = boxOf(s, texels);
      this.#bounds.set([...lo, ...hi], c * 6);
    }
  }

  /** The texel nearest to a place, -1 if none lies within RINGS cells. `limit`: the squared
   *  distance to one that does, if one is known: no cell further off is opened. */
  nearest(x: number, y: number, z: number, limit: number): number {
    const at = this.#at;
    const [bounds, start] = [this.#bounds, this.#start];
    const reach = Math.min(RINGS, Math.ceil(Math.sqrt(limit) / CELL));
    const [cx, cy, cz] = [cellOf(x), cellOf(y), cellOf(z)];
    let best = Number.POSITIVE_INFINITY;
    let found = -1;
    let cell = -1;
    for (let i = cx - reach; i <= cx + reach; i++) {
      const row = this.#rows.get(i);
      if (!row) continue;
      // The cells of neighbouring Y follow one another.
      const last = Math.min(cy + reach - row.from + 1, row.start.length - 1);
      const end = last > 0 ? (row.start[last] ?? 0) : 0;
      for (let c = row.start[Math.max(cy - reach - row.from, 0)] ?? end; c < end; c++) {
        const dx = outside(x, bounds[c * 6] ?? 0, bounds[c * 6 + 3] ?? 0);
        const dy = outside(y, bounds[c * 6 + 1] ?? 0, bounds[c * 6 + 4] ?? 0);
        const dz = outside(z, bounds[c * 6 + 2] ?? 0, bounds[c * 6 + 5] ?? 0);
        const least = dx * dx + dy * dy + dz * dz;
        if (least > best || least > limit) continue;
        if (Math.abs((this.#cells[c]?.z ?? 0) - cz) > RINGS) continue;
        const stop = start[c + 1] ?? 0;
        for (let n = start[c] ?? 0; n < stop; n++) {
          const u = (at[n * 3] ?? 0) - x;
          const v = (at[n * 3 + 1] ?? 0) - y;
          const w = (at[n * 3 + 2] ?? 0) - z;
          const d = u * u + v * v + w * w;
          if (d > best || (d === best && !this.#sooner(c, cell, cx, cy, cz))) continue;
          best = d;
          found = n;
          cell = c;
        }
      }
    }
    this.squared = best;
    const { texels = [] } = this.#cells[cell] ?? {};
    return texels[found - (start[cell] ?? 0)] ?? -1;
  }

  /** Of two texels as near, the one in the nearer ring of cells round the place is taken, then the
   *  lower X, Y, Z of its cell, then the first in the map. */
  #sooner(a: number, b: number, x: number, y: number, z: number): boolean {
    if (a === b) return false;
    const rank = (c: Cell | undefined): number => {
      if (!c) return Number.POSITIVE_INFINITY;
      const [i, j, k] = [c.x - x, c.y - y, c.z - z];
      const ring = Math.max(Math.abs(i), Math.abs(j), Math.abs(k));
      return ((ring * SIDE + i) * SIDE + j) * SIDE + k;
    };
    return rank(this.#cells[a]) < rank(this.#cells[b]);
  }
}

/** The cells of a box that hold a texel not marked 1 in `skip`. */
function filled(s: Surface, skip: Uint8Array, box: Box): Cell[] {
  const known = new Map<number, Cell>();
  /** 1: a texel at the same place is listed; of several, only the first is ever taken. */
  const listed = new Uint8Array(s.tri.length);
  // Texels come row by row, so mostly from the cell of the one before.
  let last: Cell | undefined;
  each(
    s,
    (t, p) => {
      const r = s.root[t] ?? t;
      if (skip[t] === 1 || listed[r] === 1) return;
      listed[r] = 1;
      const x = cellOf(p[0]);
      const y = cellOf(p[1]);
      const z = cellOf(p[2]);
      if (last?.x !== x || last.y !== y || last.z !== z) {
        const key = cellKey(x, y, z);
        last = known.get(key) ?? { x, y, z, texels: [] };
        known.set(key, last);
      }
      last.texels.push(t);
    },
    box,
  );
  return [...known.values()];
}

/** The squared distance from a place to a texel, if `nearest` would come by it from there. */
function guessed(s: Surface, t: number, x: number, y: number, z: number): number {
  if (t < 0) return Number.POSITIVE_INFINITY;
  const [a, b, c] = point(s, t);
  const off = (p: number, q: number): number => Math.abs(cellOf(p) - cellOf(q));
  if (Math.max(off(a, x), off(b, y), off(c, z)) > RINGS) return Number.POSITIVE_INFINITY;
  const [u, v, w] = [a - x, b - y, c - z];
  return u * u + v * v + w * w;
}

const cellOf = (c: number): number => Math.floor(c / CELL);
/** How far a coordinate lies outside a span; 0 in it. */
const outside = (c: number, lo: number, hi: number): number =>
  c < lo ? lo - c : c > hi ? hi - c : 0;
