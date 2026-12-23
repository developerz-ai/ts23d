// Bark on the trunks and roots of the tree kind: which way a strip lies, and what marks do to it.
import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, dmath, type Lod, type Mesh, type Vec3 } from '../core/index.ts';
import { type StripId, stripRect } from '../material/index.ts';
import { type TreeOptions, tree } from './vegetation.ts';
import type { TreeParams } from './vegetation-params.ts';
import { oak, SPECIES } from './vegetation-presets.ts';

const asset = (o: TreeOptions) =>
  defineAsset({
    name: 'tree',
    kind: 'vegetation',
    budget: { triangles: [25000, 6000, 300] },
    build: (ctx) => {
      tree(ctx, o);
    },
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

  it('dark marks darken a bark strip, light ones do not: brightness is what a mark is', () => {
    const mean = (color: Vec3, amount: number, bark = SPECIES.birch.bark): number => {
      const { colors } = trunkOf(
        { ...SPECIES.birch, bark, barkTop: bark, barkMarks: { color, amount } },
        0,
      );
      return colors.reduce((s, c) => s + c, 0) / colors.length;
    };
    const bare = mean([0, 0, 0], 0);
    expect(mean([0.02, 0.02, 0.02], 1)).toBeLessThan(0.4 * bare);
    expect(mean(SPECIES.birch.bark, 1)).toBeCloseTo(bare, 1);
    // As bright as the bark is no darker, on black bark too; a darker mark still is.
    const [black, coal] = [[0, 0, 0] as const, [0.0004, 0.0004, 0.0004] as const];
    expect(mean(black, 1, black)).toBeCloseTo(mean(black, 0, black), 1);
    expect(mean(black, 1, coal)).toBeLessThan(0.4 * mean(black, 0, coal));
    expect(mean(coal, 1, coal)).toBeCloseTo(mean(coal, 0, coal), 1);
  });

  it('leaves the texture its own colour: a near-white tint, not bark brown twice', () => {
    const m = trunkOf('oak', 0);
    expect(Math.min(...m.colors)).toBeGreaterThan(0.45);
    expect(Math.max(...m.colors)).toBeLessThanOrEqual(1);
  });
});
