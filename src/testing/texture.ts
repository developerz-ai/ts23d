// Trim-sheet assertions: a strip wraps without a seam (the jump across its U edge is no bigger
// than a normal step inside it), strips do not bleed into each other (no pixel row at a strip's
// edge holds what the neighbouring strip is painted with), and the values are
// physically plausible (albedo 30–240 sRGB, roughness not mirror-like, metalness 0 or 1, normals
// facing out of the surface).
//   it('sheet wraps', () => assertTileable(sheet.albedo, { width: 4096, rows: [0, 64] }));

import { Ts23dError } from '../core/index.ts';
import { STRIP_H, STRIP_ROWS } from '../material/index.ts';
import type { Finding } from '../qa/index.ts';
import { failOn } from './compiled.ts';
import type { Image } from './image-png.ts';

/** A painted sheet's maps (RGBA8, `size`²) — what paintTrimSheet returns. */
export interface SheetMaps {
  readonly size: number;
  readonly albedo: Uint8Array;
  readonly normal?: Uint8Array;
  readonly orm?: Uint8Array;
}

export interface TileOptions {
  /** Pixel rows to check, [from, to). Default all. */
  readonly rows?: readonly [number, number];
  /** 'x' = wraps left↔right (strips), 'y' = top↔bottom, 'both' (cells, tiles). Default 'x'. */
  readonly axis?: 'x' | 'y' | 'both';
  /** Seam step allowed, as a multiple of the mean step inside. Default 3. */
  readonly ratio?: number;
}

/** Mean |Δ| across the wrap seam and between neighbouring columns (rows) inside. */
export function seamStep(
  img: Image,
  axis: 'x' | 'y',
  rows?: readonly [number, number],
): { seam: number; inner: number } {
  const [y0, y1] = rows ?? [0, img.height];
  const at = (x: number, y: number, k: number): number =>
    img.data[(y * img.width + x) * 4 + k] ?? 0;
  let seam = 0;
  let inner = 0;
  let ns = 0;
  let ni = 0;
  const lum = (x: number, y: number): number => (at(x, y, 0) + at(x, y, 1) + at(x, y, 2)) / 3;
  if (axis === 'x') {
    for (let y = y0; y < y1; y++) {
      seam += Math.abs(lum(img.width - 1, y) - lum(0, y));
      ns++;
      for (let x = 1; x < img.width; x += 7) {
        inner += Math.abs(lum(x, y) - lum(x - 1, y));
        ni++;
      }
    }
  } else {
    for (let x = 0; x < img.width; x++) {
      seam += Math.abs(lum(x, y1 - 1) - lum(x, y0));
      ns++;
      for (let y = y0 + 1; y < y1; y += 7) {
        inner += Math.abs(lum(x, y) - lum(x, y - 1));
        ni++;
      }
    }
  }
  return { seam: ns ? seam / ns : 0, inner: ni ? inner / ni : 0 };
}

/** The image (or a strip band of it) wraps without a visible seam. Returns the worst ratio. */
export function assertTileable(img: Image, o: TileOptions = {}): number {
  const axes: ('x' | 'y')[] = o.axis === 'both' ? ['x', 'y'] : [o.axis ?? 'x'];
  const lim = o.ratio ?? 3;
  let worst = 0;
  const found = axes.flatMap((axis): Finding[] => {
    const s = seamStep(img, axis, o.rows);
    const r = s.seam / Math.max(s.inner, 1);
    worst = Math.max(worst, r);
    return r <= lim
      ? []
      : [
          {
            gate: 'tileable',
            code: 'T3D_QA_TILEABLE',
            message: `wrapping ${axis === 'x' ? 'left↔right' : 'top↔bottom'}${o.rows ? ` (rows ${o.rows[0]}–${o.rows[1]})` : ''} jumps ${s.seam.toFixed(1)} vs ${s.inner.toFixed(1)} inside (×${r.toFixed(1)} > ×${lim})`,
            fix: 'paint with periodic noise/patterns whose period divides the strip (tex fields wrap when sized to the span), or cross-fade the edges',
          },
        ];
  });
  failOn(
    'texture',
    found.map((finding) => ({ finding })),
  );
  return worst;
}

export const rowsOf = (size: number): { h: number; pad: number } => {
  const h = Math.round(size * STRIP_H);
  // A row of the strip's own always stays between its edges: what they are compared with. Of two
  // rows each is the other's.
  const between = Math.floor((h - 1) / 2);
  return { h, pad: Math.max(1, Math.min(Math.max(2, Math.round(h / 8)), between)) };
};

/**
 * Mean difference of pixel rows `a` and `b` over every texel, in levels (0–255) a channel: of the
 * three colours, or of alpha where that is more. Past `most` it is left at whatever it has reached.
 */
function apart(px: Uint8Array, size: number, a: number, b: number, most: number): number {
  const W = size * 4;
  const p = px.subarray(a * W, (a + 1) * W);
  const q = px.subarray(b * W, (b + 1) * W);
  let colour = 0;
  let alpha = 0;
  for (let i = 0; i < W && Math.max(colour / 3, alpha) <= most * size; )
    for (const end = Math.min(W, i + 256); i < end; i += 4) {
      colour +=
        Math.abs((p[i] ?? 0) - (q[i] ?? 0)) +
        Math.abs((p[i + 1] ?? 0) - (q[i + 1] ?? 0)) +
        Math.abs((p[i + 2] ?? 0) - (q[i + 2] ?? 0));
      alpha += Math.abs((p[i + 3] ?? 0) - (q[i + 3] ?? 0));
    }
  return Math.max(colour / 3, alpha) / size;
}

/** One map of a sheet. */
interface Rows {
  readonly px: Uint8Array;
  readonly size: number;
  readonly count: number;
  /** Row `r` equals the row above and tells nothing new. Found out when first asked. */
  readonly repeats: (r: number) => boolean;
}

function rowsIn(px: Uint8Array, size: number): Rows {
  const count = Math.floor(px.length / (size * 4));
  const known = new Map<number, boolean>();
  const repeats = (r: number): boolean => {
    const is = known.get(r) ?? (r > 0 && apart(px, size, r, r - 1, 0) === 0);
    known.set(r, is);
    return is;
  };
  return { px, size, count, repeats };
}

/** How far row `y` is from the row in [from, to) most like it; more than `most` if none is nearer. */
function nearest(m: Rows, y: number, from: number, to: number, most: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (let r = from; r < to; r++)
    if (r === from || !m.repeats(r))
      best = Math.min(best, apart(m.px, m.size, y, r, Math.min(best, most)));
  return best;
}

/**
 * No pixel row near a strip's edge (`pad` rows at its top and bottom) belongs to the neighbouring
 * strip: unlike every row further inside its own (by more than `tolerance` levels on average) and
 * at least twice as like one of the neighbour's. UVs map a strip's whole row, so such a line shows
 * on every face that uses the strip.
 */
export function assertNoBleed(
  sheet: SheetMaps,
  o: { strips?: number; tolerance?: number } = {},
): void {
  const { size } = sheet;
  const { h, pad } = rowsOf(size);
  if (h < 2)
    throw new Ts23dError('T3D_ASSERT_INPUT', {
      cause: `assertNoBleed: a sheet of ${size} px has ${h} pixel row a strip: no row of a strip's own to compare it with`,
      fix: `check the sheet at ${2 / STRIP_H} px or more`,
    });
  const tol = o.tolerance ?? 2;
  const found: Finding[] = [];
  const maps = (
    [
      ['albedo', sheet.albedo],
      ['normal', sheet.normal],
      ['orm', sheet.orm],
    ] as const
  ).flatMap(([name, px]) => (px ? [{ name, m: rowsIn(px, size) }] : []));
  for (let s = 0; s < (o.strips ?? STRIP_ROWS) && found.length < 12; s++)
    for (const { name, m } of maps) {
      const y0 = s * h;
      // The strip beside each edge, the edge's first row, and the row inside next to it.
      const edges = [
        [s - 1, y0, y0 + pad],
        [s + 1, y0 + h - pad, y0 + h - pad - 1],
      ] as const;
      for (const [other, from, inside] of edges) {
        if (other < 0 || (other + 1) * h > m.count) continue;
        for (let y = from; y < from + pad; y++) {
          // The one row inside mostly settles it, before all of them are read: a row like that one is
          // the strip's own, and no more than half as far off is all that counts of the neighbour's.
          const one = apart(m.px, size, y, inside, Number.POSITIVE_INFINITY);
          if (one <= tol) continue;
          const theirs = nearest(m, y, other * h, (other + 1) * h, one / 2);
          if (theirs > one / 2) continue;
          const own = Math.min(one, nearest(m, y, y0 + pad, y0 + h - pad, one));
          if (own <= tol || theirs > own / 2) continue;
          found.push({
            gate: 'bleed',
            code: 'T3D_QA_BLEED',
            message: `${name} strip row ${s}: pixel row ${y} holds strip row ${other}'s texels — faces that map strip ${s} show them as a line`,
            fix: `paint strip row ${s} into pixel rows ${y0}–${y0 + h - 1} only, to both edges (paintTrimSheet does; a hand-made sheet must too)`,
          });
          break;
        }
      }
    }
  failOn(
    'trim sheet bleed',
    found.map((finding) => ({ finding })),
  );
}
