// How a row of the trim sheet is written into files, so that it keeps its colour from afar. An engine
// averages the sheet for a distant view: from the mip level on in which a row is under two texels
// tall, it blends with its neighbours. Asphalt (linear 0.07) beside white rows (0.8) turned as pale
// as they are. So a dark or coloured row is stored brighter, about as bright and grey as the rest,
// and the GLB's vertex colours carry the difference: texel ÷ raise, COLOR_0 × raise. Close up the
// product is what it was; far away every row blends with its like, and the vertex colour still tells
// what it is. The raise is a fact about the material alone: a GLB and a sheet that never met agree
// on it. For the built-ins it is written down (raise-table.ts); for a project material it is measured
// on a small canonical paint, the same whatever size the sheet has.

import { createRng, type Vec3 } from '../core/index.ts';
import { createCanvas } from './paint/canvas.ts';
import { DEFAULT_SHEET } from './paint/default-sheet.ts';
import { cavityOcclusion, packAlbedo } from './paint/orm.ts';
import { SRGB_TO_LINEAR } from './paint/srgb.ts';
import { paintStrip } from './paint/strip.ts';
import type { StripRecipe } from './paint/types.ts';

/** Per linear channel, 0 to 1: what a row's texels are divided by and its vertex colours times. */
export type Raise = Vec3;

/** The mean a row is raised to when its brightest texel allows: about the mean of a whole sheet. */
export const RAISED_MEAN = 0.5;
/** Room above the brightest texel measured: a larger sheet shows finer, brighter detail. */
const ROOM = 1.1;
/** A row whose every channel would change less than this stays as it is, and so do its GLBs' bytes. */
const NEAR = 0.8;

/** The raise of a row with these texels, linear; undefined: it is light and grey enough. */
export function raiseFor(mean: Vec3, max: Vec3): Raise | undefined {
  const most = Math.min(...mean.map((m, c) => (max[c] ? m / max[c] : 1))) / ROOM;
  // Black where it is seen and light where it is cut away: nothing to divide by.
  if (most <= 0) return undefined;
  // One mean for all three channels: seen from afar the row loses no hue, only some brightness.
  const to = Math.min(most, Math.max(RAISED_MEAN, ...mean));
  const [r = 1, g = 1, b = 1] = mean.map((m) => Math.min(1, Math.ceil((m / to) * 1e4) / 1e4));
  return Math.min(r, g, b) >= NEAR ? undefined : [r, g, b];
}

/** Mean and maximum of RGBA8 sRGB texels, linear. The mean is that of the opaque ones, if any. */
export function texelRange(rgba: Uint8Array): { mean: Vec3; max: Vec3 } {
  const sum = [0, 0, 0, 0, 0, 0];
  const max: [number, number, number] = [0, 0, 0];
  let [n, opaque] = [0, 0];
  for (let i = 0; i < rgba.length; i += 4) {
    const seen = (rgba[i + 3] ?? 0) > 127;
    n++;
    if (seen) opaque++;
    for (const c of [0, 1, 2] as const) {
      const v = SRGB_TO_LINEAR[rgba[i + c] ?? 0] ?? 0;
      sum[c] = (sum[c] ?? 0) + v;
      if (seen) sum[c + 3] = (sum[c + 3] ?? 0) + v;
      if (v > max[c]) max[c] = v;
    }
  }
  const [from, count] = opaque ? [3, opaque] : [0, Math.max(1, n)];
  const mean = (c: number): number => (sum[from + c] ?? 0) / count;
  return { mean: [mean(0), mean(1), mean(2)], max };
}

/** Across and tall, in texels: a strip row of the canonical paint, a 1024² sheet's. */
const [WIDE, TALL] = [512, 32];

/**
 * Where marks finer than those texels are looked for: upright lines on the first, lying ones on the
 * second. Prime numbers, so that marks at a round distance do not all fall between two texels: ticks
 * every 25 cm of a 4 m strip stand 32 of the 512 columns apart, and none was seen.
 */
const SCANS = [
  [4093, 7],
  [61, 127],
] as const;

/** The albedo of project material `id`, painted small, always with the house seed. */
export function canonicalAlbedo(
  id: string,
  recipe: StripRecipe,
  spanMetres: number,
  [wide, tall]: readonly [number, number] = [WIDE, TALL],
): Uint8Array {
  const c = createCanvas(wide, tall, spanMetres, recipe.scaleMetres, true);
  const seed = createRng(DEFAULT_SHEET.seed).fork(id).int(0, 0x7fffffff);
  paintStrip(c, recipe, seed, `strips.${id}`);
  return packAlbedo(c, cavityOcclusion(c));
}

const measured = new WeakMap<StripRecipe, { readonly raise: Raise | undefined }>();

/**
 * The raise of a project material. A strip made from an image set has none: its bytes come from a
 * cache that a machine which only compiles need not have.
 */
export function materialRaise(
  id: string,
  recipe: StripRecipe,
  spanMetres: number,
): Raise | undefined {
  if (recipe.texture) return undefined;
  const known = measured.get(recipe);
  if (known) return known.raise;
  const { mean, max } = texelRange(canonicalAlbedo(id, recipe, spanMetres));
  let raise = raiseFor(mean, max);
  // A row that is raised loses what is brighter than the raise: there a fine bright mark must be known.
  if (raise) {
    const seen = SCANS.map((s) => texelRange(canonicalAlbedo(id, recipe, spanMetres, s)).max);
    const most = ([0, 1, 2] as const).map((c) => Math.max(max[c], ...seen.map((m) => m[c])));
    raise = raiseFor(mean, [most[0] ?? 1, most[1] ?? 1, most[2] ?? 1]);
  }
  measured.set(recipe, { raise });
  return raise;
}
