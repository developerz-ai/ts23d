// What a kept sheet may be trusted for: any say another module had in the built-in rows shows.

import { afterEach, expect, it } from 'bun:test';
import { sheetWith } from './asset-sheet.ts';
import { defineMaterial, materialSnapshot } from './define.ts';
import { DEFAULT_SHEET, paintTrimSheet } from './generator.ts';
import { hasShippedBuiltins } from './lazy-sheet.ts';
import { NATURE_LIBRARY } from './nature.ts';
import type { SheetRecipe } from './paint/types.ts';
import { materialVariant } from './variant.ts';

const strips = DEFAULT_SHEET.strips as Record<string, (typeof DEFAULT_SHEET.strips)['oak']>;
const { oak } = strips;
const restore = materialSnapshot();
afterEach(() => {
  strips['oak'] = oak;
  restore();
});
const small: SheetRecipe = { ...DEFAULT_SHEET, size: 512 };
const mine = { kind: 'noise', scaleMetres: 1, roughness: 0.1 } as const;

it('false once a built-in is replaced in the table, or passed by the caller', () => {
  expect(hasShippedBuiltins(sheetWith([], small))).toBe(true);
  expect(hasShippedBuiltins(sheetWith([], { ...small, strips: { oak: mine } }))).toBe(false);
  expect(hasShippedBuiltins(sheetWith([], { ...small, cells: { clock: mine } }))).toBe(false);
  const before = sheetWith([], small);
  strips['oak'] = { ...oak, ...mine };
  const replaced = sheetWith([], small);
  strips['oak'] = oak;
  // Said of what each was made from, not of the table now.
  expect([hasShippedBuiltins(before), hasShippedBuiltins(replaced)]).toEqual([true, false]);
  expect(hasShippedBuiltins(paintTrimSheet({ ...small, strips: { oak: mine } }, []))).toBe(false);
});

it('a built-in cannot be edited in place, down to the nodes of its graph', () => {
  const params = oak?.params as Record<string, number>;
  expect(() => {
    params['knots'] = 9;
  }).toThrow(TypeError);
  const graph = strips[Object.values(NATURE_LIBRARY).find((d) => d.graph)?.id ?? '']?.graph;
  expect(() => {
    (graph as { roughness: unknown }).roughness = 0;
  }).toThrow(TypeError);
  expect(Object.isFrozen(graph?.height)).toBe(true);
  expect(() => {
    (DEFAULT_SHEET.cells as Record<string, unknown>)['clock'] = mine;
  }).toThrow(TypeError);
});

it('project materials and variants are not built-ins: they change nothing here', () => {
  const id = defineMaterial({ id: 'house_test_paint', roughness: 0.4, row: 3 });
  materialVariant('oak', 2);
  expect(hasShippedBuiltins(sheetWith([id], small))).toBe(true);
});
