// Armour paint is a whole film: nowhere on its strip does bare metal show. Failure first: painted
// `metal` keeps flakes at any `chips` setting, one texel tall and several long, and across the big
// plates of a tank they lay as rows of black dashes.

import { describe, expect, it } from 'bun:test';
import {
  box,
  compile,
  DEFAULT_SHEET,
  defineAsset,
  defineMaterial,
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
  it('counts the flakes of the painted-metal film it replaced', () => {
    const flaked = defineMaterial({
      id: 'flaked_paint_test',
      kind: 'metal',
      scaleMetres: 0.5,
      roughness: 0.5,
      metalness: 1,
      albedo: '#eeeeee',
      albedo2: '#4b3526',
      params: { paint: 1, paintRough: 0.66, chips: 0.08, cast: 0.35, relief: 1, film: 0.0005 },
      description: 'the old armour paint',
      sources: ['test'],
    });
    expect(bareShare(flaked)).toBeGreaterThan(0.002);
  });
  it('shows no bare metal anywhere', () => expect(bareShare(ARMOUR_PAINT)).toBe(0));
});
