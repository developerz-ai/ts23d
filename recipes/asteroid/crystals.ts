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
import type { Crossing } from './crossing.ts';
import type { Pocket } from './pockets.ts';
import { CRYSTAL } from './regolith.ts';
import { along, cross, dot, norm, step, type V } from './vec.ts';

const ROOT = hex('#0d4450');
const BODY = hex('#2aa6a8');
const TIP = hex('#c6f7ee');

interface Shard {
  /** The middle of its foot, and the way out of the rock there. */
  readonly foot: V;
  readonly out: Vec3;
  readonly dir: V;
  readonly r: number;
  readonly h: number;
  readonly sides: number;
}

/** Least depth of any corner of a crystal's foot in the rock, m. */
const SUNK = 0.05;

/** Least height of a tip over the rock, m. */
const SHOWN = 0.35;

/** Shares of its width that a foot is tried at, until there is rock under every corner of it. */
const NARROWER = [1, 0.7, 0.45, 0.25] as const;

/** Least cosine between a crystal and the way out of the face it comes from: 65° off it. */
const CLEAR = 0.42;

/** `dir`, or if it runs along the face with normal `n` or into it, as near to it as stands clear: round a
 * pocket the rock can fall away or rise more steeply than the pocket's own slope. */
export function clearOf(n: V, dir: V): V {
  const up = dot(dir, n);
  if (up >= CLEAR) return dir;
  const flat = norm(along(dir, n, -up));
  return norm(
    along([n[0] * CLEAR, n[1] * CLEAR, n[2] * CLEAR], flat, Math.sqrt(1 - CLEAR * CLEAR)),
  );
}

function shard(into: MeshBuilder, rock: Crossing, plan: Shard, rng: Rng): void {
  const strip = stripRect(CRYSTAL);
  const x = norm(cross(plan.dir, Math.abs(plan.dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const y = cross(plan.dir, x);
  const turn = rng.range(0, 6.28);
  const n = plan.sides;
  // Each column edge ends at its own height and the tip sits off the axis: no two faces alike.
  const rim = Array.from({ length: n }, (_, i) => ({
    a: turn + ((i + rng.range(-0.14, 0.14)) / n) * Math.PI * 2,
    r: plan.r * rng.range(0.86, 1.12),
    up: rng.range(0.62, 0.84),
  }));
  // A far crystal has no shaft, only its foot and its tip: at the width of a near one's it was a thorn.
  const stout = n === 3 ? 1.55 : 0.85;
  /** How deep each corner of a foot so wide lies, where there is rock over or under it. */
  const depths = (width: number): number[] =>
    rim.flatMap((e) => {
      const side = along(plan.foot, x, dmath.cos(e.a) * e.r * width);
      return rock(along(side, y, dmath.sin(e.a) * e.r * width), plan.out, 3)?.d ?? [];
    });
  // On a narrow ridge a corner can stand beside the rock altogether: then the foot is too wide for it.
  const share = NARROWER.find((k) => depths(stout * k).length === n);
  if (share === undefined) return;
  const wide = stout * share;
  // Its middle is in the rock; on a slope or a ridge a corner of it can still hang in the air. Then the
  // whole crystal goes deeper, by as much as it takes, and is that much longer.
  const more = Math.max(0, SUNK - Math.min(...depths(wide)));
  const s = { ...plan, foot: along(plan.foot, plan.out, -more), h: plan.h + more };
  const point = (a: number, r: number, h: number): V =>
    along(along(along(s.foot, x, dmath.cos(a) * r), y, dmath.sin(a) * r), s.dir, h);
  const tip = point(turn + rng.range(0, 6.28), s.r * rng.range(0.1, 0.45), s.h);
  // Of some only the tip comes out, a thorn on bare rock beside the bunch: those are left out. (Drawn all the
  // same, elsewhere: the next one takes its numbers where it did.)
  const clear = Math.min(...[plan.out, plan.dir].map((way) => -(rock(tip, way, 3)?.d ?? -3)));
  const b = n > 3 && clear < SHOWN ? new MeshBuilder() : into;
  const face = (ps: readonly V[], hs: readonly number[], tone: number): void => {
    // A side's four corners do not lie in one plane, its rim runs aslant: each triangle has its own.
    for (let k = 1; k + 1 < ps.length; k++) {
      const [p0, p1, p2] = [ps[0] ?? s.foot, ps[k] ?? s.foot, ps[k + 1] ?? s.foot];
      const normal = norm(cross(along(p1, p0, -1), along(p2, p0, -1)));
      const ids = [0, k, k + 1].map((i) => {
        const t = (hs[i] ?? 0) / s.h;
        const lo = step(0, 0.45, t);
        const hi = step(0.5, 1, t);
        const c = [0, 1, 2].map((j) => {
          const body = (ROOT[j] ?? 0) + ((BODY[j] ?? 0) - (ROOT[j] ?? 0)) * lo;
          return Math.min(1, (body + ((TIP[j] ?? 0) - body) * hi * 0.8) * tone);
        });
        return b.vertex({
          p: ps[i] ?? s.foot,
          n: normal,
          uv: [
            strip.u0 + ((hs[i] ?? 0) / strip.metres) * (strip.u1 - strip.u0),
            strip.v0 + (strip.v1 - strip.v0) * (0.25 + 0.5 * (i === 0 || i === 3 ? 0 : 1)),
          ],
          color: [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0],
        });
      });
      b.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0);
    }
  };
  rim.forEach((e, i) => {
    const f = rim[(i + 1) % n] ?? e;
    const [eh, fh] = [e.up * s.h, f.up * s.h];
    const tone = 0.62 + 0.62 * rng.next();
    // Three sides are a far crystal: one spike from the rock to its tip, a triangle a side.
    if (n === 3) {
      face([point(e.a, wide * e.r, 0), point(f.a, wide * f.r, 0), tip], [0, 0, s.h], tone);
      return;
    }
    const [a0, a1] = [point(e.a, e.r * wide, 0), point(f.a, f.r * wide, 0)];
    face([a0, a1, point(f.a, f.r, fh), point(e.a, e.r, eh)], [0, 0, fh, eh], tone);
    face([point(e.a, e.r, eh), point(f.a, f.r, fh), tip], [eh, fh, s.h], 0.75 + 0.6 * rng.next());
  });
}

/**
 * One cluster per pocket on `rock` (the mesh this LOD draws, by its crossings): `count` crystals in a row along the
 * crack, tallest in the middle, leaning out toward its ends, each rooted `root` m under the rock.
 */
export function clusters(
  rock: Crossing,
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
      const hit = rock(from, p.n, 3);
      if (!hit) continue;
      const lean = norm(
        along(along(p.n, p.t, (u / o.spread) * 0.8), side, w * 1.5 + draw.range(-0.12, 0.12)),
      );
      const dir = clearOf(hit.n, lean);
      // Straight down into the rock, not back along its lean: that can come out of the side of a ridge.
      const foot = along(from, p.n, hit.d - o.root);
      shard(b, rock, { foot, out: p.n, dir, r, h: h + o.root, sides: o.sides }, draw);
    }
  });
  return mappedOnto(b.build(), CRYSTAL);
}
