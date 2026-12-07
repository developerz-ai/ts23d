// Shell topology of one CAD tessellation (welded corners, see cad-mesh.ts): which triangles form
// one shell (joined across shared edges), the vertices where separate fans of faces meet at a
// point (two solids touching at a corner pass the edge census), and each closed shell's signed
// volume against its nesting: an outer body encloses a positive volume, a cavity inside it a
// negative one, a body inside that cavity a positive one again.

import { dmath } from '../core/index.ts';

/** Union-find root with path halving. */
export function root(parent: Int32Array, x: number): number {
  let r = x;
  while ((parent[r] ?? r) !== r) {
    const up = parent[parent[r] ?? r] ?? r;
    parent[r] = up;
    r = up;
  }
  return r;
}

export function join(parent: Int32Array, a: number, b: number): void {
  const [ra, rb] = [root(parent, a), root(parent, b)];
  if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
}

/**
 * Vertices whose incident triangles form more than one fan: a manifold vertex has one ring (or,
 * on an open boundary, one chain) of triangles joined across its edges. `ids`: welded corner per
 * triangle corner; `pairs`: the two triangles of every edge used exactly twice, as [t0, t1, v, w];
 * `live[t]` is 0 for a triangle with two corners welded together (it bounds nothing).
 */
export function pinchedVertices(
  ids: Int32Array,
  pairs: readonly number[],
  live: Uint8Array,
  vertices: number,
): number {
  const corner = new Int32Array(ids.length);
  for (let i = 0; i < corner.length; i++) corner[i] = i;
  const at = (t: number, v: number): number =>
    ids[t * 3] === v ? t * 3 : ids[t * 3 + 1] === v ? t * 3 + 1 : t * 3 + 2;
  for (let i = 0; i < pairs.length; i += 4) {
    const [t0, t1, v, w] = [pairs[i] ?? 0, pairs[i + 1] ?? 0, pairs[i + 2] ?? 0, pairs[i + 3] ?? 0];
    join(corner, at(t0, v), at(t1, v));
    join(corner, at(t0, w), at(t1, w));
  }
  const fan = new Int32Array(vertices).fill(-1);
  const pinched = new Uint8Array(vertices);
  let count = 0;
  for (let c = 0; c < ids.length; c++) {
    if (!live[Math.floor(c / 3)]) continue;
    const v = ids[c] ?? 0;
    const r = root(corner, c);
    if ((fan[v] ?? -1) < 0) fan[v] = r;
    else if (fan[v] !== r && !pinched[v]) {
      pinched[v] = 1;
      count++;
    }
  }
  return count;
}

/** Signed volume of one triangle's tetrahedron to the origin, ×6. */
const tet = (P: ArrayLike<number>, a: number, b: number, c: number): number =>
  (P[a] ?? 0) * ((P[b + 1] ?? 0) * (P[c + 2] ?? 0) - (P[b + 2] ?? 0) * (P[c + 1] ?? 0)) +
  (P[a + 1] ?? 0) * ((P[b + 2] ?? 0) * (P[c] ?? 0) - (P[b] ?? 0) * (P[c + 2] ?? 0)) +
  (P[a + 2] ?? 0) * ((P[b] ?? 0) * (P[c + 1] ?? 0) - (P[b + 1] ?? 0) * (P[c] ?? 0));

/** Signed volume by tetrahedra to the origin (exact for a closed shell wherever it sits). */
export function signedVolume(m: {
  readonly positions: ArrayLike<number>;
  readonly indices: ArrayLike<number>;
}): number {
  let v = 0;
  for (let t = 0; t < m.indices.length; t += 3)
    v += tet(
      m.positions,
      (m.indices[t] ?? 0) * 3,
      (m.indices[t + 1] ?? 0) * 3,
      (m.indices[t + 2] ?? 0) * 3,
    );
  return v / 6;
}

/** Solid angle of triangle abc seen from p, over 4π (Van Oosterom & Strackee). */
function windingOf(P: ArrayLike<number>, I: ArrayLike<number>, t: number, p: number[]): number {
  type V = [number, number, number];
  const from = (c: number): V => {
    const o = (I[t * 3 + c] ?? 0) * 3;
    return [
      (P[o] ?? 0) - (p[0] ?? 0),
      (P[o + 1] ?? 0) - (p[1] ?? 0),
      (P[o + 2] ?? 0) - (p[2] ?? 0),
    ];
  };
  const [a, b, c] = [from(0), from(1), from(2)];
  const len = (v: readonly number[]): number => Math.sqrt(dot(v, v));
  const det =
    a[0] * (b[1] * c[2] - b[2] * c[1]) +
    a[1] * (b[2] * c[0] - b[0] * c[2]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  const [la, lb, lc] = [len(a), len(b), len(c)];
  const den = la * lb * lc + dot(a, b) * lc + dot(a, c) * lb + dot(b, c) * la;
  return dmath.atan2(det, den) / (2 * Math.PI);
}

const dot = (a: readonly number[], b: readonly number[]): number =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);

export interface ShellWinding {
  /** Shells: triangles joined across shared edges. */
  readonly shells: number;
  /** Shells wound against their nesting (an outer body inward, or a cavity outward). */
  readonly inverted: number;
}

/**
 * Per closed shell (`shellOf[t]`: its root triangle, −1 for a dead triangle): its signed volume
 * and its depth (how many other shells contain it, by winding number at one of its corners).
 * Even depth must enclose a positive volume, odd depth (a cavity) a negative one.
 */
export function shellWinding(
  P: ArrayLike<number>,
  I: ArrayLike<number>,
  shellOf: Int32Array,
): ShellWinding {
  const tris = new Map<number, number[]>();
  for (let t = 0; t < shellOf.length; t++) {
    const s = shellOf[t] ?? -1;
    if (s < 0) continue;
    const of = tris.get(s);
    if (of) of.push(t);
    else tris.set(s, [t]);
  }
  const list = [...tris.keys()];
  if (list.length === 1)
    return { shells: 1, inverted: signedVolume({ positions: P, indices: I }) > 0 ? 0 : 1 };
  const box = new Map<number, number[]>();
  const volume = new Map<number, number>();
  for (const s of list) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    let v = 0;
    for (const t of tris.get(s) ?? []) {
      v += tet(P, (I[t * 3] ?? 0) * 3, (I[t * 3 + 1] ?? 0) * 3, (I[t * 3 + 2] ?? 0) * 3);
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 3; k++) {
          const x = P[(I[t * 3 + c] ?? 0) * 3 + k] ?? 0;
          b[k] = Math.min(b[k] ?? 0, x);
          b[k + 3] = Math.max(b[k + 3] ?? 0, x);
        }
    }
    box.set(s, b);
    volume.set(s, v);
  }
  const inside = (s: number, q: number): boolean => {
    const [bs, bq] = [box.get(s) ?? [], box.get(q) ?? []];
    for (let k = 0; k < 3; k++)
      if ((bs[k] ?? 0) < (bq[k] ?? 0) || (bs[k + 3] ?? 0) > (bq[k + 3] ?? 0)) return false;
    const p = [0, 1, 2].map((k) => P[(I[s * 3] ?? 0) * 3 + k] ?? 0);
    let w = 0;
    for (const t of tris.get(q) ?? []) w += windingOf(P, I, t, p);
    return Math.abs(w) > 0.5;
  };
  let inverted = 0;
  for (const s of list) {
    const depth = list.length > 1 ? list.filter((q) => q !== s && inside(s, q)).length : 0;
    const v = volume.get(s) ?? 0;
    if (depth % 2 === 0 ? !(v > 0) : !(v < 0)) inverted++;
  }
  return { shells: list.length, inverted };
}
