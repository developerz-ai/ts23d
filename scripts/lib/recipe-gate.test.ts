// The gate of one recipe folder: committed outputs must match the compile, and its tests must pass.

import { describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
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
