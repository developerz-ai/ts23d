// Closes open shells, so that they have a volume. The edges no neighbour uses run in loops, the rims;
// each rim gets a cap, and the shell with its caps is as closed as any other: a tube without ends is
// the bar it looks like from outside, whichever way it lies, and nothing fills the air between two
// pieces that a hull around both would. A flat rim is capped flat. A bent one (a box without its back
// AND its underside) takes the triangulation of least area, a soap film, blown out a little: at equal
// area the film that leaves the shell more room wins, so the box gets its two faces back and not the
// slope between them. What is mostly opening is no outside of a solid: a flat sheet and a band (a hoop,
// the flange of a wheel) enclose nothing. Barequet & Sharir, "Filling gaps in the boundary of a polyhedron" (1995).

import { add, cross, dot, length, scale, sub, type Vec3 } from '../core/index.ts';
import type { Tri } from './occupancy.ts';

/** The film is searched between this many corners of a rim (its cost grows with the cube). */
const FILM_MAX = 64;
/** Triangles are flat when no point is further off their plane than the grid shells are welded on, and
 *  than 32-bit coordinates this far out can say (per metre from the origin). */
const GRID = 1e-5;
const ROUNDING = 5e-7;
/** A shell is a band when its openings are this many times its own area: a ring lower than a third of
 *  its width. A cube without some of its faces stays at 1.2 or below. */
const BAND = 1.5;

const area = (tris: readonly Tri[]): number =>
  tris.reduce((sum, [a, b, c]) => sum + length(cross(sub(b, a), sub(c, a))) / 2, 0);
const signedVolume = (tris: readonly Tri[]): number =>
  tris.reduce((v, [a, b, c]) => v + dot(a, cross(b, c)) / 6, 0);

/** The rims of a shell from its directed edges (`a · verts + b` → uses): every use without a reverse,
 *  turned round (the way a closing face runs) and walked into loops that pass no vertex twice. */
export function rimLoops(directed: ReadonlyMap<number, number>, verts: number): number[][] {
  const next = new Map<number, number[]>();
  for (const [key, n] of directed) {
    const a = Math.floor(key / verts);
    const b = key - a * verts;
    for (let extra = n - (directed.get(b * verts + a) ?? 0); extra > 0; extra--) {
      const to = next.get(b);
      if (to) to.push(a);
      else next.set(b, [a]);
    }
  }
  const loops: number[][] = [];
  for (const start of next.keys()) {
    // As many edges leave a vertex as reach it, so a walk can only end where it began.
    const path = [start];
    const at = new Map([[start, 0]]);
    for (let to = next.get(start)?.pop(); to !== undefined; to = next.get(to)?.pop()) {
      const seen = at.get(to);
      if (seen === undefined) {
        at.set(to, path.length);
        path.push(to);
        continue;
      }
      const loop = path.splice(seen + 1);
      for (const v of loop) at.delete(v);
      loops.push([to, ...loop]);
    }
  }
  return loops;
}

interface Rim {
  readonly points: readonly Vec3[];
  readonly middle: Vec3;
  readonly length: number;
}

function rimOf(points: readonly Vec3[]): Rim {
  const sum = points.reduce(add, [0, 0, 0]);
  const n = points.length;
  return {
    points,
    middle: scale(sum, 1 / n),
    length: points.reduce((l, p, i) => l + length(sub(points[(i + 1) % n] ?? p, p)), 0),
  };
}

const cone = ({ points, middle }: Rim): Tri[] =>
  points.map((p, i): Tri => [middle, p, points[(i + 1) % points.length] ?? p]);

/** Twice the area the triangles cover, as a vector: what two of them cover from both sides is out. */
const covered = (tris: readonly Tri[]): Vec3 =>
  tris.map(([a, b, c]) => cross(sub(b, a), sub(c, a))).reduce(add, [0, 0, 0]);

function areFlat(tris: readonly Tri[]): boolean {
  const [through] = tris[0] ?? [];
  if (!through) return true;
  const normal = covered(tris);
  // Each axis is rounded by its own coordinate: a plate far along X is as thin in Z as at home.
  const far = (k: 0 | 1 | 2): number =>
    tris.reduce((m, t) => t.reduce((n, p) => Math.max(n, Math.abs(p[k])), m), 0);
  const rounding = ([0, 1, 2] as const).reduce<number>(
    (s, k) => s + Math.abs(normal[k]) * far(k),
    0,
  );
  const off = GRID * length(normal) + ROUNDING * rounding;
  // No normal at all is not flat: that is what the walls of a tube add up to.
  return (
    off > 0 && tris.every((t) => t.every((p) => Math.abs(dot(sub(p, through), normal)) <= off))
  );
}

/** Indices of the sharpest corners of a rim, at most `FILM_MAX`, in its order. */
function corners(p: readonly Vec3[]): number[] {
  const all = p.map((_, i) => i);
  if (p.length <= FILM_MAX) return all;
  const bend = p.map((q, i) =>
    length(cross(sub(q, p.at(i - 1) ?? q), sub(p[(i + 1) % p.length] ?? q, q))),
  );
  return all
    .sort((a, b) => (bend[b] ?? 0) - (bend[a] ?? 0) || a - b)
    .slice(0, FILM_MAX)
    .sort((a, b) => a - b);
}

/** The points of a rim between two of its corners, closed to the straight line between those. */
const stretch = (p: readonly Vec3[], from: number, to: number): Tri[] =>
  Array.from({ length: to - from - 1 }, (_, i): Tri => {
    const at = (k: number): Vec3 => p[k % p.length] ?? [0, 0, 0];
    return [at(from), at(from + i + 1), at(from + i + 2)];
  });

/** The triangulation of a bent rim with the least area, less what it adds to the volume on the
 *  `side` the shell encloses, per length of the rim. */
function film(r: Rim, side: number): Tri[] {
  const at = corners(r.points);
  const n = at.length;
  const point = (i: number): Vec3 => r.points[at[i] ?? 0] ?? r.middle;
  const p = at.map((i) => sub(r.points[i] ?? r.middle, r.middle));
  const cost = new Float64Array(n * n);
  const via = new Int32Array(n * n);
  for (let span = 2; span < n; span++)
    for (let i = 0; i + span < n; i++) {
      const k = i + span;
      const [a, c] = [p[i] ?? r.middle, p[k] ?? r.middle];
      let best = Infinity;
      for (let m = i + 1; m < k; m++) {
        const b = p[m] ?? r.middle;
        const twice = cross(sub(b, a), sub(c, a));
        const own = length(twice) / 2 - (side * dot(a, twice)) / (6 * r.length);
        const all = own + (cost[i * n + m] ?? 0) + (cost[m * n + k] ?? 0);
        if (all >= best) continue;
        best = all;
        via[i * n + k] = m;
      }
      cost[i * n + k] = best;
    }
  const out: Tri[] = at.flatMap((from, i) =>
    stretch(r.points, from, at[i + 1] ?? (at[0] ?? 0) + r.points.length),
  );
  const todo: [number, number][] = [[0, n - 1]];
  for (let next = todo.pop(); next; next = todo.pop()) {
    const [i, k] = next;
    if (k - i < 2) continue;
    const m = via[i * n + k] ?? i + 1;
    out.push([point(i), point(m), point(k)]);
    todo.push([i, m], [m, k]);
  }
  return out;
}

/** `tris` with the triangles that close them across their `rims` (loops as `rimLoops` walks them);
 *  nothing for a sheet or a band, which enclose nothing. */
export function filled(tris: readonly Tri[], rims: readonly (readonly Vec3[])[]): Tri[] {
  if (areFlat(tris)) return [];
  const all = rims.map(rimOf);
  const cones = all.map(cone);
  const side = signedVolume(tris) + signedVolume(cones.flat()) < 0 ? -1 : 1;
  let open = 0;
  const caps = all.flatMap((r, i) => {
    const flat = cones[i] ?? [];
    const cap = areFlat(flat) ? flat : film(r, side);
    // The fan over a hollow rim covers more than the rim, and takes it back from the other side.
    open += cap === flat ? length(covered(flat)) / 2 : area(cap);
    return cap;
  });
  return open > BAND * area(tris) ? [] : [...tris, ...caps];
}
