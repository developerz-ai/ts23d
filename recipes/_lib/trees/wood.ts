// Draws a grown skeleton as bark tubes. Each LOD keeps the limbs thick enough to see and the bends big
// enough to notice; the paths and radii are the skeleton's own, so a limb never moves between LODs.

import {
  add,
  dmath,
  dot,
  length,
  type Mesh,
  merge,
  type StripId,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { barkTube } from './bark.ts';
import type { Skeleton } from './skeleton.ts';

export interface WoodDetail {
  /** Limbs thinner than this at their root are left to the leaf cards, metres. */
  readonly thinnest: number;
  /** A bend smaller than this is straightened, metres. */
  readonly bend: number;
  /** Longest tube segment on a limb over 10 cm thick, metres (keeps the bark at scale). */
  readonly longest: number;
  /** Sides of a tube by its radius. */
  readonly sides: (r: number) => number;
}

export interface WoodStyle {
  readonly strip: StripId;
  readonly color: (p: Vec3, n: Vec3) => Vec3;
  /** Subtracted from every position: the frame of the part the wood goes into. */
  readonly origin?: Vec3;
}

interface Station {
  readonly p: Vec3;
  readonly r: number;
}

/** Furthest a station between `a` and `b` lies off the straight, taper included. */
function off(run: readonly Station[], a: number, b: number): number {
  const [s, e] = [run[a], run[b]];
  if (!s || !e) return 0;
  const d = sub(e.p, s.p);
  const l2 = dot(d, d) || 1;
  let worst = 0;
  for (let i = a + 1; i < b; i++) {
    const q = run[i];
    if (!q) continue;
    const t = Math.min(1, Math.max(0, dot(sub(q.p, s.p), d) / l2));
    const gap = length(sub(q.p, add(s.p, scale(d, t))));
    worst = Math.max(worst, gap, Math.abs(q.r - (s.r + (e.r - s.r) * t)));
  }
  return worst;
}

function thin(run: readonly Station[], w: WoodDetail): Station[] {
  const out: Station[] = run.slice(0, 1);
  for (let a = 0; a + 1 < run.length; ) {
    let b = a + 1;
    const from = run[a];
    while (
      from &&
      b + 1 < run.length &&
      off(run, a, b + 1) <= w.bend &&
      (from.r < 0.1 || length(sub(run[b + 1]?.p ?? from.p, from.p)) <= w.longest)
    )
      b++;
    const s = run[b];
    if (s) out.push(s);
    a = b;
  }
  return out;
}

/** The point of a drawn limb nearest to `p`: where a side limb has to start to grow out of it. */
function onto(line: readonly Station[], p: Vec3): Vec3 {
  let [best, at] = [Infinity, p];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    if (!a || !b) continue;
    const d = sub(b.p, a.p);
    const t = Math.min(1, Math.max(0, dot(sub(p, a.p), d) / (dot(d, d) || 1)));
    const q = add(a.p, scale(d, t));
    const gap = length(sub(p, q));
    if (gap < best) [best, at] = [gap, q];
  }
  return at;
}

/** Width of the leader's root to the bole it stands in: a six-sided bole is 0.87 across its flats. */
const ROOTED = 0.7;

/** An inscribed polygon is narrower than its circle: a coarse tube is widened to look as thick. */
const fuller = (sides: number): number =>
  sides >= 8 ? 1 : Math.PI / (sides * dmath.sin(Math.PI / sides));

/** The limbs of `tree` past node `after` of the trunk (all of them, trunk leader included). */
export function limbWood(tree: Skeleton, after: number, w: WoodDetail, style: WoodStyle): Mesh {
  const origin = style.origin ?? [0, 0, 0];
  const out: Mesh[] = [];
  /** The line each node's limb was drawn along: straightened limbs pass beside their own nodes. */
  const lines = new Map<number, readonly Station[]>();
  tree.limbs().forEach((run, k) => {
    // The trunk's own run: only what grows on past the bole, rooted one node down inside it.
    const ids = k === 0 ? run.slice(Math.max(0, after - 1)) : run;
    const first = tree.nodes[ids[1] ?? 0];
    if (ids.length < 2 || !first || first.r < w.thinnest) return;
    const stations = ids.map((id, i): Station => {
      const n = tree.nodes[id];
      if (!n) return { p: [0, 0, 0], r: 0 };
      // A collar where a limb leaves its parent, a point where it ends.
      const grow = i === ids.length - 1 ? 0 : i === 0 ? 1.35 : i === 1 ? 1.12 : 1;
      const r = (i === 0 ? first.r : n.r) * (k === 0 ? Math.min(0.96, grow) : grow);
      const p = sub(n.p, origin);
      return { p: i === 0 ? onto(lines.get(id) ?? [], p) : p, r };
    });
    const kept = thin(stations, w);
    for (const id of ids.slice(1)) lines.set(id, kept);
    const sides = w.sides(first.r);
    out.push(
      barkTube({
        path: kept.map((s) => s.p),
        // The leader starts inside the bole: widened there, its corners came out through the bark.
        radii: kept.map((s, i) => s.r * (k === 0 && i === 0 ? ROOTED : fuller(sides))),
        sides,
        strip: style.strip,
        color: style.color,
        turn: (k * 0.381966) % 1,
        caps: 'start',
      }),
    );
  });
  return merge(out);
}
