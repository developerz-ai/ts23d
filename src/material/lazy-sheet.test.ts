// A lazy sheet is the whole sheet to whoever reads it, and paints only what a renderer asks for.

import { afterAll, describe, expect, it } from 'bun:test';
import { sheetWith } from './asset-sheet.ts';
import { defineMaterial, materialSnapshot, resetMaterials } from './define.ts';
import { DEFAULT_SHEET, paintTrimSheet } from './generator.ts';
import { lazySheet, paintedRegions } from './lazy-sheet.ts';
import type { PaintedSheet } from './paint/types.ts';
import { regionAt } from './regions.ts';
import { CELLS, cellRect, type StripId, stripRect } from './trim-sheet.ts';

const SIZE = 512;
const recipe = { ...DEFAULT_SHEET, size: SIZE } as const;
const MAPS = ['albedo', 'normal', 'orm'] as const;
const same = (a: PaintedSheet, b: PaintedSheet): boolean =>
  MAPS.every((m) => Buffer.compare(a[m], b[m]) === 0);

/** The texels of strip `id` in `map`. */
const rowOf = (map: Uint8Array, id: StripId): Buffer => {
  const r = stripRect(id);
  return Buffer.from(map.subarray(r.v0 * SIZE * SIZE * 4, r.v1 * SIZE * SIZE * 4));
};
const strip = (id: StripId): number => regionAt(0.5, (stripRect(id).v0 + stripRect(id).v1) / 2);

const restoreMaterials = materialSnapshot();
afterAll(restoreMaterials);

describe('lazySheet', () => {
  const whole = paintTrimSheet(recipe, []);

  it('refuses a bad recipe when it is made, not when it is first read', () => {
    expect(() => lazySheet({ ...recipe, size: 500 as 512 }, [])).toThrow(/T3D_/);
  });

  it('paints only the regions asked for, the same texels as in the whole sheet', () => {
    const lazy = lazySheet(recipe, []);
    const maps = paintedRegions(lazy, [strip('oak')]);
    for (const m of MAPS) {
      expect(rowOf(maps[m], 'oak').equals(rowOf(whole[m], 'oak'))).toBe(true);
      expect(rowOf(maps[m], 'brick').equals(rowOf(whole[m], 'brick'))).toBe(false);
    }
  });

  it('is the whole sheet once read, whatever was painted before and in what order', () => {
    const cell = CELLS[3] ?? CELLS[0];
    if (!cell) throw new Error('no cells');
    const r = cellRect(cell);
    const lazy = lazySheet(recipe, []);
    paintedRegions(lazy, [regionAt((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2), strip('iron')]);
    paintedRegions(lazy, [strip('plain'), strip('iron')]);
    expect(same(lazy, whole)).toBe(true);
    expect(same({ ...lazySheet(recipe, []) }, whole)).toBe(true);
    expect(same(structuredClone(lazySheet(recipe, [])), whole)).toBe(true);
  });

  it("keeps an asset's own material though its definition is gone when the rest is painted", () => {
    resetMaterials();
    const id = defineMaterial({ id: 'lazy_slate', roughness: 0.7, albedo: '#405060', row: 2 });
    const want = paintTrimSheet(recipe, ['lazy_slate']);
    expect(rowOf(want.albedo, id).equals(rowOf(whole.albedo, id))).toBe(false);
    const mine = sheetWith(['lazy_slate'], recipe);
    resetMaterials();
    expect(same(mine, want)).toBe(true);
  });

  it("keeps the cells it was made with when the caller's map changes before they are painted", () => {
    const cell = CELLS[0];
    if (!cell) throw new Error('no cells');
    const flat = (albedo: readonly [number, number, number]) =>
      ({ kind: 'flat', scaleMetres: 1, roughness: 0.5, albedo }) as const;
    const cells = { [cell]: flat([0.8, 0.1, 0.1]) };
    const want = paintTrimSheet({ ...recipe, cells }, []);
    const lazy = lazySheet({ ...recipe, cells }, []);
    cells[cell] = flat([0.1, 0.1, 0.8]);
    expect(same(lazy, want)).toBe(true);
  });

  it('throws every time a region that cannot be painted is asked for, never a blank one', () => {
    const cell = CELLS[0];
    if (!cell) throw new Error('no cells');
    const r = cellRect(cell);
    const at = [regionAt((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2)];
    const bad = { ...recipe, cells: { [cell]: { image: new Uint8Array([1, 2, 3]) } } };
    for (const lazy of [lazySheet(bad, []), lazySheet(bad, [], lazySheet(bad, []))]) {
      expect(() => paintedRegions(lazy, at)).toThrow('T3D_RECIPE_INVALID');
      expect(() => paintedRegions(lazy, at)).toThrow('T3D_RECIPE_INVALID');
      expect(() => lazy.albedo).toThrow('T3D_RECIPE_INVALID');
    }
  });

  it('gives a hand-built sheet back as it is', () => {
    expect(paintedRegions(whole, [])).toBe(whole);
  });
});
