// What a pilot knows the rock by from far away. Failure first: the far rock was a smooth pebble whose biggest
// craters were dents without a rim, and its gold lay on one side, none of it on the top.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  box,
  defineAsset,
  dmath,
  type Lod,
  type Mesh,
  sdf,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { asteroid, asteroid_b, asteroid_c, LENS } from './asteroid.ts';
import { type Body, bodyOf, type Crater } from './body.ts';
import { rimmed } from './far-rims.ts';
import { along, cross, dot, norm, type V } from './vec.ts';

const ROCKS: readonly (readonly [Asset, V])[] = [
  [asteroid, [5, 3.8, 3]],
  [asteroid_b, [4.2, 4, 3.3]],
  [asteroid_c, [6.6, 3, 2.5]],
];

/** The body a rock is meshed from: the same name and seed draw the same craters. */
function bodyIn(a: Asset, size: V): Body {
  const out: Body[] = [];
  const probe = defineAsset({
    name: a.name,
    kind: 'prop',
    ...(a.seed === undefined ? {} : { seed: a.seed }),
    budget: { triangles: [100, 100, 100] },
    build(ctx) {
      out.push(bodyOf(ctx, size, LENS));
      ctx.part('nothing', box({ size: [1, 1, 1], color: [1, 1, 1] }));
    },
  });
  compiled(probe, 2);
  const [body] = out;
  if (!body) throw new Error('no body');
  return body;
}

function part(a: Asset, lod: Lod, name: string): Mesh {
  const m = compiled(a, lod).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no '${name}' at LOD${lod}`);
  return m;
}
const corner = (m: Mesh, i: number, lift = 0): V => {
  const v = (m.indices[i] ?? 0) * 3;
  return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, (m.positions[v + 2] ?? 0) - lift];
};

/** How far a crater's rim stands over its floor in the mesh, on the mean of 24 bearings, in radii. */
function depth(m: Mesh, c: Crater, lift: number): number {
  const e1 = norm(cross(c.n, Math.abs(c.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const e2 = cross(c.n, e1);
  const down = along([0, 0, 0], c.n, -1);
  const height = (rho: number, a: number): number => {
    const flat = along(along(c.at, e1, rho * c.r * dmath.cos(a)), e2, rho * c.r * dmath.sin(a));
    const from = along(flat, c.n, 2 * c.r);
    let best = -2 * c.r;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => along(corner(m, t + k, lift), from, -1));
      if (!p || !q || !r) continue;
      const [u, v, w] = [dot(down, cross(q, r)), dot(down, cross(r, p)), dot(down, cross(p, q))];
      if (!((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) || u + v + w === 0)
        continue;
      const far = dot(p, cross(q, r)) / (u + v + w);
      if (far > 0) best = Math.max(best, 2 * c.r - far);
    }
    return best / c.r;
  };
  let sum = 0;
  for (let k = 0; k < 24; k++)
    sum += Math.max(...[0.8, 0.9, 1, 1.1].map((rho) => height(rho, (k * Math.PI) / 12)));
  return sum / 24 - height(0, 0);
}

describe('the far craters', () => {
  for (const [a, size] of ROCKS)
    it(`${a.name}: the biggest one, and three of the five biggest, are bowls with a rim`, () => {
      const body = bodyIn(a, size);
      const far = compiled(a, 2);
      const rock = far.parts.find((p) => p.name === 'rock')?.mesh;
      const [mine, pocket] = [far.parts.find((p) => p.name === 'mine_point_0'), body.pockets[0]];
      if (!rock || !mine || !pocket) throw new Error('no rock');
      // How far the rock was put up onto the ground, read off a socket that went with it.
      const lift = mine.at[2] - pocket.at[2] - 0.8 * pocket.n[2];
      const big = [...body.craters].sort((p, q) => q.r - p.r).slice(0, 5);
      const deep = big.map((c) => depth(rock, c, lift));
      expect(deep[0] ?? 0).toBeGreaterThan(0.45);
      expect(deep.filter((d) => d > 0.4).length).toBeGreaterThanOrEqual(3);
    }, 300_000);
});

describe('rimmed', () => {
  const ball = (p: Vec3): number => Math.sqrt(dot(p, p)) - 4;
  const m = sdf({
    field: ball,
    bounds: [
      [-5, -5, -5],
      [5, 5, 5],
    ],
    resolution: 1.5,
    color: [1, 1, 1],
    strip: 'plain',
  });
  const n = norm([0.3, 0.5, 0.8]);
  const one: Crater = { at: along([0, 0, 0], n, 4), n, r: 1.7 };
  const paint = (): Vec3 => [0.5, 0.5, 0.5];

  it('leaves the rock closed, every edge met by the face next to it', () => {
    const cut = rimmed(m, [one], ball, paint);
    expect(cut.indices).not.toEqual(m.indices);
    const edges = new Set<string>();
    for (let t = 0; t < cut.indices.length; t += 3)
      for (const k of [0, 1, 2])
        edges.add(`${cut.indices[t + k] ?? 0},${cut.indices[t + ((k + 1) % 3)] ?? 0}`);
    expect(edges.size).toBe(cut.indices.length);
    for (const e of edges) expect(edges.has(e.split(',').reverse().join())).toBe(true);
  });

  it('never cuts a crater through the rim of a bigger one', () => {
    const once = rimmed(m, [one], ball, paint);
    const beside: Crater = { ...one, r: 0.9, at: along(one.at, cross(n, [0, 0, 1]), 1.2) };
    expect(rimmed(m, [one, beside], ball, paint).positions).toEqual(once.positions);
  });
});

describe('the far gold', () => {
  const SIDES: Record<string, Vec3> = {
    front: [1, 0, 0],
    back: [-1, 0, 0],
    left: [0, 1, 0],
    right: [0, -1, 0],
    top: [0, 0, 1],
    // The three-quarter view it is shown from.
    'front quarter': LENS,
  };
  /** Ore (m²) that a side shows, seen square on. */
  const shown = (m: Mesh, side: Vec3): number => {
    let sum = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [corner(m, t), corner(m, t + 1), corner(m, t + 2)];
      const w = cross(along(b, a, -1), along(c, a, -1));
      const seen = dot(w, side);
      if (seen > 0.4 * Math.sqrt(dot(w, w))) sum += seen / 2;
    }
    return sum;
  };
  for (const [a] of ROCKS)
    it(`${a.name}: shows a seam on every side, about as much as near by`, () => {
      const [near, far] = [part(a, 0, 'ore_veins'), part(a, 2, 'ore_veins')];
      for (const [name, side] of Object.entries(SIDES)) {
        const due = shown(near, side);
        // (With no gold on either rock the share is no number, and no number is out of range.)
        if (!(due > 0)) throw new Error(`${name}: no gold near by to compare with`);
        const share = shown(far, side) / due;
        if (share < 0.55 || share > 1.8)
          throw new Error(`${name}: ${(100 * share).toFixed(0)} % of the gold it shows near by`);
      }
    }, 300_000);
});
