// A sheet painted by way of the kept ones has the bytes of one painted whole, and what a material's
// texels say decides what is found, never its source.

import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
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
import { type EncodedSheet, encodeSheet } from './sheet-paint.ts';
import { type SheetStore, sheetStore } from './sheet-store.ts';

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
const store = async (): Promise<SheetStore> => {
  const s = await sheetStore(recipe, dir, Promise.resolve('painter-1'));
  if (!s) throw new Error('a store was expected');
  return s;
};

describe('encodeSheet', () => {
  const equal = async (one: EncodedSheet, other: EncodedSheet): Promise<boolean> => {
    const [a, b] = [await one.pngs(), await other.pngs()];
    return (['albedo', 'normal', 'orm'] as const).every((m) => Buffer.compare(a[m], b[m]) === 0);
  };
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
    expect([await equal(over, whole), await equal(found, whole)]).toEqual([true, true]);
    expect([over.texels, found.texels]).toEqual([whole.texels, whole.texels]);
    // And back: the row the kept sheet has and this one has not is blank again.
    await rm(dir, { recursive: true });
    const bare = await encodeSheet(sheetWith([], recipe), []);
    await get([id]);
    expect(await equal(await get([]), bare)).toBe(true);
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
    expect(await equal(edited, dull)).toBe(false);
    const id = 'store_lacquer';
    const whole = await encodeSheet({ ...paintTrimSheet(recipe, [id]) }, [stripRow(id)]);
    expect(await equal(edited, whole)).toBe(true);
  });

  it('a built-in row someone replaced is neither looked up nor kept', async () => {
    const s = await store();
    const kept = await encodeSheet(sheetWith([], recipe), [], { store: s });
    const strips = { ...recipe.strips, oak: { kind: 'flat', scaleMetres: 1, roughness: 0.1 } };
    const mine = await encodeSheet(sheetWith([], { ...recipe, strips } as SheetRecipe), [], {
      store: s,
    });
    expect(await equal(mine, kept)).toBe(false);
    expect((await readdir(dir)).length).toBe(1);
    const again = await encodeSheet(sheetWith([], recipe), [], { store: s });
    expect(await equal(again, kept)).toBe(true);
  });
});
