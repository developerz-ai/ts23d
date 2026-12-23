// What a `t3d` line gives back: exit codes, which stream carries what, and the --json envelope. The
// real binary is spawned for what is about the process (help, refused lines, a failing recipe, a
// noisy one); lines that differ only in what the library does run in this process, which loads it
// once instead of once per line.
import { afterAll, beforeAll, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { ownHome, type Ran, t3d } from './fixture-run.ts';

const dir = join(import.meta.dir, '../../tmp/cli-bin-test');
const bin = join(import.meta.dir, 'bin.ts');
const lib = join(import.meta.dir, '../index.ts');
const fx = (name: string): string => join(dir, `${name}.ts`);
const asset = (name: string, body: string): string =>
  `import { box, cylinder, defineAsset } from '${lib}';\nexport const ${name} = defineAsset(${body});\n`;
const crate = (name: string): string =>
  asset(
    name,
    `{ name: '${name}', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })) }`,
  );

beforeAll(async () => {
  await Bun.write(fx('crate'), crate('crate'));
  await Bun.write(fx('barrel'), crate('barrel'));
  await Bun.write(fx('crate_again'), crate('crate'));
  await Bun.write(
    fx('throws'),
    asset(
      'boom',
      `{ name: 'boom', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: () => { throw new Error('kaboom'); } }`,
    ),
  );
  // Every way to print that does not go through console.log, on load and again while building.
  const noise = `console.table([{ a: 1 }]); console.dir({ b: 2 }); console.group('g');
console.count('c'); console.groupEnd(); console.info('i'); process.stdout.write('w\\n');`;
  await Bun.write(
    fx('noisy'),
    `${noise}\n${asset(
      'noisy',
      `{ name: 'noisy', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => { ${noise} ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })); } }`,
    )}`,
  );
  await Bun.write(
    fx('nobudget'),
    `// @ts-nocheck\n${asset('nb', `{ name: 'nb', kind: 'prop', build: (ctx) => ctx.part('b', box({ size: [1, 1, 1], color: [1, 1, 1] })) }`)}`,
  );
  await Bun.write(
    fx('inverted'),
    asset(
      'inverted',
      `{ name: 'inverted', kind: 'prop', budget: { triangles: [2000, 2000, 2000] },
  build: (ctx) => ctx.part('drum', cylinder({ radius: 0.3, length: 1, segments: ctx.pick([8, 32, 128]), color: [1, 1, 1] })) }`,
    ),
  );
});
afterAll(() => rm(dir, { recursive: true, force: true }));
afterAll(ownHome());

async function spawned(...argv: string[]): Promise<Ran> {
  const p = Bun.spawn(['bun', bin, ...argv], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: process.env, // with the home of these tests
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  return { code, stdout, stderr };
}

const fast = ['--sheet', 'none', '--no-shot'];
/** What, the line, its code, its exit; `true`: through the real binary. */
const BAD: readonly [string, () => string[], string, number, boolean][] = [
  [
    'missing file',
    () => ['build', fx('missing'), '--out', join(dir, 'o'), ...fast],
    'T3D_RECIPE_NOT_FOUND',
    1,
    false,
  ],
  [
    'recipe that throws',
    () => ['build', fx('throws'), '--out', join(dir, 'o'), ...fast],
    'T3D_RECIPE_THREW',
    1,
    true,
  ],
  [
    'recipe without budget',
    () => ['build', fx('nobudget'), '--out', join(dir, 'o'), ...fast],
    'T3D_RECIPE_INVALID',
    1,
    false,
  ],
  ['--nope', () => ['build', fx('crate'), '--nope'], 'T3D_CLI_USAGE', 2, true],
  ['--lods 7', () => ['build', fx('crate'), '--lods', '7'], 'T3D_CLI_USAGE', 2, true],
  ['trailing --out', () => ['build', fx('crate'), '--out'], 'T3D_CLI_USAGE', 2, true],
  ['biuld', () => ['biuld', fx('crate')], 'T3D_CLI_USAGE', 2, true],
];

const codes = (text: string): string[] => [...new Set(text.match(/T3D_[A-Z_]+/g) ?? [])];
const stackLines = (text: string): string[] => text.split('\n').filter((l) => /^\s+at /.test(l));

for (const [what, argv, want, exit, real] of BAD) {
  const run = real ? spawned : t3d;
  it(`${what}: one coded error with a fix, no stack`, async () => {
    const r = await run(...argv());
    expect(r.code).toBe(exit);
    expect(codes(r.stderr)).toEqual([want]);
    expect(r.stderr).toMatch(/fix: \S/);
    expect(stackLines(r.stderr + r.stdout)).toEqual([]);
  });
  it(`${what} --json: one JSON object on stdout with ok: false, no JSON on stderr`, async () => {
    const r = await run(...argv(), '--json');
    expect(r.code).toBe(exit);
    const env = JSON.parse(r.stdout);
    expect(r.stdout.trim().split('\n')).toHaveLength(1);
    expect(env.ok).toBe(false);
    expect(env.error.code).toBe(want);
    expect(env.error.fix.length).toBeGreaterThan(0);
    expect(r.stderr).not.toMatch(/^\s*[{[]/m);
  });
}

it('--help, build --help and --version exit 0', async () => {
  const [all, one, version] = await Promise.all([
    spawned('--help'),
    spawned('build', '--help'),
    spawned('--version'),
  ]);
  expect([all.code, one.code, version.code]).toEqual([0, 0, 0]);
  expect(all.stdout).toContain('requires Bun');
  expect(all.stdout).toContain('blueprint  measured');
  expect(one.stdout).toContain('t3d build');
  expect(one.stdout).toContain('--animations');
  expect(one.stdout).not.toContain('blueprint  measured');
  const pkg = await Bun.file(join(import.meta.dir, '../../package.json')).json();
  expect(version.stdout.trim()).toBe(pkg.version);
});

it('help, version and a refused line never load the library: they must answer at once', async () => {
  const script = `import { run } from ${JSON.stringify(join(import.meta.dir, 'run.ts'))};
for (const argv of [['--help'], ['tune', '--help'], ['--version'], ['biuld'], ['build', 'a.ts', '--nope']])
  await run(argv);
console.log('LOADED', JSON.stringify(Object.keys(require.cache)));`;
  const p = Bun.spawnSync(['bun', '-e', script], { stdout: 'pipe', stderr: 'ignore' });
  const line = p.stdout
    .toString()
    .split('\n')
    .find((l) => l.startsWith('LOADED '));
  const loaded = (JSON.parse(line?.slice(7) ?? '[]') as string[]).filter((f) =>
    f.includes('/src/'),
  );
  expect(loaded.some((f) => f.endsWith('src/cli/help.ts'))).toBe(true);
  expect(loaded.filter((f) => !/\/src\/(cli|core)\//.test(f))).toEqual([]);
});

it('a recipe that prints by every route leaves one envelope on stdout', async () => {
  const r = await spawned('build', fx('noisy'), '--out', join(dir, 'noisy'), ...fast, '--json');
  expect([r.code, r.stdout.trim().split('\n').length]).toEqual([0, 1]);
  expect(JSON.parse(r.stdout).data[0].name).toBe('noisy');
  expect(r.stderr).toContain('b: 2');
});

it('`--out=dir` is `--out dir`; a flag the command never reads is named', async () => {
  const out = join(dir, 'equals');
  const r = await t3d('build', fx('crate'), `--out=${out}`, ...fast, '--spp', '4');
  expect(r.code).toBe(0);
  expect(await Bun.file(join(out, 'crate', 'lod0.glb')).exists()).toBe(true);
  expect(r.stderr).toContain('t3d build does not read --spp 4 (read by: hero)');
});

it('a failed run ends with the one command to run next', async () => {
  const last = (r: Ran): string => r.stderr.trim().split('\n').at(-1) ?? '';
  const flags = ['--out', join(dir, 'next'), ...fast];
  const threw = await t3d('build', fx('crate'), fx('throws'), ...flags);
  expect(last(threw)).toBe(
    `next: fix the recipe, then bun run t3d build ${fx('throws')} ${flags.join(' ')}`,
  );
  const typo = await t3d('list', join(dir, 'crat.ts'));
  expect(typo.stderr).toContain('did you mean');
  expect(last(typo)).toMatch(/^next: bun run t3d list \S+crate\S*\.ts$/);
  const fine = await t3d('build', fx('crate'), ...flags);
  expect(fine.stderr).toBe('');
});

it('a LOD chain whose triangles grow (8 / 32 / 128 segments) fails the build', async () => {
  const r = await t3d('build', fx('inverted'), '--out', join(dir, 'inv'), ...fast, '--json');
  expect(r.code).toBe(1);
  const gates = JSON.parse(r.stdout).data[0].qa.findings.map((f: { gate: string }) => f.gate);
  expect(gates).toContain('lod-triangles');
});

it('writes the same manifest.json into two absolute --out dirs', async () => {
  const [a, b] = [join(dir, 'abs_a'), join(dir, 'abs_b')];
  // One in a process of its own: nothing the other build left in memory can make them agree.
  for (const [run, o] of [
    [spawned, a],
    [t3d, b],
  ] as const)
    expect((await run('build', fx('crate'), '--out', o, ...fast)).code).toBe(0);
  const [ma, mb] = await Promise.all(
    [a, b].map((o) => Bun.file(join(o, 'crate', 'manifest.json')).text()),
  );
  expect(ma).toBe(mb ?? '');
  expect(ma).not.toContain(dir);
});

it('refuses two assets with one name; building A then B into one --out indexes both', async () => {
  const dup = await t3d(
    'build',
    fx('crate'),
    fx('crate_again'),
    '--out',
    join(dir, 'dup'),
    ...fast,
    '--json',
  );
  expect(dup.code).toBe(1);
  expect(JSON.parse(dup.stdout).error.code).toBe('T3D_ASSET_DUPLICATE');
  const out = join(dir, 'both');
  expect((await t3d('build', fx('crate'), '--out', out, ...fast)).code).toBe(0);
  expect((await t3d('build', fx('barrel'), '--out', out, ...fast)).code).toBe(0);
  const index = await Bun.file(join(out, 'index.json')).json();
  expect(index.assets.map((x: { name: string }) => x.name)).toEqual(['barrel', 'crate']);
});

it('a multi-recipe run builds what it can and reports the failure in data[]', async () => {
  const r = await t3d(
    'build',
    fx('missing'),
    fx('crate'),
    '--out',
    join(dir, 'multi'),
    ...fast,
    '--json',
  );
  expect(r.code).toBe(1);
  const env = JSON.parse(r.stdout);
  expect(env.error.code).toBe('T3D_RECIPE_NOT_FOUND');
  expect(env.data.map((d: { name?: string; error?: unknown }) => d.name ?? 'failed')).toEqual([
    'crate',
    'failed',
  ]);
});

it('list --json is one envelope, not NDJSON', async () => {
  const r = await t3d('list', fx('crate'), fx('barrel'), '--json');
  expect(r.code).toBe(0);
  expect(JSON.parse(r.stdout).data.map((d: { asset: string }) => d.asset)).toEqual([
    'crate',
    'barrel',
  ]);
});
