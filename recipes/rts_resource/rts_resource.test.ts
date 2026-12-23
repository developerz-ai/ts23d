// Sunstone is broken mineral, not turned rod: every face of a crystal shades flat, a harvested one ends
// in a steep splintered break and not a sliced disc, and its foot is dark where it leaves the rock.
// Failure first: a round-shaded prism and a level cut must fail. At LOD2 the rubble is stones on the
// ground, never one upright slab, and the rock keeps its value.

import { describe, expect, it } from 'bun:test';
import {
  createRng,
  cross,
  cylinder,
  dmath,
  dot,
  type Lod,
  type Mesh,
  normalize,
  place,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { HULL_ENAMEL, HULL_ENAMEL_FAR } from '../_lib/hull/enamel.ts';
import { HULL_RAINED } from '../_lib/hull/rained.ts';
import { brokenBlock } from '../_lib/rts/facets.ts';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { rts_faction } from '../rts_faction/rts_faction.ts';
import { crust } from './crust.ts';
import { cluster, crystal } from './crystals.ts';
import { grounded } from './grounded.ts';
import { rts_resource, rts_resource_depleted } from './rts_resource.ts';
import { BASALT_FACE, SALT_CRUST, SUNSTONE_FACE } from './strips.ts';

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

/** The separate stones `faces` make up, joined over corners at one point; the one nearest the axis first. */
function pieces(faces: readonly Tri[]): Tri[][] {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    return r;
  };
  const key = (p: Vec3): string => p.map((v) => Math.round(v * 1e4)).join();
  for (const { p } of faces) for (const q of [p[1], p[2]]) root.set(find(key(q)), find(key(p[0])));
  const by = new Map<string, Tri[]>();
  for (const t of faces) {
    const r = find(key(t.p[0]));
    by.set(r, [...(by.get(r) ?? []), t]);
  }
  const off = (ts: readonly Tri[]): number => {
    const mean = (k: 0 | 1): number =>
      ts.reduce((sum, t) => sum + t.p[0][k] + t.p[1][k] + t.p[2][k], 0) / (3 * ts.length);
    return dmath.hypot(mean(0), mean(1));
  };
  return [...by.values()].sort((x, y) => off(x) - off(y));
}

/** Height of the triangle over (x, y); −∞ beside it. */
function heightOver([a, b, c]: Tri['p'], x: number, y: number): number {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (area < 1e-9) return -Infinity;
  const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area;
  const v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
  return u < 0 || v < 0 || u + v > 1 ? -Infinity : u * a[2] + v * b[2] + (1 - u - v) * c[2];
}

/** Largest angle (degrees) between a triangle and the normals its corners shade with. */
const roundness = (m: Mesh): number => {
  if (m.indices.length === 0) throw new Error('no triangles to look at');
  return Math.max(
    ...triangles(m).flatMap((t) =>
      t.ids.map(
        (i) => (dmath.acos(Math.min(1, dot(t.n, normalize(at(m.normals, i))))) * 180) / Math.PI,
      ),
    ),
  );
};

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

describe('a cluster', () => {
  it('has crystals with points only while it is whole: its needles are sheared too', () => {
    // A point rises to 52° faces; a break is less than three.
    const one = { at: [0, 0, 0], lean: [0, 0, 1], n: 4, h: 1.7 } as const;
    const tall = (state: 'whole' | 'stub'): number[] =>
      pieces(triangles(cluster(0, one, state, createRng(4)))).map((ts) =>
        Math.max(...ts.flatMap((t) => t.p.map((p) => p[2]))),
      );
    // Leader, three companions, three needles; near by the big ones are two pieces each.
    expect(tall('whole').filter((z) => z > 0.2).length).toBeGreaterThanOrEqual(7);
    for (const z of tall('stub')) expect(z).toBeLessThan(0.55);
    const needles = tall('stub').filter((z) => z < 0.25);
    expect(needles.length).toBeGreaterThanOrEqual(3);
  });
});

describe('what stands in the ground', () => {
  it('ends at it, each face lit as it lies', () => {
    const sunk = place(crystal(1, 0.1, 0.6, 'whole', createRng(3)), {
      at: [0, 0, 0.03],
      yaw: 0.4,
      pitch: 0.9,
    });
    expect(Math.min(...triangles(sunk).flatMap((t) => t.p.map((p) => p[2])))).toBeLessThan(-0.05);
    const m = grounded(sunk);
    expect(Math.min(...triangles(m).flatMap((t) => t.p.map((p) => p[2])))).toBe(0);
    expect(roundness(m)).toBeLessThan(1);
    // Nothing lies on the ground that was under it.
    for (const t of triangles(m)) expect(Math.max(...t.p.map((p) => p[2]))).toBeGreaterThan(0);
  });
  for (const asset of [rts_resource, rts_resource_depleted])
    it(`${asset.name}: the crystals shade flat where they stand, at every LOD`, () => {
      for (const lod of LODS) {
        const name = asset === rts_resource ? 'crystals' : 'crystal_stubs';
        const m = compiled(asset, lod).parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        expect(roundness(m)).toBeLessThan(1);
      }
    });
});

describe('far rubble', () => {
  for (const asset of [rts_resource, rts_resource_depleted])
    it(`${asset.name}: LOD2 spoil lies low, like the near heap`, () => {
      const top = (lod: Lod): number => {
        const m = compiled(asset, lod).parts.find((p) => p.name === 'spoil')?.mesh;
        if (!m || m.indices.length === 0) throw new Error(`no spoil at LOD${lod}`);
        const p = m.positions;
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
        const m = compiled(asset, lod).parts.find((p) => p.name === 'rock')?.mesh;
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
      const m = compiled(asset, 0).parts.find((p) => p.name === 'rock')?.mesh;
      if (!m) throw new Error('no rock');
      expect(texelsPerMetre(m)).toBeGreaterThan(45);
    });
});

describe('the salt', () => {
  // Failure first: salt that was only the slab's top face ended in the slab's ruler-straight outline.
  it('lies on the slab as a layer with a broken edge that shows the basalt', () => {
    const slab = brokenBlock({
      rng: createRng(7),
      size: [1.4, 1.1, 0.45],
      cuts: 4,
      rim: 0,
      strip: 'plain',
      color: () => [1, 1, 1],
    });
    const salt = crust(slab, {
      rng: createRng(7),
      thick: 0.045,
      snapped: false,
      top: [1, 1, 1],
      edge: [1, 1, 1],
    });
    const topOf = (m: Mesh): { area: number; z: number } => {
      const flat = triangles(m).filter((t) => t.n[2] > 0.999);
      const z = Math.max(...flat.map((t) => t.p[0][2]));
      const area = flat
        .filter((t) => t.p[0][2] > z - 1e-3)
        .reduce((s, t) => s + dmath.norm(cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0]))) / 2, 0);
      return { area, z };
    };
    const [rock, layer] = [topOf(slab), topOf(salt)];
    expect(layer.z - rock.z).toBeCloseTo(0.045, 3);
    // Bitten back all round, and still most of the slab.
    expect(layer.area / rock.area).toBeWithin(0.6, 0.93);
    // No side of its outline runs on for longer than two breaks.
    const walls = triangles(salt).filter((t) => Math.abs(t.n[2]) < 0.01);
    const run = Math.max(
      ...walls.map((t) =>
        Math.max(...t.p.flatMap((p) => t.p.map((q) => dmath.hypot(p[0] - q[0], p[1] - q[1])))),
      ),
    );
    expect(run).toBeLessThan(0.4);
  });

  // Failure first: even steps of 17 cm, each in or out, and a sheet as thick at its edge as anywhere:
  // torn paper. A brittle crust snaps in long breaks and short ones, and is thin where it ends.
  it('snaps in breaks of uneven length and rises from its edge over a shoulder', () => {
    const slab = brokenBlock({
      rng: createRng(7),
      size: [1.4, 1.1, 0.45],
      cuts: 4,
      rim: 0,
      strip: 'plain',
      color: () => [1, 1, 1],
    });
    for (let seed = 1; seed <= 6; seed++) {
      const salt = crust(slab, {
        rng: createRng(seed),
        thick: 0.06,
        snapped: false,
        top: [1, 1, 1],
        edge: [1, 1, 1],
      });
      const faces = triangles(salt);
      const walls = faces.filter((t) => Math.abs(t.n[2]) < 0.01);
      const runs = walls.map((t) =>
        Math.max(...t.p.flatMap((p) => t.p.map((q) => dmath.hypot(p[0] - q[0], p[1] - q[1])))),
      );
      expect(Math.max(...runs) / Math.min(...runs)).toBeGreaterThan(3);
      const top = Math.max(...faces.flatMap((t) => t.p.map((p) => p[2])));
      const lip = Math.max(...walls.flatMap((t) => t.p.map((p) => p[2])));
      const foot = Math.min(...walls.flatMap((t) => t.p.map((p) => p[2])));
      expect((lip - foot) / (top - foot)).toBeWithin(0.3, 0.7);
      expect(faces.filter((t) => t.n[2] > 0.2 && t.n[2] < 0.98).length).toBeGreaterThan(20);
    }
  });
});

// Failure first: the crystal took the row the hull enamel holds, and a scene with both would not compile.
describe('beside the rest of its faction', () => {
  it('has rows of its own on the sheet, apart from the hull paints', () => {
    const rows = [
      SALT_CRUST,
      BASALT_FACE,
      SUNSTONE_FACE,
      HULL_ENAMEL,
      HULL_ENAMEL_FAR,
      HULL_RAINED,
    ].map((id) => stripRect(id).v0);
    expect(new Set(rows).size).toBe(rows.length);
  });

  it('compiles in the faction scene at every LOD', () => {
    for (const lod of LODS) expect(() => compiled(rts_faction, lod)).not.toThrow();
  }, 60_000);
});

describe('the far deposit', () => {
  // Failure first: with two cuts for the near core's eight, its corners stood 0.46 m out of the slabs that
  // lean on it, and split the front one in two.
  it('keeps the core under the slabs at every LOD', () => {
    for (const asset of [rts_resource, rts_resource_depleted])
      for (const lod of LODS) {
        const m = compiled(asset, lod).parts.find((p) => p.name === 'rock')?.mesh;
        if (!m) throw new Error('no rock');
        const [core, ...slabs] = pieces(triangles(m));
        if (!core) throw new Error('no core');
        const over = slabs.flat().filter((t) => t.n[2] > 0.05);
        for (const [x, y, z] of core.flatMap((t) => t.p)) {
          const roof = Math.max(...over.map((t) => heightOver(t.p, x, y)));
          if (roof > 0) expect(z - roof, `${asset.name} lod ${lod}`).toBeLessThan(0.15);
        }
      }
  });
});

describe('the crystals', () => {
  // Failure first: one tone from edge to edge is moulded plastic, and glass is a colourless ghost wherever
  // nothing refracts. Opaque, with their inside painted along every face.
  it('are opaque and carry a painted inside, no face wider than its row', () => {
    const rect = stripRect(SUNSTONE_FACE);
    for (const [asset, name] of [
      [rts_resource, 'crystals'],
      [rts_resource_depleted, 'crystal_stubs'],
    ] as const)
      for (const lod of LODS) {
        const part = compiled(asset, lod).parts.find((p) => p.name === name);
        expect(part?.surface ?? 'opaque').toBe('opaque');
        const m = part?.mesh;
        if (!m) throw new Error('no crystals');
        const v = Array.from({ length: m.uvs.length / 2 }, (_, i) => m.uvs[i * 2 + 1] ?? 0);
        expect(Math.min(...v)).toBeGreaterThan(Math.min(rect.v0, rect.v1));
        expect(Math.max(...v)).toBeLessThan(Math.max(rect.v0, rect.v1));
        // Not one texel for all: the inside runs across and along.
        expect(new Set(v.map((x) => x.toFixed(4))).size).toBeGreaterThan(20);
      }
  });
});
