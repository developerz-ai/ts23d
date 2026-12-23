// The oak has a filled dome of leaves on wood that carries it, bark that runs up its bole, and a far
// LOD with the same outline. Failure cases first: the tree kind's own oak, leafy at its branch tips
// only and with its LOD2 crown of a few solid cards.
import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
  sweep,
  tree,
  treeReal,
} from '@developerz.ai/ts23d';
import { silhouetteReads } from '@developerz.ai/ts23d/testing';
import { texelsPerMetre } from '../_lib/terrain/texels.ts';
import { crownCover } from '../_lib/trees/cover.ts';
import { drawnOut, grainShare } from '../_lib/trees/grain.ts';
import { leaderOf, openJoint, overLedge } from '../_lib/trees/joint.ts';
import { oak } from './oak.ts';

const size = { height: 20, spread: 24, dbh: 1.3 };
const kindOak = defineAsset({
  name: 'oak_kind',
  kind: 'vegetation',
  real: treeReal(size),
  budget: { triangles: [30000, 8000, 400] },
  build(ctx) {
    tree(ctx, { species: 'oak', ...size });
  },
});
const lods = ([0, 1, 2] as const).map((lod) => compile(oak, { lod }));
const mesh = (c: CompiledAsset | undefined, name: string): Mesh => {
  const m = c?.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};

describe('oak crown', () => {
  it("the kind's oak fails: most of its crown shows too few leaves to cover it", () => {
    expect(crownCover(compile(kindOak, { lod: 0 }))).toBeLessThan(0.5);
  }, 60_000);

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: leaves stand all over the outside of the dome`, () => {
      const c = lods[lod];
      expect(c ? crownCover(c) : 0).toBeGreaterThan(0.85);
    }, 60_000);

  it('LOD2 holds the outline of LOD0 from front, side and 3/4', () => {
    const views = silhouetteReads(oak);
    expect(views.length).toBe(3);
    for (const v of views) expect(v.iou).toBeGreaterThanOrEqual(0.85);
  }, 120_000);
});

describe('oak bole', () => {
  it('a trunk swept the default way fails: its fissures run round it', () => {
    const swept = sweep({
      path: [0, 1, 2].map((z) => [0, 0, z] as const),
      section: { radius: 0.4, segments: 12 },
      strip: 'bark_oak',
      color: [1, 1, 1],
      caps: false,
    });
    expect(grainShare(swept, 'bark_oak', [0, 0, 1])).toBeLessThan(0.05);
  });

  it("the tree kind's bole has it right too", () => {
    const bole = mesh(compile(kindOak, { lod: 0 }), 'trunk');
    expect(grainShare(bole, 'bark_oak', [0, 0, 1])).toBeGreaterThan(0.8);
  });

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: the roots and the trunk meet in one ring`, () => {
      expect(openJoint(mesh(lods[lod], 'roots'), mesh(lods[lod], 'trunk'))).toBeLessThan(1e-4);
    });

  // Failure first: straight stretches up to 2.4 m, and on limbs under 10 cm of any length, drew one band of
  // bark out over all of it: 90 % of the limb area at LOD1 was over twice its length.
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: under a tenth of the limbs' bark is drawn out over twice its length`, () => {
      expect(drawnOut(mesh(lods[lod], 'branches'), 'bark_oak', 2)).toBeLessThan(0.1);
    });

  // Failure first: the far leader was half as wide as the bole it stands on.
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: the bole runs on into its leader, without a ledge`, () => {
      const at = lods[lod]?.parts.find((p) => p.name === 'crown')?.at ?? [0, 0, 0];
      const leader = leaderOf(mesh(lods[lod], 'branches'), at);
      // A six-sided leader shows 0.85 of its width across its flats.
      expect(overLedge(mesh(lods[lod], 'trunk'), leader)).toBeGreaterThan(0.84);
    });

  it('LOD2: roots, trunk and limbs are flat colour, never one band of bark drawn out over metres', () => {
    for (const name of ['roots', 'trunk', 'branches'])
      expect(grainShare(mesh(lods[2], name), 'bark_oak', [0, 0, 1])).toBeNaN();
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: bark fissures run up the trunk`, () => {
      expect(grainShare(mesh(lods[lod], 'trunk'), 'bark_oak', [0, 0, 1])).toBeGreaterThan(0.95);
    });
});

describe('oak turf', () => {
  // A row painted at 2 m gave it 16 texels a metre: a blurred green disc.
  it('is painted with over 25 texels a metre', () => {
    expect(texelsPerMetre(mesh(lods[0], 'ground'))).toBeGreaterThan(25);
  });
});
