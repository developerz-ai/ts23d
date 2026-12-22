// Are the built-in rows and cells of a sheet recipe the ones this library ships? Whoever keeps
// painted sheets between runs (src/cli/sheet-store.ts) names the built-in part by the library's own
// code, so it must know that nothing else had a say: `DEFAULT_SHEET.strips` is a mutable table, and
// a caller may pass strips or cells of its own. An entry that was replaced is another object; one
// edited in place would look the same, so the shipped entries are frozen (the edit throws).

import { DEFAULT_SHEET } from './paint/default-sheet.ts';
import type { SheetRecipe } from './paint/types.ts';
import { CELLS, STRIPS } from './trim-sheet.ts';

const builtins = (r: SheetRecipe): readonly unknown[] => [
  ...STRIPS.map((id) => r.strips[id] ?? DEFAULT_SHEET.strips[id]),
  ...CELLS.map((id) => r.cells?.[id] ?? DEFAULT_SHEET.cells?.[id]),
];

function freeze(x: unknown): void {
  if (typeof x !== 'object' || x === null || Object.isFrozen(x)) return;
  Object.freeze(x);
  Object.values(x).forEach(freeze);
}

const SHIPPED = builtins(DEFAULT_SHEET);
SHIPPED.forEach(freeze);
// Only the strip table takes new entries (defineMaterial); nothing adds a cell.
freeze(DEFAULT_SHEET.cells);

export const isShippedLook = (recipe: SheetRecipe): boolean =>
  builtins(recipe).every((x, i) => x === SHIPPED[i]);
