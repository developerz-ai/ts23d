// The fingerprint comparison: a moved byte or verdict is named, a new asset is not a failure.

import { expect, it } from 'bun:test';
import { comparePrints, exitCode, type Print, printLines } from './fingerprint.ts';

const print = (glb: string, qa = 'q', compile = 1000): Print => ({
  glb,
  qa,
  ms: { compile, glb: 10, qa: 10 },
});

it('names each asset whose GLB or QA verdict moved', () => {
  const d = comparePrints(
    { 't34/a/lod0': print('1'), 't34/b/lod0': print('2'), 't34/c/lod0': print('3') },
    { 't34/a/lod0': print('1'), 't34/b/lod0': print('X'), 't34/c/lod0': print('3', 'other') },
  );
  expect(d.moved).toEqual([
    { key: 't34/b/lod0', what: ['glb'] },
    { key: 't34/c/lod0', what: ['qa'] },
  ]);
  expect(d.same).toBe(1);
  expect(printLines(d).join('\n')).toContain('✗ t34/b/lod0: glb changed');
});

it('an asset with nothing saved is not a pass', () => {
  const d = comparePrints({ 't34/a/lod0': print('1') }, { 'wolf/w/lod0': print('2') });
  expect(d).toMatchObject({ moved: [], added: ['wolf/w/lod0'], same: 0 });
  expect(exitCode(d)).toBe(2);
  expect(printLines(d).join('\n')).toContain('not compared');
});

it('an asset gone from a compared folder is a difference; folders not run now are ignored', () => {
  const saved = { 't34/a/lod0': print('1'), 't34/b/lod0': print('1'), 'wolf/w/lod0': print('1') };
  const d = comparePrints(saved, { 't34/a/lod0': print('1') });
  expect(d.moved).toEqual([{ key: 't34/b/lod0', what: ['asset'] }]);
  expect(exitCode(d)).toBe(1);
  // A full run printed every folder, so a deleted recipe shows.
  expect(comparePrints(saved, { 't34/a/lod0': print('1') }, true).moved).toHaveLength(2);
});

it('reports the speed-up over the assets both trees have', () => {
  const d = comparePrints(
    { 't34/a/lod0': print('1', 'q', 4000) },
    { 't34/a/lod0': print('1', 'q', 2000), 't34/b/lod0': print('9', 'q', 60000) },
  );
  expect(d.seconds.compile).toEqual({ before: 4, now: 2 });
  expect(printLines(d).at(-1)).toContain('(2.00×)');
});
