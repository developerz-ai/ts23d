// Sunstone is broken mineral, not turned rod: every face of a crystal shades flat, a harvested one ends
// in a steep splintered break and not a sliced disc, and its foot is dark where it leaves the rock.
// Failure first: a round-shaded prism and a level cut must fail. At LOD2 the rubble is stones on the
// ground, never one upright slab, and the rock keeps its value.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  createRng,
  cross,
  cylinder,
  dmath,
  dot,
  type Lod,
  type Mesh,
  normalize,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { crystal } from './crystals.ts';
import { rts_resource, rts_resource_depleted } from './rts_resource.ts';

const LODS: readonly Lod[] = [0, 1, 2];
const at = (a: ArrayLike<number>, i: number): Vec3 => [
  a[i * 3] ?? 0,
  a[i * 3 + 1] ?? 0,
  a[i * 3 + 2] ?? 0,
];

interface Tri {
  readonly ids: readonly [number, number, number];
  readonly p: readonly [Vec3, Vec3, Vec3];
  readonly n: Vec3;
}
const triangles = (m: Mesh): Tri[] =>
  Array.from({ length: m.indices.length / 3 }, (_, t): Tri => {
    const ids = [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0) as [number, number, number];
    const p = ids.map((i) => at(m.positions, i)) as [Vec3, Vec3, Vec3];
    return { ids, p, n: normalize(cross(sub(p[1], p[0]), sub(p[2], p[0]))) };
  });

/** Largest angle (degrees) between a triangle and the normals its corners shade with. */
const roundness = (m: Mesh): number =>
  Math.max(
    ...triangles(m).flatMap((t) =>
      t.ids.map(
        (i) => (dmath.acos(Math.min(1, dot(t.n, normalize(at(m.normals, i))))) * 180) / Math.PI,
      ),
    ),
  );

describe('crystal faces', () => {
  it('fails a turned rod: its corners are 15° off its faces', () => {
    const rod = cylinder({
      radius: 0.1,
      length: 0.6,
      segments: 6,
      axis: 'z',
      color: [1, 0.6, 0.1],
    });
    const smooth = { ...rod, normals: rod.positions.map((v, i) => (i % 3 === 2 ? 0 : v)) };
    expect(roundness(smooth)).toBeGreaterThan(15);
  });

  it('shade flat at every LOD and in every state', () => {
    for (const lod of LODS)
      for (const state of ['whole', 'broken', 'stub'] as const)
        expect(roundness(crystal(lod, 0.1, 0.6, state, createRng(3)))).toBeLessThan(1);
  });

  it('are darkest at the foot, where they leave the rock', () => {
    const m = crystal(0, 0.2, 2, 'whole', createRng(5));
    const mean = (pick: (z: number) => boolean): number => {
      const v: number[] = [];
      for (let i = 0; i < m.positions.length / 3; i++)
        if (pick(m.positions[i * 3 + 2] ?? 0)) v.push(...at(m.colors, i));
      return v.reduce((a, b) => a + b, 0) / v.length;
    };
    expect(mean((z) => z < -0.4) / mean((z) => z > 1)).toBeLessThan(0.4);
  });
});

/** Steepness (degrees off level) of each separate face on top of a crystal. */
const topFaces = (m: Mesh): number[] => {
  const seen = new Set<string>();
  for (const t of triangles(m)) if (t.n[2] > 0.35) seen.add(t.n.map((v) => v.toFixed(2)).join());
  return [...seen].map((k) => (dmath.acos(Number(k.split(',')[2])) * 180) / Math.PI);
};

describe('a harvested crystal', () => {
  it('fails a sliced end: one level disc', () => {
    const cut = cylinder({
      radius: 0.1,
      length: 0.3,
      segments: 6,
      axis: 'z',
      color: [1, 0.6, 0.1],
    });
    const tops = topFaces(cut);
    expect(tops).toHaveLength(1);
    expect(tops[0]).toBeLessThan(1);
  });

  it('ends in two or more fracture faces, all steeper than 20°', () => {
    for (const state of ['broken', 'stub'] as const)
      for (let seed = 1; seed <= 12; seed++) {
        const tops = topFaces(crystal(0, 0.2, 1.6, state, createRng(seed)));
        expect(tops.length).toBeGreaterThanOrEqual(2);
        expect(Math.min(...tops)).toBeGreaterThan(20);
      }
  });
});

describe('far rubble', () => {
  for (const asset of [rts_resource, rts_resource_depleted])
    it(`${asset.name}: LOD2 spoil lies low, like the near heap`, () => {
      const top = (lod: Lod): number => {
        const m = compile(asset, { lod }).parts.find((p) => p.name === 'spoil')?.mesh;
        const p = m?.positions ?? new Float32Array();
        return Math.max(...Array.from({ length: p.length / 3 }, (_, i) => p[i * 3 + 2] ?? 0));
      };
      expect(top(0)).toBeGreaterThan(0.1);
      expect(top(2)).toBeLessThanOrEqual(top(0) * 1.1);
    });
});

/** Area-weighted mean luminance of a mesh's vertex colour. */
function meanLuma(m: Mesh): number {
  let [sum, area] = [0, 0];
  const p = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  const luma = (i: number): number =>
    0.2126 * (m.colors[i * 3] ?? 0) +
    0.7152 * (m.colors[i * 3 + 1] ?? 0) +
    0.0722 * (m.colors[i * 3 + 2] ?? 0);
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const [a, b, c] = ids.map(p) as [Vec3, Vec3, Vec3];
    const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const w =
      dmath.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2;
    area += w;
    sum += (w * ids.reduce((s, i) => s + luma(i), 0)) / 3;
  }
  return sum / area;
}

describe('far rock value', () => {
  // The far rock has fewer slabs and no split-off lips: its mean value must not pop at the switch.
  for (const asset of [rts_resource, rts_resource_depleted])
    it(`${asset.name}: LOD2 rock keeps the LOD0 rock's mean value (±15 %)`, () => {
      const rock = (lod: 0 | 2): Mesh => {
        const m = compile(asset, { lod }).parts.find((p) => p.name === 'rock')?.mesh;
        if (!m) throw new Error('no rock part');
        return m;
      };
      const ratio = meanLuma(rock(2)) / meanLuma(rock(0));
      expect(ratio).toBeGreaterThan(0.85);
      expect(ratio).toBeLessThan(1.15);
    });
});

describe('the slabs up close', () => {
  // One row of the library's concrete lay stretched over a slab: 8 texels a metre, blurred streaks.
  for (const asset of [rts_resource, rts_resource_depleted])
    it(`${asset.name}: the rock is painted with over 45 texels a metre`, () => {
      const m = compile(asset, { lod: 0 }).parts.find((p) => p.name === 'rock')?.mesh;
      if (!m) throw new Error('no rock');
      expect(texelsPerMetre(m)).toBeGreaterThan(45);
    });
});
