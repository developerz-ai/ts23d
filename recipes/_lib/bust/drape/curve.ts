// A curve on a piece of cloth (cloth.ts), walked by its stations or by metres: what the bands,
// stitches, studs (trim.ts) and chains (fittings.ts) are laid along.

import { dmath } from '@developerz.ai/ts23d';
import { cross, dot, mul, norm, sub, type V } from '../kit.ts';
import type { OnCloth } from './cloth.ts';

export interface CurveOnCloth {
  readonly on: OnCloth;
  /** The curve: the chart's angle and way down at `u` in 0 … 1. */
  readonly path: (u: number) => readonly [number, number];
  readonly closed?: boolean;
  /** Steps along it. */
  readonly n: number;
}

interface Station {
  readonly p: V;
  /** Along, across (to the left of the way along, seen from outside) and out. */
  readonly t: V;
  readonly b: V;
  readonly n: V;
  /** Metres from the start. */
  readonly s: number;
}

/** The curve's stations: points on the cloth with their frame. */
export function stations(c: CurveOnCloth): Station[] {
  const last = c.closed ? c.n : c.n - 1;
  const pts = Array.from({ length: c.n }, (_, i) => c.on(...c.path(i / last)));
  let s = 0;
  return pts.map((q, i) => {
    const near = (k: number): V =>
      (pts[c.closed ? (k + c.n) % c.n : Math.min(c.n - 1, Math.max(0, k))] ?? q).p;
    const along = sub(near(i + 1), near(i - 1));
    const t = norm(sub(along, mul(q.n, dot(along, q.n))));
    if (i > 0) s += dmath.norm(sub(q.p, near(i - 1)));
    return { p: q.p, t, b: norm(cross(q.n, t)), n: q.n, s };
  });
}

/** The stations as a track to walk by metres: a closed curve's runs on to its first one again. */
export function track(c: CurveOnCloth): Station[] {
  const st = stations(c);
  const [first, last] = [st[0], st[st.length - 1]];
  if (!c.closed || !first || !last) return st;
  return [...st, { ...first, s: last.s + dmath.norm(sub(first.p, last.p)) }];
}
