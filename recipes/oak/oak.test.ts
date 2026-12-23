// The oak has a filled dome of leaves on wood that carries it, bark that runs up its bole, and a far
// LOD with the same outline. Failure cases first: the tree kind's own oak, leafy at its branch tips
// only and with its LOD2 crown of a few solid cards.
import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  DEFAULT_SHEET,
  defineAsset,
  dmath,
  type Mesh,
  sheetFor,
  sweep,
  tree,
  treeReal,
} from '@developerz.ai/ts23d';
import { paintedRegions, regionsSampled } from '@developerz.ai/ts23d/material';
import { compiled, silhouetteReads } from '@developerz.ai/ts23d/testing';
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
const lods = ([0, 1, 2] as const).map((lod) => compiled(oak, lod));
const mesh = (c: CompiledAsset | undefined, name: string): Mesh => {
  const m = c?.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part '${name}'`);
  return m;
};

/** How broad the leaves of a crown are, m: twice the leaf area its cards show over the outline of its
 * leaves, where they end at the sky and where one lies over another of a different green. */
function leafWidth(c: CompiledAsset | undefined): number {
  const SIZE = 2048;
  /** A step of green (of 255) between two texels that no single leaf has. */
  const STEP = 14;
  const leaves = mesh(c, 'leaves');
  if (!c) throw new Error('nothing compiled');
  const shown = { ...c, parts: c.parts.filter((p) => p.name === 'leaves') };
  const sheet = sheetFor(shown, { ...DEFAULT_SHEET, size: SIZE });
  const { albedo } = paintedRegions(sheet, regionsSampled(shown));
  const [us, vs] = [0, 1].map((k) => Array.from(leaves.uvs).filter((_, i) => i % 2 === k));
  const [x0, x1, y0, y1] = [us, vs].flatMap((a = []) =>
    [Math.min(...a), Math.max(...a)].map((v) => Math.round(v * SIZE)),
  ) as [number, number, number, number];
  const leaf = (x: number, y: number): boolean =>
    x >= x0 && x < x1 && y >= y0 && y < y1 && (albedo[(y * SIZE + x) * 4 + 3] ?? 0) > 127;
  const green = (x: number, y: number): number => albedo[(y * SIZE + x) * 4 + 1] ?? 0;
  let [area, outline] = [0, 0];
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (!leaf(x, y)) continue;
      area++;
      for (const [i, j] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const)
        if (!leaf(x + i, y + j) || Math.abs(green(x + i, y + j) - green(x, y)) > STEP) outline++;
    }
  // A card's first two corners lie side by side, across the painting.
  const at = (v: number, k: number): number => leaves.positions[v * 3 + k] ?? 0;
  const wide = Math.sqrt(
    [0, 1, 2].reduce((s, k) => s + (at(1, k) - at(0, k)) * (at(1, k) - at(0, k)), 0),
  );
  return ((2 * area) / outline) * (wide / (x1 - x0));
}

describe('oak crown', () => {
  it('LOD2 shows leaves, not metre-long blades: their outline is as fine as a crown needs', () => {
    // Failure first: the birch twig's sixty leaves on a card of six metres, each 70 cm long.
    expect(leafWidth(lods[0])).toBeLessThan(0.04);
    expect(leafWidth(lods[2])).toBeLessThan(0.1);
  }, 120_000);

  it("the kind's oak fails: most of its crown shows too few leaves to cover it", () => {
    expect(crownCover(compiled(kindOak, 0))).toBeLessThan(0.5);
  }, 120_000);

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: leaves stand all over the outside of the dome`, () => {
      const c = lods[lod];
      expect(c ? crownCover(c) : 0).toBeGreaterThan(0.85);
    }, 120_000);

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
    const bole = mesh(compiled(kindOak, 0), 'trunk');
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

describe('what a hundred and fifty years did to the oak', () => {
  const stands = (m: Mesh): number[] =>
    Array.from({ length: m.positions.length / 3 }, (_, v) =>
      dmath.hypot(m.positions[v * 3] ?? 0, m.positions[v * 3 + 1] ?? 0),
    );
  it('a dead limb stands out of the bole under the crown, snapped, and is gone far off', () => {
    for (const lod of [0, 1] as const) {
      const out = stands(mesh(lods[lod], 'snag'));
      // Rooted inside the bole.
      expect(Math.min(...out)).toBeLessThan(0.4);
      expect(Math.max(...out)).toBeWithin(2.6, 4.2);
    }
    expect(lods[2]?.parts.some((p) => p.name === 'snag')).toBe(false);
  });

  it('a sawn limb has healed on the bark, all of it: above the piece the roots are, too', () => {
    const { positions } = mesh(lods[0], 'roots');
    // Its middle, towards the hero's lens, 1.95 m up: bare wood stands on the bole's own radius.
    const near = Array.from({ length: positions.length / 3 }, (_, v) => [
      positions[v * 3] ?? 0,
      positions[v * 3 + 1] ?? 0,
      positions[v * 3 + 2] ?? 0,
    ]).filter(([, , z = 0]) => z > 2 && z < 2.4);
    expect(near.length).toBeGreaterThan(20);
    for (const [x = 0, y = 0] of near) expect(dmath.hypot(x, y)).toBeWithin(0.58, 0.8);
  });

  it('grass and twigs lie on the turf, not beside it', () => {
    const ground = mesh(lods[0], 'ground');
    const reach = Math.max(
      ...stands({ ...ground, positions: ground.positions.filter((_, i) => i < 3 * 200) }),
    );
    expect(Math.max(...stands(ground))).toBeLessThan(reach + 0.4);
  });
});
