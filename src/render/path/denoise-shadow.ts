// The floor's shadow ratio, smoothed over the pixels that saw the floor. It is smooth by nature, so
// it gets its own à-trous passes with a gentle absolute tolerance that halves each pass (a hard
// luminance stop leaves dark rims along the penumbra). Most of any floor is unshadowed: a pixel at
// 1 whose taps are all at 1 stays exactly 1, so a pass first marks what is not and skips the rest.

import { dmath } from '../../core/index.ts';
import { sharedF32, sharedU8 } from '../shared.ts';
import { K5 } from './denoise.ts';
import { overRows, type Step } from './steps.ts';

/** What the steps hand each other. */
export interface ShadowLayers {
  readonly ratio: readonly [Float32Array, Float32Array];
  /** 1 where a tap of the row's five (holes and all) sees shadow. */
  readonly shaded: Uint8Array;
}

export const shadowLayers = (width: number, height: number): ShadowLayers => ({
  ratio: [sharedF32(width * height), sharedF32(width * height)],
  shaded: sharedU8(width * height),
});

const PASSES = 4;
const TOL = 0.35;

/** Marks the pixels of rows y0…y1 with a shadowed floor pixel among their row's five taps. */
function mark(
  W: number,
  cur: Float32Array,
  seen: Float32Array,
  step: number,
  out: Uint8Array,
  y0: number,
  y1: number,
): void {
  out.fill(0, y0 * W, y1 * W);
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if ((seen[p] ?? 0) <= 0 || cur[p] === 1) continue;
      for (let k = -2; k <= 2; k++) {
        const xx = x + k * step;
        if (xx >= 0 && xx < W) out[y * W + xx] = 1;
      }
    }
}

/** One pass over rows y0…y1. */
function smooth(
  W: number,
  H: number,
  cur: Float32Array,
  next: Float32Array,
  seen: Float32Array,
  shaded: Uint8Array,
  step: number,
  tol: number,
  y0: number,
  y1: number,
): void {
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const vp = cur[p] ?? 1;
      let near = 0;
      for (let j = -2; j <= 2; j++) {
        const yy = y + j * step;
        if (yy >= 0 && yy < H) near |= shaded[yy * W + x] ?? 0;
      }
      if ((seen[p] ?? 0) <= 0 || near === 0) {
        next[p] = vp;
        continue;
      }
      let s = 0;
      let ws = 0;
      for (let j = -2; j <= 2; j++) {
        const yy = y + j * step;
        if (yy < 0 || yy >= H) continue;
        for (let k = -2; k <= 2; k++) {
          const xx = x + k * step;
          if (xx < 0 || xx >= W) continue;
          const q = yy * W + xx;
          const sq = seen[q] ?? 0;
          if (sq <= 0) continue;
          const d = ((cur[q] ?? 1) - vp) / tol;
          const w = (K5[j * 5 + k + 12] ?? 0) * sq * dmath.exp(-d * d);
          s += (cur[q] ?? 1) * w;
          ws += w;
        }
      }
      next[p] = s / ws;
    }
}

/**
 * The filter as steps over rows, and the layer that holds the result. `ratio` is the film's shadow
 * ratio, `seen` its floor share: pixels that never saw the floor keep their ratio (1).
 */
export function shadowSteps(
  width: number,
  height: number,
  ratio: Float32Array,
  seen: Float32Array,
  l: ShadowLayers,
): { readonly steps: readonly Step[]; readonly out: Float32Array } {
  const steps: Step[] = [];
  let cur = ratio;
  for (let pass = 0; pass < PASSES; pass++) {
    const from = cur;
    const to = l.ratio[pass % 2 === 0 ? 0 : 1];
    const step = 1 << pass;
    steps.push(
      overRows(height, (y0, y1) => mark(width, from, seen, step, l.shaded, y0, y1)),
      overRows(height, (y0, y1) =>
        smooth(width, height, from, to, seen, l.shaded, step, TOL / step, y0, y1),
      ),
    );
    cur = to;
  }
  return { steps, out: cur };
}
