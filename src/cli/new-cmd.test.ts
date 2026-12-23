// `t3d new`: a name that cannot be an asset is refused with one that can; what it writes builds with
// QA PASS at every LOD as it is; a file that exists is never touched.

import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, compile } from '../core/index.ts';
import { qaOf } from './build-one.ts';
import { t3d } from './fixture-run.ts';
import { loadAssets } from './load.ts';
import { newRecipe, starter } from './new-cmd.ts';

const dir = await mkdtemp(join(tmpdir(), 't3d-new-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

it('refuses a name that is no asset name, and shows the line with one that is', async () => {
  for (const [words, good] of [
    [['Oil Drum'], 'oil_drum'],
    [['oil', 'drum'], 'oil_drum'],
    [['OilDrum'], 'oil_drum'],
    [['class'], 'my_class'],
    [['../escape'], 'escape'],
    [['42'], 'my_asset'],
    [['static'], 'my_static'], // reserved in a module, though a transpiler lets it through
    [['await'], 'my_await'],
  ] as const) {
    const r = await t3d('new', ...words, '--dir', dir);
    expect([r.code, r.stderr.split('fix: ')[1]?.trim()]).toEqual([
      2,
      `bun run t3d new ${good} --dir ${dir}`,
    ]);
  }
});

/** The starter's asset, with the library of this checkout: a temp folder has no node_modules. */
async function loaded(name: string): Promise<Asset> {
  const lib = join(import.meta.dir, '../index.ts');
  const copy = join(dir, `copy_${name}.ts`);
  await Bun.write(copy, starter(name).replace("'@developerz.ai/ts23d'", `'${lib}'`));
  const [asset] = await loadAssets(copy);
  if (!asset) throw new Error('the starter exports an asset');
  return asset;
}

it('a name the starter imports, or uses inside, still loads and builds under that name', async () => {
  for (const name of ['box', 'hex', 'grime', 'merge', 'touches', 'body', 'ctx', 'type']) {
    const asset = await loaded(name);
    expect(asset.name).toBe(name);
    expect(compile(asset, { lod: 2 }).parts.length).toBeGreaterThan(0);
  }
});

it('writes a dossier and a recipe whose every LOD passes QA as it is', async () => {
  const r = await t3d('new', 'oil_drum', '--dir', dir, '--json');
  expect(r.code).toBe(0);
  const { data } = JSON.parse(r.stdout) as { data: { recipe: string; next: string } };
  expect(data.recipe).toBe(join(dir, 'oil_drum', 'oil_drum.ts'));
  expect(data.next).toBe(`bun run t3d build ${data.recipe}`);
  expect(await Bun.file(join(dir, 'oil_drum', 'README.md')).text()).toContain('# Oil drum');
  expect(await Bun.file(data.recipe).text()).toBe(starter('oil_drum'));
  const asset = await loaded('oil_drum');
  const lods = ([0, 1, 2] as const).map((lod) => compile(asset, { lod }));
  expect(qaOf(asset, lods)).toEqual([]);
  const tris = lods.map((l) => l.parts.reduce((n, p) => n + (p.mesh?.indices.length ?? 0) / 3, 0));
  expect((tris[0] ?? 0) > (tris[2] ?? 0)).toBe(true);
});

it('writes code that passes this repository’s lint as it is', () => {
  const root = join(import.meta.dir, '../..');
  for (const name of ['tin', 'box', 'street_lamp_with_a_long_name']) {
    const p = Bun.spawnSync(
      [
        'node_modules/.bin/biome',
        'check',
        '--write',
        `--stdin-file-path=recipes/${name}/${name}.ts`,
      ],
      { cwd: root, stdin: Buffer.from(starter(name)) },
    );
    expect(p.stdout.toString()).toBe(starter(name)); // nothing to put right
  }
});

it('keeps a dossier written first, and never overwrites a recipe', async () => {
  await Bun.write(join(dir, 'crate/README.md'), 'my research');
  const first = await t3d('new', 'crate', '--dir', dir);
  expect(first.stdout).toContain('README.md (exists, left as is)');
  expect(await Bun.file(join(dir, 'crate/README.md')).text()).toBe('my research');
  await Bun.write(join(dir, 'crate/crate.ts'), '// mine');
  const again = await t3d('new', 'crate', '--dir', dir);
  expect(again.code).toBe(2);
  expect(again.stderr).toContain(`t3d build ${join(dir, 'crate/crate.ts')}`);
  expect(await Bun.file(join(dir, 'crate/crate.ts')).text()).toBe('// mine');
});

it('a recipe another program makes while this one writes is not overwritten', async () => {
  const run = newRecipe(['barrel', '--dir', dir]); // it has looked: there is no such recipe
  mkdirSync(join(dir, 'barrel'), { recursive: true });
  writeFileSync(join(dir, 'barrel/barrel.ts'), '// theirs');
  await expect(run).rejects.toThrow('barrel.ts exists');
  expect(await Bun.file(join(dir, 'barrel/barrel.ts')).text()).toBe('// theirs');
});
