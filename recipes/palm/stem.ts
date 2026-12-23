// The coconut palm's stem: slim, bowed, pale grey, swollen at the foot, with a leaf scar every hand's
// breadth where a fallen frond's base wrapped it. The scars are cut inwards, so the stem keeps its
// measured width. It ends inside the crown: the bud the fronds grow from sits on its last ring.

import { add, dmath, type Lod, type Mesh, type Rng, scale, type Vec3 } from '@developerz.ai/ts23d';
import { barkTube } from '../_lib/trees/bark.ts';

export interface Stem {
  /** Height of the bud, metres. */
  readonly top: number;
  readonly dbh: number;
  /** How far the stem swings out before it turns back up, metres. */
  readonly bow: number;
}

/** Height where the foot's swelling has gone: breast height is above it. */
const FOOT = 1.1;

/** The stem's axis: it leans out low and grows back upright, in the XZ plane. */
export const axis = (s: Stem, z: number): Vec3 => {
  const t = z / s.top;
  return [s.bow * (dmath.sin(Math.PI * 0.62 * t) - 0.9 * dmath.pow(t, 3) * 0.93), 0, z];
};

/** Nearly even all the way up, a little slimmer under the crown. */
const radius = (s: Stem, z: number): number =>
  (s.dbh / 2) * (1 - 0.16 * Math.min(1, Math.max(0, z / s.top - 0.3)));

/** How much wider the stem is where it stands in the sand. */
const swollen = (z: number): number => {
  const foot = Math.max(0, 1 - z / FOOT);
  return 1 + 0.85 * foot * foot;
};

const PALE: Vec3 = [0.66, 0.6, 0.53];
/** What the scarred bark averages to: far off its marks would stretch into metre-long blotches. */
const FAR: Vec3 = [0.3, 0.27, 0.235];

/** Stretches of the far stem over its foot. */
const FAR_STRETCHES = 7;

/** Heights that cut the stem from `z0` to `z1` into `n` stretches which each turn it as far as the others:
 * at even heights, the far stem had one kink a third of the way up and another under the crown. */
function evenTurns(s: Stem, z0: number, z1: number, n: number): number[] {
  const STEPS = 96;
  const heights = Array.from({ length: STEPS + 1 }, (_, i) => z0 + ((z1 - z0) * i) / STEPS);
  const lean = heights.map((z) => (axis(s, z + 0.05)[0] - axis(s, z - 0.05)[0]) / 0.1);
  let sum = 0;
  const turned = lean.map((v, i) => {
    sum += Math.abs(v - (lean[i - 1] ?? v));
    return sum;
  });
  return Array.from({ length: n + 1 }, (_, k) => {
    if (k === n) return z1;
    return heights[turned.findIndex((v) => v >= (sum * k) / n)] ?? z0;
  });
}

/** Rings from `z0` to `z1`, `dark` ones the scars (LOD0), uneven by the seed. */
function rings(
  s: Stem,
  z0: number,
  z1: number,
  lod: Lod,
  rng: Rng,
): { z: number; dark: boolean }[] {
  const plain = (z: number): { z: number; dark: boolean } => ({ z, dark: false });
  if (lod === 2)
    return (z0 === 0 ? [0, 0.4 * z1, z1] : evenTurns(s, z0, z1, FAR_STRETCHES)).map(plain);
  const out = [plain(z0)];
  // Scars crowd together as the palm slows with age.
  const gap = (z: number): number => (lod === 0 ? 0.2 - 0.07 * (z / s.top) : 0.9);
  for (let z = z0; ; ) {
    z += gap(z) * rng.range(0.85, 1.15);
    if (z > z1 - 0.1) break;
    if (lod === 0) out.push(plain(z - 0.035), { z, dark: true });
    else out.push(plain(z));
  }
  return [...out, plain(z1)];
}

/** The swollen foot and the stem above it, cut from one tube in the ring at `FOOT`. */
export function stem(s: Stem, lod: Lod, rng: Rng): [Mesh, Mesh] {
  const foot = rings(s, 0, FOOT, lod, rng.fork('foot'));
  const all = [...foot, ...rings(s, FOOT, s.top, lod, rng.fork('stem')).slice(1)];
  const joint = foot.length - 1;
  const tube = (span: readonly [number, number], caps: 'end' | 'none'): Mesh =>
    barkTube({
      path: all.map(({ z }) => axis(s, z)),
      radii: all.map(({ z, dark }) => radius(s, z) * (dark ? 0.93 : 1)),
      swell: (_, i) => swollen(all[i]?.z ?? 0),
      sides: [12, 8, 5][lod] ?? 5,
      // Birch bark is painted pale with dark level marks: tinted grey, they are a coconut's leaf scars.
      strip: lod === 2 ? 'plain' : 'bark_birch',
      color: (p) => {
        const near = all.reduce((a, b) => (Math.abs(b.z - p[2]) < Math.abs(a.z - p[2]) ? b : a));
        const wet = 0.72 + 0.28 * Math.min(1, p[2] / 2.5);
        return scale(lod === 2 ? FAR : PALE, (near.dark ? 0.55 : 1) * wet);
      },
      span,
      caps,
    });
  return [tube([0, joint], 'none'), tube([joint, all.length - 1], 'end')];
}

/** The widest of the fibre, in stem radii. */
const WIDEST = 1.45;

/** The sheath of brown fibre round the bud and the stem's last hand's breadths. */
export function fibre(s: Stem, lod: Lod, origin: Vec3): Mesh {
  const r = radius(s, s.top);
  const rows: readonly (readonly [number, number])[] = [
    [-0.75, 1.02],
    // Far, the fronds hide all of it but its foot and its widest.
    ...(lod === 2 ? [] : ([[-0.45, 1.3]] as const)),
    [0.05, WIDEST],
    ...(lod === 2 ? [] : ([[0.45, 0.9]] as const)),
    [0.75, 0],
  ];
  return barkTube({
    path: rows.map(([z]) =>
      add(axis(s, Math.min(s.top, s.top + z)), [-origin[0], 0, Math.max(0, z) - origin[2]]),
    ),
    radii: rows.map(([, k]) => r * k),
    sides: lod === 0 ? 9 : 5,
    strip: 'bark_oak',
    color: (_, n) => scale([1, 0.86, 0.66], 0.8 + 0.2 * Math.abs(n[0])),
    swell: (a, i) => 1 + (rows[i]?.[1] === WIDEST ? 0.12 : 0.05) * dmath.sin(5 * a),
  });
}
