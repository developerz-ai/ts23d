// The far set wears what the near one wears, where it wears it. Failure first: rust lies between rings that
// LOD2 does not have, so the lamp's joints and the hydrant's foot turned from rust to black at the switch.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { carried } from './far-wear.ts';
import { IN } from './inches.ts';
import { CAP } from './lamp-profiles.ts';
import { BLACK, ENAMEL, GREEN } from './materials.ts';
import { fire_hydrant, litter_bin, park_bench, street_lamp } from './street_furniture.ts';
import { turned } from './turned.ts';

type Asset = typeof street_lamp;
const mesh = (asset: Asset, lod: 0 | 1 | 2, part: string): Mesh => {
  const m = compiled(asset, lod).parts.find((p) => p.name === part)?.mesh;
  if (!m) throw new Error(`no '${part}' at LOD${lod}`);
  return m;
};
const at = (a: ArrayLike<number>, v: number): Vec3 => [
  a[v * 3] ?? 0,
  a[v * 3 + 1] ?? 0,
  a[v * 3 + 2] ?? 0,
];
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** What the outermost surface shows on a level ray inwards: looked at round the axis, between two heights. */
function shown(m: Mesh, low: number, high: number): Vec3 {
  let [sum, seen]: [Vec3, number] = [[0, 0, 0], 0];
  const faces = Array.from({ length: m.indices.length / 3 }, (_, t) =>
    [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0),
  ).filter((f) => {
    const zs = f.map((v) => at(m.positions, v)[2]);
    return Math.min(...zs) <= high && Math.max(...zs) >= low;
  });
  for (let i = 0; i < 6; i++)
    for (let b = 0; b < 24; b++) {
      const z = low + ((high - low) * (i + 0.5)) / 6;
      const a = ((b + 0.37) / 24) * Math.PI * 2;
      const way: Vec3 = [dmath.cos(a), dmath.sin(a), 0];
      let [out, color]: [number, Vec3 | undefined] = [0, undefined];
      for (const f of faces) {
        const [p, q, r] = f.map((v) => {
          const c = at(m.positions, v);
          // Across the ray, up, and out along it.
          return [c[1] * way[0] - c[0] * way[1], c[2] - z, c[0] * way[0] + c[1] * way[1]] as const;
        });
        if (!p || !q || !r) continue;
        const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
        if (Math.abs(area) < 1e-12) continue;
        const u = (q[0] * r[1] - r[0] * q[1]) / area;
        const v = (r[0] * p[1] - p[0] * r[1]) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const d = u * p[2] + v * q[2] + (1 - u - v) * r[2];
        if (d <= out) continue;
        const [cp, cq, cr] = f.map((w) => at(m.colors, w)) as [Vec3, Vec3, Vec3];
        out = d;
        color = [0, 1, 2].map(
          (k) => u * (cp[k] ?? 0) + v * (cq[k] ?? 0) + (1 - u - v) * (cr[k] ?? 0),
        ) as [number, number, number];
      }
      if (!color) continue;
      sum = [sum[0] + color[0], sum[1] + color[1], sum[2] + color[2]];
      seen++;
    }
  expect(seen).toBeGreaterThan(100);
  return [sum[0] / seen, sum[1] / seen, sum[2] / seen];
}
/** How much redder than its blue a colour is: rust, not dust. */
const rust = (c: Vec3): number => c[0] - c[2];

describe('rust from afar', () => {
  for (const [what, asset, part, low, high] of [
    ['the cove of the lamp', street_lamp, 'post', 3.4 * IN, 9 * IN],
    ['its wreath', street_lamp, 'post', 36.2 * IN, 39.2 * IN],
    ['the collar of the hydrant', fire_hydrant, 'barrel', 0.3 * IN, 2.9 * IN],
    ['its barrel under the outlets', fire_hydrant, 'barrel', 4 * IN, 9 * IN],
  ] as const)
    it(`${what} is as rusty at LOD2 as close by`, () => {
      const [near, far] = [
        shown(mesh(asset, 0, part), low, high),
        shown(mesh(asset, 2, part), low, high),
      ];
      expect(rust(near)).toBeGreaterThan(0.008);
      expect(rust(far) / rust(near)).toBeWithin(0.5, 1.6);
    });

  it("the lantern's cup, a part of the post far off, too", () => {
    const [low, high] = [(CAP + 1) * IN, (CAP + 3.2) * IN];
    const near = shown(mesh(street_lamp, 0, 'lantern'), low, high);
    const far = shown(mesh(street_lamp, 2, 'post'), low, high);
    expect(rust(far) / rust(near)).toBeWithin(0.5, 1.6);
  });
});

describe('carried', () => {
  const shell = (rings: number, sides: number): Mesh =>
    turned({
      profile: Array.from({ length: rings }, (_, i) => [0.1, i / (rings - 1)] as const),
      segments: sides,
      color: BLACK,
      strip: ENAMEL,
    });
  const tinted = (m: Mesh, of: (p: Vec3) => Vec3): Mesh => ({
    ...m,
    colors: Float32Array.from({ length: m.colors.length }, (_, i) => {
      return of(at(m.positions, Math.floor(i / 3)))[i % 3] ?? 0;
    }),
  });

  it('gives back what the far shell can draw: a slope up the shell, exactly', () => {
    const slope = (p: Vec3): Vec3 => mix([0.1, 0.2, 0.3], [0.5, 0.3, 0.1], p[2]);
    const m = carried(shell(2, 6), tinted(shell(20, 24), slope), 6);
    for (let v = 0; v < m.positions.length / 3; v++) {
      const [want, got] = [slope(at(m.positions, v)), at(m.colors, v)];
      for (const k of [0, 1, 2] as const) expect(got[k]).toBeCloseTo(want[k], 2);
    }
  });

  it('leaves the colour of a ring the near mesh has nothing to say about', () => {
    const low = tinted(shell(20, 24), () => [1, 1, 1]);
    const near = { ...low, positions: low.positions.map((c, i) => (i % 3 === 2 ? c * 0.4 : c)) };
    const m = carried(shell(3, 6), near, 6);
    const top = Array.from({ length: m.positions.length / 3 }, (_, v) => v).filter(
      (v) => at(m.positions, v)[2] > 0.9,
    );
    expect(top.length).toBeGreaterThan(5);
    for (const v of top) expect(at(m.colors, v)[0]).toBeCloseTo(BLACK[0], 5);
  });
});

describe('the far hydrant', () => {
  it('turns collar and barrel alike, so they meet in one level line', () => {
    const m = mesh(fire_hydrant, 2, 'barrel');
    // Corners of an eight-sided ring stand 45° apart: where in those 45° does each of them stand?
    const turns = new Set<number>();
    for (let v = 0; v < m.positions.length / 3; v++) {
      const [x, y] = at(m.positions, v);
      turns.add(Math.round((((dmath.atan2(y, x) * 180) / Math.PI + 360) % 45) * 10) % 450);
    }
    expect([...turns]).toEqual([225]);
  });
});

describe('the tie rod of the bench', () => {
  const long = (lod: 0 | 1 | 2): { m: Mesh; ids: number[] } => {
    const m = mesh(park_bench, lod, 'fixings');
    const ids: number[] = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const f = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const ys = f.map((v) => at(m.positions, v)[1]);
      if (Math.max(...ys) - Math.min(...ys) > 1.4) ids.push(...f);
    }
    return { m, ids };
  };
  it('is there at every LOD, from leg to leg', () => {
    for (const lod of [0, 1, 2] as const)
      expect(long(lod).ids.length / 3).toBeGreaterThanOrEqual(8);
  });
  it('is one grey: no crystals of zinc as wide as itself', () => {
    for (const lod of [0, 1, 2] as const) {
      const { m, ids } = long(lod);
      const on = new Set(ids);
      const { v0, v1 } = stripRect(ENAMEL);
      for (const v of on) expect(m.uvs[v * 2 + 1]).toBeWithin(v0, v1);
    }
  });
});

describe('the far bin', () => {
  it('shows dark gaps between its straps', () => {
    const m = mesh(litter_bin, 2, 'drum');
    let [dark, all] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const f = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const [p, q, r] = f.map((v) => at(m.positions, v)) as [Vec3, Vec3, Vec3];
      const n = [
        (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]),
        (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]),
      ] as const;
      // The outside alone.
      if (n[0] * p[0] + n[1] * p[1] < 0) continue;
      const area = dmath.hypot(...n) / 2;
      const isDark = f.every((v) => at(m.colors, v)[1] < 0.6 * GREEN[1]);
      if (isDark) dark += area;
      else all += area;
    }
    expect(dark / all).toBeWithin(0.15, 0.5);
  });
});
