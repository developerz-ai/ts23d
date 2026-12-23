// Helper processes change when a build ends, never what it writes: the same bytes with and without
// them, results in line order, a failing recipe reported once; and a helper that cannot work, or
// that may have seen another revision of the recipe, costs time only.

import { afterAll, expect, it } from 'bun:test';
import { chmod, cp, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, defineAsset } from '../core/index.ts';
import { parseArgs } from './args.ts';
import { buildEach } from './build-run.ts';
import { type Helpers, helpersOn, withHelpers } from './helpers.ts';
import { runSheets } from './run-sheets.ts';
import { writeTogether } from './write-file.ts';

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
export const ${name} = defineAsset({ name: '${name}', kind: 'prop', budget: { triangles: [9000, 24, 24] }, // over the size a helper is started for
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

/** What helpers sent and the build used: `<asset> looks`, `<asset> qa`. */
function noting(h: Helpers, used: string[]): Helpers {
  return {
    ...h,
    ahead(file, asset) {
      const a = h.ahead(file, asset);
      const note = <T>(part: string, sent?: Promise<T | undefined>) =>
        sent?.then((r) => {
          if (r) used.push(`${asset.name} ${part}`);
          return r;
        });
      const [looks, findings] = [note('looks', a.looks), note('qa', a.findings)];
      return { ...a, ...(looks ? { looks } : {}), ...(findings ? { findings } : {}) };
    },
  };
}

async function build(out: string, helpers?: (argv: string[]) => Helpers) {
  const argv = ['build', ...files, '--out', out, '--sheet-size', '512', '--size', '96x54'];
  const args = parseArgs(argv);
  const sheets = runSheets(args);
  const with_ = helpers?.(argv);
  try {
    return await buildEach(args, sheets, with_);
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

const plain = join(dir, 'plain');
let reference: ReturnType<typeof build> | undefined;
/** The build without helpers, made once by whichever test asks first. */
const alone = (): ReturnType<typeof build> => {
  reference ??= build(plain);
  return reference;
};

it('the same bytes, order and findings with two helpers as with none', async () => {
  const helped = join(dir, 'helped');
  const a = await alone();
  const used: string[] = [];
  const b = await build(helped, (argv) => noting(helpersOn(2, parseArgs(argv), argv), used));
  // Else the build did everything itself, and the comparison says nothing.
  expect(used.toSorted()).toEqual(['loose looks', 'loose qa', 'sound looks', 'sound qa']);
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
  await alone();
  const used: string[] = [];
  const r = await build(out, (argv) =>
    noting(helpersOn(2, parseArgs(argv), ['build', '--nope']), used),
  );
  expect(used).toEqual([]);
  expect(r.built.map((x) => x.m.name)).toEqual(['loose', 'sound']);
  expect(r.built[0]?.m.qa.findings.length).toBeGreaterThan(0);
  expect(await tree(out)).toEqual(await tree(plain));
}, 120_000);

const big = (name: string): Asset =>
  defineAsset({ name, kind: 'prop', budget: { triangles: [9000, 24, 24] }, build: () => {} });
const oneHelper = (file: string, more: string[] = []) => {
  const argv = ['build', file, '--out', join(dir, 'one'), '--no-shot', ...more];
  return helpersOn(1, parseArgs(argv), argv);
};

it('a result about a recipe saved since the run began is dropped', async () => {
  const file = await recipe('saved', 7, '');
  await Bun.sleep(80); // file times are not finer than this run's own start
  const before = oneHelper(file);
  expect(await before.ahead(file, big('saved')).findings).toBeDefined();
  const h = oneHelper(file);
  await Bun.write(file, `${await Bun.file(file).text()}\n// saved again`);
  expect(await h.ahead(file, big('saved')).findings).toBeUndefined();
}, 300_000);

it('with --out in the recipe folder: an input removed since the run began is seen, its own files are not', async () => {
  await mkdir(join(dir, 'beside'));
  const file = join(dir, 'beside/beside.ts');
  await cp(await recipe('beside', 8, ''), file);
  const tune = join(dir, 'beside/tune.json');
  await Bun.write(tune, '{}');
  const argv = ['build', file, '--out', join(dir, 'beside'), '--no-shot'];
  const start = () => helpersOn(1, parseArgs(argv), argv);
  const sent = (h: Helpers) => h.ahead(file, big('beside')).findings;
  const first = start();
  await writeTogether([[join(dir, 'beside/trim_sheet_orm.png'), 'a sheet']]);
  expect(await sent(first)).toBeDefined();
  const second = start();
  await rm(tune);
  expect(await sent(second)).toBeUndefined();
}, 300_000);

it('inputs that cannot be read: the build goes on alone, and the cores are given back', async () => {
  if (process.getuid?.() === 0) return; // root reads anything
  const file = join(dir, 'shut/shut.ts');
  await mkdir(join(dir, 'shut/neural/sub'), { recursive: true });
  await cp(await recipe('shut', 9, ''), file);
  const argv = ['build', file, '--out', join(dir, 'shut-out')];
  let given = 0;
  const free = async () => ({ weight: 2, release: async () => void given++ });
  const got = (task: (h: Helpers | undefined) => Promise<unknown>) =>
    withHelpers(parseArgs(argv), argv, { files: 1 }, task, free);
  await chmod(join(dir, 'shut/neural'), 0o000);
  try {
    expect(await got(async (h) => h)).toBeUndefined();
  } finally {
    await chmod(join(dir, 'shut/neural'), 0o700);
  }
  expect(given).toBe(1);
  expect(await got(async (h) => h !== undefined)).toBe(true);
  await expect(got(() => Promise.reject(new Error('no build')))).rejects.toThrow('no build');
  expect(given).toBe(3);
});

it('a small asset gets no helper, on its first build either', () => {
  const small = defineAsset({ ...big('small'), budget: { triangles: [600, 24, 24] } });
  const { findings, looks } = oneHelper(files[0] ?? '').ahead(files[0] ?? '', small);
  expect([findings, looks]).toEqual([undefined, undefined]);
});

it('unless its sheet is still to be painted: a helper draws while the build paints, once', async () => {
  const file = await recipe('tiny', 10, '');
  const tiny = defineAsset({ ...big('tiny'), budget: { triangles: [600, 24, 24] } });
  const argv = ['build', file, '--out', join(dir, 'tiny-out'), '--size', '96x54'];
  const h = helpersOn(2, parseArgs(argv), argv, { paints: true });
  const { findings, looks } = h.ahead(file, tiny);
  expect(findings).toBeUndefined(); // quick work: the build does it itself
  expect((await looks)?.map((l) => l.key)).toEqual(['hero', 'sheet', 'thumb']);
  expect(h.ahead(file, tiny).looks).toBeUndefined(); // the sheet is kept by now
  h.close();
}, 120_000);

it('a helper that cannot be started costs time only', async () => {
  // One argument over what any system takes.
  const h = oneHelper(files[2] ?? '', ['--prompt', 'x'.repeat(4_000_000)]);
  expect(await h.ahead(files[2] ?? '', big('sound')).findings).toBeUndefined();
});

it('closing ends the queue too: nothing starts afterwards', async () => {
  const file = join(dir, 'late.ts');
  const log = join(dir, 'late.log');
  await Bun.write(
    file,
    `import { appendFileSync } from 'node:fs';\nappendFileSync('${log}', 'started\\n');\nawait Bun.sleep(60_000);`,
  );
  const h = oneHelper(file);
  const sent = [h.ahead(file, big('a')).findings, h.ahead(file, big('b')).findings];
  try {
    for (let i = 0; i < 500 && !(await Bun.file(log).exists()); i++) await Bun.sleep(20);
    expect(await Bun.file(log).exists()).toBe(true);
  } finally {
    h.close();
  }
  expect(await Promise.all(sent)).toEqual([undefined, undefined]);
  expect(await Bun.file(log).text()).toBe('started\n');
}, 300_000);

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
const asset = { name: 'stuck', budget: { triangles: [9000, 24, 24] } };
await helpersOn(1, parseArgs(argv), argv).ahead('${stuck}', asset).looks;`,
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
  const alive = (pid: number): boolean => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  let helper = 0;
  try {
    for (let i = 0; i < 2500 && helper === 0; i++) {
      await Bun.sleep(20);
      if (await Bun.file(pidFile).exists()) helper = Number(await Bun.file(pidFile).text());
    }
    expect(helper).toBeGreaterThan(0);
    expect(alive(helper)).toBe(true);
    parent.kill('SIGTERM');
    expect(await parent.exited).toBe(143);
    for (let i = 0; i < 2500 && alive(helper); i++) await Bun.sleep(20);
    expect(alive(helper)).toBe(false);
  } finally {
    parent.kill('SIGKILL');
    if (helper > 0 && alive(helper)) process.kill(helper, 'SIGKILL');
  }
}, 120_000);
