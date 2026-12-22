// <out>/trim_sheet_owners.json: what the shared trim sheet beside it shows. `rows` is atlas row →
// material, so a later run never paints over a row an earlier run's GLBs still map onto (D340).
// `texels` is a hash of what was painted (per project row, `base` for the built-in rest), so a run
// can tell an up-to-date sheet from one whose material was edited since: the ids alone cannot, and
// GLBs kept showing the old colours. A row without texels was written by a version that did not
// record them: what it shows is not known.

import { join } from 'node:path';
import type { Ts23dError } from '../core/index.ts';
import { type PaintedSheet, STRIP_H, STRIP_ROWS, STRIPS } from '../material/index.ts';
import { usage } from './flags.ts';
import type { FileToWrite } from './write-file.ts';

const FILE = 'trim_sheet_owners.json';

/** The size while the maps are being replaced by ones of another size: it fits no run, so whatever a
 *  stopped one left is painted again. */
export const RESIZING = -1;

export interface Owners {
  /** Pixels across; 0: nothing recorded; or RESIZING. */
  readonly size: number;
  readonly rows: ReadonlyMap<number, string>;
  /** Row number or `base` → hash of its texels. */
  readonly texels: ReadonlyMap<string, string>;
}

/** Bytes of one strip row in one map of a `size`² sheet. */
export const rowBytes = (size: number): number => Math.round(size * STRIP_H) * size * 4;

/** Hashes of `sheet`'s texels: one per project row in `rows`, and `base` for all built-in ones. */
export function texelsOf(sheet: PaintedSheet, rows: readonly number[]): Map<string, string> {
  const bytes = rowBytes(sheet.size);
  const maps = [sheet.albedo, sheet.normal, sheet.orm];
  const hash = (from: number, to?: number, seed = 0n): bigint =>
    maps.reduce(
      (h, m) => BigInt(Bun.hash(m.subarray(from, to === undefined ? undefined : to), h)),
      seed,
    );
  const text = (h: bigint): string => h.toString(16);
  // The project rows sit between the built-in strips and the cells.
  const base = hash(STRIP_ROWS * bytes, undefined, hash(0, STRIPS.length * bytes));
  return new Map([
    ['base', text(base)],
    ...rows.map((r) => [String(r), text(hash(r * bytes, (r + 1) * bytes))] as const),
  ]);
}

/** What an earlier run left in `out`; a malformed file is refused, since guessing repaints rows. */
export async function readOwners(out: string): Promise<Owners> {
  const path = join(out, FILE);
  const file = Bun.file(path);
  if (!(await file.exists())) return { size: 0, rows: new Map(), texels: new Map() };
  const bad = (cause: string): Ts23dError =>
    usage(
      `${path} ${cause}`,
      `delete ${out} (or just ${FILE} and the trim_sheet_*.png beside it) and rebuild every asset in it`,
    );
  let parsed: unknown;
  try {
    parsed = await file.json();
  } catch (e) {
    throw bad(`is not JSON: ${String(e)}`);
  }
  const { size, rows, texels } = (parsed ?? {}) as Record<string, unknown>;
  if (typeof size !== 'number' || typeof rows !== 'object' || rows === null)
    throw bad('needs { size: number, rows: { "<row>": "<material id>" } }');
  const byRow = new Map<number, string>();
  for (const [row, id] of Object.entries(rows)) {
    if (!/^\d+$/.test(row) || typeof id !== 'string') throw bad(`has a bad row '${row}'`);
    byRow.set(Number(row), id);
  }
  const hashes = Object.entries(texels ?? {}).filter((e): e is [string, string] => {
    if (typeof e[1] !== 'string') throw bad(`has bad texels for '${e[0]}'`);
    return true;
  });
  return { size, rows: byRow, texels: new Map(hashes) };
}

export function ownersFile(out: string, o: Owners): FileToWrite {
  const rows = Object.fromEntries([...o.rows].sort((a, b) => a[0] - b[0]));
  const texels = Object.fromEntries([...o.texels].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  return [join(out, FILE), `${JSON.stringify({ size: o.size, rows, texels }, null, 2)}\n`];
}
