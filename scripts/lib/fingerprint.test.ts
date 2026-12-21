// The fingerprint comparison: a moved byte or verdict is named, a new asset is not a failure.

import { expect, it } from 'bun:test';
import { comparePrints, type Print, printLines } from './fingerprint.ts';

const print = (glb: string, qa = 'q', compile = 1000): Print => ({
  glb,
  qa,
  ms: { compile, glb: 10, qa: 10 },
});

it('names each asset whose GLB or QA verdict moved', () => {
  const d = comparePrints(
    { 'a/lod0': print('1'), 'b/lod0': print('2'), 'c/lod0': print('3') },
    { 'a/lod0': print('1'), 'b/lod0': print('X'), 'c/lod0': print('3', 'other') },
  );
  expect(d.moved).toEqual([
    { key: 'b/lod0', what: ['glb'] },
    { key: 'c/lod0', what: ['qa'] },
  ]);
  expect(d.same).toBe(1);
  expect(printLines(d).join('\n')).toContain('✗ b/lod0: glb changed');
});

it('a new asset is reported, not failed, and a folder not run now is ignored', () => {
  const d = comparePrints({ 'old/lod0': print('1') }, { 'new/lod0': print('2') });
  expect(d).toMatchObject({ moved: [], added: ['new/lod0'], same: 0 });
});

it('reports the speed-up over the assets both trees have', () => {
  const d = comparePrints(
    { 'a/lod0': print('1', 'q', 4000) },
    { 'a/lod0': print('1', 'q', 2000), 'b/lod0': print('9', 'q', 60000) },
  );
  expect(d.seconds.compile).toEqual({ before: 4, now: 2 });
  expect(printLines(d).at(-1)).toContain('(2.00×)');
});
