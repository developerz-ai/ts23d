import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  compile,
  createRng,
  defineAsset,
  dmath,
  type Lod,
  type Mesh,
  Ts23dError,
  triangleCount,
  worldMeshes,
} from '../core/index.ts';
import { type StripId, stripRect } from '../material/index.ts';
import { measures, runQa } from '../qa/index.ts';
import { type TreeOptions, tree, treeReal, trees } from './vegetation.ts';
import { rootsMesh } from './vegetation-mesh.ts';
import type { TreeParams } from './vegetation-params.ts';
import { oak, SPECIES } from './vegetation-presets.ts';
import { grow } from './vegetation-skeleton.ts';

const asset = (o: TreeOptions, name = 'tree') =>
  defineAsset({
    name,
    kind: 'vegetation',
    budget: { triangles: [25000, 6000, 300] },
    build: (ctx) => {
      tree(ctx, o);
    },
  });

const tris = (o: TreeOptions, lod: Lod): number =>
  compile(asset(o), { lod }).parts.reduce((s, p) => s + (p.mesh ? triangleCount(p.mesh) : 0), 0);

describe('tree', () => {
  it('throws T3D_RECIPE_INVALID with a fix on an unknown species or a zero height', () => {
    const bad = (o: TreeOptions): Ts23dError => {
      try {
        compile(asset(o));
      } catch (e) {
        if (e instanceof Ts23dError) return e;
      }
      throw new Error('expected a Ts23dError');
    };
    const sp = bad({ species: 'baobab', height: 20 });
    expect(sp.code).toBe('T3D_RECIPE_INVALID');
    expect(sp.fix).toContain('oak');
    expect(bad({ species: 'oak', height: 0 }).fix).toContain('height must be > 0');
    expect(bad({ species: { ...oak, levels: [] }, height: 10 }).fix).toContain('1–3 branch levels');
  });

  it('refuses a spread or dbh that is no length, at every LOD (a negative one built inside out)', () => {
    for (const lod of [0, 1, 2] as Lod[])
      for (const [size, says] of [
        [{ spread: -2 }, 'tree spread is -2'],
        [{ spread: 0 }, 'tree spread is 0'],
        [{ dbh: Number.NaN }, 'tree dbh is NaN'],
        [{ dbh: 0 }, 'tree dbh is 0'],
        [{ height: Infinity }, 'tree height Infinity'],
      ] as const)
        expect(() => compile(asset({ species: 'oak', height: 12, ...size }), { lod })).toThrow(
          new RegExp(`T3D_RECIPE_INVALID.*${says}`),
        );
  });

  it('names parts trunk / roots / crown{branches, leaves}; LOD2 drops roots, keeps main limbs', () => {
    const names = (lod: Lod) =>
      compile(asset({ species: 'oak', height: 22 }), { lod }).parts.map((p) => p.name);
    expect(names(0)).toEqual(['trunk', 'roots', 'crown', 'branches', 'leaves']);
    expect(names(1)).toEqual(['trunk', 'roots', 'crown', 'branches', 'leaves']);
    expect(names(2)).toEqual(['trunk', 'crown', 'branches', 'leaves']);
    // A palm's first-order stems are its fronds: no limbs to keep.
    expect(
      compile(asset({ species: 'palm', height: 20 }), { lod: 2 }).parts.map((p) => p.name),
    ).toEqual(['trunk', 'crown', 'leaves']);
    const pre = compile(asset({ species: 'pine', height: 25, prefix: 'pine_3' })).parts.map(
      (p) => p.name,
    );
    expect(pre).toContain('pine_3_leaves');
  });

  it('the crown sways about X and is cleared against the wood that holds it', () => {
    const crown = compile(asset({ species: 'oak', height: 22 })).parts.find(
      (p) => p.name === 'crown',
    );
    expect(crown?.motion).toEqual({ kind: 'sway', axis: [1, 0, 0], degrees: 2, hz: 0.4 });
    expect(crown?.clearOf).toEqual(['trunk', 'roots']);
  });

  for (const species of Object.keys(SPECIES)) {
    it(`${species}: triangles fall with LOD, LOD2 < 300, QA passes at every LOD`, () => {
      const o: TreeOptions = {
        species,
        height: SPECIES[species as keyof typeof SPECIES].typical.height,
      };
      const t = [0, 1, 2].map((l) => tris(o, l as Lod));
      expect(t[0]).toBeGreaterThan(t[1] ?? 0);
      expect(t[1]).toBeGreaterThan(t[2] ?? 0);
      expect(t[2]).toBeLessThan(300);
      const typical = SPECIES[species as keyof typeof SPECIES].typical;
      const a = defineAsset({
        name: species,
        kind: 'vegetation',
        budget: { triangles: [25000, 6000, 300] },
        real: treeReal(typical),
        build: (ctx) => {
          tree(ctx, { species, ...typical });
        },
      });
      for (const lod of [0, 1, 2] as Lod[]) expect(runQa(compile(a, { lod }))).toEqual([]);
      // The full QA (clashes' sway volume over thousands of leaf cards) takes seconds per LOD.
    });
  }

  it('treeReal measures only parts that carry a mesh for every species (D-measures)', () => {
    const real = treeReal({ height: 18, spread: 8, dbh: 0.4, prefix: 'b' });
    expect(real.measures?.[1]?.parts).toEqual(['b_trunk', 'b_branches', 'b_leaves']);
    // Birch has no root flare and `crown` is a group: neither may be a selector.
    const a = defineAsset({
      name: 'birch',
      kind: 'vegetation',
      budget: { triangles: [25000, 6000, 300] },
      real: treeReal(SPECIES.birch.typical),
      build: (ctx) => {
        tree(ctx, { species: 'birch', ...SPECIES.birch.typical });
      },
    });
    expect(measures(compile(a, { lod: 0 }))).toEqual([]);
  });

  for (const lod of [0, 1, 2] as Lod[]) {
    it(`LOD${lod}: trunk Y extent is the DBH, also at a narrow spread`, () => {
      for (const o of [
        { species: 'oak', height: 20, spread: 18, dbh: 1.1 },
        { species: 'oak', height: 22, spread: 10, dbh: 1.3 },
        { species: 'birch', height: 20, dbh: 0.44 },
      ]) {
        const trunk = compile(asset(o), { lod }).parts.find((p) => p.name === 'trunk')?.mesh;
        const b = trunk ? boundsOf(trunk) : null;
        expect((b?.max[1] ?? 0) - (b?.min[1] ?? 0)).toBeCloseTo(o.dbh, 3);
      }
    });

    it(`LOD${lod}: stands on z = 0, no leaf underground, height from the ground up`, () => {
      for (const o of [
        { species: 'willow', height: 12 },
        { species: 'oak', height: 6 },
      ]) {
        const meshes = worldMeshes(compile(asset(o), { lod }).parts);
        const z = (n: string) => {
          const m = meshes.get(n);
          return m ? [boundsOf(m).min[2], boundsOf(m).max[2]] : [Infinity, -Infinity];
        };
        expect(z('trunk')[0]).toBeCloseTo(0, 4);
        expect(z('leaves')[0]).toBeGreaterThanOrEqual(0);
        const top = Math.max(z('trunk')[1] ?? 0, z('branches')[1] ?? 0, z('leaves')[1] ?? 0);
        expect(top).toBeCloseTo(o.height, 3);
      }
    });
  }

  it('root flare height comes from the real trunk radius, not the DBH correction', () => {
    const stems = grow(oak, { height: 22, dbh: 1.3 }, createRng(7));
    const trunk = stems[0];
    if (!trunk) throw new Error('no trunk');
    const top = (r: number) => boundsOf(rootsMesh(trunk, oak, 0, r, createRng(1))).max[2];
    expect(top(3)).toBeCloseTo(top(1), 6);
    expect(top(1)).toBeCloseTo(2.4 * 0.65, 6);
    const wide = boundsOf(rootsMesh(trunk, oak, 0, 3, createRng(1)));
    const thin = boundsOf(rootsMesh(trunk, oak, 0, 1, createRng(1)));
    expect(wide.max[0] - wide.min[0]).toBeCloseTo(3 * (thin.max[0] - thin.min[0]), 4);
  });

  it('is deterministic per seed, and a new seed grows a different tree', () => {
    const glb = (seed: number) =>
      compile(asset({ species: 'birch', height: 15, seed })).parts.find(
        (p) => p.name === 'branches',
      )?.mesh?.positions ?? new Float32Array();
    expect(Bun.hash(glb(1))).toBe(Bun.hash(glb(1)));
    expect(Bun.hash(glb(1))).not.toBe(Bun.hash(glb(2)));
  });

  it('presets spread and override; trees.variant makes a one-line recipe', () => {
    const autumn = { ...oak, leaves: { ...oak.leaves, color: [0.6, 0.3, 0.05] as const } };
    const c = compile(asset({ species: autumn, height: 22 }));
    const leaves = c.parts.find((p) => p.name === 'leaves')?.mesh;
    expect((leaves?.colors[0] ?? 0) > (leaves?.colors[2] ?? 1)).toBe(true);
    const v = trees.variant({ name: 'willow', params: { species: 'willow', height: 12 } });
    expect(v.kind).toBe('vegetation');
    expect(compile(v).parts.map((p) => p.name)).toContain('leaves');
  });
});

describe('grow (skeleton)', () => {
  it('roots every child on its parent axis (buried in the wood) and follows the phyllotaxis', () => {
    const stems = grow(oak, { height: 22, dbh: 1.3 }, createRng(7));
    expect(stems.filter((s) => s.level === 1)).toHaveLength(8);
    for (const s of stems.slice(1)) {
      const parent = stems[s.parent];
      const p0 = s.pts[0];
      if (!parent || !p0) throw new Error('orphan stem');
      // Distance from the child's first point to the parent's polyline.
      let best = Infinity;
      for (let i = 0; i + 1 < parent.pts.length; i++) {
        const a = parent.pts[i] ?? p0;
        const b = parent.pts[i + 1] ?? a;
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const t = Math.max(
          0,
          Math.min(
            1,
            ((p0[0] - a[0]) * (ab[0] ?? 0) +
              (p0[1] - a[1]) * (ab[1] ?? 0) +
              (p0[2] - a[2]) * (ab[2] ?? 0)) /
              (dmath.pow(ab[0] ?? 0, 2) + dmath.pow(ab[1] ?? 0, 2) + dmath.pow(ab[2] ?? 0, 2) || 1),
          ),
        );
        const d = dmath.hypot(
          p0[0] - a[0] - t * (ab[0] ?? 0),
          p0[1] - a[1] - t * (ab[1] ?? 0),
          p0[2] - a[2] - t * (ab[2] ?? 0),
        );
        best = Math.min(best, d);
      }
      // On the axis, not just inside the bark: the root is buried, so QA sees a face, not a kiss.
      expect(best).toBeLessThan(1e-6);
    }
  });
});

describe('bark', () => {
  /** Share of a mesh's area on `strip` whose painted figure (the way `axis` grows) runs up the trunk. */
  const upright = (m: Mesh, strip: StripId, axis: 0 | 1, cos = 0.94): number => {
    const band = stripRect(strip);
    let [good, all] = [0, 0];
    for (let t = 0; t < m.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const uv = ids.map((i) => [m.uvs[i * 2] ?? 0, m.uvs[i * 2 + 1] ?? 0] as const);
      if (uv.some(([, v]) => v < band.v0 || v > band.v1)) continue;
      const p = ids.map((i) => [0, 1, 2].map((k) => m.positions[i * 3 + k] ?? 0));
      const e = [1, 2].map((q) => [0, 1, 2].map((k) => (p[q]?.[k] ?? 0) - (p[0]?.[k] ?? 0)));
      const s = [1, 2].map((q) => (uv[q]?.[1 - axis] ?? 0) - (uv[0]?.[1 - axis] ?? 0));
      const way = [0, 1, 2].map(
        (k) => (e[0]?.[k] ?? 0) * (s[1] ?? 0) - (e[1]?.[k] ?? 0) * (s[0] ?? 0),
      );
      const n = [0, 1, 2].map((k) => {
        const [a, b] = [(k + 1) % 3, (k + 2) % 3];
        return (e[0]?.[a] ?? 0) * (e[1]?.[b] ?? 0) - (e[0]?.[b] ?? 0) * (e[1]?.[a] ?? 0);
      });
      const area = dmath.norm(n);
      if (area < 1e-12 || Math.abs(n[2] ?? 0) / area > 0.9) continue;
      all += area;
      if (Math.abs(way[2] ?? 0) > cos * dmath.norm(way)) good += area;
    }
    return good / all;
  };
  const trunkOf = (species: string | TreeParams, lod: Lod, part = 'trunk'): Mesh => {
    const m = compile(asset({ species, height: 20 }), { lod }).parts.find((p) => p.name === part);
    if (!m?.mesh) throw new Error(`no ${part}`);
    return m.mesh;
  };

  // The bark strips are painted with their fissures along V, `wood` with its grain along U.
  for (const [species, strip] of [
    ['oak', 'bark_oak'],
    ['pine', 'bark_pine'],
    ['palm', 'bark_oak'],
    ['willow', 'bark_oak'],
    ['birch', 'bark_birch'],
  ] as const)
    it(`${species} wears ${strip}, its fissures up the trunk at every LOD`, () => {
      for (const lod of [0, 1, 2] as Lod[])
        expect([lod, upright(trunkOf(species, lod), strip, 1)]).toEqual([lod, 1]);
      if (!SPECIES[species].roots) return;
      // The flare leans far out, and its fissures with it: they still climb more than the way round.
      const roots = trunkOf(species, 0, 'roots');
      expect(upright(roots, strip, 1, 0.25)).toBeGreaterThan(3 * upright(roots, strip, 0, 0.25));
      // Straight up it: from ring to ring no vertex column moves round the strip.
      const N = roots.positions.length / 3 / 4;
      for (let i = N; i < 4 * N; i++) expect(roots.uvs[i * 2]).toBe(roots.uvs[(i - N) * 2] ?? -1);
    });

  it('a plank strip keeps its grain along the trunk too, whichever way it is painted', () => {
    for (const lod of [0, 1, 2] as Lod[]) {
      const m = trunkOf({ ...oak, barkStrip: 'wood_weathered' }, lod);
      expect([lod, upright(m, 'wood_weathered', 0)]).toEqual([lod, 1]);
    }
  });

  it('leaves the texture its own colour: a near-white tint, not bark brown twice', () => {
    const m = trunkOf('oak', 0);
    expect(Math.min(...m.colors)).toBeGreaterThan(0.45);
    expect(Math.max(...m.colors)).toBeLessThanOrEqual(1);
  });
});
