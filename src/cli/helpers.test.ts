// Helper processes change when a build ends, never what it writes: the same bytes with and without
// them, results in line order, a failing recipe reported once; and a helper that cannot work costs
// time only.

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from './args.ts';
import { buildEach } from './build-run.ts';
import { type Helpers, helpersOn } from './helpers.ts';
import { runSheets } from './run-sheets.ts';

const dir = await mkdtemp(join(tmpdir(), 't3d-helpers-'));
afterAll(() => rm(dir, { recursive: true, force: true }));
const lib = join(import.meta.dir, '../index.ts');

/** Two materials of their own, a lid that floats (QA fails) on `loose`, a throw in `broken`. */
const recipe = async (name: string, row: number, lid: string): Promise<string> => {
  const file = join(dir, `${name}.ts`);
  await Bun.write(
    file,
    `import { box, defineAsset, defineMaterial } from '${lib}';
const m = defineMaterial({ id: 'helpers_${name}', roughness: 0.${row}, row: ${row} });
export const ${name} = defineAsset({ name: '${name}', kind: 'prop', budget: { triangles: [24, 24, 24] },
  build(ctx) {
    ctx.part('body', box({ size: [1, 1, 1], color: [0.6, 0.3, 0.2], strip: m }));
    ${lid}
  } });`,
  );
  return file;
};
const files = [
  await recipe(
    'loose',
    4,
    "ctx.part('lid', box({ size: [1, 1, 0.1], at: [0, 0, 3], color: [1, 0, 0] }));",
  ),
  await recipe('broken', 5, "throw new Error('no lid');"),
  await recipe('sound', 6, ''),
];

async function build(out: string, helpers?: (argv: string[]) => Helpers) {
  const argv = ['build', ...files, '--out', out, '--sheet-size', '512', '--size', '96x54'];
  const args = parseArgs(argv);
  const sheets = runSheets(args);
  const with_ = helpers?.(argv);
  try {
    const r = await buildEach(args, sheets, with_);
    await sheets.flush();
    return r;
  } finally {
    with_?.close();
  }
}

async function tree(root: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of (await readdir(root, { recursive: true })).sort()) {
    const file = Bun.file(join(root, f));
    if (await file.exists()) out[f] = Bun.hash(await file.arrayBuffer()).toString(16);
  }
  return out;
}

it('the same bytes, order and findings with two helpers as with none', async () => {
  const [plain, helped] = [join(dir, 'plain'), join(dir, 'helped')];
  const a = await build(plain);
  const b = await build(helped, (argv) => helpersOn(2, parseArgs(argv), argv));
  expect(b.built.map((x) => [x.m.name, x.m.qa.pass])).toEqual([
    ['loose', false],
    ['sound', true],
  ]);
  expect(b.built.map((x) => x.m)).toEqual(a.built.map((x) => x.m));
  expect(b.failed).toEqual(a.failed);
  expect(b.failed.map((f) => [f.asset, f.error.code])).toEqual([['broken', 'T3D_RECIPE_THREW']]);
  const [was, is] = [await tree(plain), await tree(helped)];
  expect(Object.keys(was)).toContain('loose/hero.png');
  expect(is).toEqual(was);
}, 120_000);

it('a helper that ends without a result costs time only: the build does the part itself', async () => {
  const out = join(dir, 'fallback');
  // The parts get a line the parser refuses, so every helper exits without an envelope.
  const r = await build(out, (argv) => helpersOn(2, parseArgs(argv), ['build', '--nope']));
  expect(r.built.map((x) => x.m.name)).toEqual(['loose', 'sound']);
  expect(r.built[0]?.m.qa.findings.length).toBeGreaterThan(0);
  expect(await tree(out)).toEqual(await tree(join(dir, 'plain')));
}, 120_000);

it('a build stopped from outside (`--watch` on a save) takes its helpers with it', async () => {
  const pidFile = join(dir, 'pid');
  const stuck = join(dir, 'stuck.ts');
  await Bun.write(
    stuck,
    `await Bun.write('${pidFile}', String(process.pid));\nawait Bun.sleep(60_000);`,
  );
  const parent = Bun.spawn(
    [
      'bun',
      '-e',
      `import { parseArgs } from '${join(import.meta.dir, 'args.ts')}';
import { helpersOn } from '${join(import.meta.dir, 'helpers.ts')}';
const argv = ['build', '${stuck}', '--out', '${dir}'];
await helpersOn(1, parseArgs(argv), argv).ahead('${stuck}', 'stuck').looks;`,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const text = async (): Promise<string> =>
    (await Bun.file(pidFile).exists()) ? Bun.file(pidFile).text() : '';
  while ((await text()) === '') await Bun.sleep(20);
  const alive = (pid: number): boolean => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  const helper = Number(await text());
  expect(alive(helper)).toBe(true);
  parent.kill('SIGTERM');
  expect(await parent.exited).toBe(143);
  while (alive(helper)) await Bun.sleep(20); // the test's own timeout fails it
}, 30_000);
