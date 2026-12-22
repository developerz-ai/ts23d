// Sampling a field on a lattice without asking it everywhere. A mesh needs a value only at the
// corners of the cells the surface crosses, and a sign everywhere else. So blocks of 4³ cells are
// asked at their centre first: farther from zero than `lipschitz` × the way to a corner, a block
// holds no surface and all of it takes the centre's sign. The points of the others are sampled,
// each once.
//
// Smaller blocks would ask less, but only under a true slope bound. Real fields break theirs (a
// sculpted hair cap): the wide margin of a 4³ block keeps their surface. Where even that is not
// enough, the sign changes beside a point nobody asked: from there the surface is followed point by
// point through the blocks that were skipped. That needs one change of sign to start from: a surface
// that no sampled point and no middle of a block shows stays unseen, be it a bubble inside one block
// or a thin sheet between the middles of many.

import { invalid, positive } from './check.ts';
import type { Field } from './sdf-ops.ts';

export interface SparseLattice {
  /** Points per axis; `values` and `done` run x fastest. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Cell edge, metres. */
  readonly h: number;
  /** The position of lattice point (i, j, k), whole or half indices; written into one buffer. */
  readonly at: (i: number, j: number, k: number) => [number, number, number];
  readonly values: Float32Array;
  /** 1 = never sample this point (its value is set elsewhere, or never read). */
  readonly done: Uint8Array;
  /**
   * A grid inside a detail box. It centres a cut-off last block on what is left of it and lets the
   * first block without surface name a face two of them share; the outer grid centres that block as
   * if it were whole and lets the last one. Only a field steeper than its bound can tell.
   */
  readonly inner: boolean;
}

const BLOCK = 4;
/** Centre to corner of a block, in cells. */
const HALF = BLOCK * Math.sqrt(3) * 0.5;

/**
 * The `lipschitz` to declare for a field that also jumps (a mesh whose sign flips past an open edge,
 * a mass that ends in a wall): no slope bounds that, but a block has to be told apart from the
 * surface over its half-diagonal only. `slope`: the bound between the jumps.
 *
 * `jump`: the most, in metres, by which two points of one block can differ beyond `slope` × their
 * distance. That is the SUM of the jumps a straight line across 4³ cells can meet, not the largest:
 * two walls of 20 in a block are 40. Sign flips of one distance field do not add up (it is as far
 * from zero on either side): there it is the largest flip.
 */
export function slopeWithJump(jump: number, resolution: number, slope = 1.25): number {
  positive('slopeWithJump resolution', resolution, 'the cell the field is meshed at, 0.004');
  if (!(jump >= 0 && Number.isFinite(jump)))
    invalid(
      `slopeWithJump jump is ${jump}`,
      'give what the jumps of the field add up to across one block, metres ≥ 0',
    );
  return slope + Math.max(0, jump - resolution) / (HALF * resolution);
}

/**
 * Fills `values`. A sample (near) zero puts the vertices of several cells on one point, which
 * makes slivers, so every |value| is kept ≥ 1% of a cell (moves the surface ≤ h / 100).
 */
export function sampleSparse(l: SparseLattice, field: Field, lipschitz: number): void {
  const { nx, ny, nz, h, at, values, done, inner } = l;
  const floor = h * 0.01;
  const clear = (v: number): number => (Math.abs(v) >= floor ? v : v < 0 ? -floor : floor);
  // One cell of slack on top of the half-diagonal.
  const reach = lipschitz * HALF * h + h;
  const middle = (a: number, end: number): number => (inner ? (a + end) / 2 : a + BLOCK / 2);
  const block = (i: number, j: number, k: number): void => {
    const i1 = Math.min(nx - 1, i + BLOCK);
    const j1 = Math.min(ny - 1, j + BLOCK);
    const k1 = Math.min(nz - 1, k + BLOCK);
    const [ci, cj, ck] = [middle(i, i1), middle(j, j1), middle(k, k1)];
    const c = field(at(ci, cj, ck));
    const far = Math.abs(c) > reach;
    // The middle of a block is mostly one of its points: that sample is taken.
    const whole = Number.isInteger(ci) && Number.isInteger(cj) && Number.isInteger(ck);
    if (!far && whole && ci < nx && cj < ny && ck < nz) {
      const mid = ci + nx * (cj + ny * ck);
      if (!done[mid]) values[mid] = clear(c);
      done[mid] = 1;
    }
    for (let z = k; z <= k1; z++)
      for (let y = j; y <= j1; y++)
        for (let x = i; x <= i1; x++) {
          const id = x + nx * (y + ny * z);
          if (done[id] || (far && inner && values[id] !== 0)) continue;
          values[id] = clear(far ? c : field(at(x, y, z)));
          if (!far) done[id] = 1;
        }
  };
  for (let k = 0; k < nz - 1; k += BLOCK)
    for (let j = 0; j < ny - 1; j += BLOCK) for (let i = 0; i < nx - 1; i += BLOCK) block(i, j, k);
  follow(l, (x, y, z) => clear(field(at(x, y, z))));
}

/**
 * Asks every point that took its block's sign and has a neighbour of the other one, and on from
 * there: a surface lies between them. Under a true bound there is none.
 */
function follow(l: SparseLattice, ask: (x: number, y: number, z: number) => number): void {
  const { nx, ny, nz, values, done } = l;
  const step = [1, nx, nx * ny] as const;
  /** 0 is a point never read (inside a finer grid). */
  const apart = (a: number, b: number): boolean => a * b < 0;
  const next: number[] = [];
  // Done as soon as it waits: a surface passes each point from up to six sides.
  const queue = (id: number): void => {
    if (done[id]) return;
    done[id] = 1;
    next.push(id);
  };
  const pair = (a: number, b: number): void => {
    queue(a);
    queue(b);
  };
  for (let z = 0, id = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, id++) {
        const v = values[id] ?? 0;
        if (x + 1 < nx && apart(v, values[id + 1] ?? 0)) pair(id, id + 1);
        if (y + 1 < ny && apart(v, values[id + nx] ?? 0)) pair(id, id + nx);
        if (z + 1 < nz && apart(v, values[id + step[2]] ?? 0)) pair(id, id + step[2]);
      }
  for (let id = next.pop(); id !== undefined; id = next.pop()) {
    const at = [id % nx, Math.floor(id / nx) % ny, Math.floor(id / step[2])] as const;
    const v = ask(...at);
    values[id] = v;
    for (const [axis, n] of [nx, ny, nz].entries()) {
      const [c, s] = [at[axis] ?? 0, step[axis] ?? 1];
      if (c > 0 && apart(v, values[id - s] ?? 0)) queue(id - s);
      if (c + 1 < n && apart(v, values[id + s] ?? 0)) queue(id + s);
    }
  }
}
