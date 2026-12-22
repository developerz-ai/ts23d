// Armour paint is a whole film: nowhere on its strip does bare metal show. Flakes on it once lay as
// rows of black dashes across the big plates of a tank.

import { describe, expect, it } from 'bun:test';
import {
  box,
  compile,
  DEFAULT_SHEET,
  defineAsset,
  STRIP_H,
  type StripId,
  sheetFor,
  stripRect,
} from '@developerz.ai/ts23d';
import { ARMOUR_PAINT } from './field.ts';

/** Share of a material's texels that are bare metal, read off the sheet an asset ships with. */
function bareShare(strip: StripId): number {
  let row = 0;
  const plate = defineAsset({
    name: 'plate',
    kind: 'prop',
    budget: { triangles: [20, 20, 20] },
    build(ctx) {
      row = Math.round(stripRect(strip).v0 / STRIP_H);
      ctx.part('plate', box({ size: [1, 1, 0.02], color: [0.1, 0.12, 0.05], strip }));
    },
  });
  const sheet = sheetFor([compile(plate, { lod: 0 })], { ...DEFAULT_SHEET, size: 1024 });
  const rows = sheet.size * STRIP_H;
  let bare = 0;
  for (let i = row * rows * sheet.size; i < (row + 1) * rows * sheet.size; i++)
    if ((sheet.orm[i * 4 + 2] ?? 0) > 127) bare++;
  return bare / (rows * sheet.size);
}

describe('armour paint', () => {
  it('counts bare metal where a strip is bare metal', () =>
    expect(bareShare('brass')).toBeGreaterThan(0.9));
  it('shows no bare metal anywhere', () => expect(bareShare(ARMOUR_PAINT)).toBe(0));
});
