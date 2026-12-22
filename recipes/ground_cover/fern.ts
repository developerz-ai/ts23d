// Male fern (Dryopteris filix-mas): one crown of fronds in a shuttlecock, the outer ones arching
// over to the ground, each narrowing to both ends. LOD0 hangs every pinna as its own cut card on
// a bent rachis; LOD1 folds a painted half-frond down each side of a bent spine; LOD2 keeps
// six fronds (five of the young fern's eight) at six triangles each. Croziers (unrolled young fronds) stand in the middle.

import {
  type BuildContext,
  dmath,
  type Mesh,
  merge,
  type Rng,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { add, Cards, cross, dot, fitted, lerp, mul, type Rib, settle, sub, unit } from './cards.ts';
import {
  BLADE,
  BLADE_CELLS,
  FROND,
  FROND_CELLS,
  FROND_PAIRS,
  frondOutline,
  PINNA,
  PINNA_CELLS,
} from './strips.ts';

export interface FernParams {
  /** Spread (X, Y) and height, metres. */
  readonly size: Vec3;
  readonly fronds: number;
  /** Longest frond, metres, its blade's full width, and pinna pairs. */
  readonly frond: number;
  readonly width: number;
  readonly pairs: number;
  /** Turn added from root to tip, degrees: how far the fronds arch over. */
  readonly arch: number;
  readonly croziers: number;
}

type Uv = ReturnType<typeof cellUv>;
const rad = (d: number): number => (d * Math.PI) / 180;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** Share of a frond that is bare stalk below the lowest pinna. */
const STALK = 0.13;
/** The fronds LOD2 keeps: two upright inner ones and the outermost four, which neighbour each other in
 *  golden-angle order and so stand all round the crown (of eight, one is both: five). Drawn wider, for
 *  the ones left out. */
const FAR_INNER: readonly number[] = [1, 4];
const FAR_OUTER = 4;
const FAR_WIDE = 1.35;

interface Frond {
  readonly yaw: number;
  readonly length: number;
  readonly width: number;
  readonly lean: number;
  readonly arch: number;
  readonly sway: number;
  readonly tint: Vec3;
  readonly cell: number;
}

function grow(rng: Rng, p: FernParams): Frond[] {
  return Array.from({ length: p.fronds }, (_, i): Frond => {
    const ring = (i + 0.5) / p.fronds;
    const v = rng.range(0.78, 0.98);
    const size = (1 - 0.22 * (1 - ring)) * rng.range(0.86, 1);
    return {
      yaw: i * GOLDEN + rng.range(-0.2, 0.2),
      length: p.frond * size,
      width: p.width * size * rng.range(0.92, 1.05),
      lean: 9 + 33 * ring + rng.range(-4, 4),
      arch: p.arch * (0.55 + 0.6 * ring) * rng.range(0.85, 1.15),
      sway: rng.range(-0.22, 0.22),
      // The inner fronds are the young, yellower ones.
      tint: [v * (1 - 0.12 * ring), v, v * (0.9 - 0.1 * ring)],
      cell: i,
    };
  });
}

interface Spine {
  readonly at: Vec3;
  readonly dir: Vec3;
  readonly side: Vec3;
}
/** Point, direction and sideways axis at `n + 1` even steps along a frond's rachis. */
function spine(f: Frond, n: number): Spine[] {
  const fine = 24;
  const out: Spine[] = [];
  let at: Vec3 = [0.022 * dmath.cos(f.yaw), 0.022 * dmath.sin(f.yaw), 0];
  const dirAt = (t: number): { dir: Vec3; side: Vec3 } => {
    const yaw = f.yaw + f.sway * t * t;
    const a = rad(f.lean + f.arch * dmath.pow(t, 1.5));
    return {
      dir: [dmath.sin(a) * dmath.cos(yaw), dmath.sin(a) * dmath.sin(yaw), dmath.cos(a)],
      side: [-dmath.sin(yaw), dmath.cos(yaw), 0],
    };
  };
  for (let k = 0; k <= fine; k++) {
    if (k % (fine / n) === 0) out.push({ at, ...dirAt(k / fine) });
    at = add(at, dirAt((k + 0.5) / fine).dir, f.length / fine);
  }
  return out;
}
const sample = (s: readonly Spine[], t: number): Spine => {
  const x = Math.min(s.length - 1.0001, Math.max(0, t * (s.length - 1)));
  const [a, b] = [s[Math.floor(x)], s[Math.floor(x) + 1]];
  if (!a || !b) return { at: [0, 0, 0], dir: [0, 0, 1], side: [0, 1, 0] };
  const f = x - Math.floor(x);
  const mix = (p: Vec3, q: Vec3): Vec3 => add(p, sub(q, p), f);
  return { at: mix(a.at, b.at), dir: unit(mix(a.dir, b.dir)), side: unit(mix(a.side, b.side)) };
};
/** Light dies toward the crown: fronds shade each other at the foot. */
const shade = (f: Frond, t: number): Vec3 => mul(f.tint, 0.45 + 0.55 * Math.min(1, t * 1.6));

/** Every pinna on its own card: alternate, tilted forward, drooping a little, twisted to the light. */
function pinnate(c: Cards, f: Frond, p: FernParams, rng: Rng, uv: Uv): void {
  const s = spine(f, 12);
  for (let k = 0; k < p.pairs; k++) {
    for (const hand of [-1, 1] as const) {
      const a = (k + (hand > 0 ? 0.25 : 0.65)) / p.pairs;
      const at = sample(s, STALK + (1 - STALK) * a);
      const reach = (f.width / 2) * frondOutline(a);
      const up = cross(at.dir, at.side);
      const top: Vec3 = up[2] < 0 ? mul(up, -1) : up;
      const out = unit(
        add(add(mul(at.side, hand), at.dir, 0.16 + 0.5 * a), top, 0.1 + rng.range(-0.08, 0.08)),
      );
      // Pinnae touch: each is as wide as the space between two, and a little more.
      const wide = Math.min(((1 - STALK) * f.length) / p.pairs, reach * 0.9) * 1.16;
      const tip = add(at.at, add(mul(out, reach), [0, 0, -reach * 0.1]));
      const half = mul(unit(add(at.dir, out, -dot(at.dir, out))), wide / 2);
      const n = f.cell * 5 + k * 3 + (hand > 0 ? 1 : 0);
      const tone = shade(f, STALK + (1 - STALK) * a);
      c.leaf({
        root: at.at,
        tip,
        half,
        lift: mul(top, wide * 0.08),
        uv: (x, y) => uv(n, x, y),
        dark: mul(tone, 0.8),
        light: tone,
      });
    }
  }
}

/**
 * Half-frond cards down both sides of the rachis, `n` steps long; `pointed` ends them on the tip
 * (one triangle less a side), which is how the far fronds keep their arch at six triangles each.
 */
function folded(c: Cards, f: Frond, n: number, pointed: boolean, uv: Uv): void {
  const s = spine(f, n);
  const u = (t: number): number => Math.max(0, (t - STALK) / (1 - STALK));
  for (const hand of [-1, 1] as const) {
    const reach = (f.width / 2) * 1.02;
    const edge = (q: Spine): Vec3 => add(add(q.at, q.side, hand * reach), [0, 0, 0.12 * reach]);
    const over = (q: Spine): Vec3 => mul(cross(q.dir, q.side), hand);
    const mid = sample(s, 0.5);
    const side = c.front(mid.at, over(mid));
    const rows = s.map((q, k): readonly [number, number] => {
      const t = k / n;
      const put = (p: Vec3, y: number): number =>
        c.vertex(p, mul(unit(over(q)), side), uv(f.cell, u(t), y), shade(f, t));
      return [put(q.at, 0), put(edge(q), 1)];
    });
    for (let k = 0; k < n; k++) {
      const [a0, a1] = rows[k] ?? [0, 0];
      const [b0, b1] = rows[k + 1] ?? [0, 0];
      c.tri(a0, b0, a1);
      if (!pointed || k < n - 1) c.tri(b0, b1, a1);
    }
  }
}

/** The crown the fronds spring from: a stub of golden-brown papery scales. */
function crownScales(c: Cards, count: number, uv: Uv): void {
  for (let k = 0; k < count; k++) {
    const a = k * GOLDEN;
    const r = 0.03 * (1 - (0.75 * k) / count);
    const out: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
    const base = mul(out, r);
    const tip = add(mul(out, r * 0.75), [0, 0, 0.034 + (0.034 * k) / count]);
    const half = mul([-out[1], out[0], 0], 0.011);
    const v = 0.62 + 0.38 * ((k * 7) % 5) * 0.2;
    c.kite(base, add(lerp(base, tip, 0.35), out, 0.006), tip, half, (x, y) => uv(6, x, y), [
      0.42 * v,
      0.31 * v,
      0.26 * v,
    ]);
  }
}

/** Rachis: a flat stalk up close, scaly brown at the foot, green at the tip. */
function stalk(c: Cards, f: Frond, n: number, wide: number, uv: Uv): void {
  const ribs = spine(f, n).map((q, i): Rib => {
    const t = i / n;
    return {
      at: q.at,
      across: q.side,
      width: i === n ? 0 : wide * (1 - 0.8 * t),
      along: 0.15 + 0.4 * t,
    };
  });
  c.blade(
    ribs,
    (a, x) => uv(BLADE_CELLS - 1, a, x),
    (a) => {
      const t = (a - 0.15) / 0.4;
      return t < 0.2 ? [0.5, 0.4, 0.28] : [0.72, 0.92, 0.5];
    },
  );
}

/** A crozier: a young frond still rolled up, furry with pale scales. */
function crozier(c: Cards, rng: Rng, i: number, h: number, uv: Uv): void {
  const yaw = i * GOLDEN * 1.3 + 0.7;
  const out: Vec3 = [dmath.cos(yaw), dmath.sin(yaw), 0];
  const side: Vec3 = [-out[1], out[0], 0];
  const ribs: Rib[] = [];
  const foot = add(mul(out, 0.018), [0, 0, 0]);
  const n = 13;
  const r0 = 0.022 * rng.range(0.85, 1.15);
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const w = 0.011 * (1 - 0.55 * t);
    if (t < 0.4) {
      ribs.push({
        at: add(foot, [out[0] * 0.02 * t, out[1] * 0.02 * t, (h * t) / 0.4]),
        across: side,
        width: w,
        along: 0.2,
      });
      continue;
    }
    const a = ((t - 0.4) / 0.6) * Math.PI * 3;
    const r = r0 * (1 - 0.72 * ((t - 0.4) / 0.6));
    const top = add(foot, [out[0] * 0.008, out[1] * 0.008, h]);
    const heart = add(top, mul(out, r0));
    ribs.push({
      at: add(heart, add(mul(out, -r * dmath.cos(a)), [0, 0, r * dmath.sin(a)])),
      across: side,
      width: w,
      along: 0.3 + 0.2 * t,
    });
  }
  c.blade(
    ribs,
    (a, x) => uv(1, a, x),
    (a) => (a < 0.25 ? [0.62, 0.5, 0.32] : [0.8, 0.9, 0.5]),
  );
}

export function fern(ctx: BuildContext, p: FernParams): void {
  const heart: Vec3 = [0, 0, p.size[2] * 0.2];
  const blade = cellUv(BLADE, BLADE_CELLS);
  const draw = (fronds: readonly Frond[], rng: Rng, lod: number): Mesh => {
    if (lod === 0) {
      const leaves = new Cards(0.45, heart);
      const stems = new Cards(0.3, heart);
      const jitter = rng.fork('pinnae');
      const uv = cellUv(PINNA, PINNA_CELLS);
      for (const f of fronds) {
        pinnate(leaves, f, p, jitter, uv);
        stalk(stems, f, 6, 0.0075, blade);
      }
      crownScales(stems, 22, blade);
      for (let i = 0; i < p.croziers; i++) crozier(stems, jitter, i, 0.09 + 0.05 * i, blade);
      return merge([leaves.build(PINNA), stems.build(BLADE)]);
    }
    const c = new Cards(0.45, heart);
    const uv = cellUv(FROND, FROND_CELLS);
    // The cells painted with as many pinnae as this fern has, or the nearest count.
    const miss = FROND_PAIRS.map((n) => Math.abs(n - p.pairs));
    const cells = miss.flatMap((d, i) => (d === Math.min(...miss) ? [i] : []));
    const far = (i: number): boolean => FAR_INNER.includes(i) || i >= fronds.length - FAR_OUTER;
    const kept = lod === 1 ? fronds : fronds.filter((_, i) => far(i));
    for (const f of kept)
      folded(
        c,
        {
          ...f,
          width: lod === 1 ? f.width : f.width * FAR_WIDE,
          cell: cells[f.cell % cells.length] ?? 0,
        },
        lod === 1 ? 4 : 2,
        lod === 2,
        uv,
      );
    return c.build(FROND);
  };
  const { near, fronds, fit, rng } = settle(ctx.rng, 'crown', p.size, (r) => {
    const grown = grow(r, p);
    const crown = draw(grown, r, 0);
    return { near: crown, fronds: grown, meshes: [crown] };
  });
  ctx.part('fronds', fitted(ctx.lod === 0 ? near : draw(fronds, rng, ctx.lod), fit), {
    surface: 'cutout',
    collider: 'none',
  });
}
