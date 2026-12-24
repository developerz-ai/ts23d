// Male fern (Dryopteris filix-mas): one crown of fronds in a shuttlecock, the outer ones arching
// over to the ground, each narrowing to both ends. LOD0 hangs every pinna as its own cut card on
// a bent rachis; LOD1 folds a painted half-frond down each side of a bent spine; LOD2 keeps
// six fronds (five of the young fern's eight) at six triangles each, and the fallen one at four.
// Croziers (unrolled young fronds) stand in the middle. How fronds grow and age: frond.ts.

import {
  type BuildContext,
  dmath,
  type Mesh,
  merge,
  type Rng,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { add, Cards, cross, dot, fitted, lerp, mul, type Rib, settle, unit } from './cards.ts';
import { CROWN_SCALES, DRY_CELLS, DRY_FERN, DRY_FROND } from './dry-fern.ts';
import {
  type FernParams,
  type Frond,
  GOLDEN,
  grow,
  type Spine,
  STALK,
  sample,
  shade,
  spine,
} from './frond.ts';
import {
  BLADE,
  BLADE_CELLS,
  FROND,
  FROND_CELLS,
  FROND_PAIRS,
  frondOutline,
  PINNA,
  PINNA_BROWNED,
  PINNA_CELLS,
  PINNA_DEAD,
} from './strips.ts';

type Uv = ReturnType<typeof cellUv>;
/** The fronds LOD2 keeps: two upright inner ones and the outermost four, which neighbour each other in
 *  golden-angle order and so stand all round the crown (of eight, one is both: five). Drawn wider, for
 *  the ones left out. */
const FAR_INNER: readonly number[] = [1, 4];
const FAR_OUTER = 4;
const FAR_WIDE = 1.2;
/** Turns the frond strip's green to the brown of a withered tip. */
const FALLEN: Vec3 = [1, 0.36, 0.55];
/** And to the mean of the cells the living pinnae are cut from. */
const LIVING: Vec3 = [1, 0.95, 0.97];

/** Every pinna on its own card: alternate, tilted forward, drooping a little, twisted to the light. */
function pinnate(c: Cards, f: Frond, p: FernParams, rng: Rng, uv: Uv): void {
  const s = spine(f, 12);
  for (let k = 0; k < p.pairs; k++) {
    for (const hand of [-1, 1] as const) {
      const a = (k + (hand > 0 ? 0.25 : 0.65)) / p.pairs;
      const skew = rng.range(-0.08, 0.08);
      if (f.torn && hand === f.torn[2] && a > f.torn[0] && a < f.torn[1]) continue;
      // The fallen one has lost every fourth.
      if (f.dead && (k * 2 + (hand > 0 ? 1 : 0)) % 4 === 3) continue;
      const at = sample(s, STALK + (1 - STALK) * a);
      const reach = (f.width / 2) * frondOutline(a);
      const up = cross(at.dir, at.side);
      const top: Vec3 = up[2] < 0 ? mul(up, -1) : up;
      const out = unit(add(add(mul(at.side, hand), at.dir, 0.16 + 0.5 * a), top, 0.1 + skew));
      // Pinnae touch: each is as wide as the space between two, and a little more.
      const wide = Math.min(((1 - STALK) * f.length) / p.pairs, reach * 0.9) * 1.16;
      const hang = add(at.at, add(mul(out, reach), [0, 0, -reach * 0.1]));
      const tip: Vec3 = f.dead ? [hang[0], hang[1], Math.max(0.006, hang[2])] : hang;
      const half = mul(unit(add(at.dir, out, -dot(at.dir, out))), wide / 2);
      const n = f.dead
        ? PINNA_DEAD
        : a > (f.browned ?? 2)
          ? PINNA_BROWNED
          : (f.cell * 5 + k * 3 + (hand > 0 ? 1 : 0)) % PINNA_BROWNED;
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

/** The far fronds' tone: the living cells are all green, so what browned near is tinted here. */
const aged = (f: Frond, t: number, blade: number): Vec3 => {
  const tone = shade(f, t);
  if (f.dead) return tone;
  const by = blade > (f.browned ?? 2) ? FALLEN : LIVING;
  return [tone[0] * by[0], tone[1] * by[1], tone[2] * by[2]];
};

/**
 * Half-frond cards down both sides of the rachis, bent at `knees` (0..1 along it); `pointed` starts them
 * on a point (one triangle less a side): a far frond keeps its arch at six triangles, and is cut where
 * it is narrow anyway. (Cut at the tip it was a triangle.)
 */
function folded(c: Cards, f: Frond, knees: readonly number[], pointed: boolean, uv: Uv): void {
  const s = spine(f, 24);
  const u = (t: number): number => Math.max(0, (t - STALK) / (1 - STALK));
  for (const hand of [-1, 1] as const) {
    const reach = (f.width / 2) * 1.02;
    const edge = (q: Spine): Vec3 => add(add(q.at, q.side, hand * reach), [0, 0, 0.12 * reach]);
    const over = (q: Spine): Vec3 => mul(cross(q.dir, q.side), hand);
    const mid = sample(s, 0.5);
    const side = c.front(mid.at, over(mid));
    const rows = knees.map((t, k): readonly [number, number] => {
      const q = sample(s, t);
      const put = (p: Vec3, y: number): number =>
        c.vertex(p, mul(unit(over(q)), side), uv(f.cell, u(t), y), aged(f, t, u(t)));
      const on = put(q.at, 0);
      return [on, pointed && k === 0 ? on : put(edge(q), 1)];
    });
    for (let k = 0; k + 1 < rows.length; k++) {
      const [a0, a1] = rows[k] ?? [0, 0];
      const [b0, b1] = rows[k + 1] ?? [0, 0];
      if (a0 !== a1) c.tri(a0, b0, a1);
      c.tri(b0, b1, a1);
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

/** The same crown at LOD1: four cards of painted scales round it. */
function farCrown(c: Cards, uv: Uv): void {
  for (let k = 0; k < 4; k++) {
    const a = 0.4 + (k * Math.PI) / 2;
    const out: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
    const side: Vec3 = [-out[1] * 0.056, out[0] * 0.056, 0];
    const foot = add(mul(out, 0.028), side, -0.5);
    const up = add([0, 0, 0.075], out, -0.01);
    c.quad(foot, side, up, (x, y) => uv(CROWN_SCALES, y, x), [0.6, 0.55, 0.5], [0.95, 0.9, 0.85]);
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
    const [green, dry] = [new Cards(0.45, heart), new Cards(0.45, heart)];
    const [uv, dryUv] = [cellUv(FROND, FROND_CELLS), cellUv(DRY_FERN, DRY_CELLS)];
    // The cells painted with as many pinnae as this fern has, or the nearest count.
    const miss = FROND_PAIRS.map((n) => Math.abs(n - p.pairs));
    const cells = miss.flatMap((d, i) => (d === Math.min(...miss) ? [i] : []));
    const alive = fronds.filter((f) => !f.dead);
    const far = (i: number): boolean => FAR_INNER.includes(i) || i >= alive.length - FAR_OUTER;
    const kept = fronds.filter((f, i) => lod === 1 || f.dead || far(i));
    for (const f of kept)
      folded(
        f.dead ? dry : green,
        {
          ...f,
          width: lod === 1 || f.dead ? f.width : f.width * FAR_WIDE,
          cell: f.dead ? DRY_FROND : (cells[f.cell % cells.length] ?? 0),
        },
        // Far off the fallen one lies straight.
        lod === 1 ? [0, 0.24, 0.48, 0.74, 1] : f.dead ? [0, 1] : [0, 0.42, 1],
        lod === 1 || !f.dead,
        f.dead ? dryUv : uv,
      );
    if (lod === 1) farCrown(dry, dryUv);
    return merge([green.build(FROND), dry.build(DRY_FERN)]);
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
