// What `bun run recipes` says beside its verdict: the notes of the folder somebody changed, not of
// the fifty-nine that nobody touched.

import { expect, it } from 'bun:test';
import { notes } from './units.ts';

const proof = (file: string, reused: boolean) => ({
  reused,
  result: {
    violations: [],
    rows: [],
    warnings: [{ file, line: 1, message: 'critique is stale', fix: 'judge it again' }],
  },
});
const others = Array.from({ length: 59 }, (_, i) => proof(`other_${i}.ts`, true));

it('in the whole gate: the notes of the one folder that ran, in full, and none when none ran', () => {
  const said = notes([...others, proof('mine.ts', false)]);
  expect(said).toHaveLength(2);
  expect(said[1]).toBe('  mine.ts  critique is stale\n    fix: judge it again');
  expect(notes(others)).toEqual([]);
});

it('a folder that is asked for says them though nothing ran; many that ran are counted', () => {
  expect(notes([proof('mine.ts', true)])).toHaveLength(2);
  const many = Array.from({ length: 5 }, (_, i) => proof(`${i}.ts`, false));
  expect(notes([...others, ...many])).toEqual([
    "! 5 critique notes on 5 folders; to read one's: bun run recipes <name>",
  ]);
});
