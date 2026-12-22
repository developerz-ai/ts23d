// Contact sheet: ONE PNG, six labelled orthographic views on a metre grid. Built for an agent's
// eyes — one image read shows proportions from every side, so it fixes the right thing first.
//   row 1: 3/4 FRONT · FRONT (+X) · SIDE (-Y)
//   row 2: TOP · 3/4 REAR · FAR LOD (`far`, else the asset itself; labelled with the LOD drawn)
// Colour is Lambert over vertex colour, interpolated per pixel with the smooth normal; pass
// `sheet` for the hero's base colour (trim-sheet albedo sampled per pixel × vertex colour,
// see-through glass). Axis views share one scale (the largest span); a
// 3/4 view widens to its projected bounds so a cube's corners are not cut off.

import { type CompiledAsset, cross, dot, encodePng, sub, type Vec3 } from '../core/index.ts';
import { checkSheetFor, type PaintedSheet, regionsSampled } from '../material/index.ts';
import { drawText } from './font.ts';
import { checkPixels } from './options.ts';
import {
  drawAsset,
  fillPixels,
  line,
  orthoCamera,
  type Target,
  unit,
  type View,
  worldParts,
} from './raster.ts';
import { cutoutsOf } from './sheet-cutouts.ts';
import { sheetTones } from './sheet-tones.ts';

export const VIEWS: readonly View[] = [
  { label: '3/4 FRONT', dir: [-1, 0.8, -0.6], up: [0, 0, 1] },
  { label: 'FRONT +X', dir: [-1, 0, 0], up: [0, 0, 1] },
  { label: 'SIDE -Y', dir: [0, 1, 0], up: [0, 0, 1] },
  { label: 'TOP', dir: [0, 0, -1], up: [1, 0, 0] },
  { label: '3/4 REAR', dir: [1, -0.8, -0.6], up: [0, 0, 1] },
  { label: 'FAR LOD2', dir: [-1, 0.8, -0.6], up: [0, 0, 1] },
];

export function bounds(asset: CompiledAsset): {
  centre: Vec3;
  extent: number;
  min: Vec3;
  max: Vec3;
} {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const m of worldParts(asset)) {
    for (let i = 0; i < m.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = m.positions[i + k] ?? 0;
        min[k] = Math.min(min[k] ?? 0, v);
        max[k] = Math.max(max[k] ?? 0, v);
      }
    }
  }
  const lo: Vec3 = [min[0] ?? 0, min[1] ?? 0, min[2] ?? 0];
  const hi: Vec3 = [max[0] ?? 0, max[1] ?? 0, max[2] ?? 0];
  const extent = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.1);
  return {
    centre: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    extent,
    min: lo,
    max: hi,
  };
}

/** Width and height of the box as `view` sees it, metres: the asset shows no more than this. */
export function viewSpan(
  view: View,
  b: Pick<ReturnType<typeof bounds>, 'centre' | 'min' | 'max'>,
): [number, number] {
  const f = unit(view.dir);
  const r = unit(cross(f, view.up));
  const u = cross(r, f);
  const span: [number, number] = [0, 0];
  for (let i = 0; i < 8; i++) {
    const d = sub(
      [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]],
      b.centre,
    );
    span[0] = Math.max(span[0], 2 * Math.abs(dot(d, r)));
    span[1] = Math.max(span[1], 2 * Math.abs(dot(d, u)));
  }
  return span;
}

/** Extent for `view`: the shared largest span, or the projected bounds when that is wider. */
const viewExtent = (view: View, b: ReturnType<typeof bounds>): number =>
  Math.max(b.extent, ...viewSpan(view, b));

const gridStep = (extent: number): number =>
  [0.1, 0.5, 1, 5, 10, 50, 100].find((s) => extent / s <= 24) ?? 100;

export interface SheetOptions {
  /** Edge of each of the six square views in pixels, 16–2048. Default 400. */
  readonly cell?: number;
  /** The far view's asset — compile the same recipe at LOD 2 and pass it here. */
  readonly far?: CompiledAsset;
  /**
   * The painted trim sheet. With it the panels show the hero's base colour (the strip's mean
   * albedo × vertex colour) and see-through parts blended over what is behind; without it,
   * vertex colour only, every part opaque. Paint it for the asset (`previewSheet(asset)` does).
   */
  readonly sheet?: PaintedSheet;
}

/** The sheet's mean colours, after refusing a sheet painted before one of `assets`' materials. */
export function tonesFor(
  sheet: PaintedSheet,
  assets: readonly CompiledAsset[],
): ReturnType<typeof sheetTones> {
  checkSheetFor(sheet, assets);
  return sheetTones(sheet, regionsSampled(assets), cutoutsOf(sheet, assets));
}

/** The six cell labels; the sixth names the LOD actually drawn there. */
export function sheetLabels(asset: CompiledAsset, o: SheetOptions = {}): string[] {
  return VIEWS.map((v, i) => (i === 5 ? `FAR LOD${(o.far ?? asset).lod}` : v.label));
}

export function contactSheet(asset: CompiledAsset, o: SheetOptions = {}): Uint8Array {
  const cell = checkPixels('contact sheet cell', o.cell ?? 400, 16, 2048, 'pass cell: 400');
  const width = cell * 3;
  const height = cell * 2 + 40;
  const px = new Uint8Array(width * height * 4).fill(255);
  const b = bounds(asset);
  const step = gridStep(b.extent);
  const labels = sheetLabels(asset, o);
  const tones = o.sheet ? tonesFor(o.sheet, o.far ? [asset, o.far] : [asset]) : undefined;
  VIEWS.forEach((view, i) => {
    const t: Target = {
      px: new Uint8Array(cell * cell * 4),
      depth: new Float32Array(cell * cell).fill(Infinity),
      width: cell,
      height: cell,
    };
    fillPixels(t.px, [238, 240, 243]);
    const cam = orthoCamera(view, b.centre, viewExtent(view, b), cell);
    drawAsset(t, cam, i === 5 && o.far ? o.far : asset, tones);
    const g0 = Math.floor(Math.min(b.min[0], b.min[1]) / step - 1) * step;
    const g1 = Math.ceil(Math.max(b.max[0], b.max[1]) / step + 1) * step;
    for (let g = g0; g <= g1 + 1e-9; g += step) {
      line(t, cam.project([g, g0, 0]), cam.project([g, g1, 0]), [190, 196, 204]);
      line(t, cam.project([g0, g, 0]), cam.project([g1, g, 0]), [190, 196, 204]);
    }
    const ox = (i % 3) * cell;
    const oy = 40 + Math.floor(i / 3) * cell;
    for (let y = 0; y < cell; y++)
      px.set(t.px.subarray(y * cell * 4, (y + 1) * cell * 4), ((oy + y) * width + ox) * 4);
    drawText(px, width, ox + 8, oy + 8, labels[i] ?? view.label, 3, [40, 44, 52]);
  });
  const dims = `${asset.name}  ${(b.max[0] - b.min[0]).toFixed(1)}X${(b.max[1] - b.min[1]).toFixed(1)}X${(b.max[2] - b.min[2]).toFixed(1)}M  GRID ${step}M  LOD${asset.lod}`;
  drawText(px, width, 10, 10, dims, 4, [20, 22, 26]);
  return encodePng(width, height, px);
}
