// The salt on a heaved slab: a layer of its own, a few centimetres thick, swollen in the middle and thin at
// an edge that has snapped off in breaks of every length and shows the basalt it dried on. (Salt that was only the slab's top face ended in the
// slab's ruler-straight outline: a paving stone.) Half of the slabs have a crust snapped in two.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  type Rng,
  scale,
  stripRect,
  sub,
  triangulate,
  type Vec3,
} from '@developerz.ai/ts23d';
import { ribbonUV } from '../_lib/terrain/ribbon-uv.ts';
import { STRIP_INSET, trueBand } from '../_lib/terrain/strip-inset.ts';
import { GRAIN, SALT_CRUST } from './strips.ts';

export interface CrustOptions {
  readonly rng: Rng;
  /** Thickness in the middle, m. */
  readonly thick: number;
  /** Snapped in two across the middle. */
  readonly snapped: boolean;
  /** Colours of the dried top and of the broken edge. */
  readonly top: Vec3;
  readonly edge: Vec3;
}

type Flat = readonly [number, number];

/** The level outline (counter-clockwise from above) of the corners of `m` that lie at its top. */
function outline(m: Mesh): { readonly loop: Flat[]; readonly z: number } {
  const z = m.positions.reduce((t, v, i) => (i % 3 === 2 ? Math.max(t, v) : t), -Infinity);
  const at: Flat[] = [];
  for (let i = 0; i < m.positions.length; i += 3)
    if ((m.positions[i + 2] ?? 0) > z - 1e-4)
      at.push([m.positions[i] ?? 0, m.positions[i + 1] ?? 0]);
  at.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  // Convex hull: a split block's face is convex.
  const half = (points: readonly Flat[]): Flat[] => {
    const out: Flat[] = [];
    for (const p of points) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2] ?? p, out[out.length - 1] ?? p];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return { loop: [...half(at), ...half([...at].reverse())], z };
}

/** The part of a convex outline on the side `n · p ≥ d`. */
function side(loop: readonly Flat[], n: Flat, d: number): Flat[] {
  const h = (p: Flat): number => n[0] * p[0] + n[1] * p[1] - d;
  return loop.flatMap((a, i): Flat[] => {
    const b = loop[(i + 1) % loop.length] ?? a;
    const out: Flat[] = h(a) >= 0 ? [a] : [];
    if (h(a) >= 0 !== h(b) >= 0) {
      const t = h(a) / (h(a) - h(b));
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  });
}

const middle = (loop: readonly Flat[]): Flat => [
  loop.reduce((t, p) => t + p[0], 0) / loop.length,
  loop.reduce((t, p) => t + p[1], 0) / loop.length,
];

/** Shortest and longest break along the edge, m. */
const SHORT = 0.08;
const LONG = 0.38;
/** How far in from the edge the crust reaches its full thickness, m, and the share it has at the edge. */
const SWELL = 0.075;
const THIN = 0.5;

/**
 * `loop` walked in breaks of every length: long plain ones, then two or three short ones together, as a
 * brittle sheet snaps. (Even steps, each in or out by its own amount, were the zigzag of torn paper.)
 */
function broken(loop: readonly Flat[], rng: Rng): Flat[] {
  const c = middle(loop);
  const sides = loop.map((a, i) => {
    const b = loop[(i + 1) % loop.length] ?? a;
    return { a, b, long: dmath.hypot(b[0] - a[0], b[1] - a[1]) };
  });
  const round = sides.reduce((t, s) => t + s.long, 0);
  const at = (run: number): Flat => {
    let left = run;
    for (const { a, b, long } of sides) {
      if (left <= long)
        return [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long];
      left -= long;
    }
    return c;
  };
  const out: Flat[] = [];
  let [run, deep] = [0, 0.03];
  while (run < round - SHORT) {
    const p = at(run);
    const l = dmath.hypot(c[0] - p[0], c[1] - p[1]) || 1;
    const k = Math.min(0.45, deep / l);
    out.push([p[0] + (c[0] - p[0]) * k, p[1] + (c[1] - p[1]) * k]);
    const plain = rng.next() < 0.55;
    run += plain ? rng.range(0.5, 1) * LONG : rng.range(1, 2) * SHORT;
    // The edge wanders: along a plain break a little in or out, over the short ones in steps.
    const wander = plain ? rng.range(-0.05, 0.06) : rng.range(-0.1, 0.1);
    deep = Math.min(0.22, Math.max(0.015, deep + wander));
  }
  return out;
}

/** Metres of salt the usable part of the strip's row stands for. */
const BAND = trueBand(GRAIN);

/**
 * A level face with a ragged outline, its grain at true scale: cut across into courses one strip row
 * deep and mapped course by course. (A fan of triangles mapped one by one showed as a star.)
 */
function level(rim: readonly Flat[], z: number, color: Vec3, rng: Rng): Mesh {
  const rect = stripRect(SALT_CRUST);
  const mb = new MeshBuilder();
  const m = middle(rim);
  const [lo, hi] = [Math.min(...rim.map((p) => p[1])), Math.max(...rim.map((p) => p[1]))];
  const n = Math.ceil((hi - lo) / BAND);
  const deep = (hi - lo) / n;
  const u = rng.next();
  for (let k = 0; k < n; k++) {
    const from = lo + k * deep;
    const course = side(side(rim, [0, 1], from), [0, -1], -(from + deep));
    const ids = course.map((p) => {
      // Level, but its normals lean out towards the edge: light rolls over it.
      const lean = unit([p[0] - m[0], p[1] - m[1], 0]);
      // Every other course upside down, so that the grain runs on over the joint.
      const v = k % 2 === 0 ? p[1] - from : from + deep - p[1];
      const share = STRIP_INSET + (v / BAND) * (1 - 2 * STRIP_INSET);
      return mb.vertex({
        p: [p[0], p[1], z],
        n: unit([0.2 * lean[0], 0.2 * lean[1], 1]),
        uv: [
          rect.u0 + (p[0] / rect.metres + u) * (rect.u1 - rect.u0),
          rect.v0 + share * (rect.v1 - rect.v0),
        ],
        color,
      });
    });
    for (const [a, b, c] of triangulate(course)) {
      const [p, q, r] = [course[a], course[b], course[c]];
      // A cut can run along the outline: what lies between has no width.
      if (!p || !q || !r || (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 1e-7)
        continue;
      mb.tri(ids[a] ?? 0, ids[b] ?? 0, ids[c] ?? 0);
    }
  }
  return mappedOnto(mb.build(), SALT_CRUST);
}

/** The crust over the top of a split block, mapped onto its salt. */
export function crust(block: Mesh, o: CrustOptions): Mesh {
  const { loop, z } = outline(block);
  const top: Mesh[] = [];
  const edge = new MeshBuilder();
  const c = middle(loop);
  const a = o.rng.range(0, Math.PI);
  const n: Flat = [dmath.cos(a), dmath.sin(a)];
  const d = n[0] * c[0] + n[1] * c[1] + o.rng.range(-0.12, 0.12);
  const pieces = o.snapped ? [side(loop, n, d), side(loop, [-n[0], -n[1]], -d)] : [loop];
  for (const [i, piece] of pieces.entries()) {
    const rim = broken(piece, o.rng.fork(`piece_${i}`));
    const m = middle(rim);
    // One half has settled a little: the break between the two is a step.
    const thick = o.thick * (i === 0 ? 1 : 0.68);
    // It swelled as it dried: thin at the edge, then up over a rounded shoulder to its full thickness.
    const shoulder = rim.map((p): Flat => {
      const l = dmath.hypot(m[0] - p[0], m[1] - p[1]) || 1;
      const k = Math.min(0.4, SWELL / l);
      return [p[0] + (m[0] - p[0]) * k, p[1] + (m[1] - p[1]) * k];
    });
    top.push(level(shoulder, z + thick, o.top, o.rng.fork(`grain_${i}`)));
    const lean = (p: Flat, k: number): Vec3 => {
      const out = unit([p[0] - m[0], p[1] - m[1], 0]);
      return unit([out[0] * k, out[1] * k, 1]);
    };
    rim.forEach((p, k) => {
      const next = (k + 1) % rim.length;
      const [q, pin, qin] = [rim[next] ?? p, shoulder[k] ?? p, shoulder[next] ?? p];
      const s = sub([q[0], q[1], 0], [p[0], p[1], 0]);
      const face = unit([s[1], -s[0], 0]);
      const put = (r: Flat, h: number, n: Vec3, color: Vec3): number =>
        edge.vertex({ p: [r[0], r[1], z + h], n, uv: [0, 0], color });
      // The broken face stands on the basalt, sunk a little into it, silt in its foot.
      const [low, lip] = [scale(o.edge, 0.42), scale(o.edge, 0.86)];
      const brow = THIN * thick;
      edge.quad(
        put(p, -0.004, face, low),
        put(q, -0.004, face, low),
        put(q, brow, face, lip),
        put(p, brow, face, lip),
      );
      edge.quad(
        put(p, brow, lean(p, 0.9), o.edge),
        put(q, brow, lean(q, 0.9), o.edge),
        put(qin, thick, lean(qin, 0.2), o.top),
        put(pin, thick, lean(pin, 0.2), o.top),
      );
    });
  }
  return merge([...top, ribbonUV(edge.build(), SALT_CRUST, BAND, o.rng.fork('edge'))]);
}

function unit(v: Vec3): Vec3 {
  const l = dmath.norm(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
