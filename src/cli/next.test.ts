import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Asset, compile, defineAsset } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { runQa } from '../qa/index.ts';
import { gateShown, nextLine } from './next.ts';

const dir = await mkdtemp(join(tmpdir(), 't3d-next-'));
afterAll(() => rm(dir, { recursive: true, force: true }));
await Bun.write(join(dir, 'wolf/wolf.ts'), 'export {};\n');

const args = { cmd: 'build', out: 'out' } as const;
const error = (code: 'T3D_RECIPE_NOT_FOUND' | 'T3D_RECIPE_THREW') => ({
  code,
  message: 'm',
  cause: 'c',
  fix: 'f',
});

it('is silent when nothing failed, and when no recipe is near a wrong path', () => {
  expect(nextLine(args, ['build', 'a.ts'], [], [])).toBeUndefined();
  const lost = {
    file: join(dir, 'qqqqqqqqqq/zzzzzzzzzz.ts'),
    error: error('T3D_RECIPE_NOT_FOUND'),
  };
  expect(nextLine(args, ['build', lost.file], [lost], [])).toBeUndefined();
});

it('a wrong path: the same command, flags kept, on the recipe it means', () => {
  const lost = { file: join(dir, 'wofl/wofl.ts'), error: error('T3D_RECIPE_NOT_FOUND') };
  expect(nextLine(args, ['build', lost.file, '--lods', '0'], [lost], [])).toBe(
    `next: bun run t3d build ${join(dir, 'wolf/wolf.ts')} --lods 0`,
  );
});

it('a failed gate: the picture of what it means, else the build again', () => {
  const argv = ['build', 'a.ts', 'b.ts', '--out', 'out'];
  expect(nextLine(args, argv, [], [{ file: 'a.ts', asset: 'a', gate: 'gaps' }])).toBe(
    'next: bun run t3d gaps a.ts --out out   (READ out/a/gaps/overlay.png, fix the recipe, build again)',
  );
  expect(nextLine(args, argv, [], [{ file: 'a.ts', asset: 'a', gate: 'backs' }])).toBe(
    'next: bun run t3d review a.ts --out out   (READ out/a/review/backs.png, fix the recipe, build again)',
  );
  expect(nextLine(args, argv, [], [{ file: 'b.ts', asset: 'b', gate: 'measures' }])).toStartWith(
    'next: bun run t3d blueprint b.ts --out out ',
  );
  // From a caller that does not name the asset: the picture is still the thing to look at.
  expect(nextLine(args, argv, [], [{ file: 'a.ts', gate: 'gaps' }])).toBe(
    'next: bun run t3d gaps a.ts --out out   (READ out/<asset>/gaps/overlay.png, fix the recipe, build again)',
  );
  expect(nextLine(args, argv, [], [{ file: 'a.ts', gate: 'clashes' }])).toBe(
    'next: fix the recipe, then bun run t3d build a.ts --out out',
  );
});

it('a part name misspelt in a measure sends nobody to a drawing that cannot show it', () => {
  const asset = (part: string, value: number) =>
    defineAsset({
      name: 'tin',
      kind: 'prop',
      budget: { triangles: [12, 12, 12] },
      real: {
        length: 1,
        width: 1,
        height: 1,
        measures: [{ label: 'body', axis: 'x', value, parts: [part], source: 'README.md' }],
      },
      build: (ctx) => ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] })),
    });
  const first = (a: Asset) => runQa(compile(a))[0];
  expect(first(asset('bdoy', 1))?.gate).toBe('measures');
  expect(gateShown(first(asset('bdoy', 1)))).toBeUndefined();
  expect(gateShown(first(asset('body', 2)))).toBe('measures');
});

it('a mistyped path beside a red asset: the retry names both', () => {
  const missing = { file: join(dir, 'wofl/wofl.ts'), error: error('T3D_RECIPE_NOT_FOUND') };
  const red = [{ file: 'b.ts', gate: 'gaps' }];
  expect(nextLine(args, ['build', missing.file, 'b.ts'], [missing], red)).toBe(
    `next: fix the recipe, then bun run t3d build ${join(dir, 'wolf/wolf.ts')} b.ts`,
  );
  const lost = { ...missing, file: join(dir, 'qqqqqqqqqq/zzzzzzzzzz.ts') };
  expect(nextLine(args, ['build', lost.file, 'b.ts'], [lost], red)).toBe(
    'next: fix the recipe, then bun run t3d build b.ts',
  );
});

it('a throw beside a red asset: both files, each once', () => {
  const threw = { file: 'a.ts', asset: 'a', error: error('T3D_RECIPE_THREW') };
  expect(
    nextLine(args, ['build', 'a.ts', 'b.ts'], [threw, threw], [{ file: 'b.ts', gate: 'gaps' }]),
  ).toBe('next: fix the recipe, then bun run t3d build a.ts b.ts');
});
