// Which pieces of a far LOD touch, for the `connections-far` gate: the pairs of connections-contacts.ts
// without the question that costs there, how much area a contact has. The first sample that touches
// settles a pair.

import { pairs, type Union } from './connections-contacts.ts';
import { edgeContact } from './connections-crossing.ts';
import type { Shell } from './connections-shells.ts';
import { epsOf, patch, stepOf } from './contact.ts';
import { CONTACT_EPS } from './types.ts';

/** Two pieces within CONTACT_EPS that do not touch. */
export interface Apart {
  readonly a: Shell;
  readonly b: Shell;
  readonly gap: number;
}

/** Any touching area ends the sampling. */
const ANY = 1e-12;
/** Spacing of the first samples, in steps of the fine ones. */
const COARSE = 5;

/** Joins every pair that touches or stands within `allowed` (CONTACT_EPS where one of the two is
 *  `loose`), and returns the pairs that come within CONTACT_EPS and are not joined by it. */
export function joinTouching(
  live: readonly Shell[],
  loose: readonly boolean[],
  joined: Union,
  allowed: number,
): Apart[] {
  const { ij, share } = pairs(live);
  const likely = share.map((_, k) => k).sort((a, b) => (share[b] ?? 0) - (share[a] ?? 0) || a - b);
  const open: { i: number; j: number; small: Shell; big: Shell }[] = [];
  const reach = (i: number, j: number, eps: number): number =>
    loose[i] || loose[j] ? CONTACT_EPS : Math.max(eps, allowed);
  // A wide net first: pieces that share space are joined by a few samples.
  for (const k of likely) {
    const [i, j] = [ij[k * 2] ?? 0, ij[k * 2 + 1] ?? 0];
    const [a, b] = [live[i], live[j]];
    if (!a || !b || joined.same(i, j)) continue;
    const [small, big] = a.area <= b.area ? [a, b] : [b, a];
    const near = reach(i, j, epsOf(small));
    // `patch` stops at a sample within a quarter of its tolerance: at the first one near enough.
    // (It may call a buried sample a gap that way; the fine pass below asks such a pair again.)
    const { gap } = patch(small, big, 4 * near, COARSE * stepOf(small), ANY);
    if (gap <= near) joined.join(i, j);
    else open.push({ i, j, small, big });
  }
  const apart: Apart[] = [];
  for (const { i, j, small, big } of open) {
    if (joined.same(i, j)) continue;
    const eps = epsOf(small);
    let gap = patch(small, big, eps, stepOf(small), ANY).gap;
    // Where samples see no touch, a rail through a post still meets it along its edges.
    for (const [x, y] of [
      [big, small],
      [small, big],
    ] as const)
      if (gap > reach(i, j, eps))
        gap = Math.min(gap, edgeContact(x, y, eps, CONTACT_EPS)?.gap ?? Infinity);
    if (gap <= reach(i, j, eps)) joined.join(i, j);
    else if (gap <= CONTACT_EPS) apart.push({ a: small, b: big, gap });
  }
  return apart;
}
