// The gate of one recipe folder: committed outputs must match the compile, and its tests must pass.

import { describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { append } from './files.ts';
import { gateFolder, runTests, staleOutputs } from './recipe-gate.ts';

async function outputs(files: readonly string[], tris = [12, 8, 4]): Promise<string> {
  const dir = join(await mkdtemp(join(tmpdir(), 'ts23d-recipes-')), 'crate');
  await mkdir(join(dir, 'out', 'crate'), { recursive: true });
  for (const f of files)
    await writeFile(
      join(dir, 'out', 'crate', f),
      f === 'manifest.json' ? JSON.stringify({ triangles: tris }) : 'png',
    );
  return dir;
}

it('takes a million findings, and nothing in the gate spreads a list of them into a call', async () => {
  const all = [0];
  append(all, new Array(1_000_000).fill(1));
  expect(all).toHaveLength(1_000_001);
  const gate = await Bun.file(join(import.meta.dir, 'recipe-gate.ts')).text();
  expect(gate).not.toMatch(/\.push\(\.\.\./);
});

describe('staleOutputs', () => {
  it('reports a missing sheet.png beside hero.png and manifest.json', async () => {
    const dir = await outputs(['manifest.json', 'hero.png']);
    const v = await staleOutputs(dir, 'recipes/crate/crate.ts', 'crate', [12, 8, 4]);
    expect(v).toHaveLength(1);
    expect(v[0]?.message).toContain('no committed sheet.png');
    expect(v[0]?.fix).toContain('bun run shots crate');
  });

  it('reports stale triangles, passes fresh complete outputs', async () => {
    const dir = await outputs(['manifest.json', 'hero.png', 'sheet.png']);
    expect(await staleOutputs(dir, 'x.ts', 'crate', [12, 8, 4])).toEqual([]);
    const v = await staleOutputs(dir, 'x.ts', 'crate', [12, 8, 3]);
    expect(v[0]?.message).toContain('stale (tris 12/8/4 vs 12/8/3 now)');
  });

  it('compares the compiled count when the manifest carries one beside the file count', async () => {
    const dir = await outputs(['hero.png', 'sheet.png']);
    await writeFile(
      join(dir, 'out', 'crate', 'manifest.json'),
      JSON.stringify({ triangles: [10, 8, 4], trianglesCompiled: [12, 8, 4] }),
    );
    expect(await staleOutputs(dir, 'x.ts', 'crate', [12, 8, 4])).toEqual([]);
    const v = await staleOutputs(dir, 'x.ts', 'crate', [10, 8, 4]);
    expect(v[0]?.message).toContain('stale (tris 12/8/4 vs 10/8/4 now)');
  });
});

describe('runTests', () => {
  it('names the failing file with its own error; passing files and no files are silent', async () => {
    const dir = 'tmp/recipe-tests-test';
    const file = async (name: string, body: string): Promise<string> => {
      const text = `import { expect, it } from 'bun:test';\nit('x', () => ${body});\n`;
      await Bun.write(`${dir}/${name}.test.ts`, text);
      return `${dir}/${name}.test.ts`;
    };
    try {
      const green = await file('green', 'expect(1).toBe(1)');
      const red = await file('red', "{ throw new Error('the lid is off'); }");
      expect(runTests([])).toEqual([]);
      expect(runTests([green])).toEqual([]);
      const v = runTests([green, red]);
      expect(v).toMatchObject([{ file: red }]);
      expect(v[0]?.message).toContain('the lid is off');
      expect(v[0]?.fix).toContain(`bun test ./${green} ./${red}`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

it('warns of a clip whose keys lie at the rest position, once, and fails nothing for it', async () => {
  const dir = await outputs(['manifest.json', 'hero.png', 'sheet.png'], [12, 12, 12]);
  const from = (path: string): string => JSON.stringify(join(import.meta.dir, '../../src', path));
  const file = join(dir, 'lift.ts');
  await writeFile(
    file,
    `import { defineAsset } from ${from('core/index.ts')};
import { box } from ${from('primitives/index.ts')};
const keys = { times: Float32Array.of(0), values: Float32Array.of(0, 0, 2) };
export const lift = defineAsset({
  name: 'crate',
  kind: 'prop',
  budget: { triangles: [99, 99, 99] },
  clips: [
    { name: 'up', seconds: 1, loop: true, tracks: [{ part: 'hull', path: 'translation', ...keys }] },
  ],
  build: (ctx) => {
    ctx.part('post', box({ size: [0.2, 0.2, 2.1], color: [0.5, 0.5, 0.5] }));
    ctx.part('hull', box({ size: [1, 1, 1], color: [0.5, 0.5, 0.5] }), { at: [0, 0, 2] });
  },
});
`,
  );
  const { violations, warnings } = await gateFolder(dir, file, []);
  expect(warnings.filter((w) => w.message.includes("clip 'up'"))).toHaveLength(1);
  expect(violations.filter((v) => /clip|offsets/.test(v.message))).toEqual([]);
});
