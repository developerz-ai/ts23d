// What an engine leaves of a far crown. Our renderers rescale every mip's alpha to keep the leaf area
// (src/render/alpha-mips.ts); an engine that builds plain box mips from the exported PNG does not, and
// leaves thinner than a texel average under the alpha cut and vanish. A test asks here how much of a
// painted leaf's area is left, level by level.

import type { CompiledAsset } from '@developerz.ai/ts23d';
import {
  cellRect,
  DEFAULT_SHEET,
  type FoliageCellId,
  paintedRegions,
  regionAt,
  regionsSampled,
  STRIP_H,
  STRIP_ROWS,
  sheetFor,
} from '@developerz.ai/ts23d/material';

/** Edge of the exported sheet, texels. */
const SIZE = 2048;
const CUT = 0.5;

interface Window {
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
}

/** Share of the texels in `at` that pass the alpha cut, at mip 0 and each of `levels` box mips below. */
function shares(albedo: Uint8Array, at: Window, levels: number): number[] {
  let [w, h] = [at.w, at.h];
  let a = Float64Array.from(
    { length: w * h },
    (_, i) => (albedo[((at.y0 + Math.floor(i / w)) * SIZE + at.x0 + (i % w)) * 4 + 3] ?? 0) / 255,
  );
  const share = (): number => a.reduce((s, v) => s + (v >= CUT ? 1 : 0), 0) / a.length;
  const out = [share()];
  for (let k = 0; k < levels; k++) {
    const [from, fw] = [a, w];
    [w, h] = [w / 2, h / 2];
    a = Float64Array.from({ length: w * h }, (_, i) => {
      const j = 2 * Math.floor(i / w) * fw + 2 * (i % w);
      return (
        ((from[j] ?? 0) + (from[j + 1] ?? 0) + (from[j + fw] ?? 0) + (from[j + fw + 1] ?? 0)) / 4
      );
    });
    out.push(share());
  }
  return out;
}

const relative = (s: readonly number[]): number[] => s.slice(1).map((v) => v / (s[0] ?? 1));

/** Leaf area of a sheet cell at box mips 1, 2 and 3, as a share of the painted one. */
export function cellLeft(cell: FoliageCellId): number[] {
  const r = cellRect(cell);
  const at = { x0: r.u0 * SIZE, y0: r.v0 * SIZE, w: SIZE / 16, h: SIZE / 16 };
  const sheet = sheetFor([], { ...DEFAULT_SHEET, size: SIZE });
  const region = regionAt((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
  return relative(shares(paintedRegions(sheet, [region]).albedo, at, 3));
}

/** The same for the one painted strip the cutout part `leaves` of `asset` lies on. */
export function stripLeft(asset: CompiledAsset, leaves = 'leaves'): number[] {
  const cards = { ...asset, parts: asset.parts.filter((p) => p.name === leaves) };
  const [row, ...more] = regionsSampled(cards);
  if (row === undefined || more.length > 0 || row >= STRIP_ROWS)
    throw new RangeError(`'${leaves}' lies on regions ${[row, ...more].join()}, not on one strip`);
  const h = SIZE * STRIP_H;
  const { albedo } = paintedRegions(sheetFor(asset, { ...DEFAULT_SHEET, size: SIZE }), [row]);
  return relative(shares(albedo, { x0: 0, y0: row * h, w: SIZE, h }, 3));
}
