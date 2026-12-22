// Which way a strip lies on a swept tube. Planks, pipes and cables want U along the path (sweep.ts's
// own mapping). Bark strips are painted with their fissures along V, so on a limb U goes round the
// section and V along it: laid the other way the fissures draw rings about every trunk.
//
// V cannot repeat (the next strip lies there), so along the path it runs up and down the band like a
// folding rule. Every fold falls on a ring, so no face shows one. A face longer than a band shows it
// stretched: all of it from a fold, at least half from anywhere else.

import type { Vec2 } from '../core/index.ts';
import type { StripId, UvRect } from '../material/index.ts';
import { stripV, stripVMetres } from './strip-uv.ts';

/**
 * The next ring's place on the folding rule: `bands` on, but over no fold and never a sliver short of
 * one. A face with no room for that before the fold turns back at its ring if there is more behind.
 */
function nextFold(at: number, bands: number): number {
  const last = Math.floor(at + 1e-6);
  const [behind, ahead] = [at - last, last + 1 - at];
  if (bands > ahead + 0.1 && behind > ahead) return bands > behind - 0.1 ? last : at - bands;
  return bands > ahead - 0.1 ? last + 1 : at + bands;
}

/**
 * UV of section point j of S (S = the first one again) on ring i, for a tube whose rings lie `arc`
 * metres along the path; `girth` is its widest, metres. U is the same all along the tube, whatever
 * its taper: that keeps the fissures straight.
 */
export function rowUv(
  rect: UvRect,
  strip: StripId,
  arc: readonly number[],
  S: number,
  girth: number,
): (i: number, j: number) => Vec2 {
  const turns = Math.round(girth / rect.metres);
  const half = Math.ceil(S / 2);
  // Whole turns of the strip where the girth holds one, else out and back: either way the tube
  // meets itself at the back.
  const round = (j: number): number =>
    turns >= 1
      ? (j / S) * turns
      : ((j <= half ? j / half : (S - j) / (S - half)) * girth) / 2 / rect.metres;
  const vm = stripVMetres(strip);
  const bands: number[] = [];
  arc.forEach((a, i) => {
    bands.push(i === 0 ? 0 : nextFold(bands[i - 1] ?? 0, (a - (arc[i - 1] ?? 0)) / vm));
  });
  return (i, j) => {
    const b = bands[i] ?? 0;
    const f = b - 2 * Math.floor(b / 2);
    return [rect.u0 + round(j) * (rect.u1 - rect.u0), stripV(rect, f <= 1 ? f : 2 - f)];
  };
}
