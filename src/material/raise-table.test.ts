// The raises that are written down hold what the library paints today: no texel of a raised strip or
// cell is brighter than its raise, and the row is worth raising. A failure means a built-in was
// repainted: see raise-table.ts for what else changes with its number.

import { expect, it } from 'bun:test';
import { sheetWith } from './asset-sheet.ts';
import { DEFAULT_SHEET } from './generator.ts';
import { paintedRegions } from './lazy-sheet.ts';
import { type Raise, raiseFor, texelRange } from './raise.ts';
import { RAISES } from './raise-table.ts';
import { cellRegion } from './regions.ts';
import { CELLS, cellRect, STRIPS } from './trim-sheet.ts';

const SIZE = 2048;
const sheet = sheetWith([], { ...DEFAULT_SHEET, size: SIZE });

/** The texels of a built-in strip or cell. */
function texels(id: string): Uint8Array {
  const row = (STRIPS as readonly string[]).indexOf(id);
  const cell = CELLS.find((c) => c === id);
  const r = cell ? cellRect(cell) : { u0: 0, u1: 1, v0: row / 64, v1: (row + 1) / 64 };
  const { albedo } = paintedRegions(sheet, [cell ? cellRegion(cell) : row]);
  const [x0, x1, y0, y1] = [r.u0, r.u1, r.v0, r.v1].map((f) => f * SIZE) as [
    number,
    number,
    number,
    number,
  ];
  const out = new Uint8Array((x1 - x0) * (y1 - y0) * 4);
  for (let y = y0; y < y1; y++)
    out.set(albedo.subarray((y * SIZE + x0) * 4, (y * SIZE + x1) * 4), (y - y0) * (x1 - x0) * 4);
  return out;
}

it('holds every built-in strip and cell under its raise, and names each that needs one', () => {
  const wrong: string[] = [];
  for (const id of [...STRIPS, ...CELLS]) {
    const { mean, max } = texelRange(texels(id));
    const raise: Raise | undefined = RAISES[id];
    const measured = raiseFor(mean, max);
    if ((raise === undefined) !== (measured === undefined))
      wrong.push(`${id}: ${raise} for ${measured}`);
    if (raise && max.some((v, c) => v > (raise[c] ?? 1)))
      wrong.push(`${id}: a texel of ${max.map((v) => v.toFixed(3))} is over ${raise}`);
    // Its mean ends where the other rows are, and is grey.
    const up = mean.map((m, c) => m / (raise?.[c] ?? 1));
    if (raise && Math.max(...up) > 1.3 * Math.min(...up))
      wrong.push(`${id}: raised to ${up}, no grey`);
  }
  expect(wrong).toEqual([]);
}, 120_000);
