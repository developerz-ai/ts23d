// Which way a shell's faces look, told by the sign of the volume they enclose. A hole leaves the
// volume in doubt by as much as the hole is wide, each rim on its own: the two ends of a tube face
// opposite ways, and a sum over both would call the tube closed.

import { dmath, type Vec3 } from '../core/index.ts';
import { shellsOf } from '../physics/index.ts';
import { type Shell, weld } from './connections-shells.ts';
import { zipped } from './shell-rims.ts';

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

/** A hole of a shell: the area vector of its rim, taken about the shell's first corner, m², the
 *  middle of the rim from there, and how far the rim goes from its middle, metres. */
interface Rim {
  readonly area: Vec3;
  readonly middle: Vec3;
  readonly reach: number;
}

function rimsOf(s: Shell): Rim[] {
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
  const from = (v: number): Vec3 => [
    (P[v * 3] ?? 0) - ox,
    (P[v * 3 + 1] ?? 0) - oy,
    (P[v * 3 + 2] ?? 0) - oz,
  ];
  const loops = new Map<number, (readonly [Vec3, Vec3])[]>();
  for (const e of once) {
    const root = rootOf(link, e % n);
    const loop = loops.get(root) ?? [];
    loops.set(root, loop);
    loop.push([from(Math.floor(e / n)), from(e % n)]);
  }
  return [...loops.values()].map((loop): Rim => {
    const area: [number, number, number] = [0, 0, 0];
    const middle: [number, number, number] = [0, 0, 0];
    for (const [a, b] of loop) {
      area[0] += (a[1] * b[2] - a[2] * b[1]) / 2;
      area[1] += (a[2] * b[0] - a[0] * b[2]) / 2;
      area[2] += (a[0] * b[1] - a[1] * b[0]) / 2;
      for (const k of [0, 1, 2] as const) middle[k] += a[k] / loop.length;
    }
    const [x, y, z] = middle;
    const reach = loop.reduce(
      (m, [a]) => Math.max(m, dmath.hypot(a[0] - x, a[1] - y, a[2] - z)),
      0,
    );
    return { area, middle, reach };
  });
}

/** Six times the volume the faces sweep about the shell's own first corner: about the world's
 *  origin, rounding decides the sign of a small body far away. */
function sixVolume(s: Shell): number {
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
  return six;
}

/** The body a shell bounds, or undefined for an open one. Blocks that lie flush share the edges of
 *  the seam, four faces at each: no edge of theirs is open, so they are one body all the same. */
export function bodyOf(s: Shell): Shell | undefined {
  if (s.closed) return s;
  if (!shellsOf(s.mesh).every((x) => x.balanced)) return undefined;
  return { ...s, closed: true, solid: true, volume: Math.abs(sixVolume(s)) / 6 };
}

/** The areas of the shell's holes, m², summed. */
const openArea = (s: Shell): number =>
  rimsOf(s).reduce((sum, { area: [x, y, z] }) => sum + dmath.hypot(x, y, z), 0);

/**
 * 1 when the faces of a closed body, or nearly, look outward, −1 when they look inward, 0 when its
 * volume does not say: an open shell, a sheet, a tube open at its ends. What is
 * open has a volume that depends on that corner, by as much as the holes' area times the way
 * across: only a volume beyond it has a sign.
 */
export function senseOf(s: Shell): -1 | 0 | 1 {
  if (!s.solid || s.area < SPECK) return 0;
  const six = sixVolume(s);
  const { min, max } = s.bounds;
  const across = dmath.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const volume = Math.abs(six / 6) - ROUNDING * s.area * Math.sqrt(s.area);
  if (volume <= 0 || (!s.closed && volume <= (openArea(s) * across) / 3)) return 0;
  return six > 0 ? 1 : -1;
}

/** The faces of a tube open at its ends, however long and bent, look inward. With a fan of
 *  triangles drawn over each hole it has a volume of its own, in doubt by as much as the way the
 *  holes are covered can change it: their area times how far their rims reach. Slit and bent, it has
 *  one rim all along that reaches as far as it goes itself: that one is zipped up. */
export function tubeLooksInward(s: Shell): boolean {
  const rims = rimsOf(s);
  const [closed, doubt] = rims.reduce(
    ([sum, off], { area: [x, y, z], middle, reach }) => [
      sum - 2 * (x * middle[0] + y * middle[1] + z * middle[2]),
      off + 2 * dmath.hypot(x, y, z) * reach,
    ],
    [sixVolume(s), 0],
  );
  const least = 6 * ROUNDING * s.area * Math.sqrt(s.area);
  if (closed < -doubt - least) return true;
  const zip = zipped(s);
  return zip !== undefined && sixVolume(s) + zip.six < -zip.doubt - least;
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
