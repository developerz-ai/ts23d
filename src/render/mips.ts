// Box-filtered float mip chains of RGBA8 maps, filled whole or one rectangle at a time. Albedo mips
// are cutout-safe (alpha-mips.ts): thin strands stay strands instead of eroding away.

import { halveCutout, keepCoverage } from './alpha-mips.ts';
import { sharedF32 } from './shared.ts';

/** One level of a mip chain. */
export interface Mip {
  readonly size: number;
  /** 4 floats per texel, in shared memory (shared.ts). */
  readonly data: Float32Array;
}

/** Texels x0…x1, y0…y1 (ends excluded) of a chain's top level. */
export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** Byte `v` of channel `c` as the chain stores it. */
export type Decode = (c: number, v: number) => number;

/** Every level of a `size`² chain, down to 4² or the last whole size (100, 50, 25), all zero. */
export function blankChain(size: number): Mip[] {
  const out: Mip[] = [{ size, data: sharedF32(size * size * 4) }];
  for (let s = size / 2; Number.isInteger(s) && (out.at(-1)?.size ?? 0) > 4; s /= 2)
    out.push({ size: s, data: sharedF32(s * s * 4) });
  return out;
}

/**
 * Decode `at` of `src` into the top level and filter it down as far as it is a texel or more tall
 * and wide; `cutout` keeps alpha-tested coverage. `at` is the whole map, or a power-of-two block.
 */
export function fillChain(
  mips: readonly Mip[],
  src: Uint8Array,
  decode: Decode,
  cutout: boolean,
  at: Rect,
): void {
  const [top] = mips;
  if (!top) return;
  const lut = new Float32Array(4 * 256).map((_, i) => decode(i >> 8, i & 255));
  for (let y = at.y0; y < at.y1; y++)
    for (let i = (y * top.size + at.x0) * 4; i < (y * top.size + at.x1) * 4; i++)
      top.data[i] = lut[((i & 3) << 8) + (src[i] ?? 0)] ?? 0;
  for (let k = 1; k < mips.length; k++) {
    const from = mips[k - 1];
    const to = mips[k];
    const f = 1 / (1 << k);
    const r = { x0: at.x0 * f, y0: at.y0 * f, x1: at.x1 * f, y1: at.y1 * f };
    if (!from || !to || r.x1 - r.x0 < 1 || r.y1 - r.y0 < 1) break;
    (cutout ? halveCutout : halve)(from, to, r);
  }
  if (cutout) keepCoverage(mips, at);
}

/** Fill `r` of level `to`: the mean of each 2 × 2 block of `from`, channel by channel. */
function halve(from: Mip, to: Mip, r: Rect): void {
  const p = from.data;
  const d = to.data;
  const row = from.size * 4;
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++)
      for (let c = 0; c < 4; c++) {
        const a = 2 * y * row + x * 8 + c;
        const b = a + row;
        d[(y * to.size + x) * 4 + c] =
          ((p[a] ?? 0) + (p[a + 4] ?? 0) + (p[b] ?? 0) + (p[b + 4] ?? 0)) * 0.25;
      }
}

/** RGBA8 → its whole mip chain; `cutout` keeps alpha-tested coverage. */
export function chain(src: Uint8Array, size: number, decode: Decode, cutout = false): Mip[] {
  const mips = blankChain(size);
  fillChain(mips, src, decode, cutout, { x0: 0, y0: 0, x1: size, y1: size });
  return mips;
}
