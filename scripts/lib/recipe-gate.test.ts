// The gate of one recipe folder: committed outputs must match the compile, and its tests must pass.

import { describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runTests, staleOutputs } from './recipe-gate.ts';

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
  it('turns a failing test file into a finding, and runs nothing when there is none', async () => {
    expect(runTests([])).toEqual([]);
    const dir = await mkdtemp(join(tmpdir(), 'ts23d-recipe-tests-'));
    const file = join(dir, 'red.test.ts');
    await writeFile(
      file,
      "import { expect, it } from 'bun:test';\nit('x', () => expect(1).toBe(2));\n",
    );
    const v = runTests([file.replace(/^\//, '../'.repeat(process.cwd().split('/').length - 1))]);
    expect(v).toHaveLength(1);
    expect(v[0]?.message).toContain('recipe tests failed');
    expect(v[0]?.fix).toContain('bun test');
  });
});
