// One bad recipe never hides the others: whatever is wrong with a file (its load, its neural cache,
// its build) is noted under its own name and the walk goes on.

import { afterAll, expect, it } from 'bun:test';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { mockAdapter } from '../neural/index.ts';
import { parseArgs } from './args.ts';
import { resolveConfig } from './config.ts';
import { neuralRun } from './neural-cmd.ts';
import { walk } from './walk.ts';

const dir = join(import.meta.dir, '../../tmp/cli-walk-test');
afterAll(() => rm(dir, { recursive: true, force: true }));
const lib = join(import.meta.dir, '../index.ts');

async function recipe(name: string, build: string): Promise<string> {
  const file = join(dir, name, `${name}.ts`);
  await Bun.write(
    file,
    `import { box, defineAsset } from '${lib}';
export const ${name} = defineAsset({ name: '${name}', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => { ${build} ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })); } });`,
  );
  return file;
}

it('a recipe whose neural cache is damaged fails alone, with its file named', async () => {
  const damaged = await recipe(
    'damaged',
    "ctx.neural('image', { seed: 1, prompt: 'p', width: 4, height: 4 });",
  );
  await neuralRun(damaged, resolveConfig({ neural: { image: mockAdapter() } }), false);
  const [key = ''] = await readdir(join(dir, 'damaged/neural'));
  await rm(join(dir, 'damaged/neural', key, 'output-0.png'));
  const sound = await recipe('sound', '');
  const seen: string[] = [];
  const failed = await walk(parseArgs(['list', damaged, sound]), (asset) => {
    seen.push(asset.name);
  });
  expect(seen).toEqual(['sound']);
  expect(failed.map((f) => [f.file, f.error.code])).toEqual([
    [damaged, 'T3D_NEURAL_OUTPUT_INVALID'],
  ]);
});
