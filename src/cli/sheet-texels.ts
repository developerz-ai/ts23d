// What a trim sheet shows, by its texels. A project material is a function: its source text says
// nothing about the constants it closes over, so two sheets are the same only when their texels
// are. The project rows are cheap to paint and are hashed for every asset; the built-in rest is
// seconds of painting, and one hash for all of it (`base`).

import type { SheetMap } from '../export/index.ts';
import { STRIP_H, STRIP_ROWS, STRIPS } from '../material/index.ts';

export type Maps = Readonly<Record<SheetMap, Uint8Array>>;

const text = (h: bigint): string => h.toString(16);
const hash = ({ albedo, normal, orm }: Maps, from: number, to?: number, seed = 0n): bigint =>
  [albedo, normal, orm].reduce((h, m) => BigInt(Bun.hash(m.subarray(from, to), h)), seed);

/** Bytes of one strip row in one map of a `size`² sheet. */
export const rowBytes = (size: number): number => Math.round(size * STRIP_H) * size * 4;

/** The rows between the built-in strips and the cells: where project materials lie. */
export const PROJECT_ROWS: readonly number[] = Array.from(
  { length: STRIP_ROWS - STRIPS.length },
  (_, i) => STRIPS.length + i,
);

/** Row number → hash of its texels. */
export const rowTexels = (maps: Maps, size: number, rows: readonly number[]): Map<string, string> =>
  new Map(
    rows.map((r) => [String(r), text(hash(maps, r * rowBytes(size), (r + 1) * rowBytes(size)))]),
  );

/** Hash of every built-in strip and cell. */
export const baseTexels = (maps: Maps, size: number): string =>
  text(
    hash(
      maps,
      STRIP_ROWS * rowBytes(size),
      undefined,
      hash(maps, 0, STRIPS.length * rowBytes(size)),
    ),
  );

/** Copy `rows` of `from` onto `to`. */
export function layRows(to: Maps, from: Maps, size: number, rows: readonly number[]): void {
  const bytes = rowBytes(size);
  for (const m of ['albedo', 'normal', 'orm'] as const)
    for (const r of rows) to[m].set(from[m].subarray(r * bytes, (r + 1) * bytes), r * bytes);
}
