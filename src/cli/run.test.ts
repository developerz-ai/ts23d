import { afterAll, expect, it } from 'bun:test';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ownHome } from './fixture-run.ts';
import { run } from './run.ts';

const out = join(import.meta.dir, '../../tmp/cli-test');
afterAll(() => rm(out, { recursive: true, force: true }));
afterAll(ownHome());

// Written once for the file, not by its first test: the tests run in any order (`--randomize`).
const fixture = join(out, 'crate.ts');
await Bun.write(
  fixture,
  `import { box, defineAsset } from '${join(import.meta.dir, '../index.ts')}';
export const crate = defineAsset({ name: 'crate', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })) });`,
);

it('writes one folder per asset with LODs, sheet and manifest', async () => {
  const log = console.log;
  console.log = () => {};
  const code = await run([
    'build',
    fixture,
    '--out',
    out,
    '--size',
    '160x90',
    '--sheet-size',
    '512',
  ]);
  console.log = log;
  expect(code).toBe(0);
  for (const f of ['lod0.glb', 'lod1.glb', 'lod2.glb', 'crate.glb', 'hero.png', 'sheet.png']) {
    expect(await Bun.file(join(out, 'crate', f)).exists()).toBe(true);
  }
  const manifest = await Bun.file(join(out, 'crate', 'manifest.json')).json();
  expect(manifest.files.single).toBe('crate.glb');
  expect(manifest.lods).toEqual([0, 1, 2]);
  expect(manifest.lodCoverage).toHaveLength(3);
  expect(manifest.pivots.map((p: { name: string }) => p.name)).toEqual(['body']);
  expect((await Bun.file(join(out, 'index.json')).json()).ok).toBe(true);
});

it('builds only the LODs asked for', async () => {
  const log = console.log;
  console.log = () => {};
  const code = await run([
    'build',
    fixture,
    '--out',
    join(out, 'hero'),
    '--lods',
    '0',
    '--sheet',
    'none',
    '--sheet-size',
    '512',
    '--size',
    '160x90',
  ]);
  console.log = log;
  expect(code).toBe(0);
  expect(await Bun.file(join(out, 'hero', 'crate', 'lod0.glb')).exists()).toBe(true);
  expect(await Bun.file(join(out, 'hero', 'crate', 'lod1.glb')).exists()).toBe(false);
  const manifest = await Bun.file(join(out, 'hero', 'crate', 'manifest.json')).json();
  expect(manifest.triangles).toHaveLength(1);
  expect(manifest.lodCoverage).toBeUndefined();
});

it('writes only the single MSFT_lod file with --lods single, only split files with split', async () => {
  const log = console.log;
  console.log = () => {};
  const flags = ['--sheet', 'none', '--no-shot'];
  const single = await run([
    'build',
    fixture,
    '--out',
    join(out, 's'),
    '--lods',
    'single',
    ...flags,
  ]);
  const split = await run(['build', fixture, '--out', join(out, 'p'), '--lods', 'split', ...flags]);
  console.log = log;
  expect([single, split]).toEqual([0, 0]);
  expect(await Bun.file(join(out, 's', 'crate', 'lod0.glb')).exists()).toBe(false);
  expect(await Bun.file(join(out, 's', 'crate', 'crate.glb')).exists()).toBe(true);
  expect(await Bun.file(join(out, 'p', 'crate', 'crate.glb')).exists()).toBe(false);
  expect(await Bun.file(join(out, 'p', 'crate', 'lod2.glb')).exists()).toBe(true);
});

it('fails a bad --size with a coded error, before writing anything', async () => {
  const log = console.log;
  let printed = '';
  console.log = (m: string) => {
    printed += m;
  };
  const code = await run(['hero', fixture, '--out', join(out, 'bad'), '--size', '9x9', '--json']);
  console.log = log;
  expect(code).toBe(2);
  expect(JSON.parse(printed).error.code).toBe('T3D_CLI_USAGE');
  expect(await Bun.file(join(out, 'bad', 'crate', 'hero.png')).exists()).toBe(false);
});

it('fails a directory that holds no recipe instead of building nothing (D560)', async () => {
  const empty = join(out, 'empty');
  await mkdir(empty, { recursive: true });
  const log = console.log;
  let printed = '';
  console.log = (m: string) => {
    printed += m;
  };
  const code = await run(['build', empty, '--out', join(out, 'none'), '--json']);
  console.log = log;
  expect(code).toBe(1);
  const env = JSON.parse(printed);
  expect([env.ok, env.error.code]).toEqual([false, 'T3D_RECIPE_NOT_FOUND']);
  expect(env.error.fix).toContain('<name>.ts');
});

it('renders a hero and a review pack', async () => {
  const log = console.log;
  console.log = () => {};
  const hero = await run([
    'hero',
    fixture,
    '--out',
    join(out, 'r'),
    '--size',
    '64x48',
    '--sheet-size',
    '512',
  ]);
  const review = await run([
    'review',
    fixture,
    '--out',
    join(out, 'r'),
    '--size',
    '64x48',
    '--sheet-size',
    '512',
  ]);
  console.log = log;
  expect([hero, review]).toEqual([0, 0]);
  expect(await Bun.file(join(out, 'r', 'crate', 'hero.png')).exists()).toBe(true);
  for (const f of ['hero.png', 'lods.png', 'review.md', 'review.json'])
    expect(await Bun.file(join(out, 'r', 'crate', 'review', f)).exists()).toBe(true);
});

it('--variant: refuses a name no asset declares; renders a declared one beside the default', async () => {
  const fixture = join(out, 'van.ts');
  await Bun.write(
    fixture,
    `import { box, defineAsset } from '${join(import.meta.dir, '../index.ts')}';
export const van = defineAsset({ name: 'van', kind: 'prop', budget: { triangles: [12, 12, 12] },
  paint: { body: '#84402d' }, variants: { blue: { body: '#20407a' } },
  build: (ctx) => ctx.part('shell', box({ size: [1, 1, 1], color: [0.2, 0.05, 0.02] }), { paint: 'body' }) });`,
  );
  const log = console.log;
  const err = console.error;
  console.log = () => {};
  console.error = () => {};
  const bad = await run(['shot', fixture, '--out', join(out, 'v'), '--variant', 'green']);
  const good = await run(['shot', fixture, '--out', join(out, 'v'), '--variant', 'blue']);
  console.log = log;
  console.error = err;
  expect(bad).toBe(1);
  expect(good).toBe(0);
  expect(await Bun.file(join(out, 'v', 'van', 'sheet_blue.png')).exists()).toBe(true);
  const manifest = await Bun.file(join(out, 'v', 'van', 'manifest.json')).json();
  expect(manifest.paint).toEqual({ body: '#84402d' });
  expect(manifest.variants).toEqual({ blue: { body: '#20407a' } });
});

it('t3d blueprint writes <out>/<asset>/blueprint.png only', async () => {
  const log = console.log;
  console.log = () => {};
  const code = await run(['blueprint', fixture, '--out', join(out, 'bp')]);
  console.log = log;
  expect(code).toBe(0);
  expect(await Bun.file(join(out, 'bp', 'crate', 'blueprint.png')).exists()).toBe(true);
  expect(await Bun.file(join(out, 'bp', 'crate', 'lod0.glb')).exists()).toBe(false);
});

it('writes materials a recipe defines inside build() into the external sheet (D47)', async () => {
  const fixture = join(out, 'late.ts');
  const lib = join(import.meta.dir, '../index.ts');
  await Bun.write(
    fixture,
    `import { box, defineAsset, defineMaterial } from '${lib}';
export const late = defineAsset({ name: 'late', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => {
    const m = defineMaterial({ id: 'cli_late_material', roughness: 0.95 });
    ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1], strip: m }));
  } });`,
  );
  const { DEFAULT_SHEET, materialSnapshot, paintTrimSheet, resetMaterials } = await import(
    '../material/index.ts'
  );
  const { sheetFileName, sheetPngs } = await import('../export/index.ts');
  const dir = join(out, 'late-out');
  const log = console.log;
  // Put back afterwards, even when the build throws, what other test files' recipes defined.
  const restoreMaterials = materialSnapshot();
  let code: number;
  let expected: Uint8Array;
  try {
    // An empty registry: the fixture's row must not depend on what earlier test files defined.
    resetMaterials();
    console.log = () => {};
    code = await run(['build', fixture, '--out', dir, '--sheet-size', '512', '--size', '160x90']);
    expected = sheetPngs(paintTrimSheet({ ...DEFAULT_SHEET, size: 512 })).orm;
  } finally {
    console.log = log;
    restoreMaterials();
  }
  expect(code).toBe(0);
  const written = new Uint8Array(await Bun.file(join(dir, sheetFileName('orm'))).arrayBuffer());
  expect(Bun.hash(written)).toBe(Bun.hash(expected));
});
