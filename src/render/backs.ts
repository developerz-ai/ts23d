// `backs.png` of the review pack: the sheet's five views (columns) at every LOD (rows) as an engine
// culls them. Fronts are grey, a back is magenta, one declared open (`gaps … open: true`) is blue;
// under each panel stand the share of undeclared backs and the part with most of them. Our other
// renders draw both sides of a face, so this is the one picture that shows what a game leaves out.
// The pixels are those the `backs` gate counts (`core/backs.ts`).

import {
  BACKS_LIMIT,
  type BackMap,
  type BackView,
  backMap,
  type CompiledAsset,
  encodePng,
  type Lod,
  SHEET_EYES,
  Ts23dError,
} from '../core/index.ts';
import { drawText, fitScale, textWidth } from './font.ts';
import { fillPixels } from './raster.ts';

/** The shares of one LOD. */
export interface LodBacks {
  readonly lod: Lod;
  readonly views: readonly BackView[];
}

/** Edge of a panel: the longer side of a map. */
const CELL = 480;
/** Room for the caption under a panel, pixels. */
const FOOT = 40;
const PAPER = [238, 240, 243] as const;
const INK = [40, 44, 52] as const;
const MAGENTA = [255, 0, 200] as const;
const BLUE = [40, 120, 255] as const;
/** The caption of a view over the limit. */
const OVER = [200, 0, 150] as const;

/**
 * Light on a pixel, 0.35–1, from the slope of the depth picture: enough to tell one face from the
 * next. A neighbour that lies on another surface makes the slope steep and draws the edge dark.
 */
function light(m: BackMap, k: number): number {
  const z = m.depth[k] ?? 0;
  const slope = (n: number): number => {
    const d = (m.depth[n] ?? Infinity) - z;
    return Number.isFinite(d) ? d / m.px : 0;
  };
  const dx = slope(k + 1);
  const dy = slope(k + m.width);
  // The lamp stands above the eye's left shoulder: (−0.3, −0.3, −1) in the picture's axes.
  const lit = Math.max(0, 1 + 0.3 * dx + 0.3 * dy);
  return Math.min(1, 0.35 + (0.65 * lit) / Math.sqrt(1.18 * (1 + dx * dx + dy * dy)));
}

/** Copy `m` into the middle of the panel whose corner is (left, top). */
function drawMap(px: Uint8Array, width: number, m: BackMap, left: number, top: number): void {
  const x0 = left + ((CELL - m.width) >> 1);
  const y0 = top + ((CELL - m.height) >> 1);
  for (let k = 0; k < m.back.length; k++) {
    if (m.depth[k] === Infinity) continue;
    const s = light(m, k);
    const [r, g, b] = m.back[k] === 1 ? MAGENTA : m.back[k] === 2 ? BLUE : [205, 208, 212];
    const x = x0 + (k % m.width);
    const y = y0 + Math.floor(k / m.width);
    // A back keeps its colour whatever its slope: it is what the eye has to find.
    const f = m.back[k] === 0 ? s : 0.8 + 0.2 * s;
    px.set([Math.round(r * f), Math.round(g * f), Math.round(b * f), 255], (y * width + x) * 4);
  }
}

/** The share of faults and the part with most of them; with no fault, the largest declared open. */
export const caption = (v: BackView): string => {
  const worst = v.parts.find((p) => p.why === undefined) ?? v.parts[0];
  const share = `${(v.share * 100).toFixed(1)}%`;
  return worst ? `${share} ${worst.part}${worst.why === undefined ? '' : ' (OPEN)'}` : share;
};

/** The picture over `lods`, best first, and the numbers behind it. */
export function backsSheet(lods: readonly CompiledAsset[]): {
  readonly png: Uint8Array;
  readonly backs: readonly LodBacks[];
} {
  if (lods.length === 0)
    throw new Ts23dError('T3D_RENDER_OPTIONS', {
      cause: 'backsSheet got no LOD to draw',
      fix: 'pass compile(asset, { lod }) results, best first: backsSheet([lod0, lod1, lod2])',
    });
  const width = CELL * SHEET_EYES.length;
  const row = CELL + FOOT;
  const height = row * lods.length;
  const px = new Uint8Array(width * height * 4);
  fillPixels(px, PAPER);
  const backs = lods.map((asset, r): LodBacks => {
    const views = SHEET_EYES.map((eye, i) => {
      const m = backMap(asset, eye, { size: CELL });
      drawMap(px, width, m, i * CELL, r * row);
      drawText(px, width, i * CELL + 8, r * row + 8, `LOD${asset.lod} ${m.view}`, 3, INK);
      const text = caption(m);
      const scale = fitScale(text, 4, CELL - 16);
      const x = i * CELL + ((CELL - textWidth(text, scale)) >> 1);
      drawText(px, width, x, r * row + CELL + 8, text, scale, m.share > BACKS_LIMIT ? OVER : INK);
      return { view: m.view, share: m.share, parts: m.parts };
    });
    return { lod: asset.lod, views };
  });
  return { png: encodePng(width, height, px), backs };
}
