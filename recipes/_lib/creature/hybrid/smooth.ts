// Tears and rags in a model's surface smoothed out where a weight says so, on every LOD: the
// triangles, UVs and maps stay, the vertices move, and their bone weights are averaged with them
// (a point that moves and keeps its old bones tears away from its neighbours in a clip).
// A place moves by the same distance whatever the LOD's density, because the passes are counted
// in metres, not in edges.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';

export interface Smooth {
  /** 0..1 per position. */
  readonly where: (p: Vec3) => number;
  /** Bumps up to about this many metres across go. */
  readonly radius: number;
  /** Move only along the folded rim of a thin sheet, vertex to vertex: a torn edge keeps its
   *  course and loses its teeth. */
  readonly rim?: boolean;
}

/** Cosine between the two faces of an edge below which it is the rim of a sheet: a voxel shell
 *  turns its rim in two or three steps of 40 to 60 degrees, never in one. */
const FOLD = 0.8;
/** The least an edge keeps of its length: shorter, triangles collapse to slivers. */
const KEEP = 0.35;

/** A point as the passes see it: x, y, z, then, where they reach it, its share of every bone there. */
type State = readonly number[];

export function smoothMesh(mesh: Mesh, o: Smooth): Mesh {
  const { ids, places } = welded(mesh);
  const weight = places.map((p) => o.where(place(p)));
  const all = neighbours(mesh, ids, places, weight, false);
  const links = o.rim ? neighbours(mesh, ids, places, weight, true) : all;
  const { at, bones } = shared(mesh, ids, places, links, weight);
  let now: readonly State[] = at;
  for (let n = passes(at, links, o.radius); n > 0; n--) {
    let next = step(now, links, weight, 0.5);
    // Taubin's push back for what the first step shrank. A rim is a line, not a solid: it has no
    // volume to lose, and the push would keep its teeth.
    if (!o.rim) next = step(next, links, weight, -0.52);
    const [was, then] = [now, next];
    const crushed = (i: number) =>
      (all[i] ?? []).some((j) => far(then[i], then[j]) < KEEP * far(at[i], at[j]));
    now = next.map((p, i) => (weight[i] && crushed(i) ? (was[i] ?? p) : p));
  }
  // As the mesh will hold it: a pull lost in the rounding to 32 bits is no move.
  const moved = at.map((p, i) => place(now[i]).some((c, k) => Math.fround(c) !== p[k]));
  const positions = mesh.positions.slice();
  for (const [v, id] of ids.entries()) if (moved[id]) positions.set(place(now[id]), v * 3);
  return {
    ...mesh,
    positions,
    normals: turned(mesh, ids, now, weight, moved),
    ...skinned(mesh, ids, now, bones, moved),
  };
}

interface Weld {
  /** Vertex → welded point (a UV seam splits one point into several vertices). */
  readonly ids: readonly number[];
  readonly places: readonly State[];
}

function welded({ positions: P }: Mesh): Weld {
  const known = new Map<string, number>();
  const places: State[] = [];
  const ids: number[] = [];
  for (let v = 0; v < P.length / 3; v++) {
    const p = [P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0];
    const key = p.map((c) => Math.round(c * 1e5)).join();
    const id = known.get(key) ?? places.length;
    ids.push(id);
    if (id < places.length) continue;
    known.set(key, id);
    places.push(p);
  }
  return { ids, places };
}

/** The points the passes read (the weighted ones and their neighbours) with their bone shares, one
 *  number per bone that holds any of them; every other point stays a bare place. */
function shared(
  { joints, weights }: Mesh,
  ids: readonly number[],
  places: readonly State[],
  links: readonly number[][],
  weight: readonly number[],
): { at: readonly State[]; bones: readonly number[] } {
  const read = weight.map((w, i) => w !== 0 || (links[i] ?? []).some((q) => weight[q]));
  /** Welded point → the first vertex on it, whose bones it takes. */
  const first = new Map<number, number>();
  for (const [v, id] of ids.entries()) if (read[id] && !first.has(id)) first.set(id, v);
  const own = (v: number): (readonly [number, number])[] =>
    joints ? [0, 1, 2, 3].map((k) => [joints[v * 4 + k] ?? 0, weights?.[v * 4 + k] ?? 0]) : [];
  const held = [...first.values()].flatMap((v) => own(v).flatMap(([j, w]) => (w ? [j] : [])));
  const bones = [...new Set(held)].sort((a, b) => a - b);
  const slot = new Map(bones.map((j, k) => [j, k]));
  const at = places.map((p, id) => {
    const v = first.get(id);
    if (v === undefined) return p;
    const share = new Array<number>(bones.length).fill(0);
    for (const [j, w] of own(v)) {
      const k = slot.get(j);
      if (k !== undefined) share[k] = (share[k] ?? 0) + w;
    }
    return [...p, ...share];
  });
  return { at, bones };
}

/** The points each weighted point is pulled between: all its neighbours, or those along the rim. */
function neighbours(
  m: Mesh,
  ids: readonly number[],
  at: readonly State[],
  weight: readonly number[],
  rim: boolean,
): number[][] {
  const edges = new Map<string, { ends: readonly [number, number]; faces: Vec3[] }>();
  eachFace(m, ids, (a, b, c) => {
    if (!weight[a] && !weight[b] && !weight[c]) return;
    const n = unit(facing(at, a, b, c));
    for (const ends of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = `${Math.min(...ends)},${Math.max(...ends)}`;
      const edge = edges.get(key) ?? { ends, faces: [] };
      edge.faces.push(n);
      edges.set(key, edge);
    }
  });
  const links: number[][] = at.map(() => []);
  for (const {
    ends: [p, q],
    faces: [f, g],
  } of edges.values()) {
    if (rim && !(f && g && dot(f, g) < FOLD)) continue;
    links[p]?.push(q);
    links[q]?.push(p);
  }
  return links;
}

/** Passes that carry a move `radius` metres along the mesh's own edges. */
function passes(at: readonly State[], links: readonly number[][], radius: number): number {
  const lengths = links.flatMap((qs, p) => qs.map((q) => far(at[p], at[q])));
  if (lengths.length === 0) return 0;
  const edges = (radius * lengths.length) / lengths.reduce((s, l) => s + l, 0);
  return Math.min(200, Math.ceil(edges * edges));
}

const step = (
  at: readonly State[],
  links: readonly number[][],
  weight: readonly number[],
  rate: number,
): readonly State[] =>
  at.map((p, i) => {
    const near = links[i] ?? [];
    const w = (weight[i] ?? 0) * rate;
    if (w === 0 || near.length < 2) return p;
    return p.map(
      (c, k) => c * (1 - w) + (near.reduce((s, q) => s + (at[q]?.[k] ?? 0), 0) * w) / near.length,
    );
  });

/** Fresh area-weighted normals where a point or a face at it moved; the file's own elsewhere. */
function turned(
  m: Mesh,
  ids: readonly number[],
  at: readonly State[],
  weight: readonly number[],
  moved: readonly boolean[],
): Float32Array {
  const sums: Vec3[] = at.map(() => [0, 0, 0]);
  const turns = moved.slice();
  eachFace(m, ids, (a, b, c) => {
    if (moved[a] || moved[b] || moved[c]) for (const p of [a, b, c]) turns[p] = true;
    const n = facing(at, a, b, c);
    for (const p of [a, b, c]) sums[p] = mix(sums[p] ?? n, 1, n, 1);
  });
  const normals = m.normals.slice();
  for (const [v, id] of ids.entries()) {
    const k = turns[id] ? (weight[id] ?? 0) : 0;
    const n: Vec3 = sums[id] ?? [0, 0, 0];
    if (k === 0 || dot(n, n) === 0) continue;
    const was: Vec3 = [normals[v * 3] ?? 0, normals[v * 3 + 1] ?? 0, normals[v * 3 + 2] ?? 0];
    normals.set(unit(mix(was, 1 - k, unit(n), k)), v * 3);
  }
  return normals;
}

/** The four strongest bones of every point that moved, summing to 1. */
function skinned(
  m: Mesh,
  ids: readonly number[],
  at: readonly State[],
  bones: readonly number[],
  moved: readonly boolean[],
): Pick<Mesh, 'joints' | 'weights'> {
  if (!m.joints || !m.weights) return {};
  const [joints, weights] = [m.joints.slice(), m.weights.slice()];
  for (const [v, id] of ids.entries()) {
    if (!moved[id]) continue;
    const top = (at[id] ?? [])
      .slice(3)
      .flatMap((w, k) => (w > 0 ? [{ w, j: bones[k] ?? 0 }] : []))
      .sort((p, q) => q.w - p.w || p.j - q.j)
      .slice(0, 4);
    const sum = top.reduce((s, { w }) => s + w, 0) || 1;
    for (let k = 0; k < 4; k++) {
      const { w, j } = top[k] ?? { w: 0, j: 0 };
      joints[v * 4 + k] = j;
      weights[v * 4 + k] = w / sum;
    }
  }
  return { joints, weights };
}

function eachFace(
  m: Mesh,
  ids: readonly number[],
  visit: (a: number, b: number, c: number) => void,
): void {
  const id = (i: number) => ids[m.indices[i] ?? 0] ?? 0;
  for (let t = 0; t < m.indices.length; t += 3) visit(id(t), id(t + 1), id(t + 2));
}

const place = (s: State = []): Vec3 => [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0];
const mix = (a: Vec3, p: number, b: Vec3, q: number): Vec3 => [
  a[0] * p + b[0] * q,
  a[1] * p + b[1] * q,
  a[2] * p + b[2] * q,
];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const far = (a?: State, b?: State): number => {
  const d = mix(place(a), 1, place(b), -1);
  return Math.sqrt(dot(d, d));
};
const unit = (a: Vec3): Vec3 => {
  const l = Math.sqrt(dot(a, a)) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** A triangle's normal, as long as twice its area. */
const facing = (at: readonly State[], a: number, b: number, c: number): Vec3 => {
  const from = place(at[a]);
  const [u, v] = [mix(place(at[b]), 1, from, -1), mix(place(at[c]), 1, from, -1)];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};
