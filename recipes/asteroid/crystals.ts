// Crystal clusters: six-sided prisms with chisel tips, grown out of a pocket in a filled crack.
// Every facet is flat and carries its own value, dark at the root and pale at the tip, so a crystal
// reads as cut planes in any light (one glowing colour drew flat cyan darts). Their roots are found
// on the rock as each LOD draws it: a far mesh cuts corners off the field, and crystals rooted on the
// field stood in the air.

import {
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { along, cross, dot, norm, type Pocket, step, type V } from './body.ts';
import { CRYSTAL } from './regolith.ts';

const ROOT = hex('#0d4450');
const BODY = hex('#2aa6a8');
const TIP = hex('#c6f7ee');

/** Nearest crossing of the line `from` + t·`dir` (both ways, |t| ≤ `reach`) with a mesh. */
export function meshCrossing(m: Mesh, from: Vec3, dir: Vec3, reach: number): number | undefined {
  const P = m.positions;
  const I = m.indices;
  let best: number | undefined;
  for (let t = 0; t < I.length; t += 3) {
    const at = (k: number): V => {
      const v = (I[t + k] ?? 0) * 3;
      return [P[v] ?? 0, P[v + 1] ?? 0, P[v + 2] ?? 0];
    };
    const [a, b, c] = [at(0), at(1), at(2)];
    const [e1, e2] = [along(b, a, -1), along(c, a, -1)];
    const h = cross(dir, e2);
    const det = dot(e1, h);
    if (Math.abs(det) < 1e-9) continue;
    const s = along(from, a, -1);
    const u = dot(s, h) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1);
    const v = dot(dir, q) / det;
    if (v < 0 || u + v > 1) continue;
    const d = dot(e2, q) / det;
    if (Math.abs(d) <= reach && Math.abs(d) < Math.abs(best ?? Infinity)) best = d;
  }
  return best;
}

interface Shard {
  readonly foot: V;
  readonly dir: V;
  readonly r: number;
  readonly h: number;
  readonly sides: number;
}

function shard(b: MeshBuilder, s: Shard, rng: Rng): void {
  const strip = stripRect(CRYSTAL);
  const x = norm(cross(s.dir, Math.abs(s.dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const y = cross(s.dir, x);
  const turn = rng.range(0, 6.28);
  const n = s.sides;
  // Each column edge ends at its own height and the tip sits off the axis: no two faces alike.
  const rim = Array.from({ length: n }, (_, i) => ({
    a: turn + ((i + rng.range(-0.14, 0.14)) / n) * Math.PI * 2,
    r: s.r * rng.range(0.86, 1.12),
    h: s.h * rng.range(0.62, 0.84),
  }));
  const point = (a: number, r: number, h: number): V =>
    along(along(along(s.foot, x, dmath.cos(a) * r), y, dmath.sin(a) * r), s.dir, h);
  const tip = point(turn + rng.range(0, 6.28), s.r * rng.range(0.1, 0.45), s.h);
  const face = (ps: readonly V[], hs: readonly number[], tone: number): void => {
    const [p0, p1, p2] = [ps[0] ?? s.foot, ps[1] ?? s.foot, ps[2] ?? s.foot];
    const normal = norm(cross(along(p1, p0, -1), along(p2, p0, -1)));
    const ids = ps.map((p, i) => {
      const t = (hs[i] ?? 0) / s.h;
      const lo = step(0, 0.45, t);
      const hi = step(0.5, 1, t);
      const c = [0, 1, 2].map((k) => {
        const body = (ROOT[k] ?? 0) + ((BODY[k] ?? 0) - (ROOT[k] ?? 0)) * lo;
        return Math.min(1, (body + ((TIP[k] ?? 0) - body) * hi * 0.8) * tone);
      });
      return b.vertex({
        p,
        n: normal,
        uv: [
          strip.u0 + ((hs[i] ?? 0) / strip.metres) * (strip.u1 - strip.u0),
          strip.v0 + (strip.v1 - strip.v0) * (0.25 + 0.5 * (i === 0 || i === 3 ? 0 : 1)),
        ],
        color: [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0],
      });
    });
    for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  };
  rim.forEach((e, i) => {
    const f = rim[(i + 1) % n] ?? e;
    const tone = 0.62 + 0.62 * rng.next();
    // Three sides are a far crystal: one spike from the rock to its tip, a triangle a side, stout
    // enough to stand for the clump round it.
    if (n === 3) {
      face([point(e.a, 2.1 * e.r, 0), point(f.a, 2.1 * f.r, 0), tip], [0, 0, s.h], tone);
      return;
    }
    const [a0, a1] = [point(e.a, e.r * 0.85, 0), point(f.a, f.r * 0.85, 0)];
    face([a0, a1, point(f.a, f.r, f.h), point(e.a, e.r, e.h)], [0, 0, f.h, e.h], tone);
    face(
      [point(e.a, e.r, e.h), point(f.a, f.r, f.h), tip],
      [e.h, f.h, s.h],
      0.75 + 0.6 * rng.next(),
    );
  });
}

/**
 * One cluster per pocket on `rock` (the mesh this LOD draws): `count` crystals in a row along the
 * crack, tallest in the middle, leaning out toward its ends, each rooted `root` m under the rock.
 */
export function clusters(
  rock: Mesh,
  pockets: readonly Pocket[],
  rng: Rng,
  o: {
    readonly count: number;
    readonly sides: number;
    readonly root: number;
    /** Below 1 the row closes up and its crystals thicken: far, a cluster is one clump. */
    readonly spread: number;
  },
): Mesh {
  const b = new MeshBuilder();
  pockets.forEach((p, i) => {
    const draw = rng.fork(`pocket-${i}`);
    const side = cross(p.n, p.t);
    for (let k = 0; k < o.count; k++) {
      // Middle crystal first, then alternately to either side: fewer at a far LOD keeps the tallest.
      const out = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2);
      const u =
        (out / Math.max(1, Math.floor(o.count / 2))) * 0.78 * o.spread + draw.range(-0.08, 0.08);
      const w = draw.range(-0.2, 0.2) * o.spread;
      const reach = 1 - Math.abs(u) * 0.62;
      const h = (k === 0 ? 1.75 : draw.range(1.05, 1.6)) * reach;
      const r =
        (k === 0 ? 0.25 : draw.range(0.13, 0.2)) * (0.6 + 0.4 * reach) * (1.6 - 0.6 * o.spread);
      const from = along(along(p.at, p.t, u), side, w);
      const hit = meshCrossing(rock, from, p.n, 3);
      if (hit === undefined) continue;
      const dir = norm(
        along(along(p.n, p.t, (u / o.spread) * 0.8), side, w * 1.5 + draw.range(-0.12, 0.12)),
      );
      const foot = along(along(from, p.n, hit), dir, -o.root);
      shard(b, { foot, dir, r, h: h + o.root, sides: o.sides }, draw);
    }
  });
  return mappedOnto(b.build(), CRYSTAL);
}
