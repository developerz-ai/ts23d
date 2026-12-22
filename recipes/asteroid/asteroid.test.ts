// The mining rock. Failure first: crystals rooted on the field stood in the air on a far mesh,
// which cuts metres off a lump; veins painted into vertex colours were an orange smear, so a vein
// must be geometry with a clean edge, on the rock, narrower than its widest.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  compile,
  createRng,
  dmath,
  type Lod,
  type Mesh,
  type Vec3,
} from '@developerz.ai/ts23d';
import { assertLodSilhouette } from '@developerz.ai/ts23d/testing';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { asteroid, asteroid_b, asteroid_c } from './asteroid.ts';
import { meshCrossing } from './crystals.ts';
import { FractureNetwork } from './fractures.ts';
import { clip } from './veins.ts';

const part = (a: Asset, lod: Lod, name: string): Mesh => {
  const m = compile(a, { lod }).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no '${name}' at LOD${lod}`);
  return m;
};
/** Connected pieces of a mesh whose corners are split, joined by position: vertex lists. */
function pieces(m: Mesh): number[][] {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    root.set(k, r);
    return r;
  };
  const key = (v: number): string =>
    [0, 1, 2].map((c) => Math.round((m.positions[v * 3 + c] ?? 0) * 1e4)).join(',');
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => key(m.indices[t + k] ?? 0));
    root.set(find(b ?? ''), find(a ?? ''));
    root.set(find(c ?? ''), find(a ?? ''));
  }
  const out = new Map<string, number[]>();
  for (let v = 0; v < m.positions.length / 3; v++) {
    const r = find(key(v));
    out.set(r, [...(out.get(r) ?? []), v]);
  }
  return [...out.values()];
}
const point = (m: Mesh, v: number): Vec3 => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];
/** Whether a point lies inside a closed mesh: an odd number of walls along a ray. */
function inside(m: Mesh, p: Vec3): boolean {
  let n = 0;
  const dir: Vec3 = [0.5231, 0.6147, 0.5903];
  let from = p;
  for (;;) {
    let next = Infinity;
    for (let t = 0; t < m.indices.length; t += 3) {
      const one = { ...m, indices: m.indices.subarray(t, t + 3) };
      const d = meshCrossing(one, from, dir, 99);
      if (d !== undefined && d > 1e-6 && d < next) next = d;
    }
    if (next === Infinity) return n % 2 === 1;
    n++;
    from = [from[0] + dir[0] * next, from[1] + dir[1] * next, from[2] + dir[2] * next];
  }
}

describe('ore crystals', () => {
  for (const a of [asteroid, asteroid_b, asteroid_c])
    for (const lod of [1, 2] as const)
      it(`${a.name} LOD${lod}: every crystal's foot is inside the rock as drawn`, () => {
        const rock = part(a, lod, 'rock');
        const m = part(a, lod, 'ore_crystals');
        const all = pieces(m);
        expect(all.length).toBe(4 * (lod === 1 ? 5 : 2));
        for (const vs of all) {
          // The foot is the middle of the root ring: the crystal's darkest vertices.
          const dark = Math.min(...vs.map((v) => m.colors[v * 3 + 1] ?? 1));
          const ring = vs.filter((v) => (m.colors[v * 3 + 1] ?? 1) < dark * 2.2);
          const foot = [0, 1, 2].map(
            (c) => ring.reduce((t, v) => t + (point(m, v)[c] ?? 0), 0) / ring.length,
          );
          expect(inside(rock, [foot[0] ?? 0, foot[1] ?? 0, foot[2] ?? 0])).toBe(true);
        }
      }, 60_000);
});

describe('fracture network', () => {
  const net = new FractureNetwork(createRng(4), { cell: 2, fill: 0.5, reach: 6 });
  it('measures the gap to a face and gives it a side', () => {
    net.seek([1.3, -0.4, 2.2]);
    const { block, next, gap } = net;
    const s = net.side([1.3, -0.4, 2.2], block, next);
    expect(s).toBeLessThan(0);
    expect(-s).toBeCloseTo(gap, 12);
    expect(net.side([1.3, -0.4, 2.2], next, block)).toBeCloseTo(-s, 12);
  });
  it('fills a face or not, whichever side asks', () => {
    let filled = 0;
    for (let k = 0; k < 400; k++) {
      expect(net.filled(k, k + 7)).toBe(net.filled(k + 7, k));
      if (net.filled(k, k + 7)) filled++;
    }
    expect(filled).toBeGreaterThan(140);
    expect(filled).toBeLessThan(260);
  });
});

describe('vein clipping', () => {
  const corner = (x: number, y: number, s: number) =>
    ({ p: [x, y, 0], n: [0, 0, 1], s: [s, -9] }) as const;
  it('cuts a triangle to the band between the walls, and drops one outside it', () => {
    const tri = [corner(-4, 0, -4), corner(4, 0, 4), corner(0, 3, 0)];
    const band = clip(clip(tri, 0, 1), 0, -1);
    expect(band.length).toBe(5);
    for (const c of band) expect(Math.abs(c.s[0])).toBeLessThanOrEqual(1);
    expect(Math.min(...band.map((c) => c.p[0]))).toBeCloseTo(-1, 9);
    expect(clip([corner(0, 0, 2), corner(1, 0, 3), corner(0, 1, 4)], 0, 1)).toEqual([]);
  });
});

describe('vein normals', () => {
  it('stay unit length where a wall cuts between two that lean apart', () => {
    const lean = (x: number, s: number, n: readonly [number, number, number]) =>
      ({ p: [x, 0, 0], n, s: [s, -9] }) as const;
    const band = clip(
      [lean(0, 0, [0.8, 0, 0.6]), lean(1, 2, [-0.8, 0, 0.6]), lean(0, 0, [0, 1, 0])],
      0,
      1,
    );
    expect(band.length).toBe(4);
    for (const { n } of band) expect(dmath.norm(n)).toBeCloseTo(1, 9);
  });
});

describe('the far rock', () => {
  // Uncompensated, coarse cells shrank it: IoU 0.79–0.82, a visible pop at the switch.
  for (const a of [asteroid, asteroid_b, asteroid_c])
    it(`${a.name}: LOD2 keeps the outline of LOD0`, () => {
      expect(assertLodSilhouette(a, 0.85)).toBeGreaterThanOrEqual(0.85);
    }, 60_000);
});

describe('the rock up close', () => {
  // A row of regolith stood for a metre: 26 texels a metre in the glTF's sheet, smooth clay.
  it('is painted with over 45 texels a metre', () => {
    for (const a of [asteroid, asteroid_b, asteroid_c])
      expect(texelsPerMetre(part(a, 0, 'rock'))).toBeGreaterThan(45);
  }, 60_000);

  it('breaks into facets without a jump: a step in the field sheds chips that float', () => {
    const net = new FractureNetwork(createRng(3), { cell: 0.95, fill: 0, reach: 4 });
    const height = (x: number, y: number): number => net.facet([x, y, 0.4], 0.62, 0.3);
    let [step, tall] = [0, 0];
    for (let y = -3; y <= 3; y += 0.37)
      for (let x = -3; x < 3; x += 0.01) {
        step = Math.max(step, Math.abs(height(x + 0.01, y) - height(x, y)));
        tall = Math.max(tall, Math.abs(height(x, y)));
      }
    expect(tall).toBeGreaterThan(0.1);
    // 1 cm along the rock climbs 6 cm at the most; unblended planes jumped by over 20.
    expect(step).toBeLessThan(0.06);
  });

  // Undivided bands have corners on their edges only: tinted there, the far ore was all rust stain,
  // two fifths darker than near by, and the veins dimmed at the switch.
  it('ore keeps its brightness from LOD0 to LOD1 (±15 %)', () => {
    const mean = (a: Asset, lod: Lod): number => {
      const m = part(a, lod, 'ore_veins');
      let [sum, area] = [0, 0];
      for (let t = 0; t < m.indices.length; t += 3) {
        const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const [p, q, s] = v.map((k) => point(m, k));
        if (!p || !q || !s) throw new Error('no triangle');
        const e = (c: Vec3, i: number): number => (c[i] ?? 0) - (p[i] ?? 0);
        const n = [0, 1, 2].map((i) => {
          const [j, k] = [(i + 1) % 3, (i + 2) % 3];
          return e(q, j) * e(s, k) - e(q, k) * e(s, j);
        });
        const size = dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0);
        area += size;
        sum += (size * v.reduce((c, k) => c + (m.colors[k * 3 + 1] ?? 0), 0)) / 3;
      }
      return sum / area;
    };
    for (const a of [asteroid, asteroid_b, asteroid_c]) {
      const ratio = mean(a, 1) / mean(a, 0);
      expect(ratio).toBeGreaterThan(0.85);
      expect(ratio).toBeLessThan(1.15);
    }
  }, 60_000);

  it('has no hair-thin ore: every scrap of a vein is wide enough to see', () => {
    for (const lod of [0, 1] as const) {
      const m = part(asteroid_c, lod, 'ore_veins');
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => point(m, m.indices[t + k] ?? 0));
        if (!a || !b || !c) throw new Error('no triangle');
        const e = (q: Vec3, i: number): number => (q[i] ?? 0) - (a[i] ?? 0);
        const n = [0, 1, 2].map((i) => {
          const [j, k] = [(i + 1) % 3, (i + 2) % 3];
          return e(b, j) * e(c, k) - e(b, k) * e(c, j);
        });
        expect(dmath.hypot(n[0] ?? 0, n[1] ?? 0, n[2] ?? 0) / 2).toBeGreaterThan(5e-6);
      }
    }
  });
});
