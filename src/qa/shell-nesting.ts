// Does one shell lie wholly inside another? Its corners must, and no skin may cross: a slab whose
// corners stand in a wall and whose middle spans the hole through it is in plain sight.

import type { Shell } from './connections-shells.ts';
import { probeOf } from './contact-probe.ts';
import { pierces } from './self-intersect.ts';

/** Corners tried. */
const TRIED = 60;
/** A point this near a skin lies on it, metres: which side a ray finds it on is chance. */
const ON_SKIN = 1e-5;

/** How far point P[p..] stands from the plane of the triangle at T[t..], with a sign. */
function above(P: Float32Array, p: number, T: Float32Array, t: number): number {
  const [ax, ay, az] = [T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0];
  const [ux, uy, uz] = [(T[t + 3] ?? 0) - ax, (T[t + 4] ?? 0) - ay, (T[t + 5] ?? 0) - az];
  const [vx, vy, vz] = [(T[t + 6] ?? 0) - ax, (T[t + 7] ?? 0) - ay, (T[t + 8] ?? 0) - az];
  const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  const d = nx * ((P[p] ?? 0) - ax) + ny * ((P[p + 1] ?? 0) - ay) + nz * ((P[p + 2] ?? 0) - az);
  return d / Math.sqrt(nx * nx + ny * ny + nz * nz);
}

/** An edge of the triangle at P[p..] runs through the one at T[t..], both its ends clear of it: an
 *  end that lies on the skin only touches. */
function runsThrough(P: Float32Array, p: number, T: Float32Array, t: number): boolean {
  for (let e = 0; e < 9; e += 3) {
    const [a, b] = [p + e, p + ((e + 3) % 9)];
    if (
      pierces(P, a, b, T, t) &&
      Math.min(Math.abs(above(P, a, T, t)), Math.abs(above(P, b, T, t))) > ON_SKIN
    )
      return true;
  }
  return false;
}

/** The skins of two shells cross. */
function cross(s: Shell, host: Shell): boolean {
  const [P, H] = [s.mesh.positions, host.mesh.positions];
  const q = probeOf(host);
  for (let i = 0; i < P.length; i += 9) {
    const span = (k: number): readonly [number, number, number] => [
      P[i + k] ?? 0,
      P[i + 3 + k] ?? 0,
      P[i + 6 + k] ?? 0,
    ];
    const box = [span(0), span(1), span(2)];
    const near = q.trianglesIn(
      box.map((v) => Math.min(...v)),
      box.map((v) => Math.max(...v)),
    );
    if (near.some((t) => runsThrough(P, i, H, t * 9) || runsThrough(H, t * 9, P, i))) return true;
  }
  return false;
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
  return deep && !cross(s, host);
}
