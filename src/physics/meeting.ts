// Which boxes meet, and where: a sweep along X, the groups of boxes that hang together, the region
// one box shares with others.

import type { Vec3 } from '../core/index.ts';

/** Boxes that share less than this (m) along an axis only touch. */
const TOUCHING = 1e-6;

export interface Bounds {
  readonly lo: Vec3;
  readonly hi: Vec3;
}

export const meetingOf = (a: Bounds, b: Bounds): Bounds => ({
  lo: [Math.max(a.lo[0], b.lo[0]), Math.max(a.lo[1], b.lo[1]), Math.max(a.lo[2], b.lo[2])],
  hi: [Math.min(a.hi[0], b.hi[0]), Math.min(a.hi[1], b.hi[1]), Math.min(a.hi[2], b.hi[2])],
});

const isSolid = ({ lo, hi }: Bounds): boolean =>
  hi[0] - lo[0] > TOUCHING && hi[1] - lo[1] > TOUCHING && hi[2] - lo[2] > TOUCHING;

/** The bounds of where `own` meets any of `others`; null where it only touches them. */
export function regionOf(own: Bounds, others: readonly Bounds[]): Bounds | null {
  const met = others.map((o) => meetingOf(own, o)).filter(isSolid);
  return met.length === 0
    ? null
    : met.reduce((a, b) => ({
        lo: [Math.min(a.lo[0], b.lo[0]), Math.min(a.lo[1], b.lo[1]), Math.min(a.lo[2], b.lo[2])],
        hi: [Math.max(a.hi[0], b.hi[0]), Math.max(a.hi[1], b.hi[1]), Math.max(a.hi[2], b.hi[2])],
      }));
}

/** Calls `each` for every two boxes that share a volume (touching faces share none). */
export function forMeeting(boxes: readonly Bounds[], each: (a: number, b: number) => void): void {
  const order = boxes
    .map((_, i) => i)
    .sort((a, b) => (boxes[a]?.lo[0] ?? 0) - (boxes[b]?.lo[0] ?? 0) || a - b);
  order.forEach((a, k) => {
    const pa = boxes[a];
    if (!pa) return;
    for (let q = k + 1; q < order.length; q++) {
      const b = order[q] ?? 0;
      const pb = boxes[b];
      if (!pb || pb.lo[0] >= pa.hi[0] - TOUCHING) break;
      if (isSolid(meetingOf(pa, pb))) each(a, b);
    }
  });
}

/** Index groups of boxes that meet (transitively), each ascending, by first index. */
export function groupsOf(boxes: readonly Bounds[]): number[][] {
  const parent = boxes.map((_, i) => i);
  const find = (i: number): number => {
    let r = i;
    while ((parent[r] ?? r) !== r) r = parent[r] ?? r;
    parent[i] = r;
    return r;
  };
  forMeeting(boxes, (a, b) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  });
  const groups = new Map<number, number[]>();
  boxes.forEach((_, i) => {
    const r = find(i);
    const g = groups.get(r);
    if (g) g.push(i);
    else groups.set(r, [i]);
  });
  return [...groups.values()];
}
