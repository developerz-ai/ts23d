// The shared sheet of --out and the vertex colours of the GLBs that point at it go together
// (material/raised-sheet.ts): an edited material names the GLBs it leaves behind, and an older
// version's sheet is never written over.

import { afterAll, expect, it, spyOn } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, compile, defineAsset } from '../core/index.ts';
import { shownBy } from '../export/colour-fixtures.ts';
import { readGlbChunks, SHEET_MAPS, sheetPngs } from '../export/index.ts';
import {
  builtinMaterialsOnly,
  DEFAULT_SHEET,
  decodePng,
  defineMaterial,
  materialSnapshot,
  raisedSheet,
  raisesOf,
  STRIPS,
  type StripId,
  sheetFor,
  stripRow,
} from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { parseArgs } from './args.ts';
import { startBuild } from './build-one.ts';
import { runSheets } from './run-sheets.ts';

afterAll(builtinMaterialsOnly());
const root = await mkdtemp(join(tmpdir(), 't3d-raise-'));
afterAll(() => rm(root, { recursive: true, force: true }));
const fresh = (): Promise<string> => mkdtemp(join(root, 'out-'));

const slab = (name: string, strip: StripId): Asset =>
  defineAsset({
    name,
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1], strip })),
  });

/** One `t3d build` run of `assets` into `out`. */
async function build(assets: readonly Asset[], out: string): Promise<void> {
  const args = parseArgs(['build', 'x.ts', '--no-shot', '--sheet-size', '512', '--out', out]);
  const sheets = runSheets(args);
  const ahead = { findings: Promise.resolve([]) };
  for (const asset of assets) await (await startBuild(asset, args, sheets, ahead))();
}

const uriOf = async (path: string): Promise<unknown> =>
  (readGlbChunks(await Bun.file(path).bytes()).json['images'] as { uri: string }[])[0]?.uri;

it('writes the sheet that goes with the vertex colours, shared and in the file', async () => {
  const out = await fresh();
  const asset = slab('sheets_floor', 'oak');
  await build([asset], out);
  const file = await Bun.file(join(out, 'trim_sheet_even_albedo.png')).bytes();
  const sheet = sheetFor(compile(asset), { ...DEFAULT_SHEET, size: 512 });
  expect(Bun.hash(decodePng(file).data)).toBe(Bun.hash(raisedSheet(sheet).albedo));
  expect(Bun.hash(file)).toBe(Bun.hash(sheetPngs(sheet).albedo));
  const colours = shownBy(await Bun.file(join(out, 'sheets_floor', 'lod0.glb')).bytes());
  const raise = raisesOf(sheet).at(stripRow('oak')) ?? [1, 1, 1];
  for (const { colour } of colours)
    for (const [c, v] of colour.entries()) expect(v).toBeCloseTo(raise[c] ?? 1, 4);
  expect(raise[2]).toBeLessThan(0.2);
}, 300_000);

it('says whose GLBs an edited material leaves behind, until they are built again', async () => {
  const put = materialSnapshot();
  const said = spyOn(console, 'error').mockImplementation(() => {});
  const pair = (albedo: string): Asset[] => {
    const id = defineMaterial({ id: 'sheets_tar', roughness: 0.9, row: 6, albedo });
    return [slab('sheets_road', id), slab('sheets_roof', id)];
  };
  try {
    const out = await fresh();
    await build(pair('#1c1a18'), out);
    const [first] = pair('#1c1a18') as [Asset];
    await build([first], out);
    expect(said).not.toHaveBeenCalled();
    put();
    const [road, roof] = pair('#5a2010') as [Asset, Asset];
    await build([road], out);
    expect(said.mock.calls.flat().join()).toMatch(
      /note: a material changed that sheets_roof in .* shows too.*fix: build/,
    );
    said.mockClear();
    await build([roof], out);
    await build([road], out);
    expect(said).not.toHaveBeenCalled();
    const { users } = await Bun.file(join(out, 'trim_sheet_even_owners.json')).json();
    expect(Object.keys(users[STRIPS.length + 6])).toEqual(['sheets_road', 'sheets_roof']);
  } finally {
    said.mockRestore();
    put();
  }
}, 300_000);

it('leaves the sheet of an older version, and the GLBs that point at it, as they are', async () => {
  const out = await fresh();
  const old = SHEET_MAPS.map((map) => join(out, `trim_sheet_${map}.png`));
  for (const file of [...old, join(out, 'trim_sheet_owners.json')]) await Bun.write(file, 'old');
  await build([slab('sheets_old', 'oak')], out);
  for (const file of old) expect(await Bun.file(file).text()).toBe('old');
  expect(await uriOf(join(out, 'sheets_old', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
}, 300_000);
