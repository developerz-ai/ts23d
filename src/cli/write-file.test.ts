import { afterAll, expect, it } from 'bun:test';
import { chmod, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isTs23dError } from '../core/index.ts';
import { refusing, stoppedAfter } from './fixture-stopped.ts';
import { outDir, writeNew, writeTogether, writeWhole } from './write-file.ts';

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
  await stoppedAfter('lod0.glb', () => writeTogether(set('new'), voucher));
  expect(await readFile(join(at, 'lod0.glb'), 'utf8')).toBe('new');
  expect(await readFile(join(at, 'lod1.glb'), 'utf8')).toBe('old');
  expect((await readdir(at)).filter((f) => !f.startsWith('.')).sort()).toEqual([
    'lod0.glb',
    'lod1.glb',
  ]);
  await writeTogether(set('newer'), voucher);
  expect(await readFile(voucher, 'utf8')).toBe('newer');
});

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
});

it('writeNew never touches a file that is there', async () => {
  const at = join(dir, 'new/README.md');
  expect(await writeNew(at, 'mine')).toBe(true);
  expect(await writeNew(at, 'other')).toBe(false);
  expect(await readdir(join(dir, 'new'))).toEqual(['README.md']);
  expect(await readFile(at, 'utf8')).toBe('mine');
});

it('writeNew on a drive without hard links: whole at once, and never over a file that is there', async () => {
  const at = await outDir(dir, 'nolinks');
  const noLink = () => Promise.reject(Object.assign(new Error('no links here'), { code: 'EPERM' }));
  const path = join(at, 'a.ts');
  // Stopped where the name appears: whatever is under it is already all of it.
  await stoppedAfter('a.ts', () => writeNew(path, 'mine', noLink));
  expect(await readFile(path, 'utf8')).toBe('mine');
  expect(await readdir(at)).toEqual(['a.ts']);
  expect(await writeNew(path, 'other', noLink)).toBe(false);
  expect(await readFile(path, 'utf8')).toBe('mine');
  expect(await readdir(at)).toEqual(['a.ts']);
});
