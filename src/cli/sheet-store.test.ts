// A kept sheet is used only when it is the sheet that would be painted: a damaged or half-written
// one is a miss, another painter's is never found, and what the texels say decides, not the source.

import { afterAll, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import {
  appendFile,
  cp,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  truncate,
  utimes,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DEFAULT_SHEET, type SheetRecipe } from '../material/index.ts';
import { type Pngs, pack, sha256 } from './sheet-file.ts';
import { type SheetStore, sheetStore } from './sheet-store.ts';

const root = await mkdtemp(join(tmpdir(), 't3d-sheets-'));
afterAll(() => rm(root, { recursive: true, force: true }));

let dir = '';
let made = 0;
beforeEach(() => {
  dir = join(root, String(made++));
});
const recipe: SheetRecipe = { ...DEFAULT_SHEET, size: 512 };
const store = async (code = 'painter-1', cap?: number, r = recipe): Promise<SheetStore> => {
  const s = await sheetStore(r, dir, Promise.resolve(code), cap);
  if (!s) throw new Error('a store was expected');
  return s;
};
const pngs = (n: number): Pngs => {
  const map = (k: number): Uint8Array => new Uint8Array(1000).fill(n * 10 + k);
  return { albedo: map(1), normal: map(2), orm: map(3) };
};
/** Every file under `at` with its bytes. */
const contents = async (at: string): Promise<Map<string, string>> => {
  const out = new Map<string, string>();
  for (const e of await readdir(at, { recursive: true, withFileTypes: true })) {
    const path = join(e.parentPath, e.name);
    if (!e.isDirectory()) out.set(path.slice(at.length + 1), await Bun.file(path).text());
  }
  return out;
};
/** What `run` says on the terminal. */
const notes = async (run: () => Promise<void>): Promise<string[]> => {
  const said: string[] = [];
  const print = spyOn(console, 'error').mockImplementation((s: string) => void said.push(s));
  try {
    await run();
  } finally {
    print.mockRestore();
  }
  return said;
};
/** The first byte of a kept sheet's albedo: which of `pngs(n)` it is. */
const firstTexel = async (path: string): Promise<number | undefined> => {
  const file = await Bun.file(path).bytes();
  return file[file.length - 3000];
};
const row = (h: string): Map<string, string> => new Map([['50', h]]);

describe('sheetStore', () => {
  it('is no store when the painting code cannot be named', async () => {
    expect(await sheetStore(recipe, dir, Promise.resolve(undefined))).toBeUndefined();
  });

  it('finds nothing for other rows, another painter, seed or size', async () => {
    await (await store()).keep(pngs(1), 'base', row('a'));
    expect(await (await store()).find(row('a'))).toEqual(pngs(1));
    expect(await (await store()).base()).toBe('base');
    expect(await (await store()).find(row('b'))).toBeUndefined();
    for (const other of [
      await store('painter-2'),
      await store('painter-1', undefined, { ...recipe, seed: 2 }),
      await store('painter-1', undefined, { ...recipe, size: 1024 }),
    ])
      expect([await other.find(row('a')), await other.near(), await other.base()]).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
  });

  it('never finds a sheet kept as painted, before rows were raised, by the very same painter', async () => {
    const hash = (x: unknown): string => sha256(JSON.stringify(x)).slice(0, 32);
    const name = (kind: number): string =>
      `${hash([kind, 'painter-1', recipe.seed, 512])}-${hash([...row('a')])}.sheet`;
    await Bun.write(join(dir, name(1)), pack(name(1), 'base', pngs(1)));
    const now = await store();
    expect([await now.find(row('a')), await now.near(), await now.base()]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    // The same file under the number of today is one: the name above is how they were called.
    await Bun.write(join(dir, name(2)), pack(name(2), 'base', pngs(2)));
    expect(await now.find(row('a'))).toEqual(pngs(2));
  });

  it('a damaged, cut, edited or foreign file is a miss that stays as it is; deleting it repairs that', async () => {
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    const [name = ''] = await readdir(dir);
    const path = join(dir, name);
    const good = await Bun.file(path).bytes();
    const edited = good.slice();
    edited[edited.length - 1000] = 7;
    const other = join(dir, 'other');
    await s.keep(pngs(2), 'base', row('b'));
    const [second = ''] = (await readdir(dir)).filter((n) => n !== name);
    await rename(join(dir, second), other);
    const anothers = await Bun.file(other).bytes();
    for (const there of [
      () => Bun.write(path, edited),
      () => Bun.write(path, good.subarray(0, good.length - 500)),
      () => Bun.write(path, [good, 'x']),
      () => Bun.write(path, good.subarray(0, 30)),
      () => Bun.write(path, ''),
      () => Bun.write(path, 'ts23d trim sheet 1\nnull\n'),
      () => Bun.write(path, 'a page of notes'),
      () => Bun.write(path, anothers), // a good sheet, under the wrong name
      // Somebody's folder, with a file named like one of the maps.
      async () => {
        await Bun.write(join(path, 'albedo.png'), 'mine');
        await Bun.write(join(path, 'why.txt'), 'mine too');
      },
      async () => {
        await symlink('other', path);
      },
    ]) {
      await rm(path, { recursive: true });
      await there();
      const before = await contents(dir);
      expect([await s.find(row('a')), await s.near()]).toEqual([undefined, undefined]);
      const said = await notes(() => s.keep(pngs(1), 'base', row('a')));
      expect(said).toEqual([expect.stringContaining(`${path} is damaged or was changed`)]);
      expect(await contents(dir)).toEqual(before);
    }
    await rm(path);
    expect(await notes(() => s.keep(pngs(1), 'base', row('a')))).toEqual([]);
    expect(await s.find(row('a'))).toEqual(pngs(1));
  });

  it('of a file longer than its head says, or too long for a sheet, only the head is read', async () => {
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    const [name = ''] = await readdir(dir);
    const path = join(dir, name);
    // 600 MB of holes: nothing is written, but whoever reads it needs the room.
    const huge = 600 * 1024 * 1024;
    const start = await Bun.file(path).slice(0, 1000).text();
    const claims = start.replace('"bytes":[1000,', `"bytes":[${huge},`);
    for (const head of [start, claims]) {
      const at = head.indexOf('\n', 20) + 1;
      await Bun.write(path, head.slice(0, at));
      await truncate(path, head === start ? huge : at + huge + 2000);
      const before = process.memoryUsage.rss();
      expect([await s.find(row('a')), await s.near()]).toEqual([undefined, undefined]);
      expect(process.memoryUsage.rss() - before).toBeLessThan(huge / 4);
    }
  });

  it('a sheet another run kept meanwhile is left alone, without a word', async () => {
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    const before = await contents(dir);
    expect(await notes(() => s.keep(pngs(1), 'base', row('a')))).toEqual([]);
    expect(await contents(dir)).toEqual(before);
  });

  it('stays under its cap: the sheet used longest ago goes first', async () => {
    const s = await store('painter-1', 8000); // two sheets of about 3 kB, not three
    for (const [i, h] of ['a', 'b'].entries()) {
      await s.keep(pngs(i), 'base', row(h));
      for (const name of await readdir(dir)) {
        const at = (await stat(join(dir, name))).mtimeMs / 1000 - 100;
        await utimes(join(dir, name), at, at);
      }
    }
    expect(await s.find(row('a'))).toEqual(pngs(0)); // used now
    await s.keep(pngs(3), 'base', row('c'));
    expect(await s.find(row('b'))).toBeUndefined();
    expect([await s.find(row('a')), await s.find(row('c'))]).toEqual([pngs(0), pngs(3)]);
  });

  it('names what a stopped run had moved aside to delete it, and leaves it', async () => {
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    const [name = ''] = await readdir(dir);
    const [old, fresh] = [`${name}.aside-Ab12Cd`, `${name}.aside-Ef34Gh`];
    for (const room of [old, fresh]) await cp(join(dir, name), join(dir, room, name));
    await utimes(join(dir, old), 1000, 1000); // the other one may be at work now
    expect(await notes(() => s.keep(pngs(2), 'base', row('b')))).toEqual([
      expect.stringMatching(new RegExp(`${old} is what a stopped run was about to delete.*fix: `)),
    ]);
    for (const room of [old, fresh]) expect(await readdir(join(dir, room))).toEqual([name]);
  });

  it('a file that is longer than its head says takes no room from the sheets', async () => {
    const s = await store('painter-1', 3 * 3500);
    await s.keep(pngs(3), 'base', row('grown'));
    const [grown = ''] = await readdir(dir);
    for (const n of [1, 2]) await s.keep(pngs(n), 'base', row(`${n}`));
    await appendFile(join(dir, grown), new Uint8Array(100_000));
    expect(await notes(() => s.keep(pngs(4), 'base', row('4')))).toEqual([]);
    for (const n of [1, 2, 4]) expect(await s.find(row(`${n}`))).toEqual(pngs(n));
    expect(await Bun.file(join(dir, grown)).exists()).toBe(true); // changed by somebody: left alone
  });

  it('over its cap it removes whole sheets and its own old drafts, and nothing else that is there', async () => {
    const s = await store('painter-1', 100); // under the size of one sheet: each is too many
    const names = async (): Promise<string[]> => (await readdir(dir)).toSorted();
    await s.keep(pngs(1), 'base', row('a'));
    expect(await names()).toEqual([]);
    const roomy = await store();
    for (const [i, h] of ['whole', 'edited', 'copied', 'draft', 'linked'].entries())
      await roomy.keep(pngs(i), 'base', row(h));
    const at = await Promise.all(
      (await names()).map(async (name) => ({ name, first: await firstTexel(join(dir, name)) })),
    );
    const named = (n: number): string => at.find((x) => x.first === n * 10 + 1)?.name ?? '';
    const [whole, edited, copied, cut] = [named(0), named(1), named(2), named(3)];
    const linked = join(dir, named(4));
    const hash = 'ab'.repeat(16);
    await appendFile(join(dir, edited), 'a note of mine');
    await rename(join(dir, copied), join(dir, `${hash}-${hash}.sheet`)); // a backup, renamed
    // Drafts of a process that has ended: ours, cut short; ours of just now; and a folder with such
    // a name but no such sheet in it.
    const pid = Bun.spawnSync([process.execPath, '-e', 'console.log(process.pid)']).stdout;
    const draft = (id: string): string => `.t3d-${cut}.${pid.toString().trim()}-${id}`;
    const [dead, fresh] = [`${draft('Ab12Cd')}/${cut}`, `${draft('Ef34Gh')}/${cut}`];
    for (const name of [dead, fresh])
      await Bun.write(join(dir, name), (await Bun.file(join(dir, cut)).bytes()).subarray(0, 1500));
    await rm(join(dir, cut));
    const elsewhere = `${dir}-elsewhere`;
    for (const f of [
      'manual-backup/hero.png',
      'albedo.png',
      '.hidden/notes.txt',
      `${hash}-${hash}/orm.png`, // what an earlier layout named a sheet
      `${hash}-${'cd'.repeat(16)}.sheet/sheet.json`,
      '.sheet.12-2.tmp/orm.png',
      `${draft('Ij56Kl')}/orm.png`,
    ])
      await Bun.write(join(dir, f), 'x'.repeat(500));
    await rename(linked, elsewhere); // somebody keeps this one on another disk
    await symlink(elsewhere, linked);
    for (const name of await names())
      if (name !== dirname(fresh)) await utimes(join(dir, name), 1000, 1000);
    const before = await contents(dir);
    expect(await notes(() => s.keep(pngs(4), 'base', row('c')))).toEqual([]);
    for (const gone of [whole, dead]) {
      expect(before.has(gone)).toBe(true);
      before.delete(gone);
    }
    expect(await contents(dir)).toEqual(before);
    expect(await Bun.file(elsewhere).exists()).toBe(true);
  });

  it('a link is somebody else’s, though it leads to the very sheet: not read, not touched', async () => {
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    const [name = ''] = await readdir(dir);
    const moved = join(root, 'moved.sheet');
    await rename(join(dir, name), moved);
    await symlink(moved, join(dir, name));
    await utimes(moved, 1000, 1000);
    expect([await s.find(row('a')), await s.near(), await s.holds(row('a'), pngs(1))]).toEqual([
      undefined,
      undefined,
      false,
    ]);
    expect((await stat(moved)).mtimeMs).toBe(1_000_000);
  });

  it('a folder that cannot be written costs time, not the build', async () => {
    await Bun.write(dir, 'a file where the folder should be');
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    expect(await s.find(row('a'))).toBeUndefined();
  });
});
