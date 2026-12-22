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
export const FOOT = 1.1;

/** The stem's axis: it leans out low and grows back upright, in the XZ plane. */
export const axis = (s: Stem, z: number): Vec3 => {
  const t = z / s.top;
  return [s.bow * (dmath.sin(Math.PI * 0.62 * t) - 0.9 * dmath.pow(t, 3) * 0.93), 0, z];
};

const radius = (s: Stem, z: number): number => {
  const foot = Math.max(0, 1 - z / FOOT);
  // Nearly even all the way up, a little slimmer under the crown.
  return (
    (s.dbh / 2) * (1 + 0.85 * foot * foot) * (1 - 0.16 * Math.min(1, Math.max(0, z / s.top - 0.3)))
  );
};

const PALE: Vec3 = [0.66, 0.6, 0.53];
/** What the scarred bark averages to: far off its marks would stretch into metre-long blotches. */
const FAR: Vec3 = [0.3, 0.27, 0.235];

/** The stem from `z0` to `z1`; scars (LOD0) every `scar` metres, uneven by the seed. */
export function stem(s: Stem, z0: number, z1: number, lod: Lod, rng: Rng): Mesh {
  const zs: number[] = [z0];
  const cut: boolean[] = [false];
  if (lod === 2) zs.push(...[0.35, 0.7, 1].map((t) => z0 + (z1 - z0) * t));
  else {
    // Scars crowd together as the palm slows with age.
    const gap = (z: number): number => (lod === 0 ? 0.2 - 0.07 * (z / s.top) : 0.9);
    for (let z = z0; ; ) {
      const next = z + gap(z) * rng.range(0.85, 1.15);
      if (next > z1 - 0.1) break;
      if (lod === 0) {
        zs.push(next - 0.035, next);
        cut.push(false, true);
      } else zs.push(next);
      z = next;
    }
    zs.push(z1);
  }
  const dark = new Set(zs.filter((_, i) => cut[i]));
  return barkTube({
    path: zs.map((z) => axis(s, z)),
    radii: zs.map((z, i) => radius(s, z) * (cut[i] ? 0.93 : 1)),
    sides: [12, 8, 5][lod] ?? 5,
    // Birch bark is painted pale with dark level marks: tinted grey, they are a coconut's leaf scars.
    strip: lod === 2 ? 'plain' : 'bark_birch',
    color: (p) => {
      const scar = dark.has(
        zs.reduce((a, z) => (Math.abs(z - p[2]) < Math.abs(a - p[2]) ? z : a), 0),
      );
      const wet = 0.72 + 0.28 * Math.min(1, p[2] / 2.5);
      return scale(lod === 2 ? FAR : PALE, (scar ? 0.55 : 1) * wet);
    },
    caps: z1 >= s.top ? 'end' : 'none',
  });
}

/** The sheath of brown fibre round the bud and the stem's last hand's breadths. */
export function fibre(s: Stem, lod: Lod, origin: Vec3): Mesh {
  const r = radius(s, s.top);
  const rows: readonly (readonly [number, number])[] = [
    [-0.75, 1.02],
    [-0.45, 1.3],
    [0.05, 1.45],
    [0.45, 0.9],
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
    swell: (a, i) => 1 + (i === 2 ? 0.12 : 0.05) * dmath.sin(5 * a),
  });
}
