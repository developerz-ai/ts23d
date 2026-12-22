import { describe, expect, test } from 'bun:test';
import { toItem } from './item.ts';
import { haystack, matches, resultLine } from './search.ts';

const tank = toItem({
  name: 'tiger_1',
  folder: 'tiger_1',
  kind: 'vehicle',
  description: 'Tiger I mid production — Zimmerit, wheels by Škoda',
  tags: ['military'],
  media: null,
});
const hit = (text: string, category: string | null = null): boolean =>
  matches(haystack(tank), tank.category, { text, category });

describe('search', () => {
  test('every word must match, and the category too', () => {
    expect(hit('tiger boat')).toBe(false);
    expect(hit('tiger', 'Creatures')).toBe(false);
  });

  test('matches name, tags, category and description, blind to case and accents', () => {
    for (const q of ['', '  ', 'TIGER_1', 'tiger 1', 'military vehicles', 'zimmerit', 'skoda'])
      expect(hit(q)).toBe(true);
    expect(hit('zimmerit tiger', 'Vehicles')).toBe(true);
  });

  test('a card with two tiers is found by the name and text of either', () => {
    const model = { ...tank, name: 'tiger_1_hybrid', description: 'Built from a scan' };
    for (const text of ['tiger_1_hybrid', 'scan', 'zimmerit'])
      expect(matches(haystack(tank, model), tank.category, { text, category: null })).toBe(true);
  });
});

test('the results line names what matched nothing', () => {
  expect(resultLine(0, 74, { text: 'spoon', category: 'Vehicles' })).toBe(
    'No asset matches “spoon” in Vehicles.',
  );
  expect(resultLine(74, 74, { text: '', category: null })).toBe('74 assets');
  expect(resultLine(3, 74, { text: 'tank', category: null })).toBe('3 of 74 assets');
});
