import { afterAll, expect, it } from 'bun:test';
import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isTs23dError } from '../core/index.ts';
import { outDir, writeWhole } from './write-file.ts';

const dir = await mkdtemp(join(tmpdir(), 't3d-write-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

const refusal = async (p: Promise<unknown>): Promise<string> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  return isTs23dError(e) ? `${e.code} ${e.message} | ${e.fix}` : 'not coded';
};

it('an --out that is a file, or cannot be written, names the path instead of blaming the recipe', async () => {
  await writeFile(join(dir, 'taken'), 'x');
  expect(await refusal(outDir(dir, 'taken', 'crate'))).toMatch(
    /T3D_CLI_USAGE.*cannot write .*taken\/crate.*--out <dir>/,
  );
  // Root writes anywhere: the permission half only means something as a user.
  if (process.getuid?.() === 0) return;
  const locked = await outDir(dir, 'locked');
  await chmod(locked, 0o500);
  expect(await refusal(writeWhole(join(locked, 'a.glb'), 'x'))).toContain('T3D_CLI_USAGE');
  expect(await readdir(locked)).toEqual([]);
});

it('a write that fails leaves the old file whole and no draft', async () => {
  const at = join(dir, 'whole');
  await writeWhole(join(at, 'a.txt'), 'old');
  await outDir(at, 'b.txt'); // a folder where the file should go: the rename fails
  expect(await refusal(writeWhole(join(at, 'b.txt'), 'new'))).toContain('b.txt');
  await writeWhole(join(at, 'a.txt'), 'new');
  expect(await readFile(join(at, 'a.txt'), 'utf8')).toBe('new');
  expect((await readdir(at)).sort()).toEqual(['a.txt', 'b.txt']);
});
