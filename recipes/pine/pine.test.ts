// The Scots pine keeps what names it at every LOD: a filled, broken crown of pads, a bole grey and
// fissured below and orange above, and one outline. Failure cases first: the tree kind's own pine,
// hollow over its bole.
import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
  stripRect,
  tree,
  treeReal,
} from '@developerz.ai/ts23d';
import { silhouetteReads } from '@developerz.ai/ts23d/testing';
import { crownCover } from '../_lib/trees/cover.ts';
import { grainShare } from '../_lib/trees/grain.ts';
import { pine } from './pine.ts';

const size = { height: 22, spread: 11.5, dbh: 0.9 };
const kindPine = defineAsset({
  name: 'pine_kind',
  kind: 'vegetation',
  real: treeReal(size),
  budget: { triangles: [30000, 8000, 400] },
  build(ctx) {
    tree(ctx, { species: 'pine', ...size });
  },
});
const lods = ([0, 1, 2] as const).map((lod) => compile(pine, { lod }));
const mesh = (c: CompiledAsset | undefined, name: string): Mesh => {
  const m = c?.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};

describe('pine crown', () => {
  it("the kind's pine fails: hollow, too few needles over a quarter of its crown", () => {
    expect(crownCover(compile(kindPine, { lod: 0 }))).toBeLessThan(0.75);
  });

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: needle pads cover the crown`, () => {
      const c = lods[lod];
      expect(c ? crownCover(c) : 0).toBeGreaterThan(0.78);
    });

  it('LOD2 holds the outline of LOD0 from front, side and 3/4', () => {
    const views = silhouetteReads(pine);
    expect(views.length).toBe(3);
    for (const v of views) expect(v.iou).toBeGreaterThanOrEqual(0.85);
  }, 120_000);
});

describe('pine bole', () => {
  /** Lowest and highest vertex of a mesh on a strip, metres. */
  const reach = (m: Mesh, strip: 'bark_oak' | 'bark_pine'): [number, number] => {
    const r = stripRect(strip);
    const zs: number[] = [];
    for (let i = 0; i < m.positions.length / 3; i++) {
      const v = m.uvs[i * 2 + 1] ?? 0;
      if (v > r.v0 && v < r.v1) zs.push(m.positions[i * 3 + 2] ?? 0);
    }
    return [Math.min(...zs), Math.max(...zs)];
  };

  for (const lod of [0, 1, 2] as const) {
    it(`LOD${lod}: fissures run up it, on both barks`, () => {
      const trunk = mesh(lods[lod], 'trunk');
      expect(grainShare(trunk, 'bark_oak', [0, 0, 1])).toBeGreaterThan(0.95);
      expect(grainShare(trunk, 'bark_pine', [0, 0, 1])).toBeGreaterThan(0.95);
    });

    it(`LOD${lod}: grey old bark below, orange above, changing over at 7–11 m`, () => {
      const trunk = mesh(lods[lod], 'trunk');
      const [grey, orange] = [reach(trunk, 'bark_oak'), reach(trunk, 'bark_pine')];
      expect(grey[0]).toBeLessThan(2);
      expect(grey[1]).toBeGreaterThan(7);
      expect(grey[1]).toBeLessThan(11);
      expect(orange[1]).toBeGreaterThan(12);
    });
  }
});
