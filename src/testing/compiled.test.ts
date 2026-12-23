// An asset is compiled once for the tests that look at it, and again when what it is made of changed.
// Failure first: the 39 tests of one rock took 75 s, compiling again what takes 11 s to compile once.

import { afterEach, expect, it } from 'bun:test';
import {
  clearNeuralSources,
  compile,
  defineAsset,
  type NeuralSource,
  provideNeuralSource,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { assertBudget, assertParts, assertQaPass } from './assert.ts';
import { compiled, compileLods } from './compiled.ts';
import { assertClosed } from './mesh.ts';
import { assertDeterministic } from './snapshot.ts';

afterEach(clearNeuralSources);

/** A cube that counts how often it is built. */
function counted(name = 'cube') {
  const builds: number[] = [];
  const asset = defineAsset({
    name,
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build(ctx) {
      builds.push(ctx.lod);
      ctx.part('body', box({ size: [1, 1, 1], color: [1, 1, 1] }));
    },
  });
  return { asset, builds };
}

it('builds a LOD once for every assertion and test that asks for it', () => {
  const { asset, builds } = counted();
  assertQaPass(asset);
  assertBudget(asset);
  assertParts(asset, ['body']);
  assertClosed(asset);
  expect(compiled(asset, 2)).toBe(compileLods(asset)[2] ?? compiled(asset, 0));
  expect(builds).toEqual([0, 1, 2]);
  expect(JSON.stringify(compiled(asset))).toBe(JSON.stringify(compile(asset, { lod: 0 })));
});

it('builds again for another seed, another asset of the name, and to see whether two builds agree', () => {
  const [a, b] = [counted(), counted()];
  compiled(a.asset, 0);
  compiled(a.asset, 0, 7);
  compiled(b.asset, 0);
  expect([a.builds, b.builds]).toEqual([[0, 0], [0]]);
  assertDeterministic(a.asset, { lods: [0] });
  expect(a.builds.length).toBeGreaterThanOrEqual(4);
});

it('builds again when model outputs changed, its own or those of an asset it uses', () => {
  const { asset, builds } = counted('hybrid');
  const yard = defineAsset({
    name: 'yard',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.use(asset, { prefix: 'one' }),
  });
  const source = (): NeuralSource => ({ get: () => null });
  const seen = [undefined, source(), source()].map((s) => {
    if (s) provideNeuralSource(['hybrid'], s);
    return [compiled(yard), compiled(yard)] as const;
  });
  expect(new Set(seen.flat()).size).toBe(3);
  expect(builds.length).toBe(3);
});

it('keeps a handful: a process that tests a whole library does not hold all of it', () => {
  const first = counted();
  compiled(first.asset);
  for (let i = 0; i < 12; i++) compiled(counted().asset);
  compiled(first.asset);
  expect(first.builds.length).toBe(2);
});
