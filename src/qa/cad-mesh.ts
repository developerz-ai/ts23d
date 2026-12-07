// Solid checks for one CAD tessellation (plan 2026/12/07/101 slice 04): an edge census over corners
// welded by position (a kernel writes each B-rep face with its own vertices) and the signed volume.
// A closed, oriented 2-manifold uses every edge exactly twice, once each way, and encloses a
// positive volume. `openEdges` / `windingFlips` (src/primitives/closed.ts) are internal to
// primitives (boundaries) and both count a reversed triangle as open; this census tells a gap, a
// fin and a reversed triangle apart. Crossings: cad-pairs.ts.

import type { Mesh } from '../core/index.ts';
import { type Crossings, cadCrossings } from './cad-pairs.ts';
import { weldIds } from './self-intersect.ts';

export interface SolidCensus {
  /** Edges used by one triangle: a gap in the shell. */
  readonly open: number;
  /** Edges used by three or more triangles: faces meet along a fin, not a solid. */
  readonly nonManifold: number;
  /** Edges used twice in the same direction: one of the two triangles is wound backwards. */
  readonly reversed: number;
  /** Signed enclosed volume, m³ (negative: the closed shell is inside out). */
  readonly volume: number;
  /** Triangle pairs that cross each other without sharing a corner. */
  readonly crossings: Crossings;
}

/** Edge use per undirected edge: forward (low id → high id) and backward counts. */
function edgeUse(m: Mesh, weld: Int32Array): Map<number, [number, number]> {
  const n = weld.length;
  const use = new Map<number, [number, number]>();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((j) => weld[m.indices[t + j] ?? 0] ?? 0);
    // A triangle with two corners welded together has no area and bounds nothing.
    if (ids[0] === ids[1] || ids[1] === ids[2] || ids[2] === ids[0]) continue;
    for (let j = 0; j < 3; j++) {
      const a = ids[j] ?? 0;
      const b = ids[(j + 1) % 3] ?? 0;
      const key = Math.min(a, b) * n + Math.max(a, b);
      const e = use.get(key) ?? [0, 0];
      e[a < b ? 0 : 1]++;
      use.set(key, e);
    }
  }
  return use;
}

/** Signed volume by tetrahedra to the origin (exact for a closed shell wherever it sits). */
export function signedVolume(m: Mesh): number {
  const P = m.positions;
  let v = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const a = (m.indices[t] ?? 0) * 3;
    const b = (m.indices[t + 1] ?? 0) * 3;
    const c = (m.indices[t + 2] ?? 0) * 3;
    v +=
      (P[a] ?? 0) * ((P[b + 1] ?? 0) * (P[c + 2] ?? 0) - (P[b + 2] ?? 0) * (P[c + 1] ?? 0)) +
      (P[a + 1] ?? 0) * ((P[b + 2] ?? 0) * (P[c] ?? 0) - (P[b] ?? 0) * (P[c + 2] ?? 0)) +
      (P[a + 2] ?? 0) * ((P[b] ?? 0) * (P[c + 1] ?? 0) - (P[b + 1] ?? 0) * (P[c] ?? 0));
  }
  return v / 6;
}

/** Census of one mesh in its own frame (a rigid part transform changes none of it). */
export function solidCensus(m: Mesh): SolidCensus {
  const weld = weldIds(m.positions);
  let [open, nonManifold, reversed] = [0, 0, 0];
  for (const [f, b] of edgeUse(m, weld).values()) {
    const uses = f + b;
    if (uses === 1) open++;
    else if (uses > 2) nonManifold++;
    else if (f !== b) reversed++;
  }
  return {
    open,
    nonManifold,
    reversed,
    volume: signedVolume(m),
    crossings: cadCrossings(m.positions, m.indices, weld),
  };
}
