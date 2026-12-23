// One piece of cloth on the bust's form (form.ts) as a clean quad grid: its edges are curves in the
// chart (a neckline, a hem, an open front), it stands its own thickness off what lies under it, and
// every free edge rolls over into a hem with a wall you can see. Folds, quilting and seams are
// relief along its normal. A voxel sculpt of the same cloth has edges as ragged as its cells and
// 2 mm of roll at most (they read as melted); a grid keeps the edge a line at every LOD.

import { dmath, type Mesh, MeshBuilder } from '@developerz.ai/ts23d';
import { add, cross, dot, mul, norm, sub, type V } from '../kit.ts';
import type { Form } from './form.ts';

/** A point of a piece of cloth: where it is on the chart and in space, and its relief there. */
export interface ClothPoint {
  readonly a: number;
  readonly t: number;
  readonly p: V;
  readonly n: V;
  /** Relief at the point, metres. */
  readonly h: number;
  /** Metres to the nearest free edge, along the chart. */
  readonly edge: number;
}

export interface ClothSpec {
  /** Its upper and lower edge: way down the form at each angle. */
  readonly top: (a: number) => number;
  readonly bottom: (a: number) => number;
  /** Its side edges, as angles by the share of the way down it (0 … 1). Omit both for a closed
   *  ring; one alone runs to the back seam (∓π), a free edge there too. */
  readonly from?: (s: number) => number;
  readonly to?: (s: number) => number;
  /** Outer face, metres off the form. */
  readonly lift: number | ((a: number, t: number) => number);
  /** The hem's thickness, metres. */
  readonly thick: number;
  /** How deep the edges tuck in under themselves (default 3 mm past the thickness). */
  readonly tuck?: number;
  readonly relief?: (a: number, t: number, p: V) => number;
  readonly color: (q: ClothPoint) => V;
  /** Quads round and down. */
  readonly size: readonly [number, number];
}

export type OnCloth = (a: number, t: number) => { readonly p: V; readonly n: V };

/** The outer face of a piece of cloth at a point of the chart (for trims and fittings on it). */
/** The share of its relief a grid holds. (Folds it is too coarse for come out as random dents,
 *  through what lies under it.) */
const held = (size: ClothSpec['size']): number => (size[0] < 40 && size[1] < 12 ? 0.25 : 1);

export function faceOf(
  form: Form,
  c: Pick<ClothSpec, 'lift' | 'relief'> & Partial<Pick<ClothSpec, 'size'>>,
  more = 0,
): OnCloth {
  const drape = c.size ? held(c.size) : 1;
  return (a, t) => {
    const n = form.normal(a, t);
    const p = form.at(a, t);
    const lift = typeof c.lift === 'number' ? c.lift : c.lift(a, t);
    return { p: add(p, mul(n, lift + drape * (c.relief?.(a, t, p) ?? 0) + more)), n };
  };
}

type Ring = readonly [number, number];
/** The hem's rings past an edge: out along it and down from the face, in thicknesses (the last goes
 *  down to the tuck). A coarse grid rolls its hem in fewer. */
const HEM: readonly Ring[] = [
  [0.62, 0.22],
  [1, 0.95],
  [0.9, 0],
];
const hemOf = (cols: number): readonly Ring[] => HEM.slice(cols < 40 ? 2 : cols < 90 ? 1 : 0);

export function clothPatch(form: Form, c: ClothSpec): Mesh {
  const [cols, rows] = c.size;
  const open = c.from !== undefined || c.to !== undefined;
  const tuck = c.tuck ?? c.thick + 0.003;
  const nu = open ? cols + 1 : cols;
  const coord = (i: number, j: number): [number, number] => {
    const s = j / rows;
    const a0 = c.from?.(s) ?? -Math.PI;
    const a1 = c.to?.(s) ?? Math.PI;
    const a = a0 + ((a1 - a0) * i) / cols;
    const top = c.top(a);
    return [a, top + (c.bottom(a) - top) * s];
  };
  const drape = held(c.size);
  const P: V[] = [];
  const Q: { a: number; t: number; h: number; edge: number }[] = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < nu; i++) {
      const [a, t] = coord(i, j);
      const base = form.at(a, t);
      const h = drape * (c.relief?.(a, t, base) ?? 0);
      const lift = typeof c.lift === 'number' ? c.lift : c.lift(a, t);
      P.push(add(base, mul(form.normal(a, t), lift + h)));
      Q.push({ a, t, h, edge: Number.POSITIVE_INFINITY });
    }
  const col = (i: number): number => (open ? Math.min(nu - 1, Math.max(0, i)) : (i + nu) % nu);
  const row = (j: number): number => Math.min(rows, Math.max(0, j));
  const at = (i: number, j: number): V => P[row(j) * nu + col(i)] ?? [0, 0, 0];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i < nu; i++) {
      const q = Q[j * nu + i];
      const p = at(i, j);
      if (!q) continue;
      const far = [at(i, 0), at(i, rows), ...(open ? [at(0, j), at(nu - 1, j)] : [])];
      q.edge = Math.min(...far.map((e) => dmath.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2])));
    }
  const mb = new MeshBuilder();
  const put: V[] = [];
  const hem = hemOf(cols);
  const E = hem.length;
  const [i0, i1] = open ? [-E, nu - 1 + E] : [0, nu - 1];
  const wide = i1 - i0 + 1;
  for (let j = -E; j <= rows + E; j++)
    for (let i = i0; i <= i1; i++) {
      const [ci, cj] = [col(i), row(j)];
      const p = at(ci, cj);
      const down = sub(at(ci, cj + 1), at(ci, cj - 1));
      const round = sub(at(ci + 1, cj), at(ci - 1, cj));
      const n = norm(cross(down, round));
      // How far past each edge this vertex is, in hem rings.
      const ej = j < 0 ? -j : j > rows ? j - rows : 0;
      const ei = !open ? 0 : i < 0 ? -i : i > nu - 1 ? i - nu + 1 : 0;
      const q = Q[cj * nu + ci] ?? { a: 0, t: 0, h: 0, edge: 0 };
      let pos = p;
      let nn = n;
      if (ej > 0 || ei > 0) {
        const flat = (v: V): V => norm(sub(v, mul(n, dot(v, n))));
        const dv = mul(flat(down), j < 0 ? -1 : 1);
        const du = mul(flat(round), i < 0 ? -1 : 1);
        const hj = hem[ej - 1] ?? [0, 0];
        const hi = hem[ei - 1] ?? [0, 0];
        const deep = Math.max(ej, ei) === E ? tuck : Math.max(hj[1], hi[1]) * c.thick;
        pos = add(add(p, mul(dv, hj[0] * c.thick)), mul(du, hi[0] * c.thick));
        pos = add(pos, mul(n, -deep));
        const out = add(ej > 0 ? dv : [0, 0, 0], ei > 0 ? du : [0, 0, 0]);
        const turn = Math.max(ej, ei) === 1 ? 0.9 : 6;
        nn = norm(add(n, mul(norm(out), turn)));
      }
      const color = c.color({ ...q, p: pos, n: nn, edge: ej + ei > 0 ? 0 : q.edge });
      mb.vertex({ p: pos, n: nn, uv: [0, 0], color });
      put.push(pos);
    }
  // (Split along the diagonal that bends less: cut all one way, a fold that ran against the cut was
  // a sawtooth, and the two sides of a bust did not match.)
  const quad = (a: number, b: number, c: number, d: number): void => {
    const [p, q, r, s] = [put[a], put[b], put[c], put[d]];
    if (!p || !q || !r || !s) return;
    const face = (u: V, v: V, w: V): V => norm(cross(sub(v, u), sub(w, u)));
    const one = dot(face(p, q, r), face(p, r, s));
    const other = dot(face(p, q, s), face(q, r, s));
    if (one >= other - 1e-9) mb.quad(a, b, c, d);
    else mb.quad(b, c, d, a);
  };
  const id = (i: number, j: number): number => (j + E) * wide + (open ? i - i0 : (i + nu) % nu);
  for (let j = -E; j < rows + E; j++)
    for (let i = i0; i < (open ? i1 : i1 + 1); i++)
      quad(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i + 1, j));
  return mb.build();
}
