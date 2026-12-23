// Tarballs read and changed as bytes, in both formats a long path is written in.

import { expect, it } from 'bun:test';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { tarFiles, withTexts } from './tar.ts';

const LONG = `src/${'deep/'.repeat(25)}file.ts`;
const FILES = {
  'package.json': '{"a": 1}\n',
  [LONG]: 'x'.repeat(700),
  'a/b.md': '',
  'c.md': 'old',
};

/** Runs `tar` on `package/` with these files in it; `then` gets the folder. */
async function packed<T>(
  format: 'gnu' | 'pax',
  then: (tgz: Uint8Array, dir: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'ts23d-tar-'));
  try {
    for (const [path, text] of Object.entries(FILES)) {
      const at = join(dir, 'package', path);
      await mkdir(dirname(at), { recursive: true });
      await writeFile(at, text);
      await chmod(at, path === 'c.md' ? 0o775 : 0o664); // whatever the umask
    }
    const p = Bun.spawnSync(['tar', `--format=${format}`, '-czf', 'p.tgz', 'package'], {
      cwd: dir,
    });
    if (p.exitCode !== 0) throw new Error(p.stderr.toString());
    return await then(await Bun.file(join(dir, 'p.tgz')).bytes(), dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const read = (tgz: Uint8Array): Record<string, string> =>
  Object.fromEntries(tarFiles(tgz).map((f) => [f.path, new TextDecoder().decode(f.bytes)]));

for (const format of ['gnu', 'pax'] as const) {
  it(`reads every regular file and a > 100-char path from a ${format} tarball`, () =>
    packed(format, async (tgz) => {
      expect(read(tgz)).toEqual(FILES);
    }));

  it(`changes one text of a ${format} tarball, and tar unpacks it: the rest as it was, npm's modes`, () =>
    packed(format, async (tgz, dir) => {
      const text = `é ${'longer '.repeat(200)}`;
      const out = withTexts(tgz, new Map([['c.md', text]]));
      expect(read(out)).toEqual({ ...FILES, 'c.md': text });
      expect(tarFiles(out).map((f) => f.path)).toEqual(tarFiles(tgz).map((f) => f.path));
      await writeFile(join(dir, 'out.tgz'), out);
      // Another reader's view: a wrong checksum or padding ends here.
      const list = Bun.spawnSync(['tar', '-tvzf', 'out.tgz'], { cwd: dir });
      expect(list.stderr.toString()).toBe('');
      const modes = list.stdout
        .toString()
        .split('\n')
        .filter((l) => l.startsWith('-'))
        .map((l) => `${l.slice(0, 10)} ${l.slice(l.indexOf('package/') + 8)}`);
      expect(modes.sort()).toEqual(
        [
          '-rwxr-xr-x c.md',
          '-rw-r--r-- a/b.md',
          '-rw-r--r-- package.json',
          `-rw-r--r-- ${LONG}`,
        ].sort(),
      );
      Bun.spawnSync(['tar', '-xzf', 'out.tgz', '-C', dir], { cwd: dir });
      expect(await Bun.file(join(dir, 'package/c.md')).text()).toBe(text);
    }));
}

it('refuses a size in a PAX record, which would overrule the header of a changed file', () =>
  packed('pax', async (_, dir) => {
    // The long name has a record of its own, before the size.
    for (const file of ['c.md', LONG]) {
      const sized = ['--format=pax', '--pax-option=size:=3', '-czf', 's.tgz', `package/${file}`];
      expect(Bun.spawnSync(['tar', ...sized], { cwd: dir }).exitCode).toBe(0);
      const tgz = await Bun.file(join(dir, 's.tgz')).bytes();
      expect(() => tarFiles(tgz)).toThrow('a size in a PAX record');
    }
  }));

it('refuses to change a file the tarball does not hold', () =>
  packed('gnu', async (tgz) => {
    expect(() => withTexts(tgz, new Map([['gone.md', 'x']]))).toThrow(
      'not in the tarball: gone.md',
    );
  }));
