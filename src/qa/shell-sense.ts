// Which way a shell's faces look, told by the sign of the volume they enclose. A hole leaves the
// volume in doubt by as much as the hole is wide, each rim on its own: the two ends of a tube face
// opposite ways, and a sum over both would call the tube closed.

import { dmath } from '../core/index.ts';
import { type Shell, weld } from './connections-shells.ts';

/** Smallest body judged, m² of skin: under a square millimetre there is nothing to see. */
const SPECK = 1e-6;
/** Volume ÷ area^1.5 beyond which it is no rounding (a ball has 0.094). */
const ROUNDING = 1e-5;

/** Root of `v` in a forest of links, shortening the way there. */
function rootOf(link: Map<number, number>, v: number): number {
  let r = v;
  for (let up = link.get(r) ?? r; up !== r; up = link.get(r) ?? r) r = up;
  for (let at = v; at !== r; ) {
    const up = link.get(at) ?? r;
    link.set(at, r);
    at = up;
  }
  return r;
}

/** The areas of the shell's holes, m², summed: the size of each rim's own area vector. */
function openArea(s: Shell): number {
  const ids = weld(s.mesh);
  const n = ids.length;
  // Edges run one way and not the other: the rims.
  const once = new Set<number>();
  for (let t = 0; t < n; t += 3)
    for (let v = 0; v < 3; v++) {
      const a = ids[t + v] ?? 0;
      const b = ids[t + ((v + 1) % 3)] ?? 0;
      if (a !== b && !once.delete(b * n + a)) once.add(a * n + b);
    }
  const link = new Map<number, number>();
  for (const e of once) link.set(rootOf(link, Math.floor(e / n)), rootOf(link, e % n));
  const P = s.mesh.positions;
  const [ox = 0, oy = 0, oz = 0] = P;
  const rims = new Map<number, [number, number, number]>();
  for (const e of once) {
    const [a, b] = [Math.floor(e / n) * 3, (e % n) * 3];
    const rim = rims.get(rootOf(link, e % n)) ?? [0, 0, 0];
    rims.set(rootOf(link, e % n), rim);
    const [ax, ay, az] = [(P[a] ?? 0) - ox, (P[a + 1] ?? 0) - oy, (P[a + 2] ?? 0) - oz];
    const [bx, by, bz] = [(P[b] ?? 0) - ox, (P[b + 1] ?? 0) - oy, (P[b + 2] ?? 0) - oz];
    rim[0] += (ay * bz - az * by) / 2;
    rim[1] += (az * bx - ax * bz) / 2;
    rim[2] += (ax * by - ay * bx) / 2;
  }
  let sum = 0;
  for (const [x, y, z] of rims.values()) sum += dmath.hypot(x, y, z);
  return sum;
}

/**
 * 1 when the faces of a closed body, or nearly, look outward, −1 when they look inward, 0 when its
 * volume does not say: an open shell, a sheet, a tube open at its ends. Summed from its own first
 * corner: about the world's origin, rounding decides the sign of a small body far away. What is
 * open has a volume that depends on that corner, by as much as the holes' area times the way
 * across: only a volume beyond it has a sign.
 */
export function senseOf(s: Shell): -1 | 0 | 1 {
  if (!s.solid || s.area < SPECK) return 0;
  const P = s.mesh.positions;
  const [ox = 0, oy = 0, oz = 0] = P;
  let six = 0;
  for (let i = 0; i < P.length; i += 9) {
    const ax = (P[i] ?? 0) - ox;
    const ay = (P[i + 1] ?? 0) - oy;
    const az = (P[i + 2] ?? 0) - oz;
    const bx = (P[i + 3] ?? 0) - ox;
    const by = (P[i + 4] ?? 0) - oy;
    const bz = (P[i + 5] ?? 0) - oz;
    const cx = (P[i + 6] ?? 0) - ox;
    const cy = (P[i + 7] ?? 0) - oy;
    const cz = (P[i + 8] ?? 0) - oz;
    six += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  const { min, max } = s.bounds;
  const across = dmath.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const volume = Math.abs(six / 6) - ROUNDING * s.area * Math.sqrt(s.area);
  if (volume <= 0 || (!s.closed && volume <= (openArea(s) * across) / 3)) return 0;
  return six > 0 ? 1 : -1;
}

/** Its faces agree on which side is out: neighbours run their shared edge opposite ways. Two sheets
 *  laid over each other, both facing up, close on their edges and enclose nothing. */
export function oriented(s: Shell): boolean {
  const ids = weld(s.mesh);
  const seen = new Set<number>();
  for (let t = 0; t < ids.length; t += 3)
    for (let v = 0; v < 3; v++) {
      const a = ids[t + v] ?? 0;
      const b = ids[t + ((v + 1) % 3)] ?? 0;
      if (a === b) continue;
      const edge = a * ids.length + b;
      if (seen.has(edge)) return false;
      seen.add(edge);
    }
  return true;
}
