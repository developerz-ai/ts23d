import { expect, it } from 'bun:test';
import { compile, defineAsset, MeshBuilder } from '../core/index.ts';
import { STRIP_H } from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { detailWindows, reviewPack } from './review.ts';
import { warningsOf } from './review-warnings.ts';

it('picks no close-up when nothing is visible, and two far-apart windows otherwise', () => {
  expect(detailWindows(new Uint32Array(16 * 9))).toEqual([]);
  const d = new Uint32Array(16 * 9);
  d[0] = 50; // top-left corner: clamped into the frame
  d[1] = 40; // too close to the first
  d[8 + 16 * 5] = 30;
  const w = detailWindows(d);
  expect(w).toHaveLength(2);
  expect(w[0]).toEqual({ x: 1 / 6, y: 1 / 6 });
  expect(w[1]?.x).toBeCloseTo(8.5 / 16);
});

it('warns on LOD popping and bad exposure, and stays quiet on a healthy asset', () => {
  const view = (lodIoU: number) => ({
    view: 'SIDE',
    lod0: { coverage: 0.3, bboxFill: 0.8 },
    lod2: { coverage: 0.3, bboxFill: 0.8 },
    lodIoU,
    lodIoUExact: lodIoU,
  });
  const hero = { coverage: 0.3, span: 0.8, mean: 0.5, contrast: 0.2, nearBlack: 0, nearWhite: 0 };
  const bad = warningsOf({
    asset: 'x',
    triangles: [1, 1, 1],
    hero: { ...hero, mean: 0.05, nearBlack: 0.5 },
    views: [view(0.5)],
  }).map((w) => w.code);
  expect(bad).toEqual([
    'T3D_REVIEW_LOD_POPPING',
    'T3D_REVIEW_TOO_DARK',
    'T3D_REVIEW_CRUSHED_BLACKS',
  ]);
  expect(warningsOf({ asset: 'x', triangles: [1, 1, 1], hero, views: [view(0.95)] })).toEqual([]);
});

it('builds the full pack: images, prompt and metrics', () => {
  const crate = defineAsset({
    name: 'crate',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [0.5, 0.35, 0.2] })),
  });
  const pack = reviewPack(crate, { width: 96, height: 54, refs: 'recipes/crate/README.md' });
  for (const f of ['hero.png', 'sheet.png', 'detail_1.png', 'lods.png', 'review.md', 'review.json'])
    expect(pack.files.has(f)).toBe(true);
  expect(pack.metrics.views.every((v) => v.lodIoU === 1)).toBe(true);
  const md = String(pack.files.get('review.md'));
  expect(md).toContain('recipes/crate/README.md');
  expect(md).toContain('VERDICT');
});

it('counts the triangles a GLB of each LOD would hold, not the dead ones the recipe emitted', () => {
  const sloppy = defineAsset({
    name: 'sloppy',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build(ctx) {
      const b = new MeshBuilder();
      const at = (x: number, z: number) =>
        b.vertex({ p: [x, 0, z], n: [0, -1, 0], uv: [x, z * STRIP_H], color: [1, 1, 1] });
      const [p, q, r, s] = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
      // LOD0 carries a collapsed triangle and a copy of a good one; export drops both.
      const sheet = b.quad(p, q, r, s);
      ctx.part('sheet', (ctx.lod === 0 ? sheet.tri(p, q, q).tri(p, q, r) : sheet).build());
    },
  });
  const pack = reviewPack(sloppy, { width: 96, height: 54 });
  expect(pack.metrics.triangles).toEqual([2, 2, 2]);
  expect(String(pack.files.get('review.md'))).toContain('Triangles per LOD: 2 / 2 / 2');
});

const post = (built: number[] = []) =>
  defineAsset({
    name: 'post',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build(ctx) {
      built.push(ctx.lod);
      ctx.part('body', box({ size: [0.2, 0.2, 1], color: [0.5, 0.35, 0.2] }));
    },
  });

it('reviews the LODs it is given without compiling them again, to the same bytes', () => {
  const built: number[] = [];
  const asset = post(built);
  const o = { width: 64, height: 36 };
  const own = reviewPack(asset, o);
  const lods = ([2, 0, 1] as const).map((lod) => compile(asset, { lod }));
  built.length = 0;
  const given = reviewPack(asset, { ...o, lods });
  expect(built).toEqual([]);
  expect([...given.files.keys()]).toEqual([...own.files.keys()]);
  for (const [name, bytes] of own.files) expect(given.files.get(name)).toEqual(bytes);
});

it("refuses another asset's LODs, and a chain with one missing (its seed would be a guess)", () => {
  const lods = ([0, 1, 2] as const).map((lod) => compile(post(), { lod }));
  const crate = defineAsset({
    name: 'crate',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [0.5, 0.35, 0.2] })),
  });
  expect(() => reviewPack(crate, { lods })).toThrow(/T3D_RENDER_OPTIONS.*'post'.*'crate'/);
  expect(() => reviewPack(post(), { lods: lods.slice(0, 1) })).toThrow(
    /T3D_RENDER_OPTIONS.*LOD1, LOD2/,
  );
});
