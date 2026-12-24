// Red-osier dogwood (Cornus sericea): a thicket of arching red stems from one root crown, side
// shoots and leaves always in opposite pairs, each pair turned a quarter from the last. LOD0 sets
// every leaf, creased, on its shoot; LOD1 trades each shoot's leaves for one leafy-twig card; LOD2 is
// a vase of twenty twig cards over every fourth stem (three). The fruiting variant carries flat heads of
// white berries, and pays for them at LOD2 with two of the cards: eighteen, over two of its eleven stems.

import {
  type BuildContext,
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
import { seatOf, TWIG, twigCard } from './twig.ts';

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
/** Bark gone from a dead twig: grey wood. */
const DEAD = hex('#9a8f84');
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

/** Dead twigs low down, where no light reaches: bare, grey, snapped off short, standing out of the leaves. */
function deadTwigs(rng: Rng, shoots: readonly Shoot[], p: BushParams): Shoot[] {
  const stems = shoots.filter((s) => s.level === 0);
  // The outermost stems, whose feet are seen; the fruiting bush has spent its triangles on berries.
  const few = p.fruit > 0 ? 3 : 8;
  return stems.slice(-few).map((s) => {
    const { at, dir } = along(s.path, rng.range(0.1, 0.24));
    const out = unit([at[0], at[1], 0]);
    const side: Vec3 = [-out[1], out[0], 0];
    const way = unit(add(add(out, side, rng.range(-0.9, 0.9)), dir, rng.range(0.2, 0.55)));
    const girth = s.radius * (1 - 0.2 * TAPER[0]);
    const long = p.size[2] * rng.range(0.16, 0.27);
    return {
      path: reach(add(at, way, -1.5 * girth), way, long, 2, rng.range(-0.5, 0.1)),
      radius: Math.min(0.0045, 0.8 * girth),
      level: 1,
      turn: 0,
    };
  });
}

/** Shade by depth: the middle of a bush is dark, its shell is lit. */
function depth(p: Vec3, size: Vec3): number {
  const r = dmath.hypot(p[0] / (size[0] / 2), p[1] / (size[1] / 2), (p[2] / size[2] - 0.42) / 0.58);
  return 0.46 + 0.54 * Math.min(1, dmath.pow(r, 1.4));
}

/** The tone of leaves at `v` of full light: what they lose is blue first. */
const pale = (v: number): Vec3 => [v, v, 0.92 * v];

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
        light: pale(v),
      });
    }
  }
}

function bark(
  s: Shoot,
  size: Vec3,
  sides: number,
  steps: number,
  thick: number,
  dead = false,
): Mesh {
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
    const c = mul(dead ? DEAD : lerp(OLD, RED, t), (dead ? 0.75 : 0.55) + 0.45 * depth(q, size));
    for (let k = 0; k < 3; k++) colors[i + k] = c[k] ?? 0;
  }
  return { ...m, colors };
}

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
    const bare = deadTwigs(r.fork('dead'), grown, p).map((s) => bark(s, p.size, 3, 2, 1, true));
    const all = [...sticks, ...bare];
    return { near: crown, wood: all, shoots: grown, meshes: [crown, ...all] };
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
      for (const [i, s] of shoots.entries()) {
        // One spray to a shoot, spread flat with its face to the light, as the leaves lie.
        const { at, dir } = along(s.path, s.level === 0 ? 0.72 : 0.12);
        const tint = pale(depth(along(s.path, 0.6).at, p.size) * r.range(0.84, 1));
        // Rolled left and right in turn, or the ones on top were lines in the air, seen from the side.
        const face = unit(add(sub(at, heart), UP, 0.5));
        const [a, b] = [unit(cross(dir, face)), (i % 2 === 0 ? 1 : -1) * r.range(0.35, 0.8)];
        const u = add(mul(a, dmath.cos(b)), cross(dir, a), dmath.sin(b));
        twigCard(c, 'spray', i, at, mul(u, p.size[2] * 0.2), mul(dir, p.size[2] * 0.26), tint);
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
        // (Leaning further, the ones on top lay flat and threw back a grey sky.)
        const lean = top > 0 ? 0.9 : 0.5;
        const v = unit([out[0] * lean, out[1] * lean, 1]);
        // Turned well off the cone, left and right in turn. A card square to it is edge-on wherever it
        // makes the outline (a bare stem with specks), and lies on the next like an artichoke's scale.
        const spin = (k % 2 === 0 ? 1 : -1) * r2.range(0.7, 1);
        const flat: Vec3 = add(mul([-out[1], out[0], 0], dmath.cos(spin)), out, dmath.sin(spin));
        const roll = r2.range(-0.3, 0.3);
        const u = unit(add(flat, v, roll));
        const [w, h] = [p.size[0] * 0.36, p.size[2] * 0.6];
        const at: Vec3 = [
          out[0] * p.size[0] * r,
          out[1] * p.size[1] * r,
          p.size[2] * (top > 0 ? 0.7 : 0.35 + 0.34 * (t / RIM)),
        ];
        const rise = unit(add(v, u, -roll));
        const tint = pale(Math.min(1, r2.range(0.92, 1.12) * (0.66 + 0.16 * t)));
        twigCard(c, 'bough', k, add(at, rise, -h / 2), mul(u, w), mul(rise, h), tint);
        if (top === 0) {
          // Where the bough's picture is all leaf: a head sits there, 3 cm off the card's outer face.
          const [x, y] = seatOf(k, 0.09);
          const face = unit(cross(rise, u));
          const off = mul(face, dot(face, out) < 0 ? -0.03 : 0.03);
          perches.push({ at: add(add(add(at, u, (x - 0.5) * w), rise, (y - 0.5) * h), off), out });
        }
      }
    return c.build(TWIG);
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
