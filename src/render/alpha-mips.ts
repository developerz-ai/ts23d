// Cutout-safe albedo mips: colour is averaged alpha-weighted (empty texels don't bleach thin
// strands), and each mip's alpha is rescaled tile by tile so the share of texels passing the
// alpha test matches mip 0 — coverage-preserving alpha mips (Castaño, "Computing alpha mipmaps").
// Without it, 1-px strands at 40% coverage average to ~0.4 alpha and vanish at the 0.5 cut.

import type { Mip, Rect } from './mips.ts';

/** Alpha-test threshold of cutout surfaces (glTF `alphaCutoff` default). */
export const ALPHA_CUT = 0.5;
/** Side, in mip-0 texels, of the tiles whose alpha coverage each mip preserves. */
export const COVER_TILE = 64;
/** Least side of a tile in the mip's own texels. */
const LEAST = 4;
/**
 * Contrast about the cut applied to mips ≥ 1 after the rescale. Monotone, so texel coverage is
 * unchanged; it keeps bilinear filtering from pulling texels that sit just above the cut under it.
 */
const SHARPEN = 4;

/**
 * Fill `r` of level `to` of a cutout albedo: each 2 × 2 block's mean, its colour weighted by alpha
 * unless the block is all opaque or all empty.
 */
export function halveCutout(from: Mip, to: Mip, r: Rect): void {
  const p = from.data;
  const d = to.data;
  const row = from.size * 4;
  for (let y = r.y0; y < r.y1; y++)
    for (let x = r.x0; x < r.x1; x++) {
      const i = (y * to.size + x) * 4;
      const a = 2 * y * row + x * 8;
      const b = a + row;
      const w0 = p[a + 3] ?? 0;
      const w1 = p[a + 7] ?? 0;
      const w2 = p[b + 3] ?? 0;
      const w3 = p[b + 7] ?? 0;
      const sum = w0 + w1 + w2 + w3;
      d[i + 3] = sum * 0.25;
      if (sum === 4 || sum <= 0)
        for (let c = 0; c < 3; c++)
          d[i + c] =
            ((p[a + c] ?? 0) + (p[a + 4 + c] ?? 0) + (p[b + c] ?? 0) + (p[b + 4 + c] ?? 0)) * 0.25;
      else
        for (let c = 0; c < 3; c++)
          d[i + c] =
            ((p[a + c] ?? 0) * w0 +
              (p[a + 4 + c] ?? 0) * w1 +
              (p[b + c] ?? 0) * w2 +
              (p[b + 4 + c] ?? 0) * w3) /
            sum;
    }
}

/** Share of texels with alpha ≥ ALPHA_CUT in one mip (what an alpha test keeps). */
export function alphaCoverage(m: Mip): number {
  let n = 0;
  for (let i = 3; i < m.data.length; i += 4) if ((m.data[i] ?? 0) >= ALPHA_CUT) n++;
  return n / (m.size * m.size);
}

/** Rescale the alpha of every mip of `at`, tile by tile, so its coverage matches mip 0's. */
export function keepCoverage(mips: readonly Mip[], at: Rect): void {
  const top = mips[0];
  if (!top) return;
  const n = top.size;
  const w = at.x1 - at.x0;
  const h = at.y1 - at.y0;
  /** Texels passing the cut above and left of each corner of the rectangle. */
  const pre = new Int32Array((w + 1) * (h + 1));
  let opaque = true;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = top.data[(((at.y0 + y) * n + at.x0 + x) << 2) + 3] ?? 0;
      if (a < 1) opaque = false;
      const i = (y + 1) * (w + 1) + x + 1;
      pre[i] =
        (a >= ALPHA_CUT ? 1 : 0) +
        (pre[i - 1] ?? 0) +
        (pre[i - w - 1] ?? 0) -
        (pre[i - w - 2] ?? 0);
    }
  // Opaque texels need nothing; non-power-of-two sizes don't tile.
  if (opaque || (n & (n - 1)) !== 0) return;
  const covered = (x0: number, y0: number, x1: number, y1: number): number =>
    (pre[y1 * (w + 1) + x1] ?? 0) -
    (pre[y0 * (w + 1) + x1] ?? 0) -
    (pre[y1 * (w + 1) + x0] ?? 0) +
    (pre[y0 * (w + 1) + x0] ?? 0);
  for (let k = 1; k < mips.length; k++) {
    const m = mips[k];
    if (!m) continue;
    const r = Math.min(m.size, Math.max(LEAST, COVER_TILE >> k));
    const mw = w >> k;
    const mh = h >> k;
    if (mw < r || mh < r) return;
    const [mx, my] = [at.x0 >> k, at.y0 >> k];
    const buf = new Float32Array(r * r);
    for (let y = 0; y < mh; y += r)
      for (let x = 0; x < mw; x += r) {
        const target = covered(x << k, y << k, (x + r) << k, (y + r) << k) / ((r * r) << (2 * k));
        rescaleTile(m, mx + x, my + y, r, Math.round(target * r * r), buf);
      }
    const d = m.data;
    for (let y = my; y < my + mh; y++)
      for (let i = (y * m.size + mx) * 4 + 3; i < (y * m.size + mx + mw) * 4; i += 4)
        d[i] = Math.max(0, Math.min(1, ALPHA_CUT + ((d[i] ?? 0) - ALPHA_CUT) * SHARPEN));
  }
}

/**
 * Scale one r × r tile's alpha so `want` texels pass ALPHA_CUT. Texels tied at the cut value
 * can't be split by a scale, so the right number of them (spread by an odd-stride walk) go just
 * over the cut and the rest just under it.
 */
function rescaleTile(
  m: Mip,
  bx: number,
  by: number,
  r: number,
  want: number,
  buf: Float32Array,
): void {
  if (want <= 0) return;
  const s = m.size;
  const d = m.data;
  const at = (j: number): number => (((by + Math.floor(j / r)) * s + bx + (j % r)) << 2) + 3;
  const cnt = r * r;
  let least = Infinity;
  for (let j = 0; j < cnt; j++) {
    const v = d[at(j)] ?? 0;
    buf[j] = v;
    if (v < least) least = v;
  }
  // A tile that is opaque in mip 0 and here (most of any sheet) has nothing to rescale.
  if (want >= cnt && least >= ALPHA_CUT) return;
  buf.sort();
  const first = cnt - want;
  const hi = buf[first] ?? 0;
  if (hi <= 0) return;
  let below = first;
  while (below > 0 && buf[below - 1] === hi) below--;
  const lo = below > 0 ? (buf[below - 1] ?? 0) : 0;
  if (below === first) {
    // The ties at `hi` are all kept: put the cut midway between `hi` and the next value down.
    if (hi >= ALPHA_CUT && lo < ALPHA_CUT) return;
    const k = 1 / (hi + lo);
    for (let j = 0; j < cnt; j++) d[at(j)] = Math.min(1, (d[at(j)] ?? 0) * k);
    return;
  }
  const k = ALPHA_CUT / hi;
  let drop = first - below;
  const stride = Math.round(cnt * 0.618) | 1;
  for (let j = 0, i = 0; j < cnt; j++, i = (i + stride) % cnt) {
    const v = d[at(i)] ?? 0;
    d[at(i)] = v !== hi ? Math.min(1, v * k) : drop-- > 0 ? ALPHA_CUT * 0.99 : ALPHA_CUT * 1.01;
  }
}
