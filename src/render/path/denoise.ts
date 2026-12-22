// Edge-avoiding à-trous wavelet denoise of the path-traced asset, variance guided (Dammertz et
// al. 2010; Schied et al. 2017, SVGF). The asset's radiance is divided by its albedo (texture stays
// out of the filter), filtered with a 5 × 5 B3-spline kernel whose holes double each pass, then
// multiplied back. Two pixels mix when their normals and albedo agree and their lighting differs
// by no more than the noise the film measured there: the luminance stop is scaled by the pixel's
// own standard deviation (its variance pre-blurred 3 × 3, then carried through each pass), so
// shadow gaps between hair cards, groove occlusion and normal-map shading that stand above the
// noise survive, while flat noisy regions still flatten (D470, D471). The floor's shadow has its
// own filter (denoise-shadow.ts). Deterministic: + − × ÷, Math.sqrt and dmath.exp only.

import { dmath } from '../../core/index.ts';
import { sharedF32 } from '../shared.ts';
import { overRows, runAlone, type Step } from './steps.ts';

const H = [1 / 16, 1 / 4, 3 / 8, 1 / 4, 1 / 16];
/** The 5 × 5 B3-spline kernel, row by row. */
export const K5 = new Float64Array(25).map((_, i) => (H[Math.floor(i / 5)] ?? 0) * (H[i % 5] ?? 0));
const EPS = 0.02;
/** 3 × 3 binomial blur of the variance: one pixel's 16-sample estimate is itself noisy. */
const G3 = [1 / 4, 1 / 2, 1 / 4];

export interface DenoiseInput {
  readonly width: number;
  readonly height: number;
  /** Linear RGB, 3 floats per pixel. */
  readonly color: Float32Array;
  /** Albedo guide, 3 per pixel (0 where the asset is absent). */
  readonly albedo: Float32Array;
  /** Mean normal guide, 3 per pixel (0 where the asset is absent; shorter on mixed pixels). */
  readonly normal: Float32Array;
  /** Variance of each pixel's mean luminance (Film.variance), 1 per pixel. */
  readonly variance: Float32Array;
}

export interface DenoiseOptions {
  /** Passes (hole sizes 1, 2, 4, …). Default 5. */
  readonly passes?: number;
  /** Lighting differences of this many noise standard deviations mix with weight e⁻¹. Default 2.5. */
  readonly sigma?: number;
}

/** What the steps hand each other (shared memory: every member of a crew writes its own rows). */
export interface DenoiseLayers {
  /** Unit normals (0 = no surface: never mixed with anything). */
  readonly normal: Float32Array;
  /** The lighting (radiance ÷ albedo), its variance in the same units, before and after a pass. */
  readonly light: readonly [Float32Array, Float32Array];
  readonly vari: readonly [Float32Array, Float32Array];
  /** Luminance of the lighting, and the variance blurred. */
  readonly lum: Float32Array;
  readonly blurred: Float32Array;
}

export const denoiseLayers = (width: number, height: number): DenoiseLayers => {
  const n = width * height;
  return {
    normal: sharedF32(n * 3),
    light: [sharedF32(n * 3), sharedF32(n * 3)],
    vari: [sharedF32(n), sharedF32(n)],
    lum: sharedF32(n),
    blurred: sharedF32(n),
  };
};

const lumAt = (c: Float32Array, p: number): number =>
  0.2126 * (c[p] ?? 0) + 0.7152 * (c[p + 1] ?? 0) + 0.0722 * (c[p + 2] ?? 0);

/** Unit normals, lighting and lighting variance of pixels q0…q1. */
function demodulate(i: DenoiseInput, l: DenoiseLayers, q0: number, q1: number): void {
  const A = i.albedo;
  const N = i.normal;
  const [light] = l.light;
  const [vari] = l.vari;
  for (let q = q0; q < q1; q++) {
    const p = q * 3;
    const len = dmath.hypot(N[p] ?? 0, N[p + 1] ?? 0, N[p + 2] ?? 0);
    if (len >= 1e-6) for (let k = 0; k < 3; k++) l.normal[p + k] = (N[p + k] ?? 0) / len;
    for (let k = 0; k < 3; k++) light[p + k] = (i.color[p + k] ?? 0) / ((A[p + k] ?? 0) + EPS);
    // Radiance variance → lighting variance: × (lighting / radiance)², or ÷ albedo² when black.
    const lc = lumAt(i.color, p);
    const s = lc > 1e-9 ? lumAt(light, p) / lc : 1 / (lumAt(A, p) + EPS);
    vari[q] = (i.variance[q] ?? 0) * s * s;
  }
}

/** Variance blurred 3 × 3 over surface pixels (the centre's estimate steadied by its neighbours). */
function blurVariance(
  v: Float32Array,
  N: Float32Array,
  W: number,
  Hh: number,
  out: Float32Array,
  y0: number,
  y1: number,
): void {
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      let ws = 0;
      for (let j = -1; j <= 1; j++) {
        const yy = y + j;
        if (yy < 0 || yy >= Hh) continue;
        for (let k = -1; k <= 1; k++) {
          const xx = x + k;
          if (xx < 0 || xx >= W) continue;
          const q = yy * W + xx;
          if ((N[q * 3] ?? 0) === 0 && (N[q * 3 + 1] ?? 0) === 0 && (N[q * 3 + 2] ?? 0) === 0)
            continue;
          const w = (G3[j + 1] ?? 0) * (G3[k + 1] ?? 0);
          s += (v[q] ?? 0) * w;
          ws += w;
        }
      }
      out[y * W + x] = ws > 0 ? s / ws : (v[y * W + x] ?? 0);
    }
}

/** One à-trous pass over rows y0…y1: holes of `step`, from layer pair `from` to the other. */
function filter(
  i: DenoiseInput,
  l: DenoiseLayers,
  from: 0 | 1,
  step: number,
  sigma: number,
  y0: number,
  y1: number,
): void {
  const { width: W, height: Hh, albedo: A } = i;
  const { normal: N, lum, blurred } = l;
  const cur = l.light[from];
  const vcur = l.vari[from];
  const next = l.light[from === 0 ? 1 : 0];
  const vnext = l.vari[from === 0 ? 1 : 0];
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < W; x++) {
      const pi = y * W + x;
      const p = pi * 3;
      const nx = N[p] ?? 0;
      const ny = N[p + 1] ?? 0;
      const nz = N[p + 2] ?? 0;
      if (nx === 0 && ny === 0 && nz === 0) {
        next[p] = cur[p] ?? 0;
        next[p + 1] = cur[p + 1] ?? 0;
        next[p + 2] = cur[p + 2] ?? 0;
        vnext[pi] = vcur[pi] ?? 0;
        continue;
      }
      const a0 = A[p] ?? 0;
      const a1 = A[p + 1] ?? 0;
      const a2 = A[p + 2] ?? 0;
      const lp = lum[pi] ?? 0;
      // Tolerance: `sigma` noise deviations, plus 1 % of the level (a converged pixel still
      // carries float and tone-curve grain).
      const tol = sigma * Math.sqrt(blurred[pi] ?? 0) + 0.01 * lp + 1e-6;
      let r = 0;
      let g = 0;
      let b = 0;
      let sum = 0;
      let vsum = 0;
      for (let j = -2; j <= 2; j++) {
        const yy = y + j * step;
        if (yy < 0 || yy >= Hh) continue;
        for (let k = -2; k <= 2; k++) {
          const xx = x + k * step;
          if (xx < 0 || xx >= W) continue;
          const qi = yy * W + xx;
          const q = qi * 3;
          const nd = nx * (N[q] ?? 0) + ny * (N[q + 1] ?? 0) + nz * (N[q + 2] ?? 0);
          if (nd <= 0) continue;
          const da0 = a0 - (A[q] ?? 0);
          const da1 = a1 - (A[q + 1] ?? 0);
          const da2 = a2 - (A[q + 2] ?? 0);
          const dl = Math.abs(lp - (lum[qi] ?? 0)) / tol;
          const e = -(da0 * da0 + da1 * da1 + da2 * da2) / 0.004 - dl * dl;
          // exp(e) is 0: another material, or lighting far apart (most taps across an edge).
          if (e < -746) continue;
          let wn = nd * nd;
          wn *= wn;
          wn *= wn;
          wn *= wn;
          wn *= wn;
          wn *= wn;
          wn *= wn;
          const w = (K5[j * 5 + k + 12] ?? 0) * wn * dmath.exp(e);
          r += (cur[q] ?? 0) * w;
          g += (cur[q + 1] ?? 0) * w;
          b += (cur[q + 2] ?? 0) * w;
          sum += w;
          vsum += w * w * (vcur[qi] ?? 0);
        }
      }
      next[p] = r / sum;
      next[p + 1] = g / sum;
      next[p + 2] = b / sum;
      vnext[pi] = vsum / (sum * sum);
    }
}

/** The denoise as steps over rows, and the layer that holds the finished radiance after the last. */
export function denoiseSteps(
  i: DenoiseInput,
  l: DenoiseLayers,
  o: DenoiseOptions = {},
): { readonly steps: readonly Step[]; readonly out: Float32Array } {
  const { width: W, height: Hh, albedo: A } = i;
  const steps = [overRows(Hh, (y0, y1) => demodulate(i, l, y0 * W, y1 * W))];
  let from: 0 | 1 = 0;
  for (let pass = 0; pass < (o.passes ?? 5); pass++) {
    const at = from;
    steps.push(
      overRows(Hh, (y0, y1) => {
        const cur = l.light[at];
        for (let q = y0 * W; q < y1 * W; q++) l.lum[q] = lumAt(cur, q * 3);
        blurVariance(l.vari[at], l.normal, W, Hh, l.blurred, y0, y1);
      }),
      overRows(Hh, (y0, y1) => filter(i, l, at, 1 << pass, o.sigma ?? 2.5, y0, y1)),
    );
    from = from === 0 ? 1 : 0;
  }
  const out = l.light[from];
  steps.push(
    overRows(Hh, (y0, y1) => {
      for (let p = y0 * W * 3; p < y1 * W * 3; p++) out[p] = (out[p] ?? 0) * ((A[p] ?? 0) + EPS);
    }),
  );
  return { steps, out };
}

/** The denoised radiance, on this thread. */
export function denoise(i: DenoiseInput, o: DenoiseOptions = {}): Float32Array {
  const { steps, out } = denoiseSteps(i, denoiseLayers(i.width, i.height), o);
  runAlone(steps);
  return out;
}
