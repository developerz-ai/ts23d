// What t3d never does to a file that may be somebody's: write over it, or delete it. Files come and go
// under our hands here, on drives with hard links and on those without (exFAT, some network drives).

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearDrafts, isAside, isScratch } from './scratch.ts';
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

/** `writeNew(path, 'mine')` in a process where `then` runs while a file is open for it, once, before
 *  anything is in it: the one at `path` without hard links, else the draft. `then` sees `fsp`, `path`. */
function whileWriting(path: string, then: string, links = false): string {
  const p = Bun.spawnSync([
    process.execPath,
    '-e',
    `const fsp = { ...(await import('node:fs/promises')) };
const path = ${JSON.stringify(path)};
let done = false;
const once = async () => { if (!done) { done = true; ${then} } };
const open = async (at, flags) => {
  const file = await fsp.open(at, flags);
  if (${links} ? at === path : at !== path) return file;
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
console.log(await writeNew(path, 'mine', ${links ? 'undefined' : 'noLink'}).catch((e) => e.message));`,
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
}, 120_000);

it('writeNew on a drive without hard links: what fails half way is emptied, and the error says so', async () => {
  const at = await outDir(dir, 'full');
  const path = join(at, 'a.ts');
  const full = "throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });";
  const why = whileWriting(path, `await fsp.writeFile(path, 'mi'); ${full}`);
  expect(why).toMatch(/cannot write .*a\.ts: disk full; an empty file may be left there/);
  expect(await readFile(path, 'utf8')).toBe('');
  expect(await readdir(at)).toEqual(['a.ts']);
}, 120_000);

it('writeNew cleans up a folder of its own, never a file beside the target that took a name', async () => {
  const at = await outDir(dir, 'drafts');
  const path = join(at, 'a.ts');
  // Another writer replaces every file there while the draft is written; then the disk is full.
  const replaced = `const at = path.slice(0, path.lastIndexOf('/'));
await fsp.writeFile(at + '/b.ts', '');
for (const e of await fsp.readdir(at, { withFileTypes: true }))
  if (e.isFile()) { await fsp.rm(at + '/' + e.name); await fsp.writeFile(at + '/' + e.name, 'theirs'); console.log('theirs:', e.name); }
  else console.log('mine:', e.name, ((await fsp.stat(at + '/' + e.name)).mode & 0o777).toString(8));
throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });`;
  const said = whileWriting(path, replaced, true);
  const theirs = [...said.matchAll(/^theirs: (.*)$/gm)].map((m) => m[1] ?? '');
  expect((await readdir(at)).toSorted()).toEqual(theirs.toSorted());
  expect(theirs).toEqual(['b.ts']);
  expect(said).toMatch(/^mine: \.t3d-a\.ts\.\d+-\w{6} 700$/m); // no other user can write in it
  expect(said).toMatch(/cannot write .*a\.ts: disk full\n$/);
}, 120_000);

it('drafts of a run that was killed go when its process has ended, with their folder and nothing else', async () => {
  const at = await outDir(dir, 'killed');
  const gone = Bun.spawnSync([process.execPath, '-e', 'console.log(process.pid)']);
  const dead = gone.stdout.toString().trim();
  const names = {
    dead: `.t3d-a.ts.${dead}-Ab12Cd`,
    alive: `.t3d-a.ts.${process.pid}-Ab12Cd`,
    file: `.t3d-b.ts.${dead}-Ab12Cd`, // no folder: t3d made no such thing
    more: `.t3d-c.ts.${dead}-Ab12Cd`, // with a file in it that is no draft of c.ts
    aside: `a.ts.aside-Ab12Cd`,
  };
  const inside = [`${names.dead}/a.ts`, `${names.alive}/a.ts`, `${names.more}/notes.txt`];
  for (const f of [...inside, names.file, `${names.aside}/a.ts`]) await Bun.write(join(at, f), 'x');
  await clearDrafts(at, 60_000); // too young: on a shared drive its process may run elsewhere
  expect((await readdir(at)).toSorted()).toEqual(Object.values(names).toSorted());
  await clearDrafts(at);
  expect((await readdir(at)).toSorted()).toEqual(
    [names.alive, names.file, names.more, names.aside].toSorted(),
  );
  expect([names.dead, names.aside].map(isScratch)).toEqual([true, false]);
});

it('a clean-up never deletes a folder in the place of a draft file, nor by a name that leads out', async () => {
  const at = await outDir(dir, 'folders');
  const gone = Bun.spawnSync([process.execPath, '-e', 'console.log(process.pid)']);
  const dead = gone.stdout.toString().trim();
  // Failure first: `..` as the name of the draft was the whole output folder.
  const kept = [
    `.t3d-...${dead}-Ab12Cd/x.txt`,
    `.t3d-a.ts.${dead}-Ab12Cd/a.ts/theirs.txt`,
    'hero.png',
  ];
  const outputs = `.t3d-0123456789ab.${dead}-Ab12Cd/0123456789ab/record.json`; // a model's: a folder
  for (const f of [...kept, outputs]) await Bun.write(join(at, f), 'x');
  await clearDrafts(at);
  expect(await Promise.all(kept.map((f) => Bun.file(join(at, f)).exists()))).toEqual([
    true,
    true,
    true,
  ]);
  expect(await Bun.file(join(at, outputs)).exists()).toBe(false);
});
