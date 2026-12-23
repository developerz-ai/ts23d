// The packaging contract the smoke test enforces: explicit exports and a clean tarball listing.

import { expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { tarFiles } from './lib/tar.ts';
import {
  expectedExports,
  exportTargets,
  packageProblems,
  RUNTIME_FILES,
  tarballProblems,
} from './pack-smoke.ts';

const CLEAN = [
  'package.json',
  'CLAUDE.md',
  'NOTICE',
  'dist/index.js',
  'dist/index.d.ts',
  'src/index.ts',
  ...RUNTIME_FILES,
];
const TARGETS = ['dist/index.js', 'dist/index.d.ts', 'src/index.ts', 'package.json'];

it('rejects a listing that ships a test file, a demo PNG or a source map', () => {
  expect(tarballProblems([...CLEAN, 'recipes/t34/t34.test.ts'], TARGETS)).toEqual([
    'ships a test file: recipes/t34/t34.test.ts',
  ]);
  expect(tarballProblems([...CLEAN, 'recipes/tune_demo/tune-strip.png'], TARGETS)).toEqual([
    'ships a demo PNG: recipes/tune_demo/tune-strip.png',
  ]);
  expect(tarballProblems([...CLEAN, 'dist/chunk-a.js.map'], TARGETS)).toEqual([
    'ships a source map: dist/chunk-a.js.map',
  ]);
});

it('rejects a listing without the CLI bin or the path-tracer worker (loaded by path, not exports)', () => {
  expect(
    tarballProblems(
      CLEAN.filter((f) => f !== 'dist/render/path/worker.js'),
      TARGETS,
    ),
  ).toEqual(['runtime file missing: dist/render/path/worker.js']);
});

it('rejects a listing missing CLAUDE.md or an exports target', () => {
  const problems = tarballProblems(
    CLEAN.filter((f) => f !== 'CLAUDE.md'),
    [...TARGETS, 'dist/cli/index.js'],
  );
  expect(problems).toContain('CLAUDE.md (the agent brain AGENTS.md links to) is missing');
  expect(problems).toContain('exports target missing: dist/cli/index.js');
});

it('fails on a package with one dead relative link, naming the page and the line', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ts23d-pack-smoke-'));
  try {
    const packed = async (page: string): Promise<string[]> => {
      for (const f of CLEAN)
        await Bun.write(join(dir, 'package', f), f === 'CLAUDE.md' ? page : '');
      const p = Bun.spawnSync(['tar', '-cf', '-', 'package'], { cwd: dir });
      const tgz = gzipSync(p.stdout);
      return packageProblems(tarFiles(tgz), tgz.length, TARGETS);
    };
    expect(await packed('[src](src/index.ts)\n[plan](docs/plans/one.md)\n')).toEqual([
      'dead link: CLAUDE.md:2 docs/plans/one.md (the package has no docs/plans/one.md)',
    ]);
    expect(await packed('[src](src/index.ts) [web](https://example.com/one.md)\n')).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('--keep takes a file that is not there: another is left alone, before anything runs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ts23d-pack-smoke-'));
  try {
    const mine = join(dir, 'README.md');
    await Bun.write(mine, 'my own notes');
    const free = join(dir, 'a.tgz');
    for (const [words, says] of [
      [['--keep', mine], 'README.md is there already'],
      [['--keep', free, '--keep', mine], '--keep needs one file'],
      [['--keep', '--keep'], '--keep needs one file'],
      [['--keep'], '--keep needs one file'],
    ] as const) {
      const smoke = [process.execPath, join(import.meta.dir, 'pack-smoke.ts'), ...words];
      const p = Bun.spawnSync(smoke, { timeout: 5000 }); // the smoke itself takes longer
      expect([p.exitCode, p.stderr.toString()]).toEqual([1, expect.stringContaining(says)]);
    }
    expect(await Bun.file(mine).text()).toBe('my own notes');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it('accepts a clean listing', () => {
  expect(tarballProblems(CLEAN, TARGETS)).toEqual([]);
});

it('package.json exports are exactly the root, TIERS minus cli, and ./package.json', async () => {
  const pkg = (await Bun.file('package.json').json()) as { exports: Record<string, unknown> };
  expect(Object.keys(pkg.exports)).toEqual(expectedExports());
  expect(expectedExports()).not.toContain('./cli');
  expect(expectedExports()).toHaveLength(18);
});

it('every module export points at its dist types and dist JS, the same copy for every runtime (D633)', async () => {
  const pkg = (await Bun.file('package.json').json()) as { exports: Record<string, unknown> };
  expect(pkg.exports['./qa']).toEqual({
    types: './dist/qa/index.d.ts',
    default: './dist/qa/index.js',
  });
  expect(exportTargets({ '.': { a: './x.js', b: './x.js' }, './p': './p.json' })).toEqual([
    'p.json',
    'x.js',
  ]);
});

it('rejects a listing missing NOTICE', () => {
  const problems = tarballProblems(
    CLEAN.filter((f) => f !== 'NOTICE'),
    TARGETS,
  );
  expect(problems).toContain('NOTICE (third-party acknowledgements) is missing');
});
