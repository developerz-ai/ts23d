// What t3d never does to a file that may be somebody's: write over it, or delete it. Files come and go
// under our hands here, on drives with hard links and on those without (exFAT, some network drives).

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearDrafts, draftName, isAside } from './scratch.ts';
import { outDir, removeIf, writeNew } from './write-file.ts';

const dir = await mkdtemp(join(tmpdir(), 't3d-write-new-'));
afterAll(() => rm(dir, { recursive: true, force: true }));

const noLink = () => Promise.reject(Object.assign(new Error('no links here'), { code: 'EPERM' }));
const mine = async (p: string): Promise<boolean> => (await readFile(p, 'utf8')) === 'mine';
/** `mine`, and right after its first look the file is replaced by another one. */
const thenReplaced = (path: string) => {
  let looks = 0;
  return async (p: string): Promise<boolean> => {
    const was = await mine(p);
    if (looks++ === 0) {
      await writeFile(`${path}.edit`, 'theirs');
      await rename(`${path}.edit`, path);
    }
    return was;
  };
};
/** What a promise fails with. */
const said = (p: Promise<unknown>): Promise<string> => p.then(() => 'done', String);

it('removeIf deletes the file it judged, never one put in its place meanwhile', async () => {
  const at = await outDir(dir, 'judged');
  const path = join(at, 'a.sheet');
  await writeFile(path, 'mine');
  await removeIf(path, mine);
  expect(await readdir(at)).toEqual([]);
  // Theirs from the start; and theirs from the moment after ours was judged.
  await writeFile(path, 'theirs');
  await removeIf(path, mine);
  await writeFile(path, 'mine');
  await removeIf(path, thenReplaced(path));
  expect(await readdir(at)).toEqual(['a.sheet']);
  expect(await readFile(path, 'utf8')).toBe('theirs');
  // Gone before it could be taken: another run removed it.
  await removeIf(path, async (p) => {
    await rm(p);
    return true;
  });
  expect(await readdir(at)).toEqual([]);
});

it('what removeIf cannot put back stays, is named, and no clean-up of drafts deletes it', async () => {
  const at = await outDir(dir, 'kept');
  const path = join(at, 'a.sheet');
  /** Another build takes the name again before the file could go back. */
  const reclaimed = async (from: string, to: string): Promise<void> => {
    await writeFile(to, 'a new sheet', { flag: 'wx' });
    await writeFile(from, 'theirs', { flag: 'r+' });
    throw Object.assign(new Error('it is there'), { code: 'EEXIST' });
  };
  for (const [linkFile, left] of [
    [reclaimed, 'a new sheet'],
    [noLink, undefined], // nothing can be put back without the risk of writing over something
  ] as const) {
    await writeFile(path, 'mine');
    const why = await said(removeIf(path, thenReplaced(path), linkFile));
    const [room = ''] = (await readdir(at)).filter(isAside);
    expect(why).toContain(`it is kept as ${join(at, room, 'a.sheet')}`);
    expect(await readFile(join(at, room, 'a.sheet'), 'utf8')).toBe('theirs');
    expect(await readFile(path, 'utf8').catch(() => undefined)).toBe(left);
    await clearDrafts(at);
    // The name of a draft of a dead process, too: nothing that was moved aside may carry one.
    expect(room).not.toMatch(/\.tmp$/);
    expect((await readdir(at)).filter(isAside)).toEqual([room]);
    await rm(join(at, room), { recursive: true });
    await rm(path, { force: true });
  }
});

it('writeNew passes over a draft name that is taken: process ids repeat, and that one is not ours', async () => {
  const at = await outDir(dir, 'drafts');
  const next = Number(/-(\d+)\.tmp$/.exec(draftName('a.ts'))?.[1]) + 1;
  const theirs = [0, 1, 2].map((n) => `.t3d-a.ts.${process.pid}-${next + n}.tmp`);
  for (const name of theirs) await writeFile(join(at, name), 'theirs');
  expect(await writeNew(join(at, 'a.ts'), 'mine')).toBe(true);
  expect((await readdir(at)).toSorted()).toEqual([...theirs, 'a.ts'].toSorted());
  for (const name of theirs) expect(await readFile(join(at, name), 'utf8')).toBe('theirs');
});

it('writeNew on a drive without hard links: never over a file that is there', async () => {
  const at = await outDir(dir, 'nolinks');
  const path = join(at, 'a.ts');
  expect(await writeNew(path, 'mine', noLink)).toBe(true);
  expect(await writeNew(path, 'other', noLink)).toBe(false);
  expect(await readFile(path, 'utf8')).toBe('mine');
  expect(await readdir(at)).toEqual(['a.ts']);
  // Made in the last moment before the name is ours.
  const late = join(at, 'late.ts');
  const theirs = async (): Promise<never> => {
    await writeFile(late, 'theirs', { flag: 'wx' });
    return noLink();
  };
  expect(await writeNew(late, 'mine', theirs)).toBe(false);
  expect(await readFile(late, 'utf8')).toBe('theirs');
});

/** `writeNew(path, 'mine')` without hard links, in a process where `then` runs while the file at `path`
 *  is open there: once, before anything is in it. `then` sees `fsp` and `path`. */
function whileWriting(path: string, then: string): string {
  const p = Bun.spawnSync([
    process.execPath,
    '-e',
    `const fsp = { ...(await import('node:fs/promises')) };
const path = ${JSON.stringify(path)};
let done = false;
const once = async () => { if (!done) { done = true; ${then} } };
const open = async (at, flags) => {
  const file = await fsp.open(at, flags);
  if (at !== path) return file;
  return new Proxy(file, { get: (f, k) => {
    const own = f[k];
    if (typeof own !== 'function') return own;
    return k === 'writeFile' || k === 'close'
      ? async (...a) => { await once(); return own.apply(f, a); }
      : own.bind(f);
  } });
};
const { mock } = await import('bun:test');
await mock.module('node:fs/promises', () => ({ ...fsp, open }));
const { writeNew } = await import(${JSON.stringify(join(import.meta.dir, 'write-file.ts'))});
const noLink = () => Promise.reject(Object.assign(new Error('no links'), { code: 'EPERM' }));
console.log(await writeNew(path, 'mine', noLink).catch((e) => e.message));`,
  ]);
  return p.stdout.toString();
}

it('writeNew on a drive without hard links: a file moved onto the name while it writes stays', async () => {
  const path = join(await outDir(dir, 'moved'), 'a.sheet');
  whileWriting(
    path,
    "await fsp.writeFile(path + '.backup', 'theirs'); await fsp.rename(path + '.backup', path);",
  );
  expect(await readFile(path, 'utf8')).toBe('theirs');
}, 60_000);

it('writeNew on a drive without hard links: what fails half way is emptied, and the error says so', async () => {
  const at = await outDir(dir, 'full');
  const path = join(at, 'a.ts');
  const full = "throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });";
  const why = whileWriting(path, `await fsp.writeFile(path, 'mi'); ${full}`);
  expect(why).toMatch(/cannot write .*a\.ts: disk full; an empty file may be left there/);
  expect(await readFile(path, 'utf8')).toBe('');
  expect(await readdir(at)).toEqual(['a.ts']);
}, 60_000);
