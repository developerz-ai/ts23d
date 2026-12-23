// What a vein is made of on one triangle of the rock, for the cut (veins.ts) and the far choice (far-seams.ts).

import { cross, dmath, sub, type Vec3 } from '@developerz.ai/ts23d';

export interface Corner {
  readonly p: Vec3;
  readonly n: Vec3;
  /** Two distances to each vein that crosses the triangle, over the vein's half-width there: to its
   * face, signed, and past the face's end, where a third block begins. Vein v is where |s[2v]| ≤ 1
   * and s[2v + 1] ≤ 1. */
  readonly s: readonly number[];
}

export interface Piece {
  /** The two blocks the vein runs between, and its place among those on this triangle. */
  readonly vein: string;
  readonly own: number;
  readonly band: readonly Corner[];
  /** The veins that this triangle has been given already. */
  readonly drawn: number[];
}

export function area(a?: Corner, b?: Corner, c?: Corner): number {
  if (!a || !b || !c) return 0;
  const n = cross(sub(b.p, a.p), sub(c.p, a.p));
  return dmath.norm(n) / 2;
}

const between = (a: Corner, b: Corner, k: number, wall: number): Corner => {
  const [from, to] = [a.s[k] ?? 0, b.s[k] ?? 0];
  const t = (wall - from) / (to - from);
  const mix = (u: Vec3, v: Vec3): Vec3 => [
    u[0] + (v[0] - u[0]) * t,
    u[1] + (v[1] - u[1]) * t,
    u[2] + (v[2] - u[2]) * t,
  ];
  const n = mix(a.n, b.n);
  const l = dmath.norm(n) || 1;
  return {
    p: mix(a.p, b.p),
    n: [n[0] / l, n[1] / l, n[2] / l],
    s: a.s.map((v, i) => v + ((b.s[i] ?? 0) - v) * t),
  };
};

/** The part of a polygon where s[k] · `wall` ≤ `at`: `wall` is the side (±1), `at` how far out it stands. */
export function clip(poly: readonly Corner[], k: number, wall: 1 | -1, at = 1): Corner[] {
  /** How far a corner is past the wall: one that lies on it is kept, and is no crossing. */
  const past = (c: Corner): number => (c.s[k] ?? 0) * wall - at;
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const out = past(a) <= 0 ? [a] : [];
    return past(a) * past(b) < 0 ? [...out, between(a, b, k, wall * at)] : out;
  });
}

/** What a polygon has outside vein `v`'s band, in convex pieces: two veins that meet on one triangle
 * would else be drawn over each other, at one height. */
export function outsideVein(poly: readonly Corner[], v: number): Corner[][] {
  const out: Corner[][] = [];
  let rest: readonly Corner[] = poly;
  for (const [k, wall] of [
    [2 * v, 1],
    [2 * v, -1],
    [2 * v + 1, 1],
  ] as const) {
    out.push(clip(rest, k, wall === 1 ? -1 : 1, -1));
    rest = clip(rest, k, wall);
  }
  return out.filter((piece) => piece.length >= 3);
}

/** What is left of a band outside those veins that its triangle shows already, in convex pieces. */
export const bare = (band: readonly Corner[], drawn: readonly number[]): Corner[][] =>
  drawn.reduce<Corner[][]>((left, v) => left.flatMap((poly) => outsideVein(poly, v)), [[...band]]);
