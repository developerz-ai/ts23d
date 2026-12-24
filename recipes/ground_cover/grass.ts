// A tuft of orchard grass (Dactylis glomerata): flat blades fanning from one crown, the inner ones
// upright, the outer ones arching over, last year's straw lying round the foot, and in the seeding
// variant stiff culms with their one-sided clumped heads. LOD0 draws every blade; the far LODs lay as
// many (LOD2: four in ten) on cards of five and of four, painted in `spray.ts`, one blade's curve to a card.

import { type BuildContext, dmath, type Mesh, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { add, Cards, cross, dot, fitted, lerp, mul, type Rib, settle, sub, unit } from './cards.ts';
import {
  PANICLE_ASPECT,
  PANICLE_CELL,
  SPRAY,
  SPRAY_BLADES,
  SPRAY_CELLS,
  STEM_CELL,
  sprayCell,
} from './spray.ts';
import { BLADE, BLADE_CELLS } from './strips.ts';

export interface GrassParams {
  /** Spread (X, Y) and height, metres. */
  readonly size: Vec3;
  readonly blades: number;
  /** Longest blade, metres, and how far the outer ones fall over, degrees at the tip. */
  readonly blade: number;
  readonly droop: number;
  /** Share of straw-dead blades, 0..1. */
  readonly straw: number;
  /** Flowering culms. */
  readonly heads: number;
  /** Cards of blades at LOD2: two triangles each on a tuft in seed, else four. */
  readonly farCards: number;
}

const rad = (d: number): number => (d * Math.PI) / 180;
type Uv = ReturnType<typeof cellUv>;
/** Spikelets borrow a straw blade cell. */
export const HEAD_CELL = BLADE_CELLS - 2;
const HEAD: Vec3 = [0.82, 0.98, 0.62];
/** Clumps of the panicle: height on the culm, side stalk (m), size (m). */
const CLUMPS: readonly (readonly [number, number, number])[] = [
  [0.72, 0.045, 0.03],
  [0.82, 0.026, 0.032],
  [0.9, 0.01, 0.036],
  [0.96, 0, 0.034],
];
/** The stretch of the culm a painted panicle covers. */
const PANICLE = { from: 0.69, to: 1.05 } as const;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

interface Blade {
  readonly root: Vec3;
  readonly yaw: number;
  readonly length: number;
  readonly width: number;
  /** Angle off vertical at the root and the turn added by the tip, degrees. */
  readonly lean: number;
  readonly fall: number;
  readonly twist: number;
  readonly cell: number;
  readonly tint: Vec3;
}

/** Every blade of the tuft, drawn once; the LODs emit from the same list. */
function grow(rng: Rng, p: GrassParams): Blade[] {
  return Array.from({ length: p.blades }, (_, i): Blade => {
    // Golden-angle rings from the crown out: 0 in the middle, 1 at the rim.
    const ring = Math.sqrt((i + 0.5) / p.blades);
    const yaw = i * GOLDEN + rng.range(-0.35, 0.35);
    const r = 0.036 * ring;
    const dead = rng.next() < p.straw * (0.45 + 0.8 * ring);
    const length =
      p.blade * (1 - 0.35 * ring * ring) * rng.range(0.62, 1) * (dead ? 0.8 : 1 - 0.45 * p.straw);
    const v = rng.range(0.8, 0.96);
    return {
      root: [r * dmath.cos(yaw), r * dmath.sin(yaw), 0],
      // The innermost blades lean any way, across the crown, and close its middle.
      yaw: yaw + rng.range(-1, 1) * (0.4 + 2.4 * (1 - ring) * (1 - ring)),
      length,
      width: rng.range(0.0048, 0.0088),
      lean: 4 + 30 * ring * ring + (dead ? 22 : 0) + rng.range(-4, 6),
      fall: p.droop * (0.35 + 0.75 * ring) * rng.range(0.6, 1.25) * (dead ? 1.25 : 1),
      twist: rng.range(-0.9, 0.9),
      cell: dead ? BLADE_CELLS - 2 + rng.int(0, 1) : rng.int(0, BLADE_CELLS - 3),
      tint: [v * rng.range(0.92, 1.04), v, v * rng.range(0.85, 1)],
    };
  });
}

/** Width of a card of blades `t` of the way up it, as a share of its widest: a fan that stays open. */
const fan = (t: number): number => 0.14 + 0.86 * dmath.pow(Math.min(1, t / 0.9), 0.8);
/** Width of one blade: broadest a third of the way up, and a point at the tip. */
const taper = (t: number): number =>
  t === 1 ? 0 : (0.62 + 0.38 * dmath.sin(Math.PI * (0.25 + 0.6 * t))) * (1 - 0.55 * t * t);

/** The curve of a blade from its foot: `segments` straight pieces, and the way each point runs on. */
function curve(b: Blade, segments: number): { readonly at: Vec3; readonly dir: Vec3 }[] {
  const way = (t: number): Vec3 => {
    const ang = rad(b.lean + b.fall * dmath.pow(Math.min(1, t), 1.6));
    const flat = dmath.sin(ang);
    return [dmath.cos(b.yaw) * flat, dmath.sin(b.yaw) * flat, dmath.cos(ang)];
  };
  const out: { at: Vec3; dir: Vec3 }[] = [];
  let at = b.root;
  for (let i = 0; i <= segments; i++) {
    out.push({ at, dir: way(i / segments) });
    at = add(at, way((i + 0.5) / segments), b.length / segments);
    // Nothing sinks through the soil: a blade that reaches it lies along it.
    if (at[2] < 0.004) at = [at[0], at[1], 0.004];
  }
  return out;
}

/** One card along the curve of `b`, `width` metres wide by `profile`. */
function drawBlade(
  c: Cards,
  b: Blade,
  segments: number,
  width: number,
  profile: (t: number) => number,
  uv: Uv,
): void {
  // The blade turns about its own length on the way up.
  const flat: Vec3 = [-dmath.sin(b.yaw), dmath.cos(b.yaw), 0];
  const ribs = curve(b, segments).map(({ at, dir }, i): Rib => {
    const t = i / segments;
    const face = cross(dir, flat);
    const across = unit(add(mul(flat, dmath.cos(b.twist * t)), face, dmath.sin(b.twist * t)));
    return { at, across, width: width * profile(t), along: t };
  });
  c.blade(
    ribs,
    (a, x) => uv(b.cell, a, x),
    (a) => {
      // Deep in the tuft little light arrives; blades brighten toward their tips.
      const k = 0.42 + 0.58 * Math.min(1, 0.12 + a * 1.5);
      return mul(b.tint, k);
    },
  );
}

/** Out to every side, and up. */
const SIDES: readonly Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
];

/**
 * The `n` blades a far tuft follows: first the ones that reach furthest to each side and up, which give
 * it its size, then those whose tips spread most evenly. (Every n-th fell into two wings: the near ones
 * stand on a spiral.)
 */
function leaders(blades: readonly Blade[], n: number): Blade[] {
  const paths = blades.map((b) => ({ b, points: curve(b, 6).map((p) => p.at) }));
  const out = new Set<Blade>();
  const most = (score: (points: readonly Vec3[]) => number): void => {
    const free = paths.filter(({ b }) => !out.has(b));
    const [first, ...others] = free;
    if (!first || out.size >= n) return;
    const best = others.reduce((a, x) => (score(x.points) > score(a.points) ? x : a), first);
    out.add(best.b);
  };
  for (const side of SIDES) most((points) => Math.max(...points.map((p) => dot(p, side))));
  const tip = (points: readonly Vec3[]): Vec3 => points.at(-1) ?? [0, 0, 0];
  const rim = Math.max(...paths.map(({ points }) => dmath.hypot(tip(points)[0], tip(points)[1])));
  for (let k = 0; out.size < Math.min(n, blades.length); k++) {
    const [r, turn] = [rim * Math.sqrt((k + 0.5) / n), k * GOLDEN];
    const spot = [r * dmath.cos(turn), r * dmath.sin(turn)] as const;
    most((points) => -dmath.hypot(tip(points)[0] - spot[0], tip(points)[1] - spot[1]));
  }
  return [...out];
}

/** A culm with its panicle: spikelets crowded into dense clumps, the lower clumps on side stalks. */
function culm(c: Cards, rng: Rng, p: GrassParams, i: number, lod: number, uv: Uv): void {
  const yaw = i * GOLDEN * 1.7 + rng.range(-0.3, 0.3);
  const out: Vec3 = [dmath.cos(yaw), dmath.sin(yaw), 0];
  const side: Vec3 = [-out[1], out[0], 0];
  const h = p.size[2] * rng.range(0.82, 1);
  const lean = rng.range(0.12, 0.28);
  const at = (t: number): Vec3 =>
    add(mul(out, 0.02 + h * lean * t * t), [0, 0, h * t * (1 - 0.06 * t)]);
  const stem = lod === 0 ? [0, 0.4, 0.75, 1] : [0, 1];
  c.blade(
    stem.map(
      (t, k): Rib => ({
        at: at(t),
        across: side,
        width: k === stem.length - 1 ? 0 : 0.0036 + 0.004 * lod,
        along: 0.25 + 0.4 * t,
      }),
    ),
    (a, x) => uv(lod === 0 ? i % 4 : STEM_CELL, a, x),
    (a) => mul([1, 0.96, 0.86], 0.6 + 0.4 * a),
  );
  if (lod > 0) {
    /** Where the straight far stem is as high as the bent near one at `t`: the bend bows off it. */
    const onStem = (t: number): Vec3 => lerp(at(0), at(1), (t * (1 - 0.06 * t)) / 0.94);
    // The whole panicle on a card, on two that cross at LOD1; at LOD2 they stand every way by the culm.
    const [low, up] = [onStem(PANICLE.from), sub(onStem(PANICLE.to), onStem(PANICLE.from))];
    const half = (0.5 * dmath.hypot(...up)) / PANICLE_ASPECT;
    for (const across of lod === 1 ? [side, out] : [side])
      c.quad(
        add(low, across, -half),
        mul(across, 2 * half),
        up,
        (x, y) => uv(PANICLE_CELL, y, x),
        HEAD,
        HEAD,
      );
    return;
  }
  for (const [k, [t, reach, size]] of CLUMPS.entries()) {
    const o = at(t);
    // The panicle is one-sided: every clump leans the same way, off alternate sides of the stem.
    const off = add(mul(out, 0.75), side, (k % 2 ? 1 : -1) * 0.6);
    const heart = add(o, add(mul(off, reach), [0, 0, reach * 0.8]));
    if (reach > 0) {
      const w = mul(side, 0.0014);
      c.kite(o, lerp(o, heart, 0.5), heart, w, (a, x) => uv(1, a, x), [0.9, 0.9, 0.7]);
    }
    const n = 17;
    for (let q = 0; q < n; q++) {
      const spin = q * GOLDEN + i;
      // Spikelets stand up and out from the clump's heart, the lowest ones widest.
      const f = (q + 0.5) / n;
      const s: Vec3 = [dmath.cos(spin), dmath.sin(spin), 0];
      const dir = unit(add(mul(s, 0.75 * (1 - 0.7 * f)), [out[0] * 0.25, out[1] * 0.25, 0.85]));
      const base = add(heart, add(mul(s, 0.16 * size), [0, 0, (f - 0.45) * size]));
      const long = size * 0.56 * rng.range(0.85, 1.15);
      const half = mul(unit(cross(dir, s)), long * 0.19);
      const v = rng.range(0.78, 1);
      c.kite(
        base,
        add(base, dir, long * 0.45),
        add(base, dir, long),
        half,
        (a, x) => uv(HEAD_CELL, a, x),
        mul(HEAD, v),
      );
    }
  }
}

/** How many bends a card has at LOD1 and LOD2, and the breadth of a blade on it (m). */
const CARDS = [
  { bends: 4, blade: 0.009 },
  { bends: 2, blade: 0.016 },
] as const;

export function grass(ctx: BuildContext, p: GrassParams): void {
  const near0 = cellUv(BLADE, BLADE_CELLS);
  const draw = (blades: readonly Blade[], rng: Rng, lod: number): Mesh => {
    const c = new Cards(0.25);
    const far = CARDS[lod - 1];
    const uv = far ? cellUv(SPRAY, SPRAY_CELLS) : near0;
    if (!far)
      for (const b of blades) {
        const bends = Math.min(8, 4 + Math.floor((b.length * b.fall) / 9));
        drawBlade(c, b, bends, b.width, taper, uv);
      }
    else {
      const count = SPRAY_BLADES[lod - 1] ?? 1;
      const cards = lod === 1 ? Math.round(blades.length / count) : p.farCards;
      // A tuft in seed spends its triangles on the heads: fewer bends.
      const bends = Math.max(1, far.bends - (p.heads > 0 ? 1 : 0));
      // Three fifths of a card are blade, the rest shows between them.
      const width = (count * far.blade) / 0.6;
      for (const [i, b] of leaders(blades, cards).entries()) {
        const cell = sprayCell(lod, b.cell >= BLADE_CELLS - 2, i);
        drawBlade(c, { ...b, cell, twist: 0.4 * b.twist }, bends, width, fan, uv);
      }
    }
    const heads = rng.fork('heads');
    // A stream each: how many spikelets a LOD draws must not move the next culm.
    for (let i = 0; i < p.heads; i++) culm(c, heads.fork(`culm_${i}`), p, i, lod, uv);
    return c.build(far ? SPRAY : BLADE);
  };
  // The published size is measured on the near tuft; every LOD uses its factors.
  const { near, blades, fit, rng } = settle(ctx.rng, 'tuft', p.size, (r) => {
    const grown = grow(r, p);
    const tuft = draw(grown, r, 0);
    return { near: tuft, blades: grown, meshes: [tuft] };
  });
  ctx.part('blades', fitted(ctx.lod === 0 ? near : draw(blades, rng, ctx.lod), fit), {
    surface: 'cutout',
    collider: 'none',
  });
}
