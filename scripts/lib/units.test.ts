// Naming recipe units on a command line: a typo is refused, and every folder yields both kinds.

import { describe, expect, it } from 'bun:test';
import { recipeFolders } from './files.ts';
import { allUnits, pickUnits, type Unit } from './units.ts';

const unit = (kind: Unit['kind'], name: string): Unit => ({
  id: `${kind}:${name}`,
  kind,
  dir: `recipes/${name}`,
  file: `recipes/${name}/${name}.ts`,
  tests: [],
});
const all = [
  unit('gate', 't34'),
  unit('gate', 'wolf'),
  unit('renders', 't34'),
  unit('renders', 'wolf'),
];
const ids = (words: string[]): string[] => pickUnits(all, words).map((u) => u.id);

describe('pickUnits', () => {
  it('refuses a name that is no folder, listing it, even beside a good one', () => {
    expect(() => pickUnits(all, ['gate', 't34', 'wlf'])).toThrow(/'wlf'.*fix:/);
    expect(() => pickUnits(all, ['gate:t35'])).toThrow(/'gate:t35'/);
  });

  it('reads kinds, folders and full ids, alone and together', () => {
    expect(ids([])).toHaveLength(4);
    expect(ids(['gate'])).toEqual(['gate:t34', 'gate:wolf']);
    expect(ids(['gate', 'wolf'])).toEqual(['gate:wolf']);
    expect(ids(['wolf'])).toEqual(['gate:wolf', 'renders:wolf']);
    expect(ids(['gate:t34', 'renders:wolf'])).toEqual(['gate:t34', 'renders:wolf']);
    expect(ids(['gate', 'renders:wolf'])).toEqual(['renders:wolf']);
  });
});

it('every recipe folder is one gate unit with its own tests and one renders unit', async () => {
  const { folders } = await recipeFolders();
  const units = await allUnits();
  for (const kind of ['gate', 'renders'] as const)
    expect(units.filter((u) => u.kind === kind).map((u) => u.dir)).toEqual(
      folders.map((f) => f.dir),
    );
  const tests = units.flatMap((u) => u.tests);
  expect(tests.length).toBeGreaterThan(10);
  expect(units.every((u) => u.tests.every((t) => t.startsWith(`${u.dir}/`)))).toBe(true);
  expect(units.filter((u) => u.kind === 'renders').flatMap((u) => u.tests)).toEqual([]);
});
