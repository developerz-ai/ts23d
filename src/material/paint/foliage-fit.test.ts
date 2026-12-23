// A twig ends inside its cell. Failure first: the topmost leaves of both maples and of the palm ran over
// their cells' upper border (17, 22 and 33 opaque texels of 128 lay on it), and on every card that shows the
// whole cell they were cut off straight. The foot of the stem is to meet the lower border: that is where the
// card grows out of its branch.

import { expect, it } from 'bun:test';
import { sheetWith } from '../asset-sheet.ts';
import { DEFAULT_SHEET } from '../generator.ts';
import { paintedRegions } from '../lazy-sheet.ts';
import { cellRegion } from '../regions.ts';
import { CELLS, type CellId, cellRect } from '../trim-sheet.ts';

/** Alpha from which a texel counts, of 255. */
const SEEN = 8;
/** Cells that do touch a side, and why they stay. */
const TOUCHING: Partial<Record<CellId, string>> = {
  foliage_needles: 'two texels at its right side; the pines are drawn and tuned with it',
};

it.each([1024, 2048])('no leaf is cut off by the top or a side of its cell at %d', (size) => {
  const sheet = sheetWith([], { ...DEFAULT_SHEET, size });
  const cut: string[] = [];
  for (const id of CELLS.filter((c) => c.startsWith('foliage_') && !TOUCHING[c])) {
    const { albedo } = paintedRegions(sheet, [cellRegion(id)]);
    const r = cellRect(id);
    const [x0, x1, y0, y1] = [r.u0, r.u1, r.v0, r.v1].map((f) => Math.round(f * size)) as [
      number,
      number,
      number,
      number,
    ];
    const seen = (x: number, y: number): boolean => (albedo[(y * size + x) * 4 + 3] ?? 0) > SEEN;
    let on = 0;
    for (let x = x0; x < x1; x++) if (seen(x, y1 - 1)) on++;
    for (let y = y0; y < y1; y++) for (const x of [x0, x1 - 1]) if (seen(x, y)) on++;
    if (on > 0) cut.push(`${id}: ${on} texels on its border`);
  }
  expect(cut).toEqual([]);
});
