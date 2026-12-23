// The tarball's weight limits: every over-budget case named.

import { expect, it } from 'bun:test';
import { budgetProblems, PACK_BUDGET } from './pack-budget.ts';

const MB = 1_000_000;
it('rejects a tarball over the packed or unpacked budget and names the largest files', () => {
  const entries = [
    { path: 'dist/index.js', size: 0.5 * MB },
    { path: 'dist/index.d.ts', size: 0.2 * MB },
  ];
  const budget = { packedBytes: 1 * MB, unpackedBytes: 0.6 * MB, fileBytes: 1 * MB };
  const problems = budgetProblems(entries, 2 * MB, budget);
  expect(problems).toHaveLength(2);
  expect(problems[0]).toStartWith('tarball is 2.00 MB packed, budget 1.00 MB');
  expect(problems[1]).toStartWith('tarball is 0.70 MB unpacked, budget 0.60 MB');
  expect(problems[1]).toContain('dist/index.js (0.50 MB), dist/index.d.ts (0.20 MB)');
  expect(problems[1]).toContain('package.json "files"');
});

it('rejects a single file over the per-file limit', () => {
  const problems = budgetProblems([{ path: 'docs/media/demo.mp4', size: 3 * MB }], 1, {
    ...PACK_BUDGET,
    unpackedBytes: 10 * MB,
  });
  expect(problems).toEqual([
    'ships a 3.00 MB file (limit 1.00 MB): docs/media/demo.mp4; exclude it in package.json "files"',
  ]);
});

it('rejects any recipes/*/neural/ file, however small: model outputs stay in git', () => {
  const problems = budgetProblems(
    [
      { path: 'recipes/bear_hybrid/neural/abc/record.json', size: 900 },
      { path: 'recipes/bear_hybrid/bear_hybrid.ts', size: 900 },
    ],
    1,
  );
  expect(problems).toHaveLength(1);
  expect(problems[0]).toStartWith(
    'ships a model output: recipes/bear_hybrid/neural/abc/record.json',
  );
  expect(problems[0]).toContain('"!recipes/*/neural"');
});

it('D1416: rejects the library source, which no import of an installed package reaches', () => {
  const problems = budgetProblems(
    [
      { path: 'src/index.ts', size: 9 },
      { path: 'src/core/part.ts', size: 9 },
      { path: 'recipes/crate/src/lid.ts', size: 9 },
    ],
    1,
  );
  expect(problems).toHaveLength(1);
  expect(problems[0]).toStartWith('ships the library source: 2 file(s), src/index.ts first');
});

it('rejects what Python left beside a script on the machine that packs', () => {
  const problems = budgetProblems(
    [{ path: 'examples/cad/__pycache__/glb.cpython-315.pyc', size: 9 }],
    1,
  );
  expect(problems).toHaveLength(1);
  expect(problems[0]).toStartWith('ships a Python cache: examples/cad/__pycache__/');
});

it('accepts a listing inside every limit', () => {
  expect(budgetProblems([{ path: 'dist/index.js', size: 0.5 * MB }], 0.2 * MB)).toEqual([]);
});
