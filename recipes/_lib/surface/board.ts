// A board of the sheet: one material over one or several rows that continue each other.

import type { Board } from './sheet-map.ts';
import { sheetRow } from './sheet-row.ts';

export const one = (band: number, row: Parameters<typeof sheetRow>[0]): Board => ({
  band,
  rows: [sheetRow(row)],
});

/** `n` rows that continue each other. */
export const many = (n: number, row: Omit<Parameters<typeof sheetRow>[0], 'y0'>): Board => ({
  band: row.band,
  rows: Array.from({ length: n }, (_, i) =>
    sheetRow({ ...row, id: `${row.id}_${i}`, row: row.row + i, y0: i * row.band }),
  ),
});
