import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, compile, defineAsset } from '../core/index.ts';
import { readGlbChunks } from '../export/index.ts';
import {
  builtinMaterialsOnly,
  decodePng,
  defineMaterial,
  type MaterialDef,
  materialSnapshot,
  STRIPS,
} from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { parseArgs } from './args.ts';
import { startBuild } from './build-one.ts';
import { inFresh, killedAfter } from './fixture-stopped.ts';
import { runSheets } from './run-sheets.ts';
import { rowBytes } from './sheet-texels.ts';

// Start from the built-ins; put back what other test files' recipes defined at import after.
afterAll(builtinMaterialsOnly());
/** Every output directory a test made: removed after the file, whatever failed. */
const made: string[] = [];
afterAll(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

const crate = (name: string, strip: Parameters<typeof box>[0]['strip']): Asset =>
  defineAsset({
    name,
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) =>
      ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1], ...(strip ? { strip } : {}) })),
  });
// Three "recipes": two with a material of their own on row 4, one on built-in strips only.
const rock = crate('sheets_rock', defineMaterial({ id: 'sheets_granite', roughness: 0.9, row: 4 }));
const snake = crate(
  'sheets_snake',
  defineMaterial({ id: 'sheets_scales', roughness: 0.3, row: 4 }),
);
const plank = crate('sheets_plank', 'oak');

const bytes = async (path: string): Promise<Uint8Array> =>
  new Uint8Array(await Bun.file(path).arrayBuffer());
const uriOf = async (path: string): Promise<unknown> =>
  (readGlbChunks(await bytes(path)).json['images'] as { uri?: string }[] | undefined)?.[0]?.uri;

async function fresh(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 't3d-run-sheets-'));
  made.push(dir);
  return dir;
}

/** One `t3d build` run of `order` into `into` (a new directory when omitted). */
async function build(
  order: readonly Asset[],
  flags: readonly string[] = [],
  into?: string,
): Promise<string> {
  const out = into ?? (await fresh());
  const args = parseArgs([
    'build',
    'x.ts',
    '--no-shot',
    '--sheet-size',
    '512',
    '--out',
    out,
    ...flags,
  ]);
  const sheets = runSheets(args);
  // (A crate's QA is known, and more than half of its build.)
  const ahead = { findings: Promise.resolve([]) };
  for (const asset of order) await (await startBuild(asset, args, sheets, ahead))();
  return out;
}

it('fails before D299: --sheet embed gives each asset the same GLB bytes alone and in either order of a run', async () => {
  const hash = async (out: string, a: Asset): Promise<number | bigint> =>
    Bun.hash(await bytes(join(out, a.name, 'lod0.glb')));
  const embed = ['--sheet', 'embed'];
  const outs = [await build([rock, snake, plank], embed), await build([plank, snake, rock], embed)];
  for (const a of [rock, snake, plank]) {
    const alone = await build([a], embed);
    expect(await hash(outs[0] ?? '', a)).toBe(await hash(alone, a));
    expect(await hash(outs[1] ?? '', a)).toBe(await hash(alone, a));
  }
  expect(await hash(outs[0] ?? '', rock)).not.toBe(await hash(outs[0] ?? '', snake));
}, 300_000);

it('--sheet external: the run shares one sheet while materials fit, and an asset that cannot share gets its own', async () => {
  const out = await build([rock, plank, snake]);
  expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
  expect(await uriOf(join(out, 'sheets_plank', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
  // Row 4 of the shared sheet is the rock's granite: the snake's scales cannot be on it too.
  expect(await uriOf(join(out, 'sheets_snake', 'lod0.glb'))).toBe('trim_sheet_even_albedo.png');
  const shared = await bytes(join(out, 'trim_sheet_even_orm.png'));
  const own = await bytes(join(out, 'sheets_snake', 'trim_sheet_even_orm.png'));
  expect(Bun.hash(shared)).not.toBe(Bun.hash(own));
  // Alone, each writes the shared name it always wrote, with its own material on the row.
  const alone = await build([snake]);
  expect(await uriOf(join(alone, 'sheets_snake', 'lod0.glb'))).toBe(
    '../trim_sheet_even_albedo.png',
  );
  expect(Bun.hash(await bytes(join(alone, 'trim_sheet_even_orm.png')))).toBe(Bun.hash(own));
}, 300_000);

it('fails before D340: a later run into the same --out keeps the shared sheet an earlier run wrote', async () => {
  const out = await build([rock]);
  const before = Bun.hash(await bytes(join(out, 'trim_sheet_even_orm.png')));
  // Another `t3d build` (a new process: a new runSheets) of an asset on rock's row 4.
  await build([snake], [], out);
  expect(Bun.hash(await bytes(join(out, 'trim_sheet_even_orm.png')))).toBe(before);
  expect(await uriOf(join(out, 'sheets_snake', 'lod0.glb'))).toBe('trim_sheet_even_albedo.png');
  // Rock again, or an asset on built-in strips only: the shared sheet, unchanged.
  await build([rock, plank], [], out);
  expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
  expect(await uriOf(join(out, 'sheets_plank', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
  expect(Bun.hash(await bytes(join(out, 'trim_sheet_even_orm.png')))).toBe(before);
}, 300_000);

const MAPS = ['albedo', 'normal', 'orm'] as const;
/** The texels of `rows` on the shared sheet of `out`, one hash per map and row. */
async function texelsAt(out: string, rows: readonly number[]): Promise<Record<string, string>> {
  const seen: Record<string, string> = {};
  for (const map of MAPS) {
    const { width, data } = decodePng(await bytes(join(out, `trim_sheet_even_${map}.png`)));
    for (const r of rows)
      seen[`${map} ${r}`] = Bun.hash(
        data.subarray(r * rowBytes(width), (r + 1) * rowBytes(width)),
      ).toString(16);
  }
  return seen;
}
/** Where a material's own `row` lies on the sheet: after the built-in strips. */
const ROW = STRIPS.length;
const ownersOf = (out: string) => Bun.file(join(out, 'trim_sheet_even_owners.json')).json();

it('a GLB never waits for its row: the shared sheet shows it once the asset is bound', async () => {
  // Stopped right after any `bind`, the sheet on disk holds every row bound so far.
  const out = await fresh();
  const sheets = runSheets({ out, sheet: 'external', sheetSize: 512 });
  const lods = (a: Asset) => ([0, 1, 2] as const).map((lod) => compile(a, { lod }));
  const wood = crate('sheets_wood', defineMaterial({ id: 'sheets_w5', roughness: 0.2, row: 5 }));
  await sheets.bind(join(out, rock.name), lods(rock));
  await sheets.bind(join(out, wood.name), lods(wood));
  const both = await build([rock, wood]);
  expect(await texelsAt(out, [ROW + 4, ROW + 5])).toEqual(await texelsAt(both, [ROW + 4, ROW + 5]));
  const blank = await texelsAt(await build([rock]), [ROW + 5]);
  expect(await texelsAt(out, [ROW + 5])).not.toEqual(blank);
  expect(Object.keys((await ownersOf(out)).texels)).toEqual([`${ROW + 4}`, `${ROW + 5}`, 'base']);
}, 300_000);

/** Code of a process that builds `edited(roughness)` beside `rock` into `out`. */
const editedBuild = (out: string, roughness: number, size: number): string =>
  `const { box, defineAsset, defineMaterial } = await load('../index.ts');
const [{ buildOne }, { parseArgs }, { runSheets }] = await Promise.all(['build-one.ts', 'args.ts', 'run-sheets.ts'].map(load));
defineMaterial({ id: 'sheets_granite', roughness: 0.9, row: 4 });
const strip = defineMaterial({ id: 'sheets_edited', roughness: ${roughness}, row: 8 });
const asset = defineAsset({ name: 'sheets_edited', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1], strip })) });
const args = parseArgs(['build', 'x.ts', '--no-shot', '--sheet-size', '${size}', '--out', ${JSON.stringify(out)}]);
await buildOne(asset, args, runSheets(args));`;
const edited = (roughness: number): Asset =>
  crate('sheets_edited', defineMaterial({ id: 'sheets_edited', roughness, row: 8 }));
const drafts = async (out: string) => (await readdir(out)).filter((f) => f.startsWith('.'));

for (const [what, roughness, size, at] of [
  ['its material was edited, and is put back', 0.9, 512, 'trim_sheet_even_orm.png'],
  ['the sheet was changing its size', 0.2, 1024, 'trim_sheet_even_albedo.png'],
] as const)
  it(`killed between the maps and their record while ${what}: the next process paints it again`, async () => {
    const put = materialSnapshot();
    try {
      // Another asset's row is on it too, which a sheet of this size is asked to keep.
      const out = await build([rock, edited(0.2)]);
      const rows = await texelsAt(out, [ROW + 4, ROW + 8]);
      await killedAfter(at, editedBuild(out, roughness, size));
      expect(await texelsAt(out, [ROW + 4, ROW + 8])).not.toEqual(rows);
      expect(await drafts(out)).not.toEqual([]);
      await inFresh(editedBuild(out, 0.2, 512));
      expect(await texelsAt(out, [ROW + 4, ROW + 8])).toEqual(rows);
      expect(await drafts(out)).toEqual([]);
    } finally {
      put();
    }
  }, 120_000);

it("keeps another run's row as it is on disk, whether this run knows its material or an old one", async () => {
  const put = materialSnapshot();
  const theirs = (roughness: number): Asset =>
    crate('sheets_theirs', defineMaterial({ id: 'sheets_theirs', roughness, row: 7 }));
  try {
    const out = await build([theirs(0.2)]);
    const row = await texelsAt(out, [ROW + 7]);
    // This run loaded the material before it was edited, and does not know another one at all.
    put();
    theirs(0.9);
    const file = join(out, 'trim_sheet_even_owners.json');
    const owners = await ownersOf(out);
    await Bun.write(
      file,
      JSON.stringify({ ...owners, rows: { ...owners.rows, [ROW + 8]: 'sheets_gone' } }),
    );
    await build([rock], [], out);
    expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
    expect(await texelsAt(out, [ROW + 7])).toEqual(row);
    expect(await texelsAt(out, [ROW + 4])).toEqual(await texelsAt(await build([rock]), [ROW + 4]));
    expect((await ownersOf(out)).rows).toEqual({
      [ROW + 4]: 'sheets_granite',
      [ROW + 7]: 'sheets_theirs',
      [ROW + 8]: 'sheets_gone',
    });
  } finally {
    put();
  }
}, 300_000);

it('a row whose texels nobody recorded is painted before a GLB uses it', async () => {
  const out = await build([plank]);
  // Claimed by a run that was stopped before it painted, beside a material this run cannot paint.
  const owners = join(out, 'trim_sheet_even_owners.json');
  const { texels } = await ownersOf(out);
  await Bun.write(
    owners,
    JSON.stringify({
      size: 512,
      rows: { [ROW + 4]: 'sheets_granite', [ROW + 7]: 'sheets_gone' },
      texels,
    }),
  );
  await build([rock], [], out);
  expect(await texelsAt(out, [ROW + 4])).toEqual(await texelsAt(await build([rock]), [ROW + 4]));
}, 300_000);

it('a sheet of another size with a material this run cannot paint is left alone; bad files are refused', async () => {
  const out = await build([plank]);
  const owners = join(out, 'trim_sheet_even_owners.json');
  await Bun.write(owners, JSON.stringify({ size: 1024, rows: { '7': 'sheets_gone' } }));
  const before = Bun.hash(await bytes(join(out, 'trim_sheet_even_orm.png')));
  await build([rock], [], out);
  expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('trim_sheet_even_albedo.png');
  expect(Bun.hash(await bytes(join(out, 'trim_sheet_even_orm.png')))).toBe(before);
  // A sheet someone resized no longer holds the rows the record promises.
  await Bun.write(owners, JSON.stringify({ size: 1024, rows: { '7': 'sheets_gone' } }));
  await expect(build([rock], ['--sheet-size', '1024'], out)).rejects.toThrow('512×512');
  await Bun.write(owners, '{"size": 512, "rows": {"x": 3}}');
  await expect(build([plank], [], out)).rejects.toThrow('trim_sheet_even_owners.json');
}, 300_000);

it('repaints the shared sheet when a material on it was edited since, and only then', async () => {
  const put = materialSnapshot();
  const painted = (def: Partial<MaterialDef>): Asset =>
    crate('sheets_edit', defineMaterial({ id: 'sheets_edited', roughness: 0.9, row: 6, ...def }));
  const orm = (out: string) => bytes(join(out, 'trim_sheet_even_orm.png')).then(Bun.hash);
  const written = async (out: string): Promise<number> =>
    (await stat(join(out, 'trim_sheet_even_orm.png'))).mtimeMs;
  try {
    const before = painted({});
    const out = await build([before]);
    const [first, at] = [await orm(out), await written(out)];
    // Same material, another run: nothing to paint, nothing written.
    await build([before], [], out);
    expect(await written(out)).toBe(at);
    put();
    // The agent makes it smoother and builds again into the same folder.
    const after = painted({ roughness: 0.2 });
    await build([after], [], out);
    expect(await uriOf(join(out, 'sheets_edit', 'lod0.glb'))).toBe('../trim_sheet_even_albedo.png');
    expect(await orm(out)).not.toBe(first);
    expect(await orm(out)).toBe(await orm(await build([after])));
  } finally {
    put();
  }
}, 300_000);

it('the shared sheet is the same bytes in either order of a run, or one run per asset', async () => {
  const more = [7, 8, 9].map((row) =>
    crate(`sheets_m${row}`, defineMaterial({ id: `sheets_m${row}`, roughness: row / 10, row })),
  );
  const out = await build(more);
  const back = await build([...more].reverse());
  const apart = await fresh();
  for (const a of more) await build([a], [], apart);
  for (const map of MAPS) {
    const png = await bytes(join(out, `trim_sheet_even_${map}.png`));
    expect(await bytes(join(back, `trim_sheet_even_${map}.png`))).toEqual(png);
    expect(await bytes(join(apart, `trim_sheet_even_${map}.png`))).toEqual(png);
  }
}, 300_000);
