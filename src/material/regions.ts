// Which regions of the trim sheet an asset can sample: strip rows (0…55, `v / STRIP_H`) and cells
// (56…87, two rows of 16). A renderer needs only those painted (lazy-sheet.ts), and an asset maps
// onto a handful of the 59 a sheet holds. Every region a triangle's UVs span counts, with a hair's
// width around them: interpolating three corners on a row's edge may round onto either side of it.

import type { CompiledAsset, Mesh } from '../core/index.ts';
import { type Compiled, listOf } from './asset-materials.ts';
import { type CellId, cellRect, STRIP_H, STRIP_ROWS } from './trim-sheet.ts';

/** Cells per sheet row, in the rows above the strips. */
export const SHEET_CELLS = 16;
export const CELL_ROWS = Math.round((1 - STRIP_ROWS * STRIP_H) * SHEET_CELLS);
export const REGIONS = STRIP_ROWS + CELL_ROWS * SHEET_CELLS;
const CELL_V0 = STRIP_ROWS * STRIP_H;
/** Far above the rounding of an interpolated UV, far below a texel. */
const HAIR = 1e-6;
/** Columns counted one by one end here: up to it the rounding of an interpolated U stays below HAIR. */
const FAR_COLUMN = 1_048_576;

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The region holding (u, v): V below the sheet reads its first row, above it the top cells. */
export function regionAt(u: number, v: number): number {
  const row = Math.max(0, Math.floor(v / STRIP_H));
  if (row < STRIP_ROWS) return row;
  const cell = clamp(Math.floor((v - CELL_V0) * SHEET_CELLS), 0, CELL_ROWS - 1);
  // A hair below a whole number, `u − floor(u)` rounds to 1: the first cell of the row, as sampled.
  const col = Math.floor((u - Math.floor(u)) * SHEET_CELLS) % SHEET_CELLS;
  return STRIP_ROWS + cell * SHEET_CELLS + col;
}

/** The region of a cell. */
export function cellRegion(id: CellId): number {
  const r = cellRect(id);
  return regionAt((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
}

function mark({ uvs, indices }: Mesh, hit: Uint8Array): void {
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = (indices[t] ?? 0) * 2;
    const b = (indices[t + 1] ?? 0) * 2;
    const c = (indices[t + 2] ?? 0) * 2;
    const va = uvs[a + 1] ?? 0;
    const vb = uvs[b + 1] ?? 0;
    const vc = uvs[c + 1] ?? 0;
    const v0 = Math.min(va, vb, vc) - HAIR;
    const v1 = Math.max(va, vb, vc) + HAIR;
    const top = Math.min(STRIP_ROWS - 1, Math.floor(v1 / STRIP_H));
    for (let r = Math.max(0, Math.floor(v0 / STRIP_H)); r <= top; r++) hit[r] = 1;
    if (v1 < 0) hit[0] = 1;
    if (v1 < CELL_V0) continue;
    const u0 = Math.min(uvs[a] ?? 0, uvs[b] ?? 0, uvs[c] ?? 0) - HAIR;
    const u1 = Math.max(uvs[a] ?? 0, uvs[b] ?? 0, uvs[c] ?? 0) + HAIR;
    const [first, last] = [Math.floor(u0 * SHEET_CELLS), Math.floor(u1 * SHEET_CELLS)];
    // So far out the steps between numbers grow past HAIR: such a U may land in any column.
    const exact = Math.max(-first, last) < FAR_COLUMN;
    const c0 = exact ? first : 0;
    const cells = exact ? Math.min(last - first, SHEET_CELLS - 1) : SHEET_CELLS - 1;
    const r0 = clamp(Math.floor((v0 - CELL_V0) * SHEET_CELLS), 0, CELL_ROWS - 1);
    const r1 = clamp(Math.floor((v1 - CELL_V0) * SHEET_CELLS), 0, CELL_ROWS - 1);
    for (let r = r0; r <= r1; r++)
      for (let k = 0; k <= cells; k++)
        hit[
          STRIP_ROWS + r * SHEET_CELLS + ((((c0 + k) % SHEET_CELLS) + SHEET_CELLS) % SHEET_CELLS)
        ] = 1;
  }
}

const memo = new WeakMap<CompiledAsset, readonly number[]>();

/** The regions of the sheet `assets` sample, ascending. Parts with their own textures use none. */
export function regionsSampled(assets: Compiled): readonly number[] {
  const all = new Set<number>();
  for (const asset of listOf(assets)) {
    let mine = memo.get(asset);
    if (!mine) {
      const hit = new Uint8Array(REGIONS);
      for (const p of asset.parts) if (p.mesh && !p.textures) mark(p.mesh, hit);
      mine = Array.from(hit.keys()).filter((r) => hit[r] === 1);
      memo.set(asset, mine);
    }
    for (const r of mine) all.add(r);
  }
  return [...all].sort((a, b) => a - b);
}
