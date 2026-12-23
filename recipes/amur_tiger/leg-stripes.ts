// The bands round a tiger's legs: horizontal, on the outer and the back faces, few on the fore legs and
// more on the hind, each side its own. One seeded table per leg, painted per vertex on the near coat
// (`legStripe`) and laid as strips on the far legs' sleeves (`legBands`, far-legs.ts).

import type { Vec3 } from '@developerz.ai/ts23d';
import { dmath } from '@developerz.ai/ts23d';
import { smoothstep } from '../_lib/creature/curve.ts';
import { AA, cover, hash } from './stripes.ts';
import { FORE_CHAIN, HIND_CHAIN, legFrame } from './zones.ts';

interface LegSpec {
  readonly chain: readonly Vec3[];
  /** Band heights (z) and their count; outer/back mask. */
  readonly bands: number;
  readonly zLo: number;
  readonly zHi: number;
  readonly salt: number;
  /** Band half-width. */
  readonly w: number;
}

const FORE: LegSpec = {
  chain: FORE_CHAIN,
  bands: 5,
  zLo: 0.14,
  zHi: 0.5,
  salt: 300,
  w: 0.006,
};
const HIND: LegSpec = {
  chain: HIND_CHAIN,
  bands: 9,
  zLo: 0.12,
  zHi: 0.62,
  salt: 400,
  w: 0.0085,
};

/** One dark band round a leg: the height of its middle, its half-width, how much it falls from front to
 *  back over the leg's width, and whether it stops short on the inside. Seeded per band and side. */
interface Band {
  readonly z: number;
  readonly w: number;
  readonly fall: number;
  readonly phase: number;
  readonly part: boolean;
}

function bandsOf(spec: LegSpec, side: number): Band[] {
  return Array.from({ length: spec.bands }, (_, k): Band => {
    const r = (s: number): number => hash(spec.salt + k * 2 + side, s);
    const z = spec.zLo + ((k + 0.3 + 0.4 * r(1)) / spec.bands) * (spec.zHi - spec.zLo);
    return {
      z,
      w: spec.w * (0.6 + 0.8 * r(4)) * smoothstep(spec.zLo - 0.02, spec.zLo + 0.06, z),
      fall: 0.05 + 0.06 * r(2),
      phase: r(3) * 6,
      part: r(5) < 0.35,
    };
  });
}

const BANDS = {
  fore: [bandsOf(FORE, 0), bandsOf(FORE, 1)],
  hind: [bandsOf(HIND, 0), bandsOf(HIND, 1)],
} as const;

/** The least half-width of a band seen on a far leg, metres, and how many a leg carries whatever theirs. */
const FINE = 0.0062;
const LEAST = 2;

/** The bands a far leg carries, `side` 0 left, 1 right: the near leg's own but for the finest, a
 *  quarter as wide again (its 1 cm is under a pixel where the far mesh is seen), with their rise from one
 *  corner of eight to the next. */
export const legBands = (
  leg: 'fore' | 'hind',
  side: 0 | 1,
): { z: number; w: number; tilt: number }[] =>
  [...BANDS[leg][side]]
    .sort((a, b) => b.w - a.w)
    .filter((q, k) => k < LEAST || q.w > FINE)
    .map((q) => ({ z: q.z, w: q.w * 1.25, tilt: q.fall * 0.28 }));

/** Horizontal leg bands on the outer and back faces (0..1). */
export function legStripe(p: Vec3, lod: number): number {
  const [x, y0, z] = p;
  const y = Math.abs(y0);
  const side = y0 >= 0 ? 0 : 1;
  const spec = x > 0.15 ? FORE : HIND;
  if (z < spec.zLo - 0.03 || z > spec.zHi + 0.05) return 0;
  const f = legFrame(spec.chain, [x, y, z]);
  if (f.d > 0.16) return 0;
  // Outer and back faces only (front and inner faces stay plain / white).
  const mask =
    smoothstep(-0.35, 0.1, f.ry) * smoothstep(0.6, 0.1, f.rx) + smoothstep(-0.2, -0.7, f.rx) * 0.8;
  if (mask <= 0.01) return 0;
  const aa = AA[lod as 0 | 1 | 2] ?? 0.02;
  let c = 0;
  for (const q of BANDS[spec === FORE ? 'fore' : 'hind'][side]) {
    // Bands slope down toward the back and wobble round the leg.
    const centre = q.z + q.fall * -f.rx * 0.5 + 0.006 * dmath.sin(f.ry * 4 + q.phase);
    // Some bands only wrap part of the leg.
    const part = q.part ? smoothstep(-0.2, 0.3, f.ry) : 1;
    c = Math.max(c, cover(Math.abs(z - centre), q.w, aa) * part);
  }
  return c * Math.min(1, mask);
}
