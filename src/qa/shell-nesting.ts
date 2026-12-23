// Does one shell lie wholly inside another? Its corners must, and so must its edges and faces where
// they meet the other's skin: a slab whose corners stand in a wall and whose middle spans the hole
// through it is in plain sight, also when its faces are cut along the rim of that hole.

import { add, cross, dot, length, normalize, scale, sub, type Vec3 } from '../core/index.ts';
import type { Shell } from './connections-shells.ts';
import { type Probe, probeOf } from './contact-probe.ts';
import { pointTriDist2 } from './point-triangle.ts';

/** Corners tried. */
const TRIED = 60;
/** A point this near a skin lies on it, metres: which side a ray finds it on is chance. */
const ON_SKIN = 1e-5;
/** How far beside a line of the host's skin its two sides are asked, metres. */
const BESIDE = 1e-4;

/** How far point P[p..] stands from the plane of the triangle at T[t..], with a sign. */
function above(P: Float32Array, p: number, T: Float32Array, t: number): number {
  const [ax, ay, az] = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0];
  const [ux, uy, uz] = [(T[t + 3] ?? 0) - ax, (T[t + 4] ?? 0) - ay, (T[t + 5] ?? 0) - az];
  const [vx, vy, vz] = [(T[t + 6] ?? 0) - ax, (T[t + 7] ?? 0) - ay, (T[t + 8] ?? 0) - az];
  const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const d = nx * ((P[p] ?? 0) - ax) + ny * ((P[p + 1] ?? 0) - ay) + nz * ((P[p + 2] ?? 0) - az);
  return d / Math.sqrt(nx * nx + ny * ny + nz * nz);
}

/** The point lies in the host or on its skin. */
const holds = (q: Probe, x: number, y: number, z: number): boolean =>
  q.insideAt(x, y, z) || q.distAt(x, y, z, ON_SKIN) <= ON_SKIN;

/** The edge from P[a..] to P[b..] stays in the host: between every two places where it meets the
 *  skin, on a face, an edge or a corner of it, its middle does. `near`: the triangles about it. */
function edgeStays(
  P: Float32Array,
  a: number,
  b: number,
  host: Shell,
  near: readonly number[],
): boolean {
  const H = host.mesh.positions;
  const [ax, ay, az] = [P[a] ?? 0, P[a + 1] ?? 0, P[a + 2] ?? 0];
  const [dx, dy, dz] = [(P[b] ?? 0) - ax, (P[b + 1] ?? 0) - ay, (P[b + 2] ?? 0) - az];
  const meets = [0, 1];
  for (const t of near) {
    const [from, to] = [above(P, a, H, t * 9), above(P, b, H, t * 9)];
    if (!(from * to < 0)) continue;
    const at = from / (from - to);
    const [x, y, z] = [ax + dx * at, ay + dy * at, az + dz * at];
    const k = (i: number): number => H[t * 9 + i] ?? 0;
    const off = pointTriDist2(x, y, z, k(0), k(1), k(2), k(3), k(4), k(5), k(6), k(7), k(8));
    if (off <= ON_SKIN * ON_SKIN) meets.push(at);
  }
  meets.sort((x, y) => x - y);
  return meets.slice(1).every((to, i) => {
    const from = meets[i] ?? 0;
    const m = (from + to) / 2;
    return to - from < 1e-9 || holds(probeOf(host), ax + dx * m, ay + dy * m, az + dz * m);
  });
}

/** The host's triangle at H[t..] meets the face at P[i..] along a line inside it, and beside that
 *  line the face leaves the host: the wall of a hole comes through there, or ends there. */
function leavesAt(P: Float32Array, i: number, host: Shell, t: number): boolean {
  const H = host.mesh.positions;
  const at = (M: Float32Array, k: number): Vec3 => [M[k] ?? 0, M[k + 1] ?? 0, M[k + 2] ?? 0];
  const off = [0, 3, 6].map((k) => {
    const d = above(H, t + k, P, i);
    return Math.abs(d) <= ON_SKIN ? 0 : d;
  });
  // Where its sides come through the plane of the face, and the corners that lie on it. All three
  // on it: the two skins lie on each other, and that is a touch.
  const line = [0, 1, 2].flatMap((k): Vec3[] => {
    const [d, e] = [off[k] ?? 0, off[(k + 1) % 3] ?? 0];
    const [a, b] = [at(H, t + k * 3), at(H, t + ((k + 1) % 3) * 3)];
    if (d === 0) return [a];
    return d * e < 0 ? [add(a, scale(sub(b, a), d / (d - e)))] : [];
  });
  const [from, to] = line;
  if (line.length !== 2 || !from || !to) return false;
  const face = [at(P, i), at(P, i + 3), at(P, i + 6)] as const;
  const normal = normalize(cross(sub(face[1], face[0]), sub(face[2], face[0])));
  /** How far p lies on the inner side of each side of the face. */
  const inner = (p: Vec3): number[] =>
    face.map((a, k) => dot(normalize(cross(normal, sub(face[(k + 1) % 3] ?? a, a))), sub(p, a)));
  const [near, far] = [inner(from), inner(to)];
  let [first, last] = [0, 1];
  near.forEach((d, k) => {
    const e = far[k] ?? 0;
    if (d < 0 && e < 0) last = -1;
    else if (d < 0) first = Math.max(first, d / (d - e));
    else if (e < 0) last = Math.min(last, d / (d - e));
  });
  const way = sub(to, from);
  if ((last - first) * length(way) < ON_SKIN) return false;
  const middle = add(from, scale(way, (first + last) / 2));
  const aside = scale(normalize(cross(normal, way)), BESIDE);
  return [add(middle, aside), sub(middle, aside)].some(
    (p) => inner(p).every((d) => d >= 0) && !holds(probeOf(host), ...p),
  );
}

/** Where a face of `s` comes near the host's skin, all of it stays in the host. */
function facesStay(s: Shell, host: Shell): boolean {
  const P = s.mesh.positions;
  const q = probeOf(host);
  for (let i = 0; i < P.length; i += 9) {
    const [x, y, z] = [0, 1, 2].map((k) => [P[i + k] ?? 0, P[i + 3 + k] ?? 0, P[i + 6 + k] ?? 0]);
    if (!x || !y || !z) continue;
    const near = q.trianglesIn(
      [x, y, z].map((v) => Math.min(...v)),
      [x, y, z].map((v) => Math.max(...v)),
    );
    if (near.length === 0) continue;
    const middle = [x, y, z].map(([a = 0, b = 0, c = 0]) => (a + b + c) / 3);
    if (
      !holds(q, middle[0] ?? 0, middle[1] ?? 0, middle[2] ?? 0) ||
      ![0, 3, 6].every((e) => edgeStays(P, i + e, i + ((e + 3) % 9), host, near)) ||
      near.some((t) => leavesAt(P, i, host, t * 9))
    )
      return false;
  }
  return true;
}

/** `s` lies inside `host`, a closed body, and may touch its skin: a bore ends at the mouth. */
export function within(s: Shell, host: Shell): boolean {
  for (const k of [0, 1, 2] as const)
    if (host.bounds.min[k] > s.bounds.min[k] || host.bounds.max[k] < s.bounds.max[k]) return false;
  const P = s.mesh.positions;
  const q = probeOf(host);
  const step = Math.max(1, Math.floor(P.length / 9 / TRIED)) * 9;
  let deep = false;
  for (let i = 0; i < P.length; i += step) {
    const [x, y, z] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
    if (q.distAt(x, y, z, ON_SKIN) <= ON_SKIN) continue;
    if (!q.insideAt(x, y, z)) return false;
    deep = true;
  }
  return deep && facesStay(s, host);
}
