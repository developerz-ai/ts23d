// A trim sheet whose built-in rows and cells are painted when something needs them. Painting all 59
// takes seconds at 2048², and a render samples the few its asset maps onto (regions.ts): renderers
// ask for those (`paintedRegions`). To everything else it is a plain PaintedSheet: the first read of
// `albedo`, `normal` or `orm` paints what is left. A region's texels do not depend on the others
// (generator.ts), so the bytes are `paintTrimSheet(recipe, strips)`'s whatever the order.

import { paintCells, paintStrips, projectRows } from './generator.ts';
import { isShippedLook } from './house.ts';
import { blankSheet } from './paint/compose.ts';
import { DEFAULT_SHEET } from './paint/default-sheet.ts';
import type { PaintedSheet, SheetRecipe } from './paint/types.ts';
import { validateSheet } from './paint/validate.ts';
import { noteProjectRows, projectRowsOf } from './project-rows.ts';
import { cellRegion, REGIONS } from './regions.ts';
import { CELLS, cellRect, STRIPS, type StripId } from './trim-sheet.ts';

/** The three maps; regions nobody asked for are blank. */
export type SheetMaps = Pick<PaintedSheet, 'albedo' | 'normal' | 'orm'>;

/** Paints the regions it is given that are not painted yet. */
type Painter = (regions: Iterable<number>) => SheetMaps;
const painters = new WeakMap<PaintedSheet, Painter>();
const shipped = new WeakSet<PaintedSheet>();

/** Each cell by its region. */
const CELL_AT = new Map(CELLS.map((id) => [cellRegion(id), id]));

/** Copy the texels of one region from one sheet to another. */
function copyRegion(from: SheetMaps, to: SheetMaps, size: number, region: number): void {
  const cell = CELL_AT.get(region);
  const { u0, u1, v0, v1 } = cell
    ? cellRect(cell)
    : { u0: 0, u1: 1, v0: region / 64, v1: (region + 1) / 64 };
  for (let y = Math.round(v0 * size); y < Math.round(v1 * size); y++) {
    const a = (y * size + Math.round(u0 * size)) * 4;
    const b = (y * size + Math.round(u1 * size)) * 4;
    for (const map of ['albedo', 'normal', 'orm'] as const)
      to[map].set(from[map].subarray(a, b), a);
  }
}

/**
 * The sheet of `recipe` with the project materials `strips` (painted now: their definitions may be
 * gone later). `base`, a lazy sheet of the same recipe without them, paints the built-ins for it.
 */
export function lazySheet(
  recipe: SheetRecipe,
  strips: readonly string[],
  base?: PaintedSheet,
): PaintedSheet {
  validateSheet(recipe);
  const size = recipe.size ?? 4096;
  // The recipes as they are now: the house tables and the caller's maps are mutable.
  const look: SheetRecipe = {
    ...recipe,
    strips: Object.fromEntries(
      STRIPS.map((id) => [id, recipe.strips[id] ?? DEFAULT_SHEET.strips[id]]),
    ),
    cells: { ...DEFAULT_SHEET.cells, ...recipe.cells },
  };
  const maps = blankSheet(size);
  paintStrips(maps, recipe, strips as readonly StripId[]);
  const done = new Set<number>();
  const paint: Painter = (regions) => {
    for (const r of regions) {
      if (done.has(r)) continue;
      const strip = STRIPS[r];
      const cell = CELL_AT.get(r);
      if (base && (strip || cell)) copyRegion(paintedRegions(base, [r]), maps, size, r);
      else if (strip) paintStrips(maps, look, [strip]);
      else if (cell) paintCells(maps, look, [cell]);
      // Last: a region whose paint throws must throw again, not come back blank.
      done.add(r);
    }
    return maps;
  };
  const sheet = sheetOf(size, strips, paint);
  if (isShippedLook(look)) shipped.add(sheet);
  noteProjectRows(sheet, projectRows(recipe, strips));
  return sheet;
}

/** The sheet whose regions `paint` paints when somebody reads them. */
function sheetOf(
  size: number,
  strips: readonly string[] | undefined,
  paint: Painter,
): PaintedSheet {
  const whole = (): SheetMaps => paint(Array.from({ length: REGIONS }, (_, r) => r));
  const sheet: PaintedSheet = {
    size,
    get albedo() {
      return whole().albedo;
    },
    get normal() {
      return whole().normal;
    },
    get orm() {
      return whole().orm;
    },
    ...(strips ? { strips } : {}),
  };
  painters.set(sheet, paint);
  return sheet;
}

/** `from` with every region changed by `paint`, itself painted region by region like `from`. */
export function repainted(from: PaintedSheet, paint: Painter): PaintedSheet {
  const sheet = sheetOf(from.size, from.strips, paint);
  if (shipped.has(from)) shipped.add(sheet);
  noteProjectRows(sheet, projectRowsOf(from) ?? []);
  return sheet;
}

/** The maps of `sheet` with at least `regions` painted (a sheet that is not lazy: as it is). */
export const paintedRegions = (sheet: PaintedSheet, regions: Iterable<number>): SheetMaps =>
  painters.get(sheet)?.(regions) ?? sheet;

/**
 * True when everything on `sheet` but its project rows is what this library ships: its texels
 * follow from the library's code, the seed and the size. Said of the recipes the sheet was made
 * from, whatever happened to the table since; never of a sheet painted by hand or whole.
 */
export const hasShippedBuiltins = (sheet: PaintedSheet): boolean => shipped.has(sheet);
