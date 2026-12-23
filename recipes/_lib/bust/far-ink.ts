// Shapes drawn on a far head's mesh: a triangle that a shape's outline crosses is cut along it, then
// each triangle takes one flat colour (no triangle fades from a lip into skin). Used for the mouth,
// the lips and the brows a 2 cm cell cannot hold (face-forms.ts `farInk`).

import { dmath, type Mesh } from '@developerz.ai/ts23d';
import type { FarInk } from './face-forms.ts';
import type { V } from './kit.ts';

/** A mesh being grown: its vertex arrays, and a new vertex on the edge a → b of the source. */
function grower(m: Mesh) {
  const pos: number[] = Array.from(m.positions);
  const nor: number[] = Array.from(m.normals);
  const uv: number[] = Array.from(m.uvs);
  const col: number[] = Array.from(m.colors);
  const v3 = (a: ArrayLike<number>, i: number): V => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const mix3 = (a: V, b: V, t: number): V => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const unit = (a: V): V => {
    const l = dmath.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const at = (a: number, b: number, t: number): { p: V; n: V; c: V } => ({
    p: mix3(v3(m.positions, a), v3(m.positions, b), t),
    n: unit(mix3(v3(m.normals, a), v3(m.normals, b), t)),
    c: mix3(v3(m.colors, a), v3(m.colors, b), t),
  });
  return {
    col,
    at,
    position: (i: number): V => v3(m.positions, i),
    normal: (i: number): V => v3(m.normals, i),
    /** Appends the vertex `t` along a → b (colour `c`, default the edge's own) and returns it. */
    add(a: number, b: number, t: number, c?: V): number {
      const v = at(a, b, t);
      pos.push(...v.p);
      nor.push(...v.n);
      col.push(...(c ?? v.c));
      uv.push(
        (m.uvs[a * 2] ?? 0) + ((m.uvs[b * 2] ?? 0) - (m.uvs[a * 2] ?? 0)) * t,
        (m.uvs[a * 2 + 1] ?? 0) + ((m.uvs[b * 2 + 1] ?? 0) - (m.uvs[a * 2 + 1] ?? 0)) * t,
      );
      return pos.length / 3 - 1;
    },
    mesh: (indices: number[]): Mesh => ({
      ...m,
      positions: new Float32Array(pos),
      normals: new Float32Array(nor),
      uvs: new Float32Array(uv),
      colors: new Float32Array(col),
      indices: new Uint32Array(indices),
    }),
  };
}

/**
 * `m` sliced along the curve `phi` = 0 on its surface, wherever `within` holds at the crossing
 * (it is also given a point just back on the edge's negative side, 4 % of the edge):
 * every triangle edge whose ends lie on opposite sides gets a vertex where `phi` changes sign
 * (bisected, never nearer a corner than 8 % of the edge: no sliver), and its triangles are cut
 * in two or three through it. Whether an edge is cut depends on the edge alone, so both
 * triangles on it agree and the surface stays closed. Nothing is recoloured: a slice only gives
 * a far mesh the edges a drawn feature needs, however thin it is against the mesh's cell.
 */
export function slice(
  m: Mesh,
  phi: (p: V, n: V) => number,
  within: (p: V, n: V, inside: { readonly p: V; readonly n: V }) => boolean,
): Mesh {
  const g = grower(m);
  const nv = m.positions.length / 3;
  const side = Uint8Array.from({ length: nv }, (_, i) =>
    phi(g.position(i), g.normal(i)) < 0 ? 1 : 0,
  );
  const cuts = new Map<number, number>();
  const cut = (a: number, b: number): number => {
    if (side[a] === side[b]) return -1;
    const key = a < b ? a * nv + b : b * nv + a;
    const hit = cuts.get(key);
    if (hit !== undefined) return hit;
    // (From the same end for both triangles on the edge, even when their vertices are doubled.)
    const [u, w] = side[a] ? [a, b] : [b, a];
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 8; i++) {
      const t = (lo + hi) / 2;
      const q = g.at(u, w, t);
      if (phi(q.p, q.n) < 0) lo = t;
      else hi = t;
    }
    // (Asked where the curve is; only the vertex keeps clear of the corners.)
    const t = (lo + hi) / 2;
    const q = g.at(u, w, t);
    const drawn = within(q.p, q.n, g.at(u, w, Math.max(0, t - 0.04)));
    const v = drawn ? g.add(u, w, Math.min(0.92, Math.max(0.08, t))) : -1;
    cuts.set(key, v);
    return v;
  };
  const out: number[] = [];
  for (let f = 0; f < m.indices.length; f += 3) {
    const t = [m.indices[f] ?? 0, m.indices[f + 1] ?? 0, m.indices[f + 2] ?? 0];
    const e = [0, 1, 2].map((k) => cut(t[k] ?? 0, t[(k + 1) % 3] ?? 0));
    const n = e.filter((v) => v >= 0).length;
    // (Rotated so the pattern starts at a cut edge: a, ab, b, bc, c.)
    const r =
      n === 2
        ? e.findIndex((v, k) => v >= 0 && (e[(k + 1) % 3] ?? -1) >= 0)
        : Math.max(
            0,
            e.findIndex((v) => v >= 0),
          );
    const [a = 0, b = 0, c = 0] = [t[r], t[(r + 1) % 3], t[(r + 2) % 3]];
    const [ab = -1, bc = -1] = [e[r], e[(r + 1) % 3]];
    if (n === 0) out.push(a, b, c);
    else if (n === 1) out.push(a, ab, c, ab, b, c);
    else out.push(ab, b, bc, a, ab, bc, a, bc, c);
  }
  return out.length === m.indices.length ? m : g.mesh(out);
}

/** How far toward two of its corners a triangle must lie inside a shape to be part of it. */
const NEAR = 0.3;

/** The ink of a triangle, from its centre's and those toward its corners: none unless the centre and
 *  two of the others lie in a shape (a long triangle that only passes through a brow is not brow);
 *  where two shapes meet, the one most of them lie in, and the centre's when they are even. */
function inkOf(centre: V | undefined, corners: readonly (V | undefined)[]): V | undefined {
  const inside = corners.filter((c) => c !== undefined);
  if (!centre || inside.length < 2) return undefined;
  const votes = (c: V): number =>
    [centre, ...inside].filter((o) => o.every((x, k) => x === c[k])).length;
  return inside.reduce((best, c) => (votes(c) > votes(best) ? c : best), centre);
}

/** `m` with every triangle in a shape (`inkOf`) in that one flat colour, on corners of its own: its
 *  neighbours keep theirs, so the shape's edge is the mesh's edge. */
function tinted(m: Mesh, colour: (p: V) => V | undefined): Mesh {
  const g = grower(m);
  const out: number[] = [];
  for (let f = 0; f < m.indices.length; f += 3) {
    const t = [m.indices[f] ?? 0, m.indices[f + 1] ?? 0, m.indices[f + 2] ?? 0];
    const p = t.map(g.position);
    const mean = (k: 0 | 1 | 2): number => p.reduce((s, q) => s + q[k], 0) / 3;
    const c: V = [mean(0), mean(1), mean(2)];
    const near = (q: V): V => [
      c[0] + (q[0] - c[0]) * NEAR,
      c[1] + (q[1] - c[1]) * NEAR,
      c[2] + (q[2] - c[2]) * NEAR,
    ];
    const ink = inkOf(
      colour(c),
      p.map((q) => colour(near(q))),
    );
    out.push(...(ink ? t.map((v) => g.add(v, v, 0, ink)) : t));
  }
  return g.mesh(out);
}

/** A far head with its ink (face-forms.ts `farInk`): sliced along each drawn outline, then
 *  every triangle inside a shape in that shape's flat colour (D615). */
export function inked(m: Mesh, ink: FarInk): Mesh {
  return tinted(
    ink.cuts.reduce((mesh, c) => slice(mesh, c.phi, c.within), m),
    ink.colour,
  );
}
