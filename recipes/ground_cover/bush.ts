// Red-osier dogwood (Cornus sericea): a thicket of arching red stems from one root crown, side
// shoots and leaves always in opposite pairs, each pair turned a quarter from the last. LOD0 sets
// every leaf, creased, on its shoot; LOD1 trades each shoot's leaves for one leafy-twig card; LOD2 is
// a vase of twenty twig cards over every fourth stem (three). The fruiting variant carries flat heads of
// white berries, and pays for them at LOD2 with two of the cards: eighteen, over two of its eleven stems.

import {
  type BuildContext,
  cellRect,
  dmath,
  hex,
  type Mesh,
  merge,
  type Rng,
  sweep,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { berries, farHeads, fruiting, type Perch } from './berries.ts';
import { add, Cards, cross, dot, fitted, lerp, mul, settle, sub, unit } from './cards.ts';
import { across, along, GOLDEN, reach, type Shoot, UP } from './shoots.ts';
import { LEAF, LEAF_CELLS } from './strips.ts';

export interface BushParams {
  /** Spread (X, Y) and height, metres. */
  readonly size: Vec3;
  readonly stems: number;
  /** Side-shoot pairs per stem and leaf pairs per shoot. */
  readonly shoots: number;
  readonly pairs: number;
  /** Leaf length, metres, before the seeded spread. */
  readonly leaf: number;
  /** Shoots that end in a head of berries. */
  readonly fruit: number;
}

/** Bark: grey-brown at the foot of old wood, the species' blood red on the young. */
const OLD = hex('#5d4238');
const RED = hex('#8f2f2c');
/** Share of its girth a stem and a shoot have lost by the tip. */
const TAPER = [0.8, 0.6] as const;

function grow(rng: Rng, p: BushParams): Shoot[] {
  const out: Shoot[] = [];
  for (let i = 0; i < p.stems; i++) {
    const ring = Math.sqrt((i + 0.4) / p.stems);
    const yaw = i * GOLDEN + rng.range(-0.25, 0.25);
    const lean = 0.1 + 0.82 * ring * ring + rng.range(-0.06, 0.1);
    const s: Vec3 = [dmath.cos(yaw), dmath.sin(yaw), 0];
    const long = p.size[2] * (1.08 - 0.2 * ring) * rng.range(0.88, 1.06);
    const path = reach(
      mul(s, 0.02 + 0.07 * ring),
      [s[0] * lean, s[1] * lean, 1],
      long,
      5,
      0.35 * ring,
    );
    const radius = rng.range(0.0075, 0.011);
    out.push({ path, radius, level: 0, turn: rng.range(0, 3) });
    for (let k = 0; k < p.shoots; k++) {
      const t = 0.17 + (0.77 * (k + rng.range(0.1, 0.6))) / p.shoots;
      const { at, dir } = along(path, t);
      for (const hand of [-1, 1] as const) {
        // Opposite pairs, each a quarter turn on from the pair below.
        const side = mul(across(dir, k * (Math.PI / 2) + yaw), hand);
        const l = p.size[2] * rng.range(0.24, 0.36) * (1.15 - 0.55 * t);
        const way = unit(add(mul(side, 0.95), dir, 0.55));
        // Near its tip a stem is as thin as its shoots: they start well past its far side, never on it.
        const girth = radius * (1 - TAPER[0] * t);
        out.push({
          path: reach(add(at, way, -2 * girth), way, l, 2, 0.55),
          radius: Math.min(0.0036, 0.8 * girth),
          level: 1,
          turn: rng.range(0, 3),
        });
      }
    }
  }
  return out;
}

/** Shade by depth: the middle of a bush is dark, its shell is lit. */
function depth(p: Vec3, size: Vec3): number {
  const r = dmath.hypot(p[0] / (size[0] / 2), p[1] / (size[1] / 2), (p[2] / size[2] - 0.42) / 0.58);
  return 0.46 + 0.54 * Math.min(1, dmath.pow(r, 1.4));
}

/** Leaves of one shoot: opposite pairs toward the tip, faces up, tips hanging. */
function leaves(c: Cards, rng: Rng, s: Shoot, p: BushParams, uv: ReturnType<typeof cellUv>): void {
  const from = s.level === 0 ? 0.72 : 0.24;
  for (let k = 0; k < p.pairs; k++) {
    const last = k === p.pairs - 1;
    const { at, dir } = along(s.path, from + ((1 - from) * k) / (p.pairs - 1));
    for (const hand of [-1, 1] as const) {
      const side = mul(across(dir, s.turn + k * (Math.PI / 2)), hand);
      const out = unit(
        add(add(mul(side, 1), dir, last ? 0.9 : 0.45), [0, 0, rng.range(-0.25, 0.2)]),
      );
      const long = p.leaf * rng.range(0.78, 1.15) * (last ? 0.82 : 1);
      const top = unit(add(add(UP, out, -dot(UP, out)), side, rng.range(-0.25, 0.25)));
      const half = mul(unit(cross(out, top)), long * 0.25);
      const hang = add(add(at, out, long), UP, -long * 0.22);
      // The lowest leaves rest on the soil: a tip below it would lift the whole plant off its roots.
      const tip: Vec3 = [hang[0], hang[1], Math.max(0.03, hang[2])];
      const v = depth(at, p.size) * rng.range(0.84, 1);
      const cell = last ? 0 : 1 + rng.int(0, LEAF_CELLS - 2);
      c.leaf({
        root: at,
        tip,
        half,
        lift: mul(top, long * 0.07),
        uv: (x, y) => uv(cell, x, y),
        dark: mul([0.94, 0.95, 0.9], v),
        light: [v, v, 0.92 * v],
      });
    }
  }
}

function bark(s: Shoot, size: Vec3, sides: number, steps: number, thick: number): Mesh {
  const path = Array.from({ length: steps + 1 }, (_, k) => along(s.path, k / steps).at);
  const m = sweep({
    section: { radius: s.radius * thick, segments: sides },
    path,
    scale: path.map((_, k) => 1 - TAPER[s.level] * (k / steps)),
    color: RED,
    strip: 'plain',
  });
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < colors.length; i += 3) {
    const q: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
    const t = s.level === 1 ? 1 : Math.min(1, q[2] / (0.4 * size[2]));
    const c = mul(lerp(OLD, RED, t), 0.55 + 0.45 * depth(q, size));
    for (let k = 0; k < 3; k++) colors[i + k] = c[k] ?? 0;
  }
  return { ...m, colors };
}

/** A leafy-twig card on the built-in broadleaf cell: twig end at `root`, growing along `v`. */
function twig(c: Cards, root: Vec3, u: Vec3, v: Vec3, tint: Vec3): void {
  const r = cellRect('foliage_broadleaf');
  c.quad(
    add(root, u, -0.5),
    u,
    v,
    (x, y) => [r.u0 + (0.06 + 0.84 * x) * (r.u1 - r.u0), r.v0 + (0.3 + 0.68 * y) * (r.v1 - r.v0)],
    mul(tint, 0.88),
    tint,
  );
}
/** Brings the twig cell's green to the painted leaves'. */
const TWIG_TINT: Vec3 = [0.96, 1, 0.8];
const FAR_CARDS = 20;
/** Share of the far cards that stand round the sides; the others close the top. */
const RIM = 0.7;

export function bush(ctx: BuildContext, p: BushParams): void {
  const lod = ctx.lod;
  const heart: Vec3 = [0, 0, p.size[2] * 0.45];
  const fine = (shoots: readonly Shoot[], rng: Rng): Mesh => {
    const c = new Cards(0.45, heart);
    const r = rng.fork('leaves');
    const uv = cellUv(LEAF, LEAF_CELLS);
    for (const s of shoots) leaves(c, r, s, p, uv);
    return c.build(LEAF);
  };
  const { near, wood, shoots, fit, rng } = settle(ctx.rng, 'thicket', p.size, (r) => {
    const grown = grow(r, p);
    const crown = fine(grown, r);
    const sticks = grown.map((s) => bark(s, p.size, s.level === 0 ? 5 : 3, s.path.length - 1, 1));
    return { near: crown, wood: sticks, shoots: grown, meshes: [crown, ...sticks] };
  });
  const heads = fruiting(shoots, p);
  // The far heads are paid for in twigs.
  const cards = heads.length > 0 ? FAR_CARDS - 2 : FAR_CARDS;
  const perches: Perch[] = [];
  const far = (): Mesh => {
    const c = new Cards(0.6, heart);
    const r = rng.fork('cards');
    const r2 = rng.fork('tilt');
    if (lod === 1)
      for (const s of shoots) {
        // One spray to a shoot, spread flat with its face to the light, as the leaves lie.
        const { at, dir } = along(s.path, s.level === 0 ? 0.62 : 0.12);
        const tint = mul(
          TWIG_TINT,
          (0.62 + 0.38 * depth(along(s.path, 0.8).at, p.size)) * r.range(0.9, 1),
        );
        const face = unit(add(sub(at, heart), UP, 0.5));
        const u = unit(cross(dir, face));
        twig(c, at, mul(u, p.size[2] * 0.25), mul(dir, p.size[2] * 0.26), tint);
      }
    // Far off the bush is a vase: twigs stand round an inverted cone, narrow at the root crown and wide
    // above. (Laid on a sphere they made a hollow ball.)
    else
      for (let k = 0; k < cards; k++) {
        const t = (k + 0.5) / cards;
        const a = k * GOLDEN;
        const out: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
        // The last quarter closes the top; the rest climb the cone, further out the higher they are.
        const top = Math.max(0, (t - RIM) / (1 - RIM));
        const r = top > 0 ? 0.22 - 0.14 * top : 0.13 + 0.25 * (t / RIM);
        const lean = top > 0 ? 1.7 : 0.45;
        const v = unit([out[0] * lean, out[1] * lean, 1]);
        // Turned well off the cone, left and right in turn. A card square to it is edge-on wherever it
        // makes the outline (a bare stem with specks), and lies on the next like an artichoke's scale.
        const spin = (k % 2 === 0 ? 1 : -1) * r2.range(0.7, 1);
        const flat: Vec3 = add(mul([-out[1], out[0], 0], dmath.cos(spin)), out, dmath.sin(spin));
        const roll = r2.range(-0.3, 0.3);
        const u = unit(add(flat, v, roll));
        const [w, h] = [p.size[0] * 0.44, p.size[2] * 0.56];
        const at: Vec3 = [
          out[0] * p.size[0] * r,
          out[1] * p.size[1] * r,
          p.size[2] * (top > 0 ? 0.8 : 0.35 + 0.34 * (t / RIM)),
        ];
        const rise = unit(add(v, u, -roll));
        // A vertex colour ends at 1: the lightest twigs take the painted leaf as it is.
        const tint = mul(TWIG_TINT, Math.min(1, r2.range(0.92, 1.12) * (0.86 + 0.2 * t)));
        twig(c, add(at, rise, -h / 2), mul(u, w), mul(rise, h), tint);
        if (top === 0) {
          // Where the twig's picture is all leaf: a head sits on them, 3 cm off the card's outer face.
          const face = unit(cross(rise, u));
          const off = mul(face, dot(face, out) < 0 ? -0.03 : 0.03);
          perches.push({ at: add(add(add(at, u, 0.05 * w), rise, 0.1 * h), off), out });
        }
      }
    return c.build();
  };
  const fruit = rng.fork('fruit');
  const crown =
    lod === 0
      ? near
      : heads.length > 0
        ? merge([far(), farHeads(lod, fruit, heads, perches)])
        : far();
  // The far vase is laid out at the published size already; the grown LODs are brought to it.
  ctx.part('leaves', lod === 2 ? crown : fitted(crown, fit), {
    surface: 'cutout',
    collider: 'none',
  });
  const stems = shoots.filter((s) => s.level === 0);
  const frame: Mesh[] =
    lod === 0
      ? wood
      : lod === 1
        ? stems.map((s) => bark(s, p.size, 3, 2, 1.1))
        : stems.filter((_, i) => i % 4 === 3).map((s) => bark(s, p.size, 3, 1, 1.6));
  if (lod === 0) for (const h of heads) frame.push(berries(fruit, h));
  ctx.part('stems', fitted(merge(frame), fit), { collider: 'none' });
}
