// Armour paint is a whole film: nowhere on its strip does bare metal show. Flakes on it once lay as
// rows of black dashes across the big plates of a tank.

import { describe, expect, it } from 'bun:test';
import {
  box,
  DEFAULT_SHEET,
  defineAsset,
  STRIP_H,
  type StripId,
  sheetFor,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { ARMOUR_PAINT, paintOn } from './field.ts';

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
  const sheet = sheetFor([compiled(plate, 0)], { ...DEFAULT_SHEET, size: 1024 });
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

describe('paintOn', () => {
  const GREEN: Vec3 = [0.1, 0.12, 0.05];
  const BRASS: Vec3 = [0.5, 0.4, 0.1];
  /** Share of a mesh's vertices whose V lies in the armour paint's row of the sheet. */
  const painted = ({ uvs }: { uvs: Float32Array }): number => {
    const { v0, v1 } = stripRect(ARMOUR_PAINT);
    let n = 0;
    for (let i = 1; i < uvs.length; i += 2) if ((uvs[i] ?? 0) > v0 && (uvs[i] ?? 0) < v1) n++;
    return n / (uvs.length / 2);
  };
  const plate = box({ size: [0.4, 0.3, 0.02], color: GREEN });

  it('moves a plate that names no strip onto the paint, at its true scale', () => {
    expect(painted(plate)).toBe(0);
    const { uvs } = paintOn(plate, [GREEN]);
    expect(painted({ uvs })).toBe(1);
    // 0.4 m of plate takes 0.4 m of paint: U runs over the strip's own metres.
    const { u0, u1, metres } = stripRect(ARMOUR_PAINT);
    const us = [...uvs].filter((_, i) => i % 2 === 0);
    expect(((Math.max(...us) - Math.min(...us)) / (u1 - u0)) * metres).toBeCloseTo(0.4, 4);
  });

  it('leaves what is painted another colour on its own strip', () => {
    expect(paintOn(plate, [BRASS]).uvs).toEqual(plate.uvs);
  });
});
