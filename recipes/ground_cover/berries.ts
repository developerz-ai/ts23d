// The dogwood's fruit: domed heads of white berries over the leaves, at every LOD. Near by each berry is
// there, on its ray; farther off a head is painted on a card, and at LOD2 six on the outside of the bush
// stand for them all. (Heads deep in the leaves were hard to find, and gone at LOD2.)

import {
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  merge,
  type Rng,
  stripRect,
  sweep,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cellUv } from '../_lib/surface/cells.ts';
import { add, Cards, cross, dot, mul, sub, unit } from './cards.ts';
import { across, along, GOLDEN, type Shoot, UP } from './shoots.ts';
import { BERRY_CELLS, BERRY_HEAD } from './strips.ts';

const BERRY = hex('#f0f3f2');
const RAY = hex('#94764a');
/** Stalk of a head: the shoots' own red. */
const STALK = hex('#8f2f2c');

export interface Fruiting {
  /** Spread (X, Y) and height, metres. */
  readonly size: Vec3;
  /** Shoots that end in a head of berries. */
  readonly fruit: number;
}

/** Radius of a berry head, m. */
const HEAD = 0.028;
/** Heads at LOD2: larger than life, they stand for them all. */
const FAR_HEADS = 6;
const PALE: Vec3 = [1, 1, 1];

/** The shoots that end in a head: the high ones furthest out, where a passer-by sees them. */
export function fruiting(shoots: readonly Shoot[], p: Fruiting): Shoot[] {
  const shown = (s: Shoot): number => {
    const t = along(s.path, 1).at;
    return dmath.hypot(t[0] / p.size[0], t[1] / p.size[1], (0.9 * t[2]) / p.size[2]);
  };
  const out: Shoot[] = [];
  const high = shoots.filter((s) => s.level === 1 && along(s.path, 1).at[2] > p.size[2] * 0.45);
  for (const s of high.sort((a, b) => shown(b) - shown(a))) {
    const { at } = along(s.path, 1);
    const near = out.some((o) => {
      const d = sub(along(o.path, 1).at, at);
      return dot(d, d) < 0.013;
    });
    if (!near && out.length < p.fruit) out.push(s);
  }
  return out;
}

/** A domed head of white berries, crowded on short rays from one stalk at the shoot's tip. */
export function berries(rng: Rng, s: Shoot): Mesh {
  const { at, dir } = along(s.path, 1);
  const mb = new MeshBuilder();
  const plain = stripRect('plain');
  const uv = [(plain.u0 + plain.u1) / 2, (plain.v0 + plain.v1) / 2] as const;
  const top = unit(add(mul(dir, 0.5), UP));
  // On a stalk that clears the last pair of leaves.
  const fork = add(at, top, 0.05);
  const twig3 = (radius: number, path: readonly Vec3[], color: Vec3): Mesh =>
    sweep({ section: { radius, segments: 3 }, path, color, strip: 'plain' });
  const rays = [twig3(0.0015, [add(at, dir, -0.004), fork], STALK)];
  // Shoulder to shoulder, so the head is one white cushion: with green between them they were lost.
  const count = 18;
  for (let k = 0; k < count; k++) {
    const f = (k + 0.4) / count;
    const rise = 0.021 - 0.013 * f + rng.range(-0.002, 0.002);
    const o = add(add(fork, across(top, k * GOLDEN), HEAD * Math.sqrt(f)), top, rise);
    const d = 0.0066 * rng.range(0.86, 1.06);
    const axes: readonly Vec3[] = [
      [1, 0, 0],
      [0, 1, 0],
      [-1, 0, 0],
      [0, -1, 0],
    ];
    const put = (n: Vec3, v: number): number =>
      mb.vertex({ p: add(o, n, d), n, uv, color: mul(BERRY, v) });
    const [hi, lo] = [put(UP, 1), put([0, 0, -1], 0.8)];
    const ring = axes.map((n) => put(n, 0.92));
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % 4] ?? a;
      mb.tri(a, b, hi);
      mb.tri(b, a, lo);
    });
    rays.push(twig3(0.0009, [add(fork, top, -0.003), o], RAY));
  }
  return merge([mappedOnto(mb.build(), 'plain'), ...rays]);
}

/** A place on the far bush a head can sit on, and the way out of the bush there. */
export interface Perch {
  readonly at: Vec3;
  readonly out: Vec3;
}

/**
 * The heads from afar: each a painted round cluster on one card, its face up and out. (Blunt cones of
 * three and five faces read as white chips of paper.) At LOD2 the few sit on the highest twigs, `perches`.
 */
export function farHeads(
  lod: 1 | 2,
  rng: Rng,
  heads: readonly Shoot[],
  perches: readonly Perch[],
): Mesh {
  const c = new Cards(0.5);
  const uv = cellUv(BERRY_HEAD, BERRY_CELLS);
  const put = (heart: Vec3, top: Vec3, wide: number, i: number): void => {
    const u = mul(across(top, i), wide);
    const v = cross(top, u);
    const cell = i % BERRY_CELLS;
    c.quad(add(add(heart, u, -0.5), v, -0.5), u, v, (x, y) => uv(cell, x, y), PALE, PALE);
  };
  if (lod === 1)
    for (const [i, h] of heads.entries()) {
      const { at, dir } = along(h.path, 1);
      const top = unit(add(mul(dir, 0.5), UP));
      // Two that cross, tilted: a flat one is a line in the air for whoever stands beside the bush.
      const tilt = across(top, i * GOLDEN);
      for (const k of [-0.7, 0.7]) put(add(at, top, 0.055), unit(add(top, tilt, k)), 2.3 * HEAD, i);
    }
  else {
    const high = [...perches].sort((a, b) => b.at[2] - a.at[2]).slice(0, FAR_HEADS);
    for (const [i, { at, out }] of high.entries())
      put(at, unit(add(out, UP, rng.range(0.6, 1.2))), 3.7 * HEAD, i);
  }
  return c.build(BERRY_HEAD);
}
