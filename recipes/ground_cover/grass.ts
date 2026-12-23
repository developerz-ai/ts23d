// A tuft of orchard grass (Dactylis glomerata): flat blades fanning from one crown, the inner ones
// upright, the outer ones arching over, last year's straw lying round the foot, and in the seeding
// variant stiff culms with their one-sided clumped heads. LOD0 draws every blade; LOD1 a third of
// them, wider; LOD2 a fifth, mostly as single triangles: solid shapes that no mip level can thin away.

import { type BuildContext, dmath, type Mesh, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { add, Cards, cross, fitted, lerp, mul, type Rib, settle, unit } from './cards.ts';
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

function drawBlade(c: Cards, b: Blade, segments: number, wide: number, uv: Uv): void {
  const ribs: Rib[] = [];
  let at = b.root;
  const step = b.length / segments;
  const out: Vec3 = [dmath.cos(b.yaw), dmath.sin(b.yaw), 0];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const ang = rad(b.lean + b.fall * dmath.pow(t, 1.6));
    const dir: Vec3 = [out[0] * dmath.sin(ang), out[1] * dmath.sin(ang), dmath.cos(ang)];
    // The blade turns about its own length on the way up.
    const flat: Vec3 = [-out[1], out[0], 0];
    const tw = b.twist * t;
    const face = cross(dir, flat);
    const across = unit(add(mul(flat, dmath.cos(tw)), face, dmath.sin(tw)));
    ribs.push({
      at,
      across,
      width:
        i === segments
          ? 0
          : b.width *
            wide *
            (0.62 + 0.38 * dmath.sin(Math.PI * (0.25 + 0.6 * t))) *
            (1 - 0.55 * t * t),
      along: t,
    });
    const next = rad(b.lean + b.fall * dmath.pow(Math.min(1, t + 0.5 / segments), 1.6));
    at = add(at, [out[0] * dmath.sin(next), out[1] * dmath.sin(next), dmath.cos(next)], step);
    // Nothing sinks through the soil: a blade that reaches it lies along it.
    if (at[2] < 0.004) at = [at[0], at[1], 0.004];
  }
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
    (a, x) => uv(i % 4, a, x),
    (a) => mul([1, 0.96, 0.86], 0.6 + 0.4 * a),
  );
  if (lod === 2) {
    /** Where the straight far stem is as high as the bent near one at `t`: the bend bows off it. */
    const onStem = (t: number): Vec3 => lerp(at(0), at(1), (t * (1 - 0.06 * t)) / 0.94);
    // Two clumps off either side of the stem, or one on every other culm (the budget): narrow and
    // leaning, where one wide kite over the whole head was a flat diamond.
    const clumps = [
      [0.8, 1.04, 0.012],
      [0.68, 0.87, -0.022],
    ] as const;
    for (const [from, to, off] of clumps.slice(0, i % 2 ? 1 : 2)) {
      const push = add(mul(out, 0.6 * Math.abs(off)), side, off);
      const heart = add(lerp(at(from), at(to), 0.5), push);
      const wide = mul(side, 0.012);
      c.kite(onStem(from), heart, add(at(to), push), wide, (a, x) => uv(HEAD_CELL, a, x), HEAD);
    }
    return;
  }
  for (const [k, [t, reach, size]] of CLUMPS.entries()) {
    const o = at(t);
    // The panicle is one-sided: every clump leans the same way, off alternate sides of the stem.
    const off = add(mul(out, 0.75), side, (k % 2 ? 1 : -1) * 0.6);
    const heart = add(o, add(mul(off, reach), [0, 0, reach * 0.8]));
    if (reach > 0 && lod === 0) {
      const w = mul(side, 0.0014);
      c.kite(o, lerp(o, heart, 0.5), heart, w, (a, x) => uv(1, a, x), [0.9, 0.9, 0.7]);
    }
    const n = lod === 0 ? 17 : 3;
    for (let q = 0; q < n; q++) {
      const spin = q * GOLDEN + i;
      // Spikelets stand up and out from the clump's heart, the lowest ones widest.
      const f = (q + 0.5) / n;
      const s: Vec3 = [dmath.cos(spin), dmath.sin(spin), 0];
      const dir = unit(add(mul(s, 0.75 * (1 - 0.7 * f)), [out[0] * 0.25, out[1] * 0.25, 0.85]));
      const base = add(heart, add(mul(s, 0.16 * size), [0, 0, (f - 0.45) * size]));
      const long = size * (lod === 0 ? 0.56 : 1.2) * rng.range(0.85, 1.15);
      const half = mul(unit(cross(dir, s)), long * (lod === 0 ? 0.19 : 0.28));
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

/** Most blades the far tuft bends: each costs two triangles more than a straight one. */
const FAR_BENT = 13;

export function grass(ctx: BuildContext, p: GrassParams): void {
  const uv = cellUv(BLADE, BLADE_CELLS);
  // One list of blades; a farther LOD keeps every n-th, wider and with fewer bends.
  const draw = (blades: readonly Blade[], rng: Rng, lod: number): Mesh => {
    const c = new Cards(0.25);
    // Dry grass is all thin arching blades: more of them far off, and narrower, or it was a few straps.
    const arching = p.droop > 90;
    const every = [1, 3, arching ? 4 : 5][lod] ?? 1;
    const wide = [1, 2.4, arching ? 4.2 : 6][lod] ?? 1;
    let bent = 0;
    blades.forEach((b, i) => {
      if (i % every !== 0) return;
      const bends = Math.min(8, 4 + Math.floor((b.length * b.fall) / 9));
      // Far off a blade is one triangle, unless it falls so far that a straight one would lie flat. How
      // many do is the seed's choice, up to what the budget holds: on a tuft in seed, whose heads take
      // the rest of it, none may.
      const far = b.fall > 85 && p.heads === 0 && bent < FAR_BENT ? 2 : 1;
      if (far === 2) bent++;
      drawBlade(c, b, [bends, 2, far][lod] ?? 1, wide, uv);
    });
    const heads = rng.fork('heads');
    // A stream each: how many spikelets a LOD draws must not move the next culm.
    for (let i = 0; i < p.heads; i++) culm(c, heads.fork(`culm_${i}`), p, i, lod, uv);
    return c.build(BLADE);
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
