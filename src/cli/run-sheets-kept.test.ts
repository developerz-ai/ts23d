// Sheets kept between runs, as a build sees them: nothing painted twice, and never another sheet
// than the one painting would give, whatever happened to the files in --out.

import { afterAll, describe, expect, it, spyOn } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, compile, defineAsset, encodePng } from '../core/index.ts';
import * as png from '../core/png.ts';
import { toGlb } from '../export/index.ts';
import { builtinMaterialsOnly, decodePng, defineMaterial, STRIPS } from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { parseArgs } from './args.ts';
import { buildOne, startBuild } from './build-one.ts';
import { runSheets } from './run-sheets.ts';
import { sheetStore } from './sheet-store.ts';
import { rowBytes } from './sheet-texels.ts';

afterAll(builtinMaterialsOnly());
const made: string[] = [];
afterAll(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});
async function fresh(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 't3d-kept-'));
  made.push(dir);
  return dir;
}
const bytes = (path: string): Promise<Uint8Array> => Bun.file(path).bytes();
const MAPS = ['albedo', 'normal', 'orm'] as const;
/** Where a material's own `row` lies on the sheet: after the built-in strips. */
const ROW = STRIPS.length;

const crate = (name: string, strip: Parameters<typeof box>[0]['strip']): Asset =>
  defineAsset({
    name,
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) =>
      ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1], ...(strip ? { strip } : {}) })),
  });
const rock = crate('sheets_rock', defineMaterial({ id: 'kept_granite', roughness: 0.9, row: 4 }));
const snake = crate('sheets_snake', defineMaterial({ id: 'kept_scales', roughness: 0.3, row: 4 }));
const plank = crate('sheets_plank', 'oak');
/** A crate's QA is known, and more than half of its build. */
const AHEAD = { findings: Promise.resolve([]) };

describe('with sheets kept between runs', () => {
  /** A run as `t3d build` makes it; how often it painted, and whether it wrote the shared sheet. */
  const run = async (order: readonly Asset[], out: string, dir: string, code = 'painter-1') => {
    const args = parseArgs(['build', 'x.ts', '--no-shot', '--sheet-size', '512', '--out', out]);
    const store = await sheetStore({ seed: 1, size: 512 }, dir, Promise.resolve(code));
    let painted = 0;
    const ino = () =>
      stat(join(out, 'trim_sheet_even_orm.png')).then(
        (s) => s.ino,
        () => 0,
      );
    const before = await ino();
    const sheets = runSheets(args, store, () => painted++);
    for (const asset of order) await (await startBuild(asset, args, sheets, AHEAD))();
    return { painted, wrote: (await ino()) !== before };
  };
  /** The same without a store. */
  const build = async (order: readonly Asset[]): Promise<string> => {
    const out = await fresh();
    const args = parseArgs(['build', 'x.ts', '--no-shot', '--sheet-size', '512', '--out', out]);
    const sheets = runSheets(args);
    for (const asset of order) await (await startBuild(asset, args, sheets, AHEAD))();
    return out;
  };
  const pngs = (out: string) =>
    Promise.all(
      MAPS.map(async (m) => Bun.hash(await bytes(join(out, `trim_sheet_even_${m}.png`)))),
    );
  const nothing = { painted: 0, wrote: false };

  it('a repeat build paints and writes nothing; a new --out is a copy', async () => {
    const [out, other, dir] = [await fresh(), await fresh(), await fresh()];
    expect(await run([rock, plank], out, dir)).toEqual({ painted: 1, wrote: true });
    expect(await run([rock, plank], out, dir)).toEqual(nothing);
    expect(await run([rock, plank], other, dir)).toEqual({ painted: 0, wrote: true });
    const plain = await build([rock, plank]);
    expect([await pngs(out), await pngs(other)]).toEqual([await pngs(plain), await pngs(plain)]);
  }, 300_000);

  it('rows of several assets: kept together, found together, the same bytes', async () => {
    const wood = crate('sheets_w6', defineMaterial({ id: 'sheets_w6', roughness: 0.2, row: 6 }));
    const [out, other, dir] = [await fresh(), await fresh(), await fresh()];
    expect(await run([rock, wood], out, dir)).toEqual({ painted: 2, wrote: true });
    expect(await run([rock, wood], out, dir)).toEqual(nothing);
    expect(await run([rock, wood], other, dir)).toEqual({ painted: 0, wrote: true });
    const plain = await build([rock, wood]);
    expect([await pngs(out), await pngs(other)]).toEqual([await pngs(plain), await pngs(plain)]);
  }, 300_000);

  it('a sheet edited by hand in --out is never kept as the real one', async () => {
    const [out, dir] = [await fresh(), await fresh()];
    await run([rock], out, dir);
    // Another program drew over granite's row and over a built-in one; the record still says granite.
    const file = join(out, 'trim_sheet_even_orm.png');
    const { width, height, data } = decodePng(await bytes(file));
    data.fill(7, 0, rowBytes(width));
    data.fill(9, (ROW + 4) * rowBytes(width), (ROW + 5) * rowBytes(width));
    await Bun.write(file, encodePng(width, height, data));
    const wood = crate('sheets_w7', defineMaterial({ id: 'sheets_w7', roughness: 0.2, row: 7 }));
    await run([wood], out, dir);
    // Whoever asks for granite and wood later gets them as they are painted.
    const clean = await fresh();
    await run([rock, wood], clean, dir);
    expect(await pngs(clean)).toEqual(await pngs(await build([rock, wood])));
  }, 300_000);

  it("another asset's row that was edited on disk stays, though the sheet of both is kept", async () => {
    const [out, warm, dir] = [await fresh(), await fresh(), await fresh()];
    const wood = crate('sheets_w8', defineMaterial({ id: 'sheets_w8', roughness: 0.2, row: 8 }));
    await run([rock, wood], warm, dir); // granite and wood as they are painted: kept together
    await run([rock], out, dir);
    const file = join(out, 'trim_sheet_even_orm.png');
    const { width, height, data } = decodePng(await bytes(file));
    const granite = [(ROW + 4) * rowBytes(width), (ROW + 5) * rowBytes(width)] as const;
    data.fill(9, ...granite);
    await Bun.write(file, encodePng(width, height, data));
    expect((await run([wood], out, dir)).wrote).toBe(true);
    const now = decodePng(await bytes(file)).data;
    expect(new Set(now.subarray(...granite))).toEqual(new Set([9]));
    const painted = decodePng(await bytes(join(warm, 'trim_sheet_even_orm.png'))).data;
    const wooden = [(ROW + 8) * rowBytes(width), (ROW + 9) * rowBytes(width)] as const;
    expect(Buffer.compare(now.subarray(...wooden), painted.subarray(...wooden))).toBe(0);
    expect(await run([wood], out, dir)).toEqual(nothing);
  }, 300_000);

  it('without a store an unchanged build paints, and encodes nothing', async () => {
    const out = await build([rock]);
    const before = await pngs(out);
    const args = parseArgs(['build', 'x.ts', '--no-shot', '--sheet-size', '512', '--out', out]);
    const encoded = spyOn(png, 'encodePng');
    try {
      await buildOne(rock, args, runSheets(args));
      expect(encoded).toHaveBeenCalledTimes(0);
      await buildOne(crate('sheets_plain', 'oak'), args, runSheets(args));
      await buildOne(wooden(), args, runSheets(args));
      expect(encoded).toHaveBeenCalledTimes(3); // the spy sees them when there is something new
    } finally {
      encoded.mockRestore();
    }
    expect(await pngs(out)).not.toEqual(before);
  }, 300_000);
  const wooden = () =>
    crate('sheets_w9', defineMaterial({ id: 'sheets_w9', roughness: 0.2, row: 9 }));

  it('new painting code with the same result leaves the files alone', async () => {
    const [out, dir] = [await fresh(), await fresh()];
    await run([rock], out, dir);
    expect(await run([rock], out, dir, 'painter-2')).toEqual({ painted: 1, wrote: false });
    expect(await run([rock], out, dir, 'painter-2')).toEqual(nothing);
  }, 300_000);

  it('--sheet embed and a sheet of its own are taken from the kept ones too', async () => {
    const [out, dir] = [await fresh(), await fresh()];
    await run([rock, snake], out, dir);
    expect(await run([rock, snake], out, dir)).toEqual(nothing);
    expect(await pngs(join(out, 'sheets_snake'))).toEqual(await pngs(await build([snake])));
    const store = await sheetStore({ seed: 1, size: 512 }, dir, Promise.resolve('painter-1'));
    let painted = 0;
    const args = { out, sheet: 'embed', sheetSize: 512 } as const;
    const lod0 = compile(snake, { lod: 0 });
    const { binding } = await runSheets(args, store, () => painted++).bind('unused', [lod0]);
    expect(painted).toBe(0);
    const plain = await runSheets(args).bind('unused', [lod0]);
    expect(toGlb(lod0, { sheet: binding })).toEqual(toGlb(lod0, { sheet: plain.binding }));
  }, 300_000);
});
