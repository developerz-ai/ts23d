// What a texture comes to from afar, for lod-colour.ts: a strip of the trim sheet its mean
// (it repeats along U, and at the size where LODs switch a pixel covers many of its texels), a
// cell its own texel, cut away or not, and a part's own texture set the texel of a small copy.

import { type CompiledAsset, dmath, OPTICS, type TextureSet, worldMeshes } from '../core/index.ts';
import {
  DEFAULT_SHEET,
  decodePng,
  type PaintedSheet,
  paintedRegions,
  regionAt,
  regionsSampled,
  STRIP_H,
  STRIP_ROWS,
  sheetFor,
} from '../material/index.ts';
import type { Drawn } from './lod-colour-raster.ts';

/** Linear RGB at (u, v) into `out`; false where nothing is drawn there. */
export type Tone = (u: number, v: number, out: Float32Array) => boolean;

/** Edge of the sheet, texels: the contact sheet's, so that a build paints it once. */
const SIZE = 512;
/** Alpha at which a cutout is drawn (the GLB's `alphaCutoff`), as a byte. */
const CUT = 128;
/** Longest edge of the copy a texture set is read from, texels. */
const SMALL = 256;

/** sRGB byte → linear. */
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : dmath.pow((v + 0.055) / 1.055, 2.4);
});

/** Mean linear colour of row `r` of the sheet, 3 floats; white when nothing is painted there. */
function rowMean(texels: Uint8Array, size: number, r: number): readonly number[] {
  const sum = [0, 0, 0];
  let w = 0;
  for (
    let i = Math.floor(r * STRIP_H * size) * size * 4;
    i < (r + 1) * STRIP_H * size * size * 4;
    i += 4
  ) {
    const a = texels[i + 3] ?? 0;
    for (let q = 0; q < 3; q++) sum[q] = (sum[q] ?? 0) + (LINEAR[texels[i + q] ?? 0] ?? 0) * a;
    w += a;
  }
  return w > 0 ? sum.map((v) => v / w) : [1, 1, 1];
}

/** The trim sheet, painted where `regions` lie. Only a cutout card is cut where alpha says so. */
function sheetTone(sheet: PaintedSheet, regions: readonly number[]): (cutout: boolean) => Tone {
  const { size } = sheet;
  const texels = paintedRegions(sheet, regions).albedo;
  const means = new Map<number, readonly number[]>();
  return (cutout) => (u, v, out) => {
    const r = regionAt(u, v);
    if (r < STRIP_ROWS) {
      const mean = means.get(r) ?? rowMean(texels, size, r);
      means.set(r, mean);
      out.set(mean);
      return true;
    }
    const x = Math.min(size - 1, Math.floor((u - Math.floor(u)) * size));
    const y = Math.min(size - 1, Math.max(0, Math.floor(v * size)));
    const i = (y * size + x) * 4;
    if (cutout && (texels[i + 3] ?? 255) < CUT) return false;
    for (let q = 0; q < 3; q++) out[q] = LINEAR[texels[i + q] ?? 255] ?? 1;
    return true;
  };
}

interface Small {
  readonly width: number;
  readonly height: number;
  /** Linear RGB weighted by alpha, and alpha 0–1. */
  readonly data: Float32Array;
}
const copies = new WeakMap<TextureSet, Small>();

/** The set's albedo, boxed down by whole texels. */
function smallOf(set: TextureSet): Small {
  const hit = copies.get(set);
  if (hit) return hit;
  const img = decodePng(set.albedo);
  const by = Math.max(1, Math.ceil(Math.max(img.width, img.height) / SMALL));
  const [width, height] = [Math.ceil(img.width / by), Math.ceil(img.height / by)];
  const data = new Float32Array(width * height * 4);
  const count = new Uint16Array(width * height);
  for (let y = 0, i = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++, i += 4) {
      const k = Math.floor(y / by) * width + Math.floor(x / by);
      const a = (img.data[i + 3] ?? 255) / 255;
      for (let q = 0; q < 3; q++)
        data[k * 4 + q] = (data[k * 4 + q] ?? 0) + (LINEAR[img.data[i + q] ?? 0] ?? 0) * a;
      data[k * 4 + 3] = (data[k * 4 + 3] ?? 0) + a;
      count[k] = (count[k] ?? 0) + 1;
    }
  for (let k = 0; k < count.length; k++) {
    const a = data[k * 4 + 3] ?? 0;
    for (let q = 0; q < 3; q++) data[k * 4 + q] = a > 0 ? (data[k * 4 + q] ?? 0) / a : 1;
    data[k * 4 + 3] = a / (count[k] || 1);
  }
  const small = { width, height, data };
  copies.set(set, small);
  return small;
}

function setTone(set: TextureSet, cutout: boolean): Tone {
  const { width, height, data } = smallOf(set);
  return (u, v, out) => {
    const x = Math.min(width - 1, Math.max(0, Math.floor(u * width)));
    const y = Math.min(height - 1, Math.max(0, Math.floor(v * height)));
    const i = (y * width + x) * 4;
    if (cutout && (data[i + 3] ?? 1) < 0.5) return false;
    for (let q = 0; q < 3; q++) out[q] = data[i + q] ?? 1;
    return true;
  };
}

/** The parts of each LOD with what they are drawn with. One sheet for all of them. */
export function drawnOf(lods: readonly CompiledAsset[]): Drawn[][] {
  const onSheet = lods.some((a) => a.parts.some((p) => p.mesh && !p.textures));
  const toneOf = onSheet
    ? sheetTone(sheetFor(lods, { ...DEFAULT_SHEET, size: SIZE }), regionsSampled(lods))
    : undefined;
  return lods.map((a) => {
    const world = worldMeshes(a.parts);
    return a.parts.flatMap((p): Drawn[] => {
      const mesh = world.get(p.name);
      const cutout = p.surface === 'cutout';
      const tone = p.textures ? setTone(p.textures, cutout) : toneOf?.(cutout);
      if (!mesh || !tone || mesh.indices.length === 0) return [];
      const s = p.surface ?? 'opaque';
      const look = s === 'opaque' || s === 'cutout' ? s : (a.optics?.[s] ?? OPTICS[s]).alpha;
      return [{ name: p.name, mesh, tone, look }];
    });
  });
}
