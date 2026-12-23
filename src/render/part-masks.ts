// Part-ID masks: every pixel names the part in front (z-buffered), rendered from any camera that
// projects to pixels — the orthographic contact-sheet cameras or a concept image's solved camera
// (camera-solve.ts). Split-part generation (finish/split-parts.ts) crops the concept per part with
// them; masks are also what the silhouette sheet and per-part texture projection read.

import type { CompiledAsset } from '../core/index.ts';
import { layerOf, tieOf } from './layer.ts';
import { type Camera, worldParts } from './raster.ts';
import { fill, projectAll } from './raster-fill.ts';

export interface PartMasks {
  readonly width: number;
  readonly height: number;
  /** Part index per pixel into `parts`, −1 = background. */
  readonly ids: Int16Array;
  readonly parts: readonly string[];
}

export function partMasks(
  asset: CompiledAsset,
  cam: Camera,
  width: number,
  height: number,
): PartMasks {
  const ids = new Int16Array(width * height).fill(-1);
  const meshes = worldParts(asset);
  const layer = layerOf(new Float32Array(width * height).fill(Infinity), tieOf(cam, meshes));
  meshes.forEach((m, id) => {
    const P = projectAll(cam, m.positions);
    for (let i = 0; i < m.indices.length; i += 3)
      fill(
        layer,
        width,
        height,
        P,
        m.indices[i] ?? 0,
        m.indices[i + 1] ?? 0,
        m.indices[i + 2] ?? 0,
        (k) => {
          ids[k] = id;
          return true;
        },
      );
  });
  return { width, height, ids, parts: meshes.map((m) => m.name) };
}

/** Pixel box [x0, y0, x1, y1] (inclusive) of a part's mask grown by `margin` × its size, or null. */
export function partBox(
  m: PartMasks,
  part: string,
  margin = 0.1,
): readonly [number, number, number, number] | null {
  const id = m.parts.indexOf(part);
  let [x0, y0, x1, y1] = [m.width, m.height, -1, -1];
  for (let k = 0; k < m.ids.length; k++)
    if (m.ids[k] === id) {
      const x = k % m.width;
      const y = Math.floor(k / m.width);
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  if (id < 0 || x1 < 0) return null;
  const gx = Math.round((x1 - x0 + 1) * margin);
  const gy = Math.round((y1 - y0 + 1) * margin);
  return [
    Math.max(0, x0 - gx),
    Math.max(0, y0 - gy),
    Math.min(m.width - 1, x1 + gx),
    Math.min(m.height - 1, y1 + gy),
  ];
}
