// The average colour of the skin round a place: what a patch is matched to, so that it takes the
// tone of its surroundings and shows no edge.

import type { Vec3 } from '@developerz.ai/ts23d';
import { each, linear, type Maps } from './paint.ts';
import { type Box, cellKey } from './surface.ts';

/** Red, green, blue and how many texels gave them. */
type Sum = [number, number, number, number];

/** Over about `cell` metres, for any place in the box; texels marked 1 in `skip` do not count. */
export function meanColour(
  maps: Maps,
  cell: number,
  within: Box,
  skip?: Uint8Array,
): (p: Vec3) => Vec3 | null {
  const sums = new Map<number, Sum>();
  const { data } = maps.albedo;
  // Texels come row by row, so mostly from the cell of the one before.
  let last = Number.NaN;
  let sum: Sum = [0, 0, 0, 0];
  each(
    maps.skin,
    (t, p) => {
      if (skip?.[t] === 1) return;
      const key = cellKey(
        Math.floor(p[0] / cell),
        Math.floor(p[1] / cell),
        Math.floor(p[2] / cell),
      );
      if (key !== last) {
        last = key;
        sum = sums.get(key) ?? [0, 0, 0, 0];
        sums.set(key, sum);
      }
      sum[0] += linear(data[t * 4] ?? 0);
      sum[1] += linear(data[t * 4 + 1] ?? 0);
      sum[2] += linear(data[t * 4 + 2] ?? 0);
      sum[3]++;
    },
    // A place reads the cells whose centres lie round it: a cell and a half off at most.
    widened(within, 2 * cell),
  );
  let round: readonly (Sum | undefined)[] = [];
  let from = Number.NaN;
  return (at) => {
    // Trilinear between the eight cells whose centres lie round the place: the gain has no steps.
    const px = at[0] - cell / 2;
    const py = at[1] - cell / 2;
    const pz = at[2] - cell / 2;
    const x = Math.floor(px / cell);
    const y = Math.floor(py / cell);
    const z = Math.floor(pz / cell);
    const key = cellKey(x, y, z);
    if (key !== from) {
      from = key;
      round = CORNERS.map(([i, j, k]) => sums.get(cellKey(x + i, y + j, z + k)));
    }
    return blend(round, px / cell - x, py / cell - y, pz / cell - z);
  };
}

const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1, (n >> 1) & 1, n >> 2] as const);

/** The mean of eight cells by the place's share of the way between them on each axis. */
function blend(
  round: readonly (Sum | undefined)[],
  fx: number,
  fy: number,
  fz: number,
): Vec3 | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let n = 0; n < 8; n++) {
    const s = round[n];
    if (!s) continue;
    const w = (n & 1 ? fx : 1 - fx) * (n & 2 ? fy : 1 - fy) * (n & 4 ? fz : 1 - fz);
    r += s[0] * w;
    g += s[1] * w;
    b += s[2] * w;
    count += s[3] * w;
  }
  return count > 0 ? [r / count, g / count, b / count] : null;
}

/** Per channel: how much brighter one neighbourhood is than another. */
export function toneGain(here: Vec3 | null, there: Vec3 | null): Vec3 {
  if (!here || !there) return [1, 1, 1];
  const gain = (k: 0 | 1 | 2) => Math.min(1.8, Math.max(0.5, here[k] / Math.max(there[k], 1e-4)));
  return [gain(0), gain(1), gain(2)];
}

export const widened = ({ lo, hi }: Box, by: number): Box => ({
  lo: [lo[0] - by, lo[1] - by, lo[2] - by],
  hi: [hi[0] + by, hi[1] + by, hi[2] + by],
});
