import { describe, expect, test } from 'bun:test';
import { baseOf, gridItems, modelOnly, pairOf, selfTiered, viewOf } from './tier-toggle.ts';

const item = (name: string, folder = name) => ({ name, folder });
const ITEMS = [
  item('wolf'),
  item('wolf_hybrid'),
  item('human_head'),
  item('human_head_hybrid'),
  item('fox'),
  item('ghost_hybrid'),
];
const NEURAL = { wolf_hybrid: [{ key: 'a' }] };

describe('baseOf', () => {
  test('only a `<name>_hybrid` has a base', () => {
    expect(baseOf('wolf_hybrid')).toBe('wolf');
    expect(baseOf('wolf')).toBeNull();
    expect(baseOf('_hybrid')).toBeNull();
  });
});

describe('pairOf: the switch shows only when a pair exists', () => {
  test('a CPU asset with a hybrid that has committed neural records is paired', () => {
    expect(pairOf(item('wolf'), ITEMS, NEURAL)?.name).toBe('wolf_hybrid');
  });

  test('no hybrid recipe → no switch (a CPU-only asset)', () => {
    expect(pairOf(item('fox'), ITEMS, NEURAL)).toBeNull();
  });

  test('a hybrid with no committed neural cache → no switch (it would compile as the CPU asset)', () => {
    expect(pairOf(item('human_head'), ITEMS, NEURAL)).toBeNull();
    expect(pairOf(item('human_head'), ITEMS, { human_head_hybrid: [] })).toBeNull();
  });

  test('a hybrid is never itself a base', () => {
    expect(pairOf(item('wolf_hybrid'), ITEMS, NEURAL)).toBeNull();
  });
});

describe('gridItems: hybrids are hidden from the grid', () => {
  test('a hybrid whose CPU asset is listed has no card; an orphan hybrid keeps one', () => {
    expect(gridItems(ITEMS).map((i) => i.name)).toEqual([
      'wolf',
      'human_head',
      'fox',
      'ghost_hybrid',
    ]);
  });
});

describe('selfTiered: one recipe that holds both tiers', () => {
  const OWN = { ...NEURAL, ranger: [{ key: 'b' }], fox: [] };

  test('no committed records in its own folder → one tier only', () => {
    expect(selfTiered(item('fox'), OWN)).toBe(false);
    expect(selfTiered(item('wolf'), OWN)).toBe(false);
  });

  test('a hybrid is the model tier of its pair, never a recipe with both', () => {
    expect(selfTiered(item('wolf_hybrid'), OWN)).toBe(false);
  });

  test('records in the recipe’s own folder → both tiers', () => {
    expect(selfTiered(item('ranger'), OWN)).toBe(true);
  });
});

describe('modelOnly: a hybrid with no listed CPU asset is its own model tier (D339)', () => {
  const LIST = [item('wolf'), item('wolf_hybrid'), item('brown_bear'), item('bear_hybrid')];
  const HELD = { wolf_hybrid: [{ key: 'a' }], bear_hybrid: [{ key: 'b' }] };

  test('bear_hybrid has no `bear` to pair with: it opens on its model outputs', () => {
    expect(modelOnly(item('bear_hybrid'), LIST, HELD)).toBe(true);
  });

  test('a paired hybrid, a plain asset and a hybrid without records are not', () => {
    expect(modelOnly(item('wolf_hybrid'), LIST, HELD)).toBe(false);
    expect(modelOnly(item('brown_bear'), LIST, HELD)).toBe(false);
    expect(modelOnly(item('bear_hybrid'), LIST, { bear_hybrid: [] })).toBe(false);
  });
});

describe('viewOf: what an address shows', () => {
  const LIST = ['wolf', 'wolf_hybrid', 'ranger', 'fox', 'bear_hybrid'].map((n) => item(n));
  const HELD = Object.fromEntries(
    ['wolf_hybrid', 'ranger', 'bear_hybrid'].map((n) => [n, [{ key: n }]]),
  );
  const show = (name: string, asked: 'cpu' | null = null) => {
    const v = viewOf(name, asked, LIST, HELD);
    return v && [v.base.name, v.item.name, v.tier, v.both, v.fallback];
  };

  test('an unknown name shows nothing', () => {
    expect(show('unicorn')).toBeNull();
  });

  test('asking for the CPU tier of an asset with one tier changes nothing', () => {
    expect(show('fox', 'cpu')).toEqual(['fox', 'fox', 'cpu', false, false]);
    expect(show('bear_hybrid', 'cpu')).toEqual([
      'bear_hybrid',
      'bear_hybrid',
      'models',
      false,
      false,
    ]);
  });

  test('a pair opens on its hybrid, under the CPU asset’s address, whichever of the two is named', () => {
    const models = ['wolf', 'wolf_hybrid', 'models', true, false];
    expect(show('wolf')).toEqual(models);
    expect(show('wolf_hybrid')).toEqual(models);
    expect(show('wolf', 'cpu')).toEqual(['wolf', 'wolf', 'cpu', true, false]);
  });

  test('a recipe holding both tiers opens on its models; its CPU tier is the fallback', () => {
    expect(show('ranger')).toEqual(['ranger', 'ranger', 'models', true, true]);
    expect(show('ranger', 'cpu')).toEqual(['ranger', 'ranger', 'cpu', true, true]);
  });
});
