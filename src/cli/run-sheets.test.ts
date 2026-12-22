import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, defineAsset } from '../core/index.ts';
import { readGlbChunks } from '../export/index.ts';
import {
  builtinMaterialsOnly,
  defineMaterial,
  type MaterialDef,
  materialSnapshot,
} from '../material/index.ts';
import { box } from '../primitives/index.ts';
import { parseArgs } from './args.ts';
import { buildOne } from './build-one.ts';
import { runSheets } from './run-sheets.ts';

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
  for (const asset of order) await buildOne(asset, args, sheets);
  await sheets.flush();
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
}, 60000);

it('--sheet external: the run shares one sheet while materials fit, and an asset that cannot share gets its own', async () => {
  const out = await build([rock, plank, snake]);
  expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('../trim_sheet_albedo.png');
  expect(await uriOf(join(out, 'sheets_plank', 'lod0.glb'))).toBe('../trim_sheet_albedo.png');
  // Row 4 of the shared sheet is the rock's granite: the snake's scales cannot be on it too.
  expect(await uriOf(join(out, 'sheets_snake', 'lod0.glb'))).toBe('trim_sheet_albedo.png');
  const shared = await bytes(join(out, 'trim_sheet_orm.png'));
  const own = await bytes(join(out, 'sheets_snake', 'trim_sheet_orm.png'));
  expect(Bun.hash(shared)).not.toBe(Bun.hash(own));
  // Alone, each writes the shared name it always wrote, with its own material on the row.
  const alone = await build([snake]);
  expect(await uriOf(join(alone, 'sheets_snake', 'lod0.glb'))).toBe('../trim_sheet_albedo.png');
  expect(Bun.hash(await bytes(join(alone, 'trim_sheet_orm.png')))).toBe(Bun.hash(own));
}, 60000);

it('fails before D340: a later run into the same --out keeps the shared sheet an earlier run wrote', async () => {
  const out = await build([rock]);
  const before = Bun.hash(await bytes(join(out, 'trim_sheet_orm.png')));
  // Another `t3d build` (a new process: a new runSheets) of an asset on rock's row 4.
  await build([snake], [], out);
  expect(Bun.hash(await bytes(join(out, 'trim_sheet_orm.png')))).toBe(before);
  expect(await uriOf(join(out, 'sheets_snake', 'lod0.glb'))).toBe('trim_sheet_albedo.png');
  // Rock again, or an asset on built-in strips only: the shared sheet, unchanged.
  await build([rock, plank], [], out);
  expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('../trim_sheet_albedo.png');
  expect(await uriOf(join(out, 'sheets_plank', 'lod0.glb'))).toBe('../trim_sheet_albedo.png');
  expect(Bun.hash(await bytes(join(out, 'trim_sheet_orm.png')))).toBe(before);
}, 60000);

it('does not repaint a shared sheet holding a material this run cannot paint, and refuses a bad owners file', async () => {
  const out = await build([plank]);
  const owners = join(out, 'trim_sheet_owners.json');
  await Bun.write(owners, JSON.stringify({ size: 512, rows: { '7': 'sheets_gone' } }));
  const before = Bun.hash(await bytes(join(out, 'trim_sheet_orm.png')));
  // Rock adds row 4 to the shared sheet, which would need 'sheets_gone' painted again.
  await build([rock], [], out);
  expect(await uriOf(join(out, 'sheets_rock', 'lod0.glb'))).toBe('trim_sheet_albedo.png');
  expect(Bun.hash(await bytes(join(out, 'trim_sheet_orm.png')))).toBe(before);
  await Bun.write(owners, '{"size": 512, "rows": {"x": 3}}');
  await expect(build([plank], [], out)).rejects.toThrow('trim_sheet_owners.json');
}, 60000);

it('repaints the shared sheet when a material on it was edited since, and only then', async () => {
  const put = materialSnapshot();
  const painted = (def: Partial<MaterialDef>): Asset =>
    crate('sheets_edit', defineMaterial({ id: 'sheets_edited', roughness: 0.9, row: 6, ...def }));
  const orm = (out: string) => bytes(join(out, 'trim_sheet_orm.png')).then(Bun.hash);
  const written = async (out: string): Promise<number> =>
    (await stat(join(out, 'trim_sheet_orm.png'))).mtimeMs;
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
    expect(await uriOf(join(out, 'sheets_edit', 'lod0.glb'))).toBe('../trim_sheet_albedo.png');
    expect(await orm(out)).not.toBe(first);
    expect(await orm(out)).toBe(await orm(await build([after])));
  } finally {
    put();
  }
}, 60000);

it('a run of many assets paints the shared sheet twice, not once per new material', async () => {
  const more = [7, 8, 9].map((row) =>
    crate(`sheets_m${row}`, defineMaterial({ id: `sheets_m${row}`, roughness: row / 10, row })),
  );
  const out = await fresh();
  const args = parseArgs(['build', 'x.ts', '--no-shot', '--sheet-size', '512', '--out', out]);
  const sheets = runSheets(args);
  const stamps = new Set<number>();
  for (const a of more) {
    await buildOne(a, args, sheets);
    stamps.add((await stat(join(out, 'trim_sheet_orm.png'))).ino);
  }
  expect(stamps.size).toBe(1); // painted for the first, claimed for the others
  await sheets.flush();
  const serial = await build([...more].reverse());
  for (const map of ['albedo', 'normal', 'orm'])
    expect(await bytes(join(out, `trim_sheet_${map}.png`))).toEqual(
      await bytes(join(serial, `trim_sheet_${map}.png`)),
    );
}, 60000);
