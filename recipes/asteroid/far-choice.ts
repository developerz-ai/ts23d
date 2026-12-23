// Which of the far rock's cracks carry gold (far-seams.ts draws them). It has triangles for some thirty planes'
// worth and is met from any side: each side is due about the gold it shows near by, in seams that run on.

import type { V } from './vec.ts';

/** A seam's way over one plane: from edge to edge, from three edges to its middle, or from one edge in to its
 * middle, where it pinches out. */
export interface Link {
  readonly nodes: readonly number[];
  readonly face: V;
  readonly middle: V;
  /** Ore it shows to each side, m². */
  readonly shown: readonly number[];
}

/** Gold a side should show, m² seen square on: about what it shows near by. */
const DUE = 2;
/** With less than this a side is bare, and takes a short seam if there is no long one. */
const BARE = 1.1;
/** Links of the first seam, across the side it is shown from; and of each that follows. */
const FIRST = 11;
const NEXT = 5;
/** Fewer links than this are a splinter. */
const LEAST = 3;

/** Seams grown link by link, each on from where it is: the first across the side the rock is shown from, then
 * one at a time where a side is shortest of gold, in at most `most` triangles. Of all the places a seam could
 * start from, it takes the one that shows the most in the end: the broadest link alone led into a corner. */
export function grown(links: readonly Link[], most: number, sides: number): Set<number> {
  const at = new Map<number, number[]>();
  links.forEach((l, i) => {
    for (const n of l.nodes) at.set(n, [...(at.get(n) ?? []), i]);
  });
  const beside = links.map((l) => l.nodes.flatMap((n) => at.get(n) ?? []));
  const price = links.map((l) => [1, 2, 7][l.nodes.length - 1] ?? 7);
  const shows = (i: number, side: number): number => links[i]?.shown[side] ?? 0;
  const taken = new Set<number>();
  const have = Array.from({ length: sides }, () => 0);
  let left = most;
  const from = (start: number, side: number, size: number) => {
    const seam = [start];
    let cost = price[start] ?? 0;
    let sum = shows(start, side);
    while (seam.length < size) {
      let best = -1;
      for (const i of seam)
        for (const k of beside[i] ?? [])
          if (
            !taken.has(k) &&
            !seam.includes(k) &&
            cost + (price[k] ?? 0) <= left &&
            shows(k, side) > (best < 0 ? 0 : shows(best, side))
          )
            best = k;
      if (best < 0) break;
      seam.push(best);
      cost += price[best] ?? 0;
      sum += shows(best, side);
    }
    return { seam, cost, sum };
  };
  for (let side = sides - 1; side >= 0; ) {
    const size = taken.size === 0 ? FIRST : NEXT;
    const best = links
      .flatMap((_, i) =>
        taken.has(i) || (price[i] ?? 0) > left || shows(i, side) <= 0 ? [] : [from(i, side, size)],
      )
      .filter(
        ({ seam }) =>
          seam.length >= ((have[side] ?? 0) < BARE ? 2 : LEAST) ||
          seam.some((i) => (beside[i] ?? []).some((k) => taken.has(k))),
      )
      .reduce<ReturnType<typeof from> | undefined>(
        (a, b) => (a && a.sum >= b.sum ? a : b),
        undefined,
      );
    if (best) {
      left -= best.cost;
      for (const i of best.seam) {
        taken.add(i);
        for (let s = 0; s < sides; s++) have[s] = (have[s] ?? 0) + shows(i, s);
      }
    }
    // Nothing more to be had there.
    else have[side] = Infinity;
    side = have.reduce((a, h, s) => (h < DUE && (a < 0 || h < (have[a] ?? 0)) ? s : a), -1);
  }
  return taken;
}
