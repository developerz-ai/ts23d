// The far spray. Failure first: leaves that reached the border of the cell came out as stripes, because
// the sheet repeats a cell's last texels there; and a level top drew straight lines through a crown.

import { describe, expect, it } from 'bun:test';
import { sheetWith } from '../asset-sheet.ts';
import { DEFAULT_SHEET } from '../generator.ts';
import { paintedRegions } from '../lazy-sheet.ts';
import { cellRegion } from '../regions.ts';
import { cellRect } from '../trim-sheet.ts';

const SIZE = 2048;
const N = SIZE / 16;
const r = cellRect('foliage_spray');
const { albedo } = paintedRegions(sheetWith([], { ...DEFAULT_SHEET, size: SIZE }), [
  cellRegion('foliage_spray'),
]);
/** Whether a leaf or a twig covers a texel, `y` up from the foot of the cell. */
const covered = (x: number, y: number): boolean =>
  (albedo[((r.v0 * SIZE + y) * SIZE + r.u0 * SIZE + x) * 4 + 3] ?? 0) > 127;
const all = Array.from({ length: N }, (_, i) => i);

describe('foliage_spray', () => {
  it('keeps clear of the border that the sheet repeats, but for the stem at its foot', () => {
    const rim = N / 16;
    for (const x of all)
      for (const y of all) {
        if (x > rim && x < N - 1 - rim && y > rim && y < N - 1 - rim) continue;
        if (y <= rim && Math.abs(x - N / 2) < 4) continue;
        expect(covered(x, y)).toBe(false);
      }
  });

  it('has a round, ragged outline: no level or upright side a card would show as a line', () => {
    const from = (edge: (i: number) => number | undefined): number[] =>
      all.flatMap((i) => edge(i) ?? []);
    const down = [...all].reverse();
    const sides = [
      from((x) => down.find((y) => covered(x, y))),
      from((y) => (y < 0.2 * N ? undefined : all.find((x) => covered(x, y)))),
      from((y) => (y < 0.2 * N ? undefined : down.find((x) => covered(x, y)))),
    ];
    for (const side of sides) {
      expect(side.length).toBeGreaterThan(0.6 * N);
      const most = Math.max(...side.map((v) => side.filter((w) => w === v).length));
      expect(most).toBeLessThan(0.16 * N);
    }
  });

  it('covers a third of its cell, with sky between the tufts', () => {
    const share = all.flatMap((y) => all.filter((x) => covered(x, y))).length / (N * N);
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.4);
  });
});
