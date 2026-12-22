// Contact between two shells, measured on surfaces, not boxes: area-weighted samples of one shell
// tested against the other's triangle grid (distance) and solid index (embedded = inside). The
// patch area says whether two pieces are joined over a face or only kiss at a point or an edge.

import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import type { Shell } from './connections-shells.ts';
import { Approach } from './contact-approach.ts';
import { PATCH_CAP, patchSamples, type Samples } from './contact-samples.ts';
import { CONTACT_EPS } from './types.ts';

/** Characteristic thickness: 4·V/A for solids (a w×w beam → w, a ball of radius r → 4r/3),
 *  a tenth of √area for open sheets. */
export const thickness = (s: Shell): number =>
  s.solid && s.area > 0 ? (4 * s.volume) / s.area : Math.sqrt(s.area) / 10;

/** Distance between the boxes of two pieces; 0 when they overlap. */
export function boxGap(a: Shell, b: Shell): number {
  const [p, q] = [a.bounds, b.bounds];
  return dmath.hypot(
    Math.max(0, p.min[0] - q.max[0], q.min[0] - p.max[0]),
    Math.max(0, p.min[1] - q.max[1], q.min[1] - p.max[1]),
    Math.max(0, p.min[2] - q.max[2], q.min[2] - p.max[2]),
  );
}

/** `boxGap(a, b) <= reach`, dropped at the first axis they are farther apart on. */
export function boxesWithin(a: Shell, b: Shell, reach: number): boolean {
  const [p, q] = [a.bounds, b.bounds];
  for (let k = 0; k < 3; k++)
    if ((p.min[k] ?? 0) - (q.max[k] ?? 0) > reach || (q.min[k] ?? 0) - (p.max[k] ?? 0) > reach)
      return false;
  return boxGap(a, b) <= reach;
}

/** Sample step and contact tolerance for a piece, from its thickness. */
export const stepOf = (s: Shell): number => Math.min(0.05, Math.max(0.001, thickness(s) / 4));
export const epsOf = (s: Shell): number =>
  s.solid ? Math.min(0.005, Math.max(0.002, thickness(s) / 4)) : 0.003;

export interface Patch {
  /** Area of `a` within `eps` of `b`'s surface or inside `b`, m². */
  readonly area: number;
  /** Area of `a` inside `b` (embedded). */
  readonly buried: number;
  /** Facing area within `gap + max(1 mm, eps/4)`: the patch at a tight tolerance above the
   *  closest approach. */
  readonly tight: number;
  /** Any sample within CONTACT_EPS (the floating-parts rule). */
  readonly touches: boolean;
  /** Closest sample distance (0 when embedded); Infinity beyond CONTACT_EPS. */
  readonly gap: number;
  /** Area-weighted centre of the patch (a's samples in contact); null when none. */
  readonly at: Vec3 | null;
  /** Where `a` comes closest to `b` (a sample of `a`); null when nothing is within reach. */
  readonly closest: Vec3 | null;
}

/** The patch of a pair no sample of which comes within CONTACT_EPS. */
const APART: Patch = {
  area: 0,
  buried: 0,
  tight: 0,
  touches: false,
  gap: Infinity,
  at: null,
  closest: null,
};

/** Distance of each patch sample, written over by the next `patch` (as `patchSamples` are). */
const dist = new Float64Array(PATCH_CAP);

/** How `a` meets `b`, from `a`'s side. With `stopAt`, it returns as soon as the buried area
 *  reaches it or the flush area reaches three times it (the other figures are then partial). */
export function patch(a: Shell, b: Shell, eps: number, step: number, stopAt = Infinity): Patch {
  const reach = CONTACT_EPS;
  const S = patchSamples(a, b, reach, step);
  const q = new Approach(b, reach);
  const { min, max } = b.bounds;
  let area = 0;
  let buried = 0;
  let gap = Infinity;
  let closest = -1;
  let close = 0;
  const snug = Math.max(0.001, eps / 4);
  const at: [number, number, number] = [0, 0, 0];
  let seen = 0;
  let next = 0;
  for (let i = 0; i < S.count; i++) {
    seen = i + 1;
    if (i === next) next = q.ahead(S, i);
    dist[i] = Infinity;
    const x = S.p[i * 3] ?? 0;
    const y = S.p[i * 3 + 1] ?? 0;
    const z = S.p[i * 3 + 2] ?? 0;
    if (x > max[0] + reach || x < min[0] - reach || y > max[1] + reach || y < min[1] - reach)
      continue;
    if (z > max[2] + reach || z < min[2] - reach) continue;
    const w = S.w[i] ?? 0;
    const near = q.dist(x, y, z);
    const inside = near > eps && q.inside();
    const d = inside ? 0 : near;
    dist[i] = d;
    if (d < gap) {
      gap = d;
      closest = i;
    }
    if (inside) buried += w;
    if (d <= eps) {
      area += w;
      at[0] += x * w;
      at[1] += y * w;
      at[2] += z * w;
    }
    if (d <= snug) close += w;
    // Embedded that deep, or flush over three times the need: the contact holds, stop sampling.
    if (buried >= stopAt || close >= 3 * stopAt) break;
  }
  if (closest < 0) return APART;
  return {
    area,
    buried,
    tight: facingArea(S, seen, gap + snug),
    touches: true,
    gap,
    at: area > 0 ? [at[0] / area, at[1] / area, at[2] / area] : null,
    closest: [S.p[closest * 3] ?? 0, S.p[closest * 3 + 1] ?? 0, S.p[closest * 3 + 2] ?? 0],
  };
}

/** Area of the first `n` samples no farther than `limit` that face the contact (their normal near
 *  the patch's mean normal): a prism standing on its face has side walls whose bands would dilute
 *  a flat contact. */
function facingArea(S: Samples, n: number, limit: number): number {
  const N = S.n;
  let [mx, my, mz] = [0, 0, 0];
  let ref = -1;
  for (let i = 0; i < n; i++) {
    if ((dist[i] ?? Infinity) > limit) continue;
    if (ref < 0) ref = i * 3;
    const x = N[i * 3] ?? 0;
    const y = N[i * 3 + 1] ?? 0;
    const z = N[i * 3 + 2] ?? 0;
    const w = S.w[i] ?? 0;
    const same = x * (N[ref] ?? 0) + y * (N[ref + 1] ?? 0) + z * (N[ref + 2] ?? 0) < 0 ? -1 : 1;
    mx += x * w * same;
    my += y * w * same;
    mz += z * w * same;
  }
  const len = dmath.hypot(mx, my, mz) || 1;
  let area = 0;
  for (let i = 0; i < n; i++) {
    if ((dist[i] ?? Infinity) > limit) continue;
    const along = (N[i * 3] ?? 0) * mx + (N[i * 3 + 1] ?? 0) * my + (N[i * 3 + 2] ?? 0) * mz;
    if (Math.abs(along) / len >= 0.7) area += S.w[i] ?? 0;
  }
  return area;
}

const patches = new WeakMap<Shell, WeakMap<Shell, Patch>>();

/** The whole patch of `a` on `b` at `a`'s own tolerance and sample step, measured once per pair:
 *  finding what holds a piece and what it runs into ask for the same ones. */
export function ownPatch(a: Shell, b: Shell): Patch {
  const mine = patches.get(a) ?? new WeakMap<Shell, Patch>();
  patches.set(a, mine);
  const hit = mine.get(b);
  if (hit) return hit;
  const made = patch(a, b, epsOf(a), stepOf(a));
  mine.set(b, made);
  return made;
}

/** A contact that holds: embedded over `need`, or touching over a patch of at least `need` at a
 *  tight tolerance (a ball on a floor or a corner on a wall makes a few mm², a face makes cm²). */
export const holds = (p: Patch, eps: number, need: number): boolean =>
  p.buried >= need || (p.gap <= eps && p.tight >= need);

export { Probe, probeOf } from './contact-probe.ts';
export { type Samples, samplesIn } from './contact-samples.ts';
