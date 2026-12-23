// The page paints only the rows of the trim sheet that its asset uses. Failure first: it painted all 59
// for every asset, and for those seconds a tree stood there as a heap of white paper.

import { expect, it } from 'bun:test';
import {
  builtinMaterialsOnly,
  DEFAULT_SHEET,
  paintedRegions,
  REGIONS,
  raisedSheet,
  regionsSampled,
  sheetFor,
  sheetWith,
} from '@developerz.ai/ts23d/material';
import { compiled } from '@developerz.ai/ts23d/testing';
import { oak } from '../../../recipes/oak/oak.ts';
import { defineOwn, rowsOf } from './sheet-rows.ts';

const SIZE = 512 as const;
const ROW = (SIZE / 64) * SIZE * 4;
const recipe = { ...DEFAULT_SHEET, size: SIZE };
const rowOf = (map: Uint8Array, r: number): number | bigint =>
  Bun.hash(map.subarray(r * ROW, (r + 1) * ROW));

it('holds every row the asset maps onto, as the sheet beside its GLB has it', () => {
  const asset = compiled(oak, 1);
  const regions = regionsSampled(asset);
  expect(regions.length).toBeLessThan(REGIONS / 4);
  const some = rowsOf(sheetFor(asset, recipe), regions);
  // The GLB's vertex colours are written for raised rows: on the rows as painted, bark came out black.
  const all = raisedSheet(sheetFor(asset, recipe));
  const [dark = 0] = regions;
  const painted = sheetFor(asset, recipe).albedo;
  expect(rowOf(some.albedo, dark)).not.toBe(rowOf(painted, dark));
  for (const map of ['albedo', 'normal', 'orm'] as const) {
    const whole = all[map]; // the first read paints the rest
    for (const r of regions.filter((x) => x < 56))
      expect([map, r, rowOf(some[map], r)]).toEqual([map, r, rowOf(whole, r)]);
  }
});

it('repeats a used row into the idle ones beside it, and leaves used neighbours alone', () => {
  const sheet = sheetWith([], recipe);
  const { albedo } = rowsOf(sheet, [3, 9, 10]);
  const at = (r: number) => rowOf(albedo, r);
  expect([at(2), at(4), at(8), at(11)]).toEqual([at(3), at(3), at(9), at(10)]);
  expect(at(9)).not.toBe(at(10));
  // A copy: the sheet that the worker keeps still has its own rows.
  const kept = paintedRegions(sheet, [2, 3]).albedo;
  expect(rowOf(kept, 2)).not.toBe(rowOf(kept, 3));
  expect(() => rowsOf(sheet, [0, 55, 60])).not.toThrow();
});

it('paints the hair of an asset that was never built here: the library defines it only in a build', () => {
  const back = builtinMaterialsOnly();
  try {
    expect(() => sheetWith(['hair_locks'], recipe)).toThrow('not defined');
    defineOwn(['hair_locks', 'fur_clumps']);
    expect(sheetWith(['hair_locks', 'fur_clumps'], recipe).strips).toEqual(
      expect.arrayContaining(['hair_locks', 'fur_clumps']),
    );
  } finally {
    back();
  }
});
