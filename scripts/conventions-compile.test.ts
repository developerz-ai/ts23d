import { expect, it } from 'bun:test';
import { compilesAgain } from './conventions-compile.ts';

const lines = (text: string) =>
  compilesAgain({ file: 'recipes/rock/rock.test.ts', text }).map((v) => v.line);

it('finds a test that compiles an asset for itself, with its line', () => {
  expect(lines('const a = 1;\nconst c = compile(rock, { lod: 0 });')).toEqual([2]);
  for (const call of [
    'compile(a, { lod })',
    'compile(plants.oak, { lod: 2 })',
    'compile(a, { lod, seed: 7 })',
    'compile(\n  rock,\n  { lod: 1 },\n)',
    'runQa(compile(rock, { lod: 0 }))',
  ])
    expect(lines(call), call).toHaveLength(1);
});

it('leaves alone what is shared, built to be compared, or built another way', () => {
  for (const call of [
    'compiled(rock, 0)',
    'Bun.hash(toGlb(compile(rock, { lod: 1 })))',
    "compile(rock, { lod, variant: 'red' })",
    'compile({ ...rock, creases: [] }, { lod })',
    'compile(defineAsset({ name }), { lod: 0 })',
    'recompile(rock, { lod: 0 })',
  ])
    expect(lines(call), call).toEqual([]);
});
