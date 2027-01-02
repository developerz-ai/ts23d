// Pin the passing recipes in PUBLISHING.md to the QA checks on the installed package.

import { expect, it } from 'bun:test';
import { join } from 'node:path';
import { buildPackedRecipes, documentedPackedRecipes, PACKED_CPU_RECIPES } from './pack-recipes.ts';

const publishing = () => Bun.file(join(import.meta.dir, '..', 'PUBLISHING.md')).text();

it('reads the documented passing recipes, not the model-only exclusions', async () => {
  expect(documentedPackedRecipes(await publishing())).toEqual([...PACKED_CPU_RECIPES]);
});

it('refuses coverage drift before building anything', () => {
  const docs =
    'From `node_modules`, `ranger`, `human_head` and `new_recipe` build their CPU tier (QA PASS); `bear_hybrid` does not.';
  expect(documentedPackedRecipes(docs)).toEqual(['ranger', 'human_head', 'new_recipe']);
  for (const text of [docs, 'No passing recipes documented.']) {
    expect(() => buildPackedRecipes('/app', text, () => 'unexpected build')).toThrow(
      'T3D_RELEASE: pack smoke failed: PUBLISHING.md names',
    );
  }
});

it('builds both recipes with the installed CLI from the consumer cwd and requires QA PASS', async () => {
  const docs = await publishing();
  const names: string[] = [];
  buildPackedRecipes('/app', docs, (_step, argv, cwd) => {
    const name = argv[3]?.split('/').at(-1)?.replace(/\.ts$/, '') ?? '';
    expect(cwd).toBe('/app');
    expect(argv.slice(0, 4)).toEqual([
      process.execPath,
      'node_modules/@developerz.ai/ts23d/dist/cli/bin.js',
      'build',
      `node_modules/@developerz.ai/ts23d/recipes/${name}/${name}.ts`,
    ]);
    expect(argv).not.toContain('--no-qa');
    names.push(name);
    return `${name}  QA PASS  tris 10/5/2  draws 1/1/1`;
  });
  expect(names).toEqual(['ranger', 'human_head']);
  expect(() =>
    buildPackedRecipes('/app', docs, () => 'ranger  QA FAIL (1)  tris 31188/10580/3000'),
  ).toThrow('no QA PASS for the installed ranger recipe');
});
