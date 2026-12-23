// Which project materials a painted sheet holds, as they were when it was painted: a definition may
// be gone when somebody asks later (`resetMaterials`). Noted by whatever paints one.

import type { PaintedSheet, StripRecipe } from './paint/types.ts';

export interface ProjectRow {
  readonly id: string;
  /** Atlas row. */
  readonly row: number;
  readonly recipe: StripRecipe;
  /** World metres along U. */
  readonly span: number;
}

const noted = new WeakMap<PaintedSheet, readonly ProjectRow[]>();

export const noteProjectRows = (sheet: PaintedSheet, rows: readonly ProjectRow[]): void =>
  void noted.set(sheet, rows);

/** Undefined for a sheet painted by hand: its rows are whatever they are. */
export const projectRowsOf = (sheet: PaintedSheet): readonly ProjectRow[] | undefined =>
  noted.get(sheet);
