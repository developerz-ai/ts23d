// Which pieces touch which, for the connectivity graph (connections-graph.ts): every pair of
// shells whose boxes come within CONTACT_EPS is joined strongly (a real contact face, or a loose
// joint by design), joined weakly (a kiss: a point, an edge, a hover), or not at all.
// A pair already in one strong cluster is skipped, whatever contact it has: it can change neither
// the clusters nor what holds them. So the order pairs are measured in is free, and the likely
// holders go first; the costly questions wait until most pairs have been joined through others.

import type { Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { edgeContact } from './connections-crossing.ts';
import { STRONG_SHARE } from './connections-island.ts';
import { rimContact } from './connections-rim.ts';
import type { Shell } from './connections-shells.ts';
import { epsOf, holds, type Patch, patch, stepOf, thickness } from './contact.ts';
import { CONTACT_EPS } from './types.ts';

export class Union {
  private readonly up: Int32Array;
  constructor(n: number) {
    this.up = new Int32Array(n).map((_, i) => i);
  }
  find(i: number): number {
    let r = i;
    while ((this.up[r] ?? r) !== r) r = this.up[r] ?? r;
    while ((this.up[i] ?? i) !== r) {
      const n = this.up[i] ?? i;
      this.up[i] = r;
      i = n;
    }
    return r;
  }
  join(a: number, b: number): void {
    const x = this.find(a);
    const y = this.find(b);
    if (x !== y) this.up[Math.max(x, y)] = Math.min(x, y);
  }
  same(a: number, b: number): boolean {
    return this.find(a) === this.find(b);
  }
}

/** A weak contact between two pieces: where, its tight patch area (0 when the pieces come
 *  within CONTACT_EPS but do not touch) and how far apart they are. */
export interface Kiss {
  readonly i: number;
  readonly j: number;
  readonly area: number;
  readonly at: Vec3;
  readonly gap: number;
  readonly touches: boolean;
}

interface Pairs {
  /** The pieces of pair k (i < j): ij[2k], ij[2k + 1]. */
  readonly ij: number[];
  /** How much of both boxes the overlap fills: pieces that share more are likelier joined. */
  readonly share: number[];
}

/** Candidate pairs whose boxes come within CONTACT_EPS: a sweep along X (deterministic order). A
 *  tower's pieces mostly share their X span, so boxes are read from one array and dropped an axis
 *  at a time. */
export function pairs(shells: readonly Shell[]): Pairs {
  const order = shells
    .map((_, i) => i)
    .sort((a, b) => {
      const d = (shells[a]?.bounds.min[0] ?? 0) - (shells[b]?.bounds.min[0] ?? 0);
      return d !== 0 ? d : a - b;
    });
  const n = order.length;
  const box = new Float64Array(n * 6);
  order.forEach((i, x) => {
    const b = shells[i]?.bounds;
    if (b) box.set([...b.min, ...b.max], x * 6);
  });
  /** Overlap of boxes x and y along axis k; negative when they are apart. */
  const over = (x: number, y: number, k: number): number =>
    Math.min(box[x * 6 + 3 + k] ?? 0, box[y * 6 + 3 + k] ?? 0) -
    Math.max(box[x * 6 + k] ?? 0, box[y * 6 + k] ?? 0);
  const THIN = 1e-6;
  const volume = (x: number): number =>
    (over(x, x, 0) + THIN) * (over(x, x, 1) + THIN) * (over(x, x, 2) + THIN);
  const ij: number[] = [];
  const share: number[] = [];
  for (let x = 0; x < n; x++) {
    const i = order[x] ?? 0;
    const end = (box[x * 6 + 3] ?? 0) + CONTACT_EPS;
    for (let y = x + 1; y < n && !((box[y * 6] ?? 0) > end); y++) {
      const oy = over(x, y, 1);
      if (-oy > CONTACT_EPS) continue;
      const oz = over(x, y, 2);
      if (-oz > CONTACT_EPS) continue;
      const ox = over(x, y, 0);
      if (dmath.hypot(Math.min(0, ox), Math.min(0, oy), Math.min(0, oz)) > CONTACT_EPS) continue;
      const j = order[y] ?? 0;
      ij.push(Math.min(i, j), Math.max(i, j));
      share.push(
        (Math.max(THIN, ox) * Math.max(THIN, oy) * Math.max(THIN, oz)) /
          Math.sqrt(volume(x) * volume(y)),
      );
    }
  }
  return { ij, share };
}

/** A pair measured once and not joined by it. */
interface Open {
  readonly k: number;
  readonly small: Shell;
  readonly big: Shell;
  readonly one: Patch;
}

/** Joins the pieces that touch (`strong`: over a face or loosely by design; `weak`: at all) and
 *  returns the contacts too small to hold, in sweep order. `loose[i]`: a point or line contact is
 *  piece i's design. */
export function joinContacts(
  live: readonly Shell[],
  loose: readonly boolean[],
  weak: Union,
  strong: Union,
): Kiss[] {
  const { ij, share } = pairs(live);
  const likely = share.map((_, k) => k).sort((a, b) => (share[b] ?? 0) - (share[a] ?? 0) || a - b);
  const open: Open[] = [];
  const need = (s: Shell): number => STRONG_SHARE * dmath.pow(thickness(s), 2);
  for (const k of likely) {
    const [i, j] = [ij[k * 2] ?? 0, ij[k * 2 + 1] ?? 0];
    const [a, b] = [live[i], live[j]];
    if (!a || !b || strong.same(i, j)) continue;
    const [small, big] = a.area <= b.area ? [a, b] : [b, a];
    const eps = epsOf(small);
    const one = patch(small, big, eps, stepOf(small), need(small));
    if (one.touches && (loose[i] || loose[j] || holds(one, eps, need(small)))) {
      weak.join(i, j);
      strong.join(i, j);
    } else open.push({ k, small, big, one });
  }
  const kisses: Kiss[] = [];
  for (const { k, small, big, one } of open.sort((a, b) => a.k - b.k)) {
    const [i, j] = [ij[k * 2] ?? 0, ij[k * 2 + 1] ?? 0];
    if (strong.same(i, j)) continue;
    const eps = epsOf(small);
    if (!one.touches) {
      // The patch samples saw nothing: a wall across a joist or a rail through a post still
      // meet, and a wall 1 cm over its joists still hovers.
      const there = edgeContact(big, small, eps, CONTACT_EPS);
      const back = there && there.gap <= eps ? null : edgeContact(small, big, eps, CONTACT_EPS);
      const near = back && (!there || back.gap < there.gap) ? back : there;
      if (!near) continue;
      weak.join(i, j);
      if (loose[i] || loose[j]) strong.join(i, j);
      else kisses.push({ i, j, area: 0, at: near.at, gap: near.gap, touches: near.gap <= eps });
      continue;
    }
    weak.join(i, j);
    const two = patch(big, small, eps, stepOf(small), need(small));
    // Seated all round on a rim (a roof on a tank, an open-backed box on a wall) holds like a face.
    if (holds(two, eps, need(small)) || (one.gap <= eps && rimContact(small, big, eps)))
      strong.join(i, j);
    else {
      // `tight` is measured from the closest approach, whatever it is: only a patch that
      // touches (gap ≤ eps) is contact area. A lid hovering 1 cm has a full face of `tight`.
      const real = Math.max(one.gap <= eps ? one.tight : 0, two.gap <= eps ? two.tight : 0);
      kisses.push({
        i,
        j,
        area: real,
        at: one.closest ?? small.centroid,
        gap: Math.min(one.gap, two.gap),
        touches: one.gap <= eps || two.gap <= eps,
      });
    }
  }
  return kisses;
}
