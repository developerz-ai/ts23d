// Worker side: the trim sheet as the page needs it: the rows its asset maps onto, painted in a fraction of the time
// that all 59 take. A row nobody uses is no loss, but it is a neighbour: a GPU that averages the sheet
// for a distant view blends each row with the next, so a used row is repeated into an idle one beside it.

import {
  CC0_MATERIALS,
  CREATURE_MATERIALS,
  defineMaterial,
  type PaintedSheet,
  paintedRegions,
  raisedSheet,
  STRIP_ROWS,
} from '@developerz.ai/ts23d/material';
import type { Sheet } from './compile-protocol.ts';

/** Rows of the sheet: strips below, cells above. */
const SHEET_ROWS = 64;

/** Defines those of `ids` that the library itself defines only when a build comes to need them (hair,
 *  fur): a ready-made asset is painted without being built. */
export function defineOwn(ids: readonly string[]): void {
  for (const def of [...Object.values(CREATURE_MATERIALS), ...CC0_MATERIALS])
    if (ids.includes(def.id)) defineMaterial(def);
}

/** A copy of `sheet` as a GLB's vertex colours expect it (`raisedSheet`), with `regions` painted
 *  (`regionsSampled`) and idle rows beside them filled. */
export function rowsOf(sheet: PaintedSheet, regions: readonly number[]): Sheet {
  const { size } = sheet;
  const from = paintedRegions(raisedSheet(sheet), regions);
  const maps = {
    albedo: from.albedo.slice(),
    normal: from.normal.slice(),
    orm: from.orm.slice(),
  };
  const row = (size / SHEET_ROWS) * size * 4;
  const used = new Set(regions.filter((r) => r < STRIP_ROWS));
  for (const r of used)
    for (const idle of [r - 1, r + 1])
      if (idle >= 0 && idle < STRIP_ROWS && !used.has(idle))
        for (const map of Object.values(maps)) map.copyWithin(idle * row, r * row, (r + 1) * row);
  return { size, ...maps };
}
