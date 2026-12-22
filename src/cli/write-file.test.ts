import { afterAll, expect, it } from 'bun:test';
import { chmod, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isTs23dError } from '../core/index.ts';
import { killedAfter, refusing } from './fixture-stopped.ts';
import { clearDrafts, draftName } from './scratch.ts';
import { outDir, removeIf, writeNew, writeTogether, writeWhole } from './write-file.ts';

/** Another program holds the file open. */
const IN_USE = Object.assign(new Error('in use'), { code: 'EBUSY' });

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

it('a replacement that fails leaves the old bytes, and no draft', async () => {
  const at = await outDir(dir, 'replace');
  // A name as long as a file system takes: the draft beside it has a longer one.
  const long = join(at, 'a'.repeat(250));
  await writeFile(long, 'old');
  expect(await refusal(writeWhole(long, 'new'))).toContain('T3D_CLI_USAGE');
  expect(await readFile(long, 'utf8')).toBe('old');
  expect(await readdir(at)).toHaveLength(1);
});

it('files that belong together: one that cannot be written keeps them all back', async () => {
  const at = await outDir(dir, 'together');
  await writeFile(join(at, 'lod0.glb'), 'old');
  const files = [
    [join(at, 'lod0.glb'), 'new'],
    [join(at, 'a'.repeat(250)), 'new'],
  ] as const;
  expect(await refusal(writeTogether(files))).toContain('T3D_CLI_USAGE');
  expect(await readFile(join(at, 'lod0.glb'), 'utf8')).toBe('old');
  expect(await readdir(at)).toEqual(['lod0.glb']);
});

it('files that belong together: a folder where one should go keeps them all back', async () => {
  const at = await outDir(dir, 'blocked');
  await writeFile(join(at, 'lod0.glb'), 'old');
  await outDir(at, 'manifest.json');
  const files = [
    [join(at, 'lod0.glb'), 'new'],
    [join(at, 'manifest.json'), 'new'],
  ] as const;
  expect(await refusal(writeTogether(files))).toMatch(/manifest\.json.*a folder is in its place/);
  expect(await readFile(join(at, 'lod0.glb'), 'utf8')).toBe('old');
  expect((await readdir(at)).sort()).toEqual(['lod0.glb', 'manifest.json']);
});

it('files that belong together: stopped between two, no voucher speaks for the mixed set', async () => {
  const at = await outDir(dir, 'stopped');
  const voucher = join(at, 'manifest.json');
  const set = (text: string) =>
    [
      [voucher, text], // last, wherever it stands in the list
      [join(at, 'lod0.glb'), text],
      [join(at, 'lod1.glb'), text],
    ] as const;
  await writeTogether(set('old'), voucher);
  await killedAfter(
    'lod0.glb',
    `const { writeTogether } = await load('write-file.ts');
await writeTogether(${JSON.stringify(set('new'))}, ${JSON.stringify(voucher)});`,
  );
  expect(await readFile(join(at, 'lod0.glb'), 'utf8')).toBe('new');
  expect(await readFile(join(at, 'lod1.glb'), 'utf8')).toBe('old');
  expect((await readdir(at)).filter((f) => !f.startsWith('.')).sort()).toEqual([
    'lod0.glb',
    'lod1.glb',
  ]);
  // Only drafts of a process that has ended are litter, and only those t3d made.
  const mine = draftName('lod0.glb');
  const theirs = '.checkpoint.4000000-0.tmp';
  for (const f of [mine, theirs]) await writeFile(join(at, f), 'being written');
  await clearDrafts(at);
  expect((await readdir(at)).filter((f) => f.startsWith('.')).sort()).toEqual(
    [theirs, mine].sort(),
  );
  await writeTogether(set('newer'), voucher);
  expect(await readFile(voucher, 'utf8')).toBe('newer');
}, 60_000);

it('files that belong together: a refused rename gives the old voucher back only to the old set', async () => {
  const at = await outDir(dir, 'refused');
  const voucher = join(at, 'manifest.json');
  const set = (text: string) =>
    [
      [join(at, 'lod0.glb'), text],
      [join(at, 'lod1.glb'), text],
      [voucher, text],
    ] as const;
  await writeTogether(set('old'), voucher);
  const write = () => refusal(writeTogether(set('new'), voucher));
  // An engine holds the first one open: nothing changed, and the manifest is true.
  expect(await refusing('lod0.glb', IN_USE, write)).toMatch(/cannot write .*lod0\.glb: in use/);
  expect(await readFile(voucher, 'utf8')).toBe('old');
  // The second one: lod0 is new by then.
  expect(await refusing('lod1.glb', IN_USE, write)).toMatch(/cannot write .*lod1\.glb: in use/);
  expect((await readdir(at)).sort()).toEqual(['lod0.glb', 'lod1.glb']);
});

it('a link in the place of a file is replaced, one that loops back to itself too', async () => {
  const at = await outDir(dir, 'links');
  await symlink('loop.glb', join(at, 'loop.glb'));
  await symlink('.', join(at, 'folder.glb'));
  for (const name of ['loop.glb', 'folder.glb']) {
    await writeWhole(join(at, name), 'new');
    expect(await readFile(join(at, name), 'utf8')).toBe('new');
  }
  expect((await readdir(at)).sort()).toEqual(['folder.glb', 'loop.glb']);
});

it('a folder that lets nobody in: the error names the file, not the clean-up', async () => {
  if (process.getuid?.() === 0) return; // root goes anywhere
  const at = await outDir(dir, 'shut');
  await chmod(at, 0o000);
  try {
    expect(await refusal(writeWhole(join(at, 'a.glb'), 'x'))).toMatch(/T3D_CLI_USAGE.*a\.glb/);
  } finally {
    await chmod(at, 0o700);
  }
});

it('writeNew: a write that fails half way leaves nothing, so the next try makes it whole', async () => {
  if (process.platform !== 'linux') return;
  const at = await outDir(dir, 'full');
  // A process that may write 4 kB a file: what a disk that fills up does.
  const text = 'x'.repeat(20_000);
  const code = `import { writeNew } from ${JSON.stringify(join(import.meta.dir, 'write-file.ts'))};
process.on('SIGXFSZ', () => {});
await writeNew(${JSON.stringify(join(at, 'a.ts'))}, 'x'.repeat(20_000)).then(() => console.log('made'), (e) => console.log(e.code));`;
  const p = Bun.spawnSync(['bash', '-c', 'ulimit -f 4; exec bun -e "$CODE"'], {
    env: { ...process.env, CODE: code },
  });
  expect(p.stdout.toString().trim()).toBe('T3D_CLI_USAGE');
  expect(await readdir(at)).toEqual([]);
  expect(await writeNew(join(at, 'a.ts'), text)).toBe(true);
  expect(await readFile(join(at, 'a.ts'), 'utf8')).toBe(text);
}, 60_000);

it('writeNew never touches a file that is there', async () => {
  const at = join(dir, 'new/README.md');
  expect(await writeNew(at, 'mine')).toBe(true);
  expect(await writeNew(at, 'other')).toBe(false);
  expect(await readdir(join(dir, 'new'))).toEqual(['README.md']);
  expect(await readFile(at, 'utf8')).toBe('mine');
});

it('removeIf deletes the file it judged, never one put in its place meanwhile', async () => {
  const at = await outDir(dir, 'judged');
  const path = join(at, 'a.sheet');
  const mine = async (p: string): Promise<boolean> => (await readFile(p, 'utf8')) === 'mine';
  await writeFile(path, 'mine');
  await removeIf(path, mine);
  expect(await readdir(at)).toEqual([]);
  // Theirs from the start; and theirs from the moment after ours was judged.
  await writeFile(path, 'theirs');
  await removeIf(path, mine);
  let looks = 0;
  await writeFile(path, 'mine');
  await removeIf(path, async (p) => {
    const was = await mine(p);
    if (looks++ === 0) {
      await rm(p);
      await writeFile(p, 'theirs');
    }
    return was;
  });
  expect(looks).toBe(2);
  expect(await readdir(at)).toEqual(['a.sheet']);
  expect(await readFile(path, 'utf8')).toBe('theirs');
  // Gone before it could be taken: another run removed it.
  await removeIf(path, async (p) => {
    await rm(p);
    return true;
  });
  expect(await readdir(at)).toEqual([]);
});

it('removeIf passes over a draft name that is taken: a file of that name stays whole', async () => {
  const at = await outDir(dir, 'aside');
  await writeFile(join(at, 'a.sheet'), 'mine');
  const next = Number(/-(\d+)\.tmp$/.exec(draftName('a.sheet'))?.[1]) + 1;
  const theirs = [0, 1, 2].map((n) => `.t3d-a.sheet.${process.pid}-${next + n}.tmp`);
  for (const name of theirs) await writeFile(join(at, name), 'theirs');
  await removeIf(join(at, 'a.sheet'), async (p) => (await readFile(p, 'utf8')) === 'mine');
  expect((await readdir(at)).toSorted()).toEqual(theirs.toSorted());
  for (const name of theirs) expect(await readFile(join(at, name), 'utf8')).toBe('theirs');
});

it('removeIf on a drive without hard links puts back what is not its own', async () => {
  const at = await outDir(dir, 'back');
  const path = join(at, 'a.sheet');
  const noLink = () => Promise.reject(Object.assign(new Error('no links here'), { code: 'EPERM' }));
  await writeFile(path, 'mine');
  let looks = 0;
  const once = async (p: string): Promise<boolean> => {
    if (looks++ > 0) return false;
    await writeFile(p, 'theirs');
    return true;
  };
  await removeIf(path, once, 'a.sheet', noLink);
  expect(await readdir(at)).toEqual(['a.sheet']);
  expect(await readFile(path, 'utf8')).toBe('theirs');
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

it('writeNew on a drive without hard links: whole at once, and never over a file that is there', async () => {
  const at = await outDir(dir, 'nolinks');
  const noLink = () => Promise.reject(Object.assign(new Error('no links here'), { code: 'EPERM' }));
  const path = join(at, 'a.ts');
  expect(await writeNew(path, 'mine', noLink)).toBe(true);
  expect(await writeNew(path, 'other', noLink)).toBe(false);
  expect(await readFile(path, 'utf8')).toBe('mine');
  expect(await readdir(at)).toEqual(['a.ts']);
});

it('writeNew on a drive without hard links: a file made in the last moment is not replaced', async () => {
  const at = await outDir(dir, 'raced');
  const path = join(at, 'a.ts');
  const theirs = () => writeFile(path, 'theirs', { flag: 'wx' });
  // Before the name is ours: they have it.
  const noLink = async () => {
    await theirs();
    throw Object.assign(new Error('no links here'), { code: 'EPERM' });
  };
  expect(await writeNew(path, 'mine', noLink)).toBe(false);
  expect(await readFile(path, 'utf8')).toBe('theirs');
  await rm(path);
  // Right before the draft is renamed onto it: the name is taken, so they cannot make it.
  const p = Bun.spawnSync([
    process.execPath,
    '-e',
    `const fsp = { ...(await import('node:fs/promises')) };
const path = ${JSON.stringify(path)};
const rename = async (from, to) => {
  await fsp.writeFile(path, 'theirs', { flag: 'wx' }).catch((e) => console.log(e.code));
  await fsp.rename(from, to);
};
const { mock } = await import('bun:test');
await mock.module('node:fs/promises', () => ({ ...fsp, rename }));
const { writeNew } = await import(${JSON.stringify(join(import.meta.dir, 'write-file.ts'))});
const noLink = () => Promise.reject(Object.assign(new Error('no links'), { code: 'EPERM' }));
console.log(await writeNew(path, 'mine', noLink));`,
  ]);
  expect(p.stdout.toString()).toBe('EEXIST\ntrue\n');
  expect(await readFile(path, 'utf8')).toBe('mine');
  expect(await readdir(at)).toEqual(['a.ts']);
}, 60_000);
