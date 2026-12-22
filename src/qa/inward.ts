// The open half of the `inside-out` gate: a tube, a rib, a casting with an open end has no volume to
// tell its inside from its outside. It is inside out when its faces look towards its own middle and,
// from where they turn their backs, nothing hides them: whoever stands there looks through it.
// A lining looks inward and is right, because the body it lines stands behind it.

import type { CompiledAsset, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { covered, rayMeets } from './bvh-ray.ts';
import type { Shell } from './connections-shells.ts';
import { probeOf } from './contact-probe.ts';

/** Mean lean of the faces towards the shell's middle, −1 … 1 (a ball drawn from within has −1). A
 *  flat sheet has 0; a dish passes this at a depth of about 6 % of its width. */
const LEAN = -0.15;
/** How far the faces stand from the middle on average, over √area: under it the shell is flat, and
 *  which way it leans is rounding. */
const DEEP = 0.01;
/** Smallest shell judged, m² of skin: a square centimetre. */
const SMALL = 1e-4;
/** Share of the skin whose back must be in the open: a quarter. Under that its neighbours hide most
 *  of it (the wall of a hole in a wheel whose rim stands round it). */
const OPEN = 0.25;
/** Faces tried per shell. */
const TRIED = 96;
/** Two faces this close are the two sides of one card, metres. */
const SKIN = 5e-4;

/** The faces of an open shell look towards its middle. */
export function looksInward(s: Shell): boolean {
  if (s.area < SMALL) return false;
  const P = s.mesh.positions;
  const [cx, cy, cz] = s.centroid;
  let lean = 0;
  let most = 0;
  for (let i = 0; i < P.length; i += 9) {
    const ax = P[i] ?? 0;
    const ay = P[i + 1] ?? 0;
    const az = P[i + 2] ?? 0;
    const ux = (P[i + 3] ?? 0) - ax;
    const uy = (P[i + 4] ?? 0) - ay;
    const uz = (P[i + 5] ?? 0) - az;
    const vx = (P[i + 6] ?? 0) - ax;
    const vy = (P[i + 7] ?? 0) - ay;
    const vz = (P[i + 8] ?? 0) - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const x = ax + (ux + vx) / 3 - cx;
    const y = ay + (uy + vy) / 3 - cy;
    const z = az + (uz + vz) / 3 - cz;
    lean += nx * x + ny * y + nz * z;
    most += dmath.hypot(nx, ny, nz) * dmath.hypot(x, y, z);
  }
  // `lean` sums twice the area times the distance.
  return lean < LEAN * most && -lean / (2 * s.area) > DEEP * Math.sqrt(s.area);
}

/** A face of the shell seen from behind: its middle, the way its back looks, its size. */
interface Back {
  readonly p: Vec3;
  readonly out: Vec3;
  readonly size: number;
}

/** Up to about TRIED faces, evenly through the mesh. */
function backsOf({ mesh: { positions: P } }: Shell): Back[] {
  const out: Back[] = [];
  const step = Math.max(1, Math.floor(P.length / 9 / TRIED)) * 9;
  for (let i = 0; i < P.length; i += step) {
    const [ax, ay, az] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
    const u: Vec3 = [(P[i + 3] ?? 0) - ax, (P[i + 4] ?? 0) - ay, (P[i + 5] ?? 0) - az];
    const v: Vec3 = [(P[i + 6] ?? 0) - ax, (P[i + 7] ?? 0) - ay, (P[i + 8] ?? 0) - az];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const [x = 0, y = 0, z = 0] = n;
    const size = Math.sqrt(x * x + y * y + z * z);
    if (size < 1e-12) continue;
    out.push({
      p: [ax + (u[0] + v[0]) / 3, ay + (u[1] + v[1]) / 3, az + (u[2] + v[2]) / 3],
      out: [-x / size, -y / size, -z / size],
      size,
    });
  }
  return out;
}

/** Looking square at its faces from behind, nothing hides a share OPEN of them. */
export function showsItsBack(s: Shell, all: readonly Shell[]): boolean {
  const backs = backsOf(s);
  const need = OPEN * backs.reduce((sum, b) => sum + b.size, 0);
  let left = backs.reduce((sum, b) => sum + b.size, 0);
  let seen = 0;
  // What hid the last face likely hides the next one.
  let last: Shell | undefined;
  for (const { p, out, size } of backs) {
    const hides = (h: Shell): boolean =>
      rayMeets(h.bounds, p, out, SKIN) && covered(probeOf(h).bvh.nodes, p, out, SKIN);
    left -= size;
    if (!last || !hides(last)) {
      const next = all.find(hides);
      if (next) last = next;
      else seen += size;
    }
    if (seen >= need) return true;
    if (seen + left < need) return false;
  }
  return false;
}

/** Those of the `open` shells that are drawn inside out, of parts that are not cutout sheets (drawn
 *  from both sides); any of `all` may hide them. */
export function inwardOpen(
  asset: CompiledAsset,
  open: readonly Shell[],
  all: readonly Shell[],
): Shell[] {
  const cards = new Set(asset.parts.filter((p) => p.surface === 'cutout').map((p) => p.name));
  return open.filter((s) => !cards.has(s.part) && looksInward(s) && showsItsBack(s, all));
}
