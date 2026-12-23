// Metal and bone on a bust's clothes: chains, buckles, leaf clasps and strung teeth, each at a point
// of the cloth or along a curve on it (trim.ts lays the plain bands, cords and studs).

import { dmath, type Mesh, MeshBuilder, merge, Ts23dError } from '@developerz.ai/ts23d';
import { add, cross, lerp, mul, norm, sub, type V } from '../kit.ts';
import type { OnCloth } from './cloth.ts';
import { type CurveOnCloth, track } from './curve.ts';
import { cord } from './trim.ts';

const TAU = 2 * Math.PI;

/** A point's frame: out of the cloth, and `u` turned `turn` radians from level (+ toward up). */
function frameAt(
  on: OnCloth,
  at: readonly [number, number],
  turn: number,
): { p: V; n: V; u: V; v: V } {
  const { p, n } = on(...at);
  // (On cloth that lies level, up is no direction along it: turned from the front there.)
  const level = cross([0, 0, 1], n);
  const x = norm(dmath.norm(level) < 1e-3 ? cross([1, 0, 0], n) : level);
  const y = cross(n, x);
  const [c, s] = [dmath.cos(turn), dmath.sin(turn)];
  return { p, n, u: add(mul(x, c), mul(y, s)), v: add(mul(y, c), mul(x, -s)) };
}

/** Oval links along the curve, each a quarter turn from its neighbour, `long` metres a link. */
export function chain(
  o: CurveOnCloth & {
    readonly long: number;
    readonly wire: number;
    readonly around: number;
    readonly sides: number;
    readonly color: (i: number) => V;
  },
): Mesh {
  const st = track(o);
  const total = st[st.length - 1]?.s ?? 0;
  const pitch = o.long - 2.4 * o.wire;
  // The wire turns round the opening: under four of its radii a link is a bead.
  if (!(o.long > 4 * o.wire && o.wire > 0))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `chain: links ${o.long} m long leave no way through wire of ${o.wire} m radius`,
      fix: 'make `long` more than 4 × `wire`, and `wire` more than 0',
    });
  const count = Math.max(1, Math.round(total / pitch));
  const out: Mesh[] = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    const s = ((i + 0.5) * total) / count;
    while (k < st.length - 2 && (st[k + 1]?.s ?? 0) < s) k++;
    const [q, r] = [st[k], st[k + 1]];
    if (!q || !r) break;
    const p = lerp(q.p, r.p, (s - q.s) / Math.max(1e-9, r.s - q.s));
    // Flat on the cloth, then on edge.
    const side = i % 2 === 0 ? q.b : q.n;
    const c = add(p, mul(q.n, o.wire * (i % 2 === 0 ? 1.1 : 1.6)));
    const half = o.long / 2 - o.wire;
    const wide = o.long * 0.32;
    out.push(
      cord(
        Array.from({ length: o.around }, (_, j) => {
          const g = (j / o.around) * TAU;
          return add(c, add(mul(q.t, half * dmath.cos(g)), mul(side, wide * dmath.sin(g))));
        }),
        o.wire,
        o.sides,
        () => o.color(i),
        { closed: true, up: i % 2 === 0 ? q.n : q.b },
      ),
    );
  }
  return merge(out);
}

/** A frame buckle: a rounded rectangle of bar with its tongue across it. */
export function buckle(
  on: OnCloth,
  at: readonly [number, number],
  o: {
    readonly turn: number;
    readonly long: number;
    readonly wide: number;
    readonly bar: number;
    readonly sides: number;
    readonly color: V;
  },
): Mesh {
  const f = frameAt(on, at, o.turn);
  const put = (x: number, y: number, z: number): V =>
    add(f.p, add(add(mul(f.u, x), mul(f.v, y)), mul(f.n, z)));
  const round = 3;
  const r = Math.min(o.long, o.wide) * 0.18;
  const pts: V[] = [];
  for (const [cx, cy, g0] of [
    [o.long / 2 - r, o.wide / 2 - r, 0],
    [-o.long / 2 + r, o.wide / 2 - r, 1],
    [-o.long / 2 + r, -o.wide / 2 + r, 2],
    [o.long / 2 - r, -o.wide / 2 + r, 3],
  ] as const)
    for (let i = 0; i <= round; i++) {
      const g = ((g0 + i / round) * Math.PI) / 2;
      pts.push(put(cx + r * dmath.cos(g), cy + r * dmath.sin(g), o.bar * 0.9));
    }
  return merge([
    cord(pts, o.bar, o.sides, () => o.color, { closed: true, up: f.n }),
    cord(
      [-0.5, -0.1, 0.3, 0.56].map((k) => put(k * o.long, 0, o.bar * (k < -0.3 ? 1.2 : 2.1))),
      o.bar * 0.62,
      o.sides,
      () => mul(o.color, 0.85),
      { up: f.n },
    ),
  ]);
}

/** A pointed leaf of metal, its midrib a ridge: `turn` is where its tip points. */
export function leaf(
  on: OnCloth,
  at: readonly [number, number],
  o: {
    readonly turn: number;
    readonly long: number;
    readonly wide: number;
    readonly high: number;
    readonly steps: number;
    readonly color: V;
  },
): Mesh {
  const f = frameAt(on, at, o.turn);
  const mb = new MeshBuilder();
  const row: number[][] = [];
  for (let i = 0; i <= o.steps; i++) {
    const t = i / o.steps;
    const w = (o.wide / 2) * dmath.pow(dmath.sin(Math.PI * dmath.pow(t, 0.75)), 0.9);
    const lift = o.high * (0.55 + 0.45 * dmath.sin(Math.PI * t));
    const c = add(f.p, mul(f.u, o.long * t));
    const at3 = (y: number, z: number): V => add(add(c, mul(f.v, y)), mul(f.n, z));
    const v = (y: number, z: number, n: V, k: number): number =>
      mb.vertex({ p: at3(y, z), n: norm(n), uv: [0, 0], color: mul(o.color, k) });
    const slope = o.high / Math.max(1e-6, w);
    const [l, r] = [add(f.n, mul(f.v, slope * 0.7)), add(f.n, mul(f.v, -slope * 0.7))];
    row.push([
      v(-w, -o.high * 0.3, sub(mul(f.n, 0.2), f.v), 0.7),
      v(-w * 0.96, o.high * 0.3, r, 0.95),
      v(0, lift, r, 1.05),
      v(0, lift, l, 1.05),
      v(w * 0.96, o.high * 0.3, l, 0.95),
      v(w, -o.high * 0.3, add(mul(f.n, 0.2), f.v), 0.7),
    ]);
  }
  for (let i = 0; i < o.steps; i++)
    for (const k of [0, 1, 3, 4]) {
      const [a, b] = [row[i], row[i + 1]];
      if (a && b) mb.quad(a[k] ?? 0, b[k] ?? 0, b[k + 1] ?? 0, a[k + 1] ?? 0);
    }
  return mb.build();
}

/** A tooth hanging from a cord at a point of the cloth: root up, its tip curving outward. */
export function tooth(
  on: OnCloth,
  at: readonly [number, number],
  o: {
    readonly long: number;
    readonly r: number;
    readonly lean: number;
    readonly sides: number;
    readonly color: V;
  },
): Mesh {
  const f = frameAt(on, at, -Math.PI / 2 + o.lean);
  const pts = Array.from({ length: 6 }, (_, i) => {
    const t = i / 5;
    return add(f.p, add(mul(f.u, o.long * t), mul(f.n, o.r * (0.9 + 1.6 * t * t))));
  });
  return cord(
    pts,
    (u) => o.r * (0.75 + 0.5 * u) * (1 - u * u * 0.93),
    o.sides,
    (u) => mul(o.color, 0.72 + 0.4 * u),
    { up: f.n },
  );
}
