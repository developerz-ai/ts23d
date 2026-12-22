// Leaf, needle and hair cards as the contact sheet cuts them: the hero's own test (filtered alpha of
// the coverage-keeping mips against ALPHA_CUT, at the level the card's footprint picks), on texels as
// fine as the hero's. The preview sheet is 512², a leaf cell 32 texels wide on it: enough for a mean
// colour, but a card drawn larger than that showed each texel as a square and fell apart into tiles.
// Only the regions the cards sample are painted at the finer size, a few cells of a sheet.

import type { CompiledAsset } from '../core/index.ts';
import { type PaintedSheet, regionsSampled } from '../material/index.ts';
import type { Mip } from './mips.ts';
import { sheetMips } from './sheet-mips.ts';

export interface Cutouts {
  /** Edge of the sheet the cards are cut from, texels. */
  readonly size: number;
  /** Its linear albedo (alpha-weighted, coverage-keeping) mips, filled where cards sample them. */
  readonly albedo: readonly Mip[];
}

const finer = new WeakMap<PaintedSheet, () => PaintedSheet>();

/** Say which sheet cards are cut from where `small` is drawn: the same materials, more texels. */
export function cutFrom(small: PaintedSheet, fine: () => PaintedSheet): PaintedSheet {
  finer.set(small, fine);
  return small;
}

/** What the cutout cards of `assets` are cut from; undefined when they have none. */
export function cutoutsOf(
  sheet: PaintedSheet,
  assets: readonly CompiledAsset[],
): Cutouts | undefined {
  const cards = assets
    .map((a) => ({
      ...a,
      parts: a.parts.filter((p) => p.surface === 'cutout' && p.mesh && !p.textures),
    }))
    .filter((a) => a.parts.length > 0);
  if (cards.length === 0) return undefined;
  const fine = finer.get(sheet)?.() ?? sheet;
  return { size: fine.size, albedo: sheetMips(fine, 'albedo', regionsSampled(cards)) };
}
