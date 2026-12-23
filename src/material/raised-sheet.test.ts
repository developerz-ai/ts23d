// The sheet as files hold it: texel × vertex colour is what it was, on every strip and cell and at
// every size; a row painted brighter than its raise allows, by hand or by an override, is left alone;
// what is not raised keeps its bytes.

import { afterAll, describe, expect, it } from 'bun:test';
import { sheetWith } from './asset-sheet.ts';
import { builtinMaterialsOnly, defineMaterial } from './define.ts';
import { DEFAULT_SHEET, type PaintedSheet, paintTrimSheet } from './generator.ts';
import { paintedRegions } from './lazy-sheet.ts';
import { linearToSrgbByte, SRGB_TO_LINEAR } from './paint/srgb.ts';
import { RAISES } from './raise-table.ts';
import { raisedSheet, raisesFor, raisesOf } from './raised-sheet.ts';
import { cellRegion, REGIONS } from './regions.ts';
import { CELLS, cellRect, STRIP_ROWS, STRIPS, stripRow } from './trim-sheet.ts';

afterAll(builtinMaterialsOnly());
const MOSS_WALL = defineMaterial({
  id: 'raise_moss_wall',
  kind: 'noise',
  roughness: 0.9,
  albedo: '#1d2b10',
  albedo2: '#4a3a22',
});
const WHITE = defineMaterial({
  id: 'raise_white',
  kind: 'flat',
  roughness: 0.5,
  albedo: '#ffffff',
  row: 13,
});
const RED = defineMaterial({
  id: 'raise_red',
  kind: 'flat',
  roughness: 0.5,
  albedo: '#ff0000',
  row: 12,
});

const lin = (v: number | undefined): number => SRGB_TO_LINEAR[v ?? 0] ?? 0;

/** Texels of `region` whose product with a white vertex on it is more than one step off. */
function off(sheet: PaintedSheet, region: number): number {
  const { size } = sheet;
  const [was, is] = [sheet, raisedSheet(sheet)].map((s) => paintedRegions(s, [region]).albedo);
  const raise = raisesOf(sheet).at(region) ?? [1, 1, 1];
  const row = size / 64;
  const cell = CELLS.find((id) => cellRegion(id) === region);
  const r = cell ? cellRect(cell) : { u0: 0, u1: 1, v0: region / 64, v1: (region + 1) / 64 };
  expect(row).toBeGreaterThan(7);
  let n = 0;
  for (let y = r.v0 * size; y < r.v1 * size; y++)
    for (let x = r.u0 * size; x < r.u1 * size; x++) {
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        // As a file holds the vertex colour: unorm16.
        const f = Math.round((raise[c] ?? 1) * 65535) / 65535;
        if (Math.abs(linearToSrgbByte(lin(is?.[i + c]) * f) - (was?.[i + c] ?? 0)) > 1) n++;
      }
      if (is?.[i + 3] !== was?.[i + 3]) n++;
    }
  return n;
}

const named = (region: number): string =>
  STRIPS[region] ?? CELLS.find((id) => cellRegion(id) === region) ?? `row ${region}`;

let defined = 0;

describe('a raised sheet times the raised vertex colour', () => {
  for (const size of [512, 1024] as const)
    it(`is the painted sheet, on every strip and cell at ${size}²`, () => {
      const sheet = sheetWith([MOSS_WALL, RED, WHITE], { ...DEFAULT_SHEET, size });
      const wrong: string[] = [];
      for (const region of [
        ...STRIPS.keys(),
        ...[MOSS_WALL, RED, WHITE].map(stripRow),
        ...CELLS.map(cellRegion),
      ]) {
        const n = off(sheet, region);
        if (n > 0) wrong.push(`${named(region)}: ${n}`);
      }
      expect(wrong).toEqual([]);
    });

  it('raises the dark and the coloured, and a pure colour into grey', () => {
    const by = raisesFor([MOSS_WALL, RED, WHITE]);
    expect(Object.keys(RAISES).length).toBeGreaterThan(30);
    expect(by.at(stripRow('asphalt'))?.[0]).toBeLessThan(0.3);
    expect(by.at(stripRow(MOSS_WALL))?.[2]).toBeLessThan(0.1);
    expect(by.at(stripRow(RED))).toEqual([1, 0, 0]);
    for (const light of ['plain', 'brick', 'snow', WHITE])
      expect(by.at(stripRow(light))).toBeUndefined();
    expect(by.key).toBe(
      raisesOf(sheetWith([MOSS_WALL, RED, WHITE], { ...DEFAULT_SHEET, size: 512 })).key,
    );
  });
});

it('leaves a light row, normal and ORM as they are, and fills what holds nothing with grey', () => {
  const sheet = sheetWith([WHITE], { ...DEFAULT_SHEET, size: 512 });
  const up = raisedSheet(sheet);
  const row = (s: PaintedSheet, r: number) =>
    s.albedo.subarray(r * 8 * 512 * 4, (r + 1) * 8 * 512 * 4);
  for (const id of ['plain', 'brick', WHITE])
    expect(row(up, stripRow(id))).toEqual(row(sheet, stripRow(id)));
  expect(up.normal).toEqual(sheet.normal);
  expect(up.orm).toEqual(sheet.orm);
  expect([...row(up, stripRow(WHITE) - 1).subarray(0, 4)]).toEqual([188, 188, 188, 255]);
  expect(raisedSheet(up)).toBe(up);
  expect(raisesOf(up)).toBe(raisesOf(sheet));
});

describe('a sheet somebody painted otherwise', () => {
  const pale = { kind: 'flat', scaleMetres: 1, roughness: 0.5, albedo: [0.9, 0.9, 0.9] } as const;
  const own = {
    ...DEFAULT_SHEET,
    size: 512,
    strips: { ...DEFAULT_SHEET.strips, asphalt: pale },
  } as const;

  it('keeps a built-in row its raise would clip, and raises the rest', () => {
    for (const sheet of [sheetWith([], own), paintTrimSheet(own, [])]) {
      expect(raisesOf(sheet).at(stripRow('asphalt'))).toBeUndefined();
      expect(raisesOf(sheet).at(stripRow('rubber'))).toEqual(raisesFor([]).at(stripRow('rubber')));
      expect(off(sheet, stripRow('asphalt'))).toBe(0);
    }
    expect(raisesOf(sheetWith([], own)).key).not.toBe(raisesFor([]).key);
  });

  it('takes a sheet of plain bytes as it is where it is bright', () => {
    const map = new Uint8Array(512 * 512 * 4).fill(255);
    const sheet: PaintedSheet = { size: 512, albedo: map, normal: map, orm: map };
    expect(raisedSheet(sheet).albedo).toEqual(map);
    for (let r = 0; r < REGIONS; r++) expect(raisesOf(sheet).at(r)).toBeUndefined();
    expect(REGIONS).toBeGreaterThan(STRIP_ROWS);
  });
});

it('is measured from what was painted, also when the definition is gone', () => {
  const sheet = sheetWith([MOSS_WALL], { ...DEFAULT_SHEET, size: 512 });
  const by = raisesFor([MOSS_WALL]).at(stripRow(MOSS_WALL));
  const row = stripRow(MOSS_WALL);
  const back = builtinMaterialsOnly();
  try {
    expect(raisesOf(sheet).at(row)).toEqual(by as never);
    expect(() => raisesFor([MOSS_WALL])).toThrow('T3D_MATERIAL_UNKNOWN');
  } finally {
    back();
  }
});

// Ticks every 25 cm of a 4 m strip fell between the columns of the small paint the raise is measured on:
// the row was raised as if it were all black, and the ticks were cut off at the brightness of the ground.
describe('fine bright marks on a dark material of a project', () => {
  const marked = (id: string, on: (x: number, y: number) => boolean) =>
    defineMaterial({
      id,
      roughness: 0.6,
      albedo: [0.02, 0.02, 0.02],
      albedo2: [0.8, 0.8, 0.8],
      scaleMetres: 0.2,
      spanMetres: 4,
      paint: (s, kit) =>
        kit.each((i, x, y) => {
          if (on(x, y)) s.mix[i] = 1;
        }),
    });
  it.each([
    ['ticks of 4 mm', (x: number) => Math.abs((x % 0.25) - 0.125) < 0.002],
    ['ticks of 1.5 mm', (x: number) => Math.abs((x % 0.25) - 0.125) < 0.00075],
    ['a lying line of 4 mm', (_: number, y: number) => Math.abs(y - 0.1) < 0.002],
    ['one tick in all', (x: number) => Math.abs(x - 1.2345) < 0.002],
  ] as const)('%s keep their brightness', (_, on) => {
    const id = marked(`marked_${defined++}`, on);
    for (const size of [1024, 4096] as const) {
      const sheet = sheetWith([id], { ...DEFAULT_SHEET, size });
      const row = stripRow(id);
      const max = (texels: Uint8Array): number => {
        let most = 0;
        for (let i = row * (size / 64) * size * 4; i < (row + 1) * (size / 64) * size * 4; i += 4)
          most = Math.max(most, SRGB_TO_LINEAR[texels[i] ?? 0] ?? 0);
        return most;
      };
      const raise = raisesOf(sheet).at(row)?.[0] ?? 1;
      const seen = max(paintedRegions(raisedSheet(sheet), [row]).albedo) * raise;
      expect(Math.abs(seen - max(paintedRegions(sheet, [row]).albedo))).toBeLessThan(0.02);
    }
  });
});
