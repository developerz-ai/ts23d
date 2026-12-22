// The path tracer's film: renders the image tile by tile (32 × 32, fixed row-major order; every
// pixel owns its seed and its slot, so tiles can run anywhere and merge by index), jitters each
// sample inside its pixel with the sampler's first dimensions, and stores two layers per pixel:
// the asset's radiance (with its albedo / normal guides and luminance variance for the denoiser) and the studio floor's
// shadow-catcher ratio with the shares of samples that saw floor and backdrop. develop.ts puts
// them together.

import { dmath } from '../../core/index.ts';
import type { PerspectiveCamera } from '../camera.ts';
import { fromSrgb } from '../lighting.ts';
import { sharedF32, sharedU8 } from '../shared.ts';
import { type Accum, type TraceParams, traceSample } from './integrator.ts';
import { pixelSeed, sample4 } from './sampler.ts';
import type { World } from './world.ts';

export const TILE = 32;

export interface Film {
  readonly width: number;
  readonly height: number;
  /** Asset radiance ÷ samples (coverage-weighted), 3 per pixel. */
  readonly color: Float32Array;
  /** Mean albedo and normal of the asset samples (0 where none hit), 3 per pixel. */
  readonly albedo: Float32Array;
  readonly normal: Float32Array;
  /**
   * Variance of the pixel's mean asset luminance (sample variance ÷ samples): how much of what
   * the pixel shows is noise. The denoiser smooths differences below it and keeps those above.
   * An upper bound: the Owen-scrambled Sobol mean moves less than this i.i.d. estimate says.
   * 0 at 1 sample per pixel (one sample has no spread): `spatialVariance` stands in there.
   */
  readonly variance: Float32Array;
  /** Floor shadow-catcher ratio (1 = unshadowed), and the floor / backdrop sample shares. */
  readonly shadow: Float32Array;
  readonly floor: Float32Array;
  readonly back: Float32Array;
  readonly mask: Uint8Array;
}

/** Studio backdrop (linear) at normalised screen (nx, ny), as the raster's resolve paints it. */
export function backdrop(nx: number, ny: number, out: Float64Array): void {
  const dx = (nx - 0.5) * 1.1;
  const dy = ny - 0.62;
  const fall = Math.min(1, dx * dx + dy * dy * 1.6);
  out[0] = fromSrgb(0.93 - 0.17 * fall);
  out[1] = fromSrgb(0.935 - 0.15 * fall);
  out[2] = fromSrgb(0.94 - 0.12 * fall);
}

/** An empty film, in shared memory: worker threads write their tiles straight into it. */
export const newFilm = (width: number, height: number): Film => ({
  width,
  height,
  color: sharedF32(width * height * 3),
  albedo: sharedF32(width * height * 3),
  normal: sharedF32(width * height * 3),
  variance: sharedF32(width * height),
  shadow: sharedF32(width * height),
  floor: sharedF32(width * height),
  back: sharedF32(width * height),
  mask: sharedU8(width * height),
});

/**
 * Per-pixel variance for a 1-sample film, where no pixel can measure its own: the luminance
 * spread over its 3 × 3 neighbourhood of asset pixels (each one an independent sample of nearly
 * the same surface; SVGF's spatial estimate). Real detail in the window counts as noise too, so it
 * errs toward smoothing, as one sample must. 0 where the asset is absent or alone. Writes rows
 * y0…y1 of `out` (default: all of a new layer).
 */
export function spatialVariance(
  f: Film,
  out: Float32Array = new Float32Array(f.width * f.height),
  y0 = 0,
  y1 = f.height,
): Float32Array {
  const { width: W, height: Hh } = f;
  const l = (q: number): number =>
    0.2126 * (f.color[q * 3] ?? 0) +
    0.7152 * (f.color[q * 3 + 1] ?? 0) +
    0.0722 * (f.color[q * 3 + 2] ?? 0);
  out.fill(0, y0 * W, y1 * W);
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      if (!f.mask[y * W + x]) continue;
      let n = 0;
      let s = 0;
      let s2 = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(Hh - 1, y + 1); j++)
        for (let k = Math.max(0, x - 1); k <= Math.min(W - 1, x + 1); k++) {
          const q = j * W + k;
          if (!f.mask[q]) continue;
          const v = l(q);
          n++;
          s += v;
          s2 += v * v;
        }
      if (n > 1) out[y * W + x] = Math.max(0, (s2 - (s * s) / n) / (n - 1));
    }
  return out;
}

const lum = (c: Float64Array): number =>
  0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);

const acc: Accum = {
  rad: new Float64Array(3),
  albedo: new Float64Array(3),
  normal: new Float64Array(3),
  floor: new Float64Array(2),
  floorN: 0,
  bgN: 0,
  hitN: 0,
};
const bg = new Float64Array(3);
const dir = new Float64Array(3);
const jit = new Float64Array(4);

/** Render tile number `tile` (row-major over the image) into `film`. */
export function renderTile(
  w: World,
  cam: PerspectiveCamera,
  film: Film,
  tile: number,
  spp: number,
  p: TraceParams,
  salt: number,
): void {
  const across = Math.ceil(film.width / TILE);
  const x0 = (tile % across) * TILE;
  const y0 = Math.floor(tile / across) * TILE;
  for (let y = y0; y < Math.min(film.height, y0 + TILE); y++)
    for (let x = x0; x < Math.min(film.width, x0 + TILE); x++)
      renderPixel(w, cam, film, x, y, spp, p, salt);
}

export const tileCount = (f: Film): number =>
  Math.ceil(f.width / TILE) * Math.ceil(f.height / TILE);

function renderPixel(
  w: World,
  cam: PerspectiveCamera,
  film: Film,
  x: number,
  y: number,
  spp: number,
  p: TraceParams,
  salt: number,
): void {
  acc.rad.fill(0);
  acc.albedo.fill(0);
  acc.normal.fill(0);
  acc.floor.fill(0);
  acc.floorN = 0;
  acc.bgN = 0;
  acc.hitN = 0;
  backdrop(x / film.width, y / film.height, bg);
  const seed = pixelSeed(x, y, film.width, salt);
  let before = 0;
  let m2 = 0;
  for (let i = 0; i < spp; i++) {
    sample4(seed, 0, i, jit);
    const sx = (x + (jit[0] ?? 0.5) - cam.cx) / cam.focal;
    const sy = -(y + (jit[1] ?? 0.5) - cam.cy) / cam.focal;
    for (let k = 0; k < 3; k++)
      dir[k] = (cam.f[k] ?? 0) + (cam.r[k] ?? 0) * sx + (cam.u[k] ?? 0) * sy;
    const l = dmath.hypot(dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? 0);
    for (let k = 0; k < 3; k++) dir[k] = (dir[k] ?? 0) / l;
    traceSample(w, cam.eye, dir, seed, i, p, bg, acc);
    const after = lum(acc.rad);
    m2 += (after - before) * (after - before);
    before = after;
  }
  const i = y * film.width + x;
  film.shadow[i] =
    (acc.floor[0] ?? 0) > 0 ? Math.min(1, (acc.floor[1] ?? 0) / (acc.floor[0] ?? 1)) : 1;
  film.floor[i] = acc.floorN / spp;
  film.back[i] = acc.bgN / spp;
  const hits = Math.max(1, acc.hitN);
  for (let k = 0; k < 3; k++) {
    film.color[i * 3 + k] = (acc.rad[k] ?? 0) / spp;
    film.albedo[i * 3 + k] = (acc.albedo[k] ?? 0) / hits;
    film.normal[i * 3 + k] = (acc.normal[k] ?? 0) / hits;
  }
  const mean = before / spp;
  film.variance[i] = spp > 1 ? Math.max(0, (m2 - spp * mean * mean) / (spp - 1)) / spp : 0;
  film.mask[i] = Math.round((acc.hitN / spp) * 255);
}
