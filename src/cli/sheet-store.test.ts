// A kept sheet is used only when it is the sheet that would be painted: a damaged or half-written
// one is a miss, another painter's is never found, and what the texels say decides, not the source.

import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_SHEET,
  defineMaterial,
  materialSnapshot,
  paintTrimSheet,
  type SheetRecipe,
  sheetWith,
  stripRow,
  tex,
} from '../material/index.ts';
import { encodeSheet } from './sheet-paint.ts';
import { type Pngs, type SheetStore, sheetStore } from './sheet-store.ts';

const root = await mkdtemp(join(tmpdir(), 't3d-sheets-'));
afterAll(() => rm(root, { recursive: true, force: true }));
const restore = materialSnapshot();
afterAll(restore);

let dir = '';
let made = 0;
beforeEach(() => {
  restore();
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

  it('a damaged, cut or missing file is a miss, and keeping it again repairs it', async () => {
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    const [name = ''] = await readdir(dir);
    for (const damage of [
      () => Bun.write(join(dir, name, 'orm.png'), pngs(2).orm),
      () => Bun.write(join(dir, name, 'orm.png'), pngs(1).orm.subarray(0, 500)),
      () => rm(join(dir, name, 'normal.png')),
      () => Bun.write(join(dir, name, 'sheet.json'), '{"base":'),
      () => Bun.write(join(dir, name, 'sheet.json'), 'null'),
    ]) {
      await damage();
      expect([await s.find(row('a')), await s.near()]).toEqual([undefined, undefined]);
      await s.keep(pngs(1), 'base', row('a'));
      expect(await s.find(row('a'))).toEqual(pngs(1));
    }
    expect(await readdir(dir)).toEqual([name]);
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

  it('a folder that cannot be written costs time, not the build', async () => {
    await Bun.write(dir, 'a file where the folder should be');
    const s = await store();
    await s.keep(pngs(1), 'base', row('a'));
    expect(await s.find(row('a'))).toBeUndefined();
  });
});

describe('encodeSheet', () => {
  const equal = (a: Pngs, b: Pngs): boolean =>
    (['albedo', 'normal', 'orm'] as const).every((m) => Buffer.compare(a[m], b[m]) === 0);
  /** A material whose look is a constant its graph closes over: its source never changes. */
  const lacquer = (roughness: number): string =>
    defineMaterial({
      id: 'store_lacquer',
      roughness: 0.5,
      row: 5,
      graph: tex.material({
        height: tex.noise({ size: 0.2 }),
        albedo: tex.colour('#804020'),
        roughness: tex.noise({ size: 0.1 }).map((v) => v * 0 + roughness, 'lacquer'),
      }),
    });

  it('painted, laid over a kept sheet, found: the same bytes as a sheet painted whole', async () => {
    const id = lacquer(0.3);
    const rows = [stripRow(id)];
    const whole = await encodeSheet({ ...paintTrimSheet(recipe, [id]) }, rows);
    let painted = 0;
    const get = async (ids: string[]) =>
      encodeSheet(sheetWith(ids, recipe), ids.map(stripRow), {
        store: await store(),
        say: () => painted++,
      });
    await get([]); // another asset, with no material of its own
    const over = await get([id]);
    const found = await get([id]);
    expect(painted).toBe(2);
    expect([equal(over.pngs, whole.pngs), equal(found.pngs, whole.pngs)]).toEqual([true, true]);
    expect([over.texels, found.texels]).toEqual([whole.texels, whole.texels]);
    // And back: the row the kept sheet has and this one has not is blank again.
    await rm(dir, { recursive: true });
    const bare = await encodeSheet(sheetWith([], recipe), []);
    await get([id]);
    expect(equal((await get([])).pngs, bare.pngs)).toBe(true);
  });

  it("a graph's captured constant was edited: a new sheet, though its source text is the same", async () => {
    const get = async () => {
      const id = lacquer(shine);
      return encodeSheet(sheetWith([id], recipe), [stripRow(id)], { store: await store() });
    };
    let shine = 0.3;
    const dull = await get();
    restore();
    shine = 0.9;
    const edited = await get();
    expect(equal(edited.pngs, dull.pngs)).toBe(false);
    const id = 'store_lacquer';
    const whole = await encodeSheet({ ...paintTrimSheet(recipe, [id]) }, [stripRow(id)]);
    expect(equal(edited.pngs, whole.pngs)).toBe(true);
  });

  it('a built-in row someone replaced is neither looked up nor kept', async () => {
    const s = await store();
    const kept = await encodeSheet(sheetWith([], recipe), [], { store: s });
    const strips = { ...recipe.strips, oak: { kind: 'flat', scaleMetres: 1, roughness: 0.1 } };
    const mine = await encodeSheet(sheetWith([], { ...recipe, strips } as SheetRecipe), [], {
      store: s,
    });
    expect(equal(mine.pngs, kept.pngs)).toBe(false);
    expect((await readdir(dir)).length).toBe(1);
    expect(
      equal((await encodeSheet(sheetWith([], recipe), [], { store: s })).pngs, kept.pngs),
    ).toBe(true);
  });
});
