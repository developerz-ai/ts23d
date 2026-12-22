// Gloved hands that hold: four fingers rolled round the handle, a thumb laid over them and the back
// of the hand running to the wrist, built round the handle's own radius so the grip joint QA
// measures (`grip` kind) is the grip you see, at every LOD. The free hand hangs half closed.
// Local frame of a right hand: +Z along the handle (thumb side up), +X the way the knuckles point,
// the palm on −Y; a left hand is its mirror.

import {
  add,
  applyAffine,
  cross,
  dmath,
  frame,
  type Lod,
  type Mesh,
  merge,
  normalize,
  scale,
  sub,
  sweep,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { limb, st } from './limb.ts';
import { HAND, type Hold, squared } from './skeleton.ts';
import { mirrorY } from './style.ts';

/** Finger thickness through a work glove, and its height along the handle. */
const FINGER = { thick: 0.021, tall: 0.0225 } as const;

/**
 * A finger's section, [along the handle, away from it]: a flat inside that lies on the handle and a
 * rounded outside (LOD0), a plain block (LOD1), a ridge (LOD2).
 */
function section(lod: Lod, tall: number, thick: number): Vec2[] {
  const [t, h] = [tall / 2, thick / 2];
  if (lod === 2)
    return [
      [-t, -h],
      [t, -h],
      [0, h * 1.8],
    ];
  if (lod === 1)
    return [
      [-t, -h],
      [t, -h],
      [t * 0.9, h],
      [-t * 0.9, h],
    ];
  return [
    [-t * 0.7, -h],
    [t * 0.7, -h],
    [t, 0],
    [t * 0.55, h],
    [-t * 0.55, h],
    [-t, 0],
  ];
}

/**
 * Fingers rolled round the handle at height z: from the knuckles on the palm side (−Y), over the
 * front (+X), to tips tucked back on the far side, in `n` steps. The inner flats touch radius `r`.
 */
function curl(lod: Lod, r: number, z: number, n: number, tall: number, color: Vec3): Mesh {
  const [a0, a1] = [-2.15, 2.35];
  const ring = r / dmath.cos((a1 - a0) / n / 2) + FINGER.thick / 2;
  return sweep({
    section: section(lod, tall, FINGER.thick),
    path: Array.from({ length: n + 1 }, (_, i): Vec3 => {
      const a = a0 + ((a1 - a0) * i) / n;
      return [dmath.cos(a) * ring, dmath.sin(a) * ring, z];
    }),
    color,
    caps: lod === 2 ? false : 'end',
  });
}

/** A right hand closed round a handle of radius `r` along +Z through the origin. */
function gripHand(lod: Lod, r: number, color: Vec3): Mesh {
  if (lod === 2) return curl(lod, r, 0, 3, 0.1, color);
  // The back of the hand: from the wrist to the knuckles, along the palm side of the handle.
  const y = -(r + HAND.palm);
  const palm = limb({
    lod,
    segments: lod === 0 ? 8 : 6,
    front: [0, -1, 0],
    outside: [0, 0, 1],
    color,
    capStart: true,
    capEnd: true,
    stations: [
      st([-HAND.back - 0.012, y, 0], 0.022, 0.02, 0.029, { sq: 0.2 }),
      st([-0.05, y - 0.002, 0], 0.022, 0.017, 0.042, { sq: 0.4, lod: 0 }),
      st([-0.012, y - 0.002, 0], 0.021, 0.016, 0.047, { sq: 0.5 }),
      st([0.014, y + 0.006, 0], 0.013, 0.012, 0.044, { sq: 0.5 }),
    ],
  });
  if (lod === 1) return merge([palm, curl(lod, r, 0, 5, 0.092, color)]);
  // Four fingers, the middle one crossing the grip plane; the little finger a touch shorter.
  const fingers = [-0.0345, -0.0115, 0.0115, 0.0345].map((z, i) =>
    curl(lod, r, z + 0.004, i === 0 ? 4 : 5, FINGER.tall, color),
  );
  // The thumb: from the wrist's far side forward over the first finger.
  const t = r + FINGER.thick;
  const thumb = sweep({
    section: { radius: 1, segments: 5 },
    path: [
      [-HAND.back + 0.01, y + 0.012, 0.022],
      [-r - 0.022, 0.004, 0.05],
      [-0.006, t * 0.9, 0.056],
      [0.026, t * 0.86, 0.05],
    ],
    scale: [0.017, 0.0165, 0.0125, 0.009],
    color,
    caps: true,
  });
  return merge([palm, ...fingers, thumb]);
}

/** A hold's hand in place: `side` +1 left, −1 right. */
export function heldHand(lod: Lod, h: Hold, side: 1 | -1, color: Vec3): Mesh {
  const q = squared(h);
  const right = gripHand(lod, q.r, color);
  const m = side > 0 ? mirrorY(right) : right;
  return applyAffine(m, frame(q.reach, cross(q.axis, q.reach), q.axis, q.at));
}

/** The free hand: fingers half curled, the thumb forward, hanging along the forearm. */
export function freeHand(lod: Lod, elbow: Vec3, wrist: Vec3, side: 1 | -1, color: Vec3): Mesh {
  const d = normalize(sub(wrist, elbow));
  const at = (t: number, x = 0): Vec3 => add(add(wrist, scale(d, t)), [x, 0, 0]);
  const s = { lod, color, outside: [0, side, 0] as Vec3, capEnd: true } as const;
  const palm = limb({
    ...s,
    segments: lod === 0 ? 8 : lod === 1 ? 6 : 4,
    stations: [
      st(at(-0.015), 0.03, 0.028, 0.022),
      st(at(0.045, 0.004), 0.044, 0.04, 0.021, { sq: 0.4 }),
      st(at(0.095, 0.008), 0.043, 0.041, 0.02, { sq: 0.5, lod: 1 }),
      st(at(0.14, 0.022), 0.036, 0.034, 0.02, { sq: 0.4 }),
      st(at(0.165, 0.036), 0.024, 0.02, 0.014, { lod: 0 }),
    ],
  });
  if (lod > 0) return palm;
  const thumb = sweep({
    section: { radius: 1, segments: 5 },
    path: [at(0.02, 0.03), at(0.06, 0.056), at(0.1, 0.058)],
    scale: [0.015, 0.0145, 0.009],
    color,
    caps: true,
  });
  return merge([palm, thumb]);
}
