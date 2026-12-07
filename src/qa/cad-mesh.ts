// Solid checks for one CAD tessellation (plan 2026/12/07/101 slice 04): an edge census over corners
// welded by position (a kernel writes each B-rep face with its own vertices), a fan check per
// vertex and the signed volume per shell (cad-shells.ts). A closed, oriented 2-manifold uses every
// edge exactly twice, once each way, has one fan of faces round every vertex, and each shell
// encloses a volume signed by its nesting (positive outside, negative for a cavity). `openEdges` / `windingFlips` (src/primitives/closed.ts) are internal to
// primitives (boundaries) and both count a reversed triangle as open; this census tells a gap, a
// fin and a reversed triangle apart. Crossings: cad-pairs.ts.

import type { Mesh } from '../core/index.ts';
import { type Crossings, cadCrossings } from './cad-pairs.ts';
import { join, pinchedVertices, root, shellWinding, signedVolume } from './cad-shells.ts';
import { weldIds } from './self-intersect.ts';

export { signedVolume };

export interface SolidCensus {
  /** Edges used by one triangle: a gap in the shell. */
  readonly open: number;
  /** Edges used by three or more triangles: faces meet along a fin, not a solid. */
  readonly nonManifold: number;
  /** Vertices where separate fans of faces meet at one point (solids touching at a corner). */
  readonly pinched: number;
  /** Edges used twice in the same direction: one of the two triangles is wound backwards. */
  readonly reversed: number;
  /** Shells (triangles joined across shared edges); 0 when the mesh is not closed. */
  readonly shells: number;
  /** Closed shells wound against their nesting: a body inside out, or a cavity wound outward. */
  readonly inverted: number;
  /** Signed enclosed volume, m³ (negative: the closed shell is inside out). */
  readonly volume: number;
  /** Triangle pairs that cross each other without sharing a corner. */
  readonly crossings: Crossings;
}

interface Edges {
  /** Per undirected edge: forward (low id → high id) uses, backward uses, first and second triangle. */
  readonly use: Map<number, [number, number, number, number]>;
  /** Welded corner per triangle corner. */
  readonly ids: Int32Array;
  /** 1 per triangle with three distinct corners. */
  readonly live: Uint8Array;
  /** Shell root per triangle (triangles joined across any shared edge); −1 when not live. */
  readonly shellOf: Int32Array;
}

function edges(m: Mesh, weld: Int32Array): Edges {
  const n = weld.length;
  const tris = Math.floor(m.indices.length / 3);
  const ids = new Int32Array(tris * 3);
  for (let i = 0; i < ids.length; i++) ids[i] = weld[m.indices[i] ?? 0] ?? 0;
  const live = new Uint8Array(tris);
  const shell = new Int32Array(tris);
  for (let t = 0; t < tris; t++) shell[t] = t;
  const use = new Map<number, [number, number, number, number]>();
  for (let t = 0; t < tris; t++) {
    const [i0, i1, i2] = [ids[t * 3], ids[t * 3 + 1], ids[t * 3 + 2]];
    // A triangle with two corners welded together has no area and bounds nothing.
    if (i0 === i1 || i1 === i2 || i2 === i0) continue;
    live[t] = 1;
    for (let j = 0; j < 3; j++) {
      const a = ids[t * 3 + j] ?? 0;
      const b = ids[t * 3 + ((j + 1) % 3)] ?? 0;
      const key = Math.min(a, b) * n + Math.max(a, b);
      const e = use.get(key) ?? [0, 0, -1, -1];
      e[a < b ? 0 : 1]++;
      if (e[2] < 0) e[2] = t;
      else {
        join(shell, e[2], t);
        e[3] = t;
      }
      use.set(key, e);
    }
  }
  const shellOf = new Int32Array(tris);
  for (let t = 0; t < tris; t++) shellOf[t] = live[t] ? root(shell, t) : -1;
  return { use, ids, live, shellOf };
}

/** Census of one mesh in its own frame (a rigid part transform changes none of it). */
export function solidCensus(m: Mesh): SolidCensus {
  const weld = weldIds(m.positions);
  const { use, ids, live, shellOf } = edges(m, weld);
  const n = weld.length;
  const pairs: number[] = [];
  let [open, nonManifold, reversed] = [0, 0, 0];
  for (const [key, [f, b, t0, t1]] of use) {
    const uses = f + b;
    if (uses === 1) open++;
    else if (uses > 2) nonManifold++;
    else {
      if (f !== b) reversed++;
      pairs.push(t0, t1, Math.floor(key / n), key % n);
    }
  }
  const pinched = pinchedVertices(ids, pairs, live, n);
  const closed = open === 0 && nonManifold === 0 && pinched === 0;
  const { shells, inverted } = closed
    ? shellWinding(m.positions, m.indices, shellOf)
    : { shells: 0, inverted: 0 };
  return {
    open,
    nonManifold,
    pinched,
    reversed,
    shells,
    inverted,
    volume: signedVolume(m),
    crossings: cadCrossings(m.positions, m.indices, weld, shellOf),
  };
}
