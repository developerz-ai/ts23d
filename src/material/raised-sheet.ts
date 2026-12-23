// The trim sheet as files hold it: the albedo of every raised row divided by its raise (raise.ts),
// what no material lies on in the same grey, normal and ORM as they were. Whoever writes a sheet
// for a GLB writes this one (export/textures.ts, `t3d build`); whoever draws from the compiled asset
// reads the sheet as painted. `raisesOf` says what each region of a sheet was divided by: the GLB
// writer multiplies vertex colours by the same. A region somebody repainted brighter than the
// written-down raise allows is not raised at all, so a sheet never loses its highlights.

import { Ts23dError } from '../core/index.ts';
import { hasShippedBuiltins, paintedRegions, repainted } from './lazy-sheet.ts';
import { flatMap } from './paint/compose.ts';
import { DEFAULT_SHEET } from './paint/default-sheet.ts';
import { linearToSrgbByte, SRGB_TO_LINEAR } from './paint/srgb.ts';
import type { PaintedSheet } from './paint/types.ts';
import { projectRowsOf } from './project-rows.ts';
import { materialRaise, RAISED_MEAN, type Raise } from './raise.ts';
import { RAISES } from './raise-table.ts';
import { CELL_ROWS, cellRegion, REGIONS, SHEET_CELLS } from './regions.ts';
import {
  CELLS,
  STRIP_H,
  STRIP_ROWS,
  STRIPS,
  type StripId,
  spanOf,
  stripRow,
} from './trim-sheet.ts';

/** What each region of a sheet is divided by, and vertex colours on it times. */
export interface Raises {
  /** Of a region (`regionAt`); undefined: as painted. */
  at(region: number): Raise | undefined;
  /** Equal for sheets that raise alike. */
  readonly key: string;
}

/** Built-in rows and cells by their region. */
const BUILT_IN = new Map<number, Raise>(
  [
    ...STRIPS.map((id, row) => [id, row] as const),
    ...CELLS.map((id) => [id, cellRegion(id)] as const),
  ].flatMap(([id, region]) => {
    const raise = RAISES[id];
    return raise ? [[region, raise] as const] : [];
  }),
);

const together = (project: ReadonlyMap<number, Raise | undefined>): Raises => ({
  at: (region) => (project.has(region) ? project.get(region) : BUILT_IN.get(region)),
  key: JSON.stringify([...project].filter(([, raise]) => raise)),
});

/** The raises of a sheet that holds the project materials `ids`, whoever paints it, whenever. */
export function raisesFor(ids: readonly string[]): Raises {
  return together(
    new Map(
      ids.map((id) => {
        const recipe = DEFAULT_SHEET.strips[id as StripId];
        if (!recipe)
          throw new Ts23dError('T3D_MATERIAL_UNKNOWN', {
            cause: `a GLB maps onto material '${id}', which is not defined any more, so its colours cannot be written`,
            fix: `keep defineMaterial({ id: '${id}', ... }) loaded until the GLB is written`,
          });
        return [stripRow(id), materialRaise(id, recipe, spanOf(id))] as const;
      }),
    ),
  );
}

/** The ranges of bytes that hold a region in a map of a `size`² sheet, line by line. */
function linesOf(region: number, size: number): (readonly [from: number, to: number])[] {
  const row = Math.round(size * STRIP_H);
  const cell = region - STRIP_ROWS;
  const wide = cell < 0 ? size : size / SHEET_CELLS;
  const tall = cell < 0 ? row : (size - STRIP_ROWS * row) / CELL_ROWS;
  const x = cell < 0 ? 0 : (cell % SHEET_CELLS) * wide;
  const y = cell < 0 ? region * row : STRIP_ROWS * row + Math.floor(cell / SHEET_CELLS) * tall;
  return Array.from({ length: tall }, (_, i) => {
    const from = ((y + i) * size + x) * 4;
    return [from, from + wide * 4] as const;
  });
}

/** So much of a region may be brighter than its raise allows: single sparks of a finer paint. */
const SPARKS = 0.005;

/** Whether the texels of a region stay at 1 or below when divided by `raise`. */
function fits(albedo: Uint8Array, size: number, region: number, raise: Raise): boolean {
  const lines = linesOf(region, size);
  const most = raise.map((f) => linearToSrgbByte(f));
  let over = 0;
  for (const [from, to] of lines)
    for (let i = from; i < to; i += 4) if (most.some((m, c) => (albedo[i + c] ?? 0) > m)) over++;
  const [from, to] = lines[0] ?? [0, 0];
  return over <= ((lines.length * (to - from)) / 4) * SPARKS;
}

const raises = new WeakMap<PaintedSheet, Raises>();
let byHand = 0;

/** What `raisedSheet(sheet)` divided each region of `sheet` by; also of the raised sheet itself. */
export function raisesOf(sheet: PaintedSheet): Raises {
  const known = raises.get(sheet);
  if (known) return known;
  const project = projectRowsOf(sheet) ?? [];
  const house = together(
    new Map(project.map((p) => [p.row, materialRaise(p.id, p.recipe, p.span)] as const)),
  );
  const made = hasShippedBuiltins(sheet) ? house : checked(sheet, house);
  raises.set(sheet, made);
  return made;
}

/** `house` where the texels of `sheet` fit it: some of its regions are not the library's own. */
function checked(sheet: PaintedSheet, house: Raises): Raises {
  const found = new Map<number, Raise | undefined>();
  return {
    at(region) {
      const raise = house.at(region);
      if (raise && !found.has(region)) {
        const { albedo } = paintedRegions(sheet, [region]);
        found.set(region, fits(albedo, sheet.size, region, raise) ? raise : undefined);
      }
      return raise && found.get(region);
    },
    key: `sheet ${++byHand}`,
  };
}

/** sRGB byte → that of the texel divided by `f`. What is all black takes the grey of the others:
 *  its vertex colours are 0. */
const divided = (f: number): Uint8Array =>
  Uint8Array.from(SRGB_TO_LINEAR, (v) => linearToSrgbByte(f > 0 ? v / f : RAISED_MEAN));

/** A region of `from` as files hold it. */
function raiseRegion(
  from: Uint8Array,
  to: Uint8Array,
  size: number,
  region: number,
  raise: Raise | undefined,
): void {
  if (!raise) {
    for (const [a, b] of linesOf(region, size)) to.set(from.subarray(a, b), a);
    return;
  }
  const [r, g, b] = raise.map(divided) as [Uint8Array, Uint8Array, Uint8Array];
  for (const [start, end] of linesOf(region, size))
    for (let i = start; i < end; i += 4) {
      to[i] = r[from[i] ?? 0] ?? 0;
      to[i + 1] = g[from[i + 1] ?? 0] ?? 0;
      to[i + 2] = b[from[i + 2] ?? 0] ?? 0;
      to[i + 3] = from[i + 3] ?? 0;
    }
}

const CELL_REGIONS = new Set(CELLS.map(cellRegion));

/** The regions of `sheet` no material lies on, white as painted: that would only make the average
 *  paler. Of a sheet painted by hand nobody knows any. */
function unused(sheet: PaintedSheet): Set<number> {
  const project = projectRowsOf(sheet);
  const held = new Set(project?.map((p) => p.row));
  const free = (r: number): boolean =>
    r < STRIP_ROWS ? r >= STRIPS.length && !held.has(r) : !CELL_REGIONS.has(r);
  return new Set(project ? Array.from({ length: REGIONS }, (_, r) => r).filter(free) : []);
}

const raised = new WeakMap<PaintedSheet, PaintedSheet>();

/**
 * `sheet` as it goes into files, beside GLBs whose vertex colours are raised to match (every GLB this
 * library writes). Painted region by region like `sheet`, and once per sheet; raising twice changes
 * nothing. `sheetPngs` and `toGlb({ sheet })` do this themselves: ask for it only to hand the raw
 * maps to an engine.
 */
export function raisedSheet(sheet: PaintedSheet): PaintedSheet {
  const known = raised.get(sheet);
  if (known) return known;
  const { size } = sheet;
  const by = raisesOf(sheet);
  // The grey all rows are raised to, for the regions nothing is painted on.
  const grey = linearToSrgbByte(RAISED_MEAN);
  const albedo = flatMap(size, [grey, grey, grey, 255]);
  const done = unused(sheet);
  const strips = Array.from({ length: STRIP_ROWS - STRIPS.length }, (_, i) => STRIPS.length + i);
  const paint = (regions: Iterable<number>) => {
    const wanted = [...regions, ...strips].filter((r) => !done.has(r));
    const from = paintedRegions(sheet, wanted);
    for (const r of wanted) {
      raiseRegion(from.albedo, albedo, size, r, by.at(r));
      done.add(r);
    }
    return { albedo, normal: from.normal, orm: from.orm };
  };
  const made = repainted(sheet, paint);
  raised.set(sheet, made);
  raised.set(made, made);
  raises.set(made, by);
  return made;
}
