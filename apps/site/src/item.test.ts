import { describe, expect, test } from 'bun:test';
import { distinct, order, titleOf, toItem } from './item.ts';

const item = (name: string, folder: string, description: string) =>
  toItem({ name, folder, description, kind: 'prop', tags: [], media: null });

describe('titleOf', () => {
  test('never cuts inside a number, an abbreviation or a one-word aside', () => {
    const t = (d: string): string => titleOf('some_name', d);
    expect(t('Frisco 50,000-gallon railroad water tank (Beaumont, Kansas, c. 1886): hooped')).toBe(
      'Frisco 50,000-gallon railroad water tank',
    );
    expect(t('Central Pacific No. 60 "Jupiter" 4-4-0 (1979 replica): balloon stack')).toBe(
      'Central Pacific No. 60 "Jupiter" 4-4-0',
    );
    expect(t('Adult male Amur (Siberian) tiger standing relaxed: 1.95 m')).toBe(
      'Adult male Amur tiger standing relaxed',
    );
  });

  test('ends at the first dash, colon, comma or longer aside', () => {
    expect(titleOf('x', 'Tiger I mid production (late 1943) — Zimmerit, camo')).toBe(
      'Tiger I mid production',
    );
    expect(titleOf('x', 'Eiffel Tower, Paris (1889)')).toBe('Eiffel Tower');
  });

  test('falls back to the name when the description names no thing', () => {
    expect(titleOf('joint_demo', 'Teaching asset: a sun-browned arm')).toBe('Joint demo');
    expect(titleOf('tune_demo', 'word '.repeat(20))).toBe('Tune demo');
    expect(titleOf('tune_demo', '')).toBe('Tune demo');
  });
});

describe('distinct', () => {
  test('variants that share a description get their own titles; the base keeps its own', () => {
    const hall = 'Warden Hall: one family';
    const titles = distinct([
      item('hall', 'hall', hall),
      item('hall_scaffold_rubble', 'hall', hall),
      item('oak', 'oak', 'English oak'),
    ]).map((i) => i.title);
    expect(titles).toEqual(['Warden Hall', 'Warden Hall · scaffold, rubble', 'English oak']);
  });
});

test('flagships lead, then category, then name by code unit', () => {
  const names = order(['zebra_prop', 'Apple', 'tiger_1', 'wolf'].map((n) => item(n, n, n))).map(
    (i) => i.name,
  );
  expect(names).toEqual(['wolf', 'Apple', 'tiger_1', 'zebra_prop']);
});
