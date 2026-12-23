// The big craters on the far rock. Its cells are a metre and a half wide, half a crater: the bowls came out
// as dents without an edge. Under each big crater the mesh is taken off and made anew: a rim of a few
// corners that stand on the rock's own skin, the rest of the rock sewn to it all round, and the floor.

import { dmath, type Field, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import type { Crater } from './body.ts';
import { along, cross, dot, len, norm, type V } from './vec.ts';

/** Corners of a rim. */
const CORNERS = 7;
/** How much further than life the rim stands out and the floor lies in, in radii: far off, the shadow in
 * a bowl is all that tells it from a dent. */
const PROUD = 0.08;
const SUNK = 0.12;
/** How far round a crater's middle the old mesh is taken off, in radii; the first that sews up well. */
const TRIES = [1.25, 1.15, 1.35, 1.05, 1.45, 1.55] as const;
/** How far the rim is turned, in corners, where the first way round leaves a fold. */
const TURNS = [0, 0.33, 0.67] as const;
/** The least that a sewn face looks the way the rock slopes there (a cosine): under this it is a fold. */
const OPEN = 0.27;

/** The far rock being worked on: corners by number, and the triangles between them. */
interface Shell {
  /** Corners of the old mesh; those numbered from here on belong to craters. */
  readonly old: number;
  readonly at: V[];
  readonly color: Vec3[];
  faces: Face[];
}
type Face = readonly [number, number, number];

/** `m`, whose triangles share their corners, with `craters` cut into it; `colour` paints what is new. */
export function rimmed(
  m: Mesh,
  craters: readonly Crater[],
  field: Field,
  colour: (p: Vec3, n: Vec3) => Vec3,
): Mesh {
  const read = (a: Float32Array, v: number): V => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  const n = m.positions.length / 3;
  const shell: Shell = {
    old: n,
    at: Array.from({ length: n }, (_, v) => read(m.positions, v)),
    color: Array.from({ length: n }, (_, v) => read(m.colors, v)),
    faces: Array.from({ length: m.indices.length / 3 }, (_, t) => [
      m.indices[t * 3] ?? 0,
      m.indices[t * 3 + 1] ?? 0,
      m.indices[t * 3 + 2] ?? 0,
    ]),
  };
  const tries = TRIES.flatMap((share) => TURNS.map((turned) => ({ share, turned })));
  // The first that fits.
  for (const c of craters) tries.some((t) => cutInto(shell, c, t, field, colour));
  // Corners that no face uses any more are left out.
  const used = [...new Set(shell.faces.flat())].sort((a, b) => a - b);
  const place = new Map(used.map((v, i) => [v, i]));
  return {
    positions: Float32Array.from(used.flatMap((v) => shell.at[v] ?? [])),
    normals: new Float32Array(used.length * 3),
    colors: Float32Array.from(used.flatMap((v) => shell.color[v] ?? [])),
    uvs: Float32Array.from(used.flatMap(() => [m.uvs[0] ?? 0, m.uvs[1] ?? 0])),
    indices: Uint32Array.from(shell.faces.flat().map((v) => place.get(v) ?? 0)),
  };
}

/** How far the far rock may stand over the highest place of the near one's skin and under its lowest, m. */
const OVER = 0.06;

/** `m` no higher than the rock one sees up close: `field` is its skin. With a crater's rim on top and the growth
 * of its coarse cells under it, it stood up to 0.7 m higher from afar. */
export function reined(m: Mesh, field: Field, gradient: (p: Vec3) => V): Mesh {
  const positions = new Float32Array(m.positions);
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    let p: V = [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0];
    // The place of the near skin that this corner stands over.
    for (let k = 0; k < 4; k++) p = along(p, gradient(p), -field(p));
    [low, high] = [Math.min(low, p[2]), Math.max(high, p[2])];
  }
  for (let i = 2; i < positions.length; i += 3)
    positions[i] = Math.min(high + OVER, Math.max(low - OVER, positions[i] ?? 0));
  return { ...m, positions };
}

/** Cuts one crater in, if the mesh round it can be sewn to its rim without a fold. */
function cutInto(
  s: Shell,
  c: Crater,
  { share, turned }: { readonly share: number; readonly turned: number },
  field: Field,
  colour: (p: Vec3, n: Vec3) => Vec3,
): boolean {
  const e1 = norm(cross(c.n, Math.abs(c.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const e2 = cross(c.n, e1);
  /** A corner in the crater's own frame: across it, and out of it. */
  const over = (v: number): V => {
    const q = along(s.at[v] ?? c.at, c.at, -1);
    return [dot(q, e1), dot(q, e2), dot(q, c.n)];
  };
  const under = new Set(
    s.at.flatMap((_, v) => {
      const [x, y, up] = over(v);
      return len(x, y, 0) < share * c.r && Math.abs(up) < 1.3 * c.r ? [v] : [];
    }),
  );
  // A smaller crater never bites into a bigger one's rim: far off, both would be lost.
  if ([...under].some((v) => v >= s.old)) return false;
  const off = s.faces.filter((f) => f.some((v) => under.has(v)));
  const edge = loopOf(off);
  if (!edge || edge.some((v) => under.has(v))) return false;
  const turn = (v: number): number => {
    const [x, y] = over(v);
    return dmath.atan2(y, x);
  };
  // The edge must go round the crater once.
  const round = edge.reduce((sum, v, i) => {
    const d = (turn(edge[(i + 1) % edge.length] ?? v) - turn(v)) / (2 * Math.PI);
    return sum + d - Math.round(d);
  }, 0);
  if (Math.round(round) !== 1) return false;

  const start = turn(edge[0] ?? 0);
  const corners = Array.from({ length: CORNERS }, (_, k): V | undefined => {
    const a = start + (2 * Math.PI * (k + turned)) / CORNERS;
    const out = along(along([0, 0, 0], e1, dmath.cos(a)), e2, dmath.sin(a));
    return skin(field, c, along(c.at, out, c.r), PROUD);
  });
  const all = [...corners, skin(field, c, c.at, -SUNK)].flatMap((p) => (p ? [p] : []));
  if (all.length < CORNERS + 1) return false;

  const first = s.at.length;
  const get = (v: number): V => s.at[v] ?? all[v - first] ?? [0, 0, 0];
  const rim = (k: number): number => first + (k % CORNERS);
  /** How far a face is from lying on the rock: its area, and more of it the more it turns off the
   * rock's own slope. */
  const slope = (p: V): V => {
    const e = 0.2 * c.r;
    return norm([
      field([p[0] + e, p[1], p[2]]) - field([p[0] - e, p[1], p[2]]),
      field([p[0], p[1] + e, p[2]]) - field([p[0], p[1] - e, p[2]]),
      field([p[0], p[1], p[2] + e]) - field([p[0], p[1], p[2] - e]),
    ]);
  };
  const cost = (face: Face): number => {
    const [a, b, d] = [get(face[0]), get(face[1]), get(face[2])];
    const n = cross(along(b, a, -1), along(d, a, -1));
    const size = len(...n);
    if (size < 1e-6) return Infinity;
    const lies =
      dot(
        n,
        slope([(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, (a[2] + b[2] + d[2]) / 3]),
      ) / size;
    return lies < OPEN ? Infinity : size * (1.2 - lies);
  };
  const sewn = seam(edge, rim, cost);
  if (!sewn) return false;
  for (let k = 0; k < CORNERS; k++) sewn.push([rim(k), rim(k + 1), first + CORNERS]);
  const gone = new Set(off);
  s.faces = [...s.faces.filter((f) => !gone.has(f)), ...sewn];
  for (const p of all) {
    s.at.push(p);
    s.color.push(colour(p, c.n));
  }
  return true;
}

/** The band of faces between a patch's edge and the rim that lies best on the rock, or nothing if every one
 * has a fold: from one corner of each, a step along the edge or along the rim makes the next face. */
function seam(
  edge: readonly number[],
  rim: (k: number) => number,
  cost: (face: Face) => number,
): Face[] | undefined {
  const on = (i: number): number => edge[i % edge.length] ?? 0;
  const best = new Map<string, { readonly sum: number; readonly faces: Face[] }>();
  for (let i = 0; i <= edge.length; i++)
    for (let k = 0; k <= CORNERS; k++) {
      if (i + k === 0) {
        best.set('0,0', { sum: 0, faces: [] });
        continue;
      }
      const ways = [
        { from: best.get(`${i - 1},${k}`), face: [on(i - 1), on(i), rim(k)] as const },
        { from: best.get(`${i},${k - 1}`), face: [on(i), rim(k), rim(k - 1)] as const },
      ].flatMap(({ from, face }) =>
        from ? [{ sum: from.sum + cost(face), faces: [...from.faces, face] }] : [],
      );
      const least = ways.reduce((a, b) => (b.sum < a.sum ? b : a), ways[0] ?? NONE);
      if (least.sum < Infinity) best.set(`${i},${k}`, least);
    }
  return best.get(`${edge.length},${CORNERS}`)?.faces;
}
const NONE = { sum: Infinity, faces: [] as Face[] };

/** The edge of a patch of faces, the way round that its faces go, or nothing if it is not one loop. */
function loopOf(patch: readonly Face[]): number[] | undefined {
  const sides = new Set(patch.flatMap(([a, b, c]) => [`${a},${b}`, `${b},${c}`, `${c},${a}`]));
  const next = new Map<number, number>();
  let open = 0;
  for (const [a, b, c] of patch)
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const)
      if (!sides.has(`${q},${p}`)) {
        next.set(p, q);
        open++;
      }
  const [from] = next.keys();
  if (from === undefined) return undefined;
  const loop = [from];
  for (let v = next.get(from); v !== from; v = next.get(v)) {
    if (v === undefined || loop.length > open) return undefined;
    loop.push(v);
  }
  return loop.length === open ? loop : undefined;
}

/** The rock's skin over a place in a crater's plane, `more` radii further out, or nothing near it. */
function skin(field: Field, c: Crater, p: V, more: number): V | undefined {
  let hi = 1.2 * c.r;
  let lo = hi;
  while (field(along(p, c.n, lo)) > 0) {
    hi = lo;
    lo -= 0.1 * c.r;
    if (lo < -1.6 * c.r) return undefined;
  }
  for (let i = 0; i < 20; i++) {
    const h = (hi + lo) / 2;
    if (field(along(p, c.n, h)) > 0) hi = h;
    else lo = h;
  }
  return along(p, c.n, lo + more * c.r);
}
