// The name of the code that paints: another text, another name; a file touched while this process
// runs has no name at all, because the code that is running is not the code on disk.

import { afterAll, beforeAll, expect, it, spyOn } from 'bun:test';
import { rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paintingCode } from './painting-code.ts';

const root = await mkdtemp(join(tmpdir(), 't3d-code-'));
afterAll(() => rm(root, { recursive: true, force: true }));
const put = (name: string, text: string): Promise<number> =>
  Bun.write(join(root, 'src', name), text);
/** The name as a process started a second from now would compute it. */
const later = (): Promise<string | undefined> => paintingCode(root, ['src'], Date.now() + 1000);

beforeAll(async () => {
  await put('core/rng.ts', 'export const a = 1;');
  await put('paint.ts', 'export const b = 2;');
});

it('is undefined when a file was saved, added or removed after the process started', async () => {
  const started = Date.now() + 1000;
  expect(await paintingCode(root, ['src'], started)).toBeString();
  const after = async (change: () => Promise<unknown>): Promise<string | undefined> => {
    await Bun.sleep(150);
    const now = Date.now();
    await Bun.sleep(5);
    await change();
    return paintingCode(root, ['src'], now);
  };
  expect(await after(() => put('paint.ts', 'export const b = 2;'))).toBeUndefined();
  // A copy that sets an old mtime (rsync, tar) is still a change.
  expect(
    await after(async () => {
      await writeFile(join(root, 'src/paint.ts'), 'export const b = 3;');
      await utimes(join(root, 'src/paint.ts'), new Date(1000), new Date(1000));
    }),
  ).toBeUndefined();
  await put('extra.ts', '');
  expect(await after(() => rm(join(root, 'src/extra.ts')))).toBeUndefined();
});

it('is undefined when a file changes, goes, or cannot be read while it is hashed', async () => {
  const real = Bun.file;
  const during = async (change: (path: string) => void): Promise<string | undefined> => {
    await put('paint.ts', 'export const b = 2;');
    await Bun.sleep(150);
    const started = Date.now();
    await Bun.sleep(5);
    // Between the look at the file and the reading of it.
    const spy = spyOn(Bun, 'file').mockImplementation(((path: string) => {
      if (String(path).endsWith('paint.ts')) change(path);
      return real(path);
    }) as typeof Bun.file);
    try {
      return await paintingCode(root, ['src'], started);
    } finally {
      spy.mockRestore();
    }
  };
  expect(await during(() => {})).toBeString();
  expect(await during((path) => writeFileSync(path, 'export const b = 9;'))).toBeUndefined();
  expect(await during((path) => rmSync(path))).toBeUndefined();
  expect(await paintingCode(root, ['no-such-folder'])).toBeUndefined();
  await put('paint.ts', 'export const b = 2;');
});

it('follows every source file, by name and text, and no test', async () => {
  await put('paint.ts', 'export const b = 2;');
  const first = await later();
  expect(await later()).toBe(first);
  await put('paint.test.ts', 'anything');
  expect(await later()).toBe(first);
  await put('core/rng.ts', 'export const a = 2;');
  const edited = await later();
  expect(edited).not.toBe(first);
  await rename(join(root, 'src/core/rng.ts'), join(root, 'src/core/random.ts'));
  expect(await later()).not.toBe(edited);
});

it('names this checkout by its painters alone, each file read once', async () => {
  const files = spyOn(Bun, 'file');
  try {
    expect(await paintingCode(undefined, undefined, Date.now() + 1000)).toMatch(/^[0-9a-f]{64}$/);
    const read = files.mock.calls.map(([path]) => String(path));
    expect(read.length).toBeGreaterThan(50);
    expect(read.length).toBeLessThan(500);
    expect(new Set(read).size).toBe(read.length);
  } finally {
    files.mockRestore();
  }
});
