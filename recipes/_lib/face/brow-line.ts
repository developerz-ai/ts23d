// Where a brow grows: from over the inner corner of the eye, along the edge of the ridge above the
// orbit, to past the outer corner. The landmarks `brow` and `browOuter` lie over the pupil and over
// the outer corner: a brow drawn from one to the other was half a brow, a patch over the eye.

import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import type { FaceHead } from './head.ts';
import { LEFT, MIDLINE, mirrorY } from './landmarks.ts';
import type { SkullLandmarks } from './skull.ts';

export interface BrowPoints {
  readonly glabella: Vec3;
  readonly brow: Vec3;
  readonly browOuter: Vec3;
  /** Height of the ridge's edge over the pupil. */
  readonly ridge: number;
}

/** Head and tail of the brow, as shares of the way out to the landmark over the pupil and past the
 *  one over the outer corner. */
const HEAD = 0.42;
const PAST = 0.22;
/** Its rise and fall from the ridge's edge, metres on a human: head, arch, tail. */
const ARCH = [-0.0022, 0.0016, -0.0036] as const;

/** The left brow's centre line, head to tail, `s` × a human head. */
export function browCurve(k: BrowPoints, s: number, steps = 12): Vec3[] {
  const [y0, y1] = [Math.abs(k.brow[1]), Math.abs(k.browOuter[1])];
  const side = Math.sign(k.brow[1]) || 1;
  const from = HEAD * y0;
  const to = y1 + PAST * (y1 - y0);
  return Array.from({ length: steps + 1 }, (_, i): Vec3 => {
    const t = i / steps;
    const y = from + (to - from) * t;
    const out = (y - y0) / (y1 - y0);
    const x =
      y < y0
        ? k.glabella[0] + (k.brow[0] - k.glabella[0]) * (y / y0)
        : k.brow[0] + (k.browOuter[0] - k.brow[0]) * out;
    // (A slanted eye's brow slants with it, less than the bone does.)
    const slant = 0.5 * (k.browOuter[2] - k.brow[2]) * Math.max(-0.6, out);
    const [head, arch, tail] = ARCH;
    const up = dmath.sin((Math.PI / 2) * Math.min(1, t / 0.66));
    const down = dmath.pow(Math.max(0, (t - 0.66) / 0.34), 2);
    return [x, side * y, k.ridge + slant + s * (head + (arch - head) * up + (tail - arch) * down)];
  });
}

/** How far below its landmark a brow grows, metres on a human: the landmark marks the ridge's top,
 *  the hair grows on its edge over the orbit. */
const DROP = 0.007;
/** How far the ridge stands out over the upper lid on a human, and how much further it has to for
 *  its edge to be right under its top (an orc's or dwarf's shelf: 7 mm down is its underside). */
const [OUT, SHELF] = [0.0091, 0.006];

/** Both brows of a face-library head, the left first. */
export function faceBrows(head: FaceHead): [Vec3[], Vec3[]] {
  const s = head.scale;
  const one = (at: (q: Vec3) => Vec3): Vec3[] => {
    const brow = at(LEFT.brow);
    const shelf = ((brow[0] - at(LEFT.upperLid)[0]) / s - OUT) / SHELF;
    return browCurve(
      {
        glabella: at(MIDLINE.glabella),
        brow,
        browOuter: at(LEFT.browOuter),
        ridge: brow[2] - DROP * s * Math.min(1, Math.max(0, 1 - shelf)),
      },
      s,
    );
  };
  return [one((q) => head.map(q)), one((q) => head.map(mirrorY(q)))];
}

/** The left brow of a skull bust, on the shelf its structure lays over the orbit
 *  (../bust/face-forms.ts `boneEdits`), not on the forehead above it. */
export const skullBrow = (k: SkullLandmarks, H: number): Vec3[] =>
  browCurve({ ...k, ridge: k.eye[2] + 1.45 * k.eyeR }, H / 0.23);

/** The place on a brow's line level with `y`: its share of the way and the point. */
export function alongLevel(line: readonly Vec3[], y: number): { t: number; q: Vec3 } {
  const last = line.length - 1;
  const [a, b] = [line[0] ?? [0, 0, 0], line[last] ?? [0, 0, 0]];
  const t = Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1] || 1)));
  const i = Math.min(last - 1, Math.floor(t * last));
  const [p, q] = [line[i] ?? a, line[i + 1] ?? b];
  const k = t * last - i;
  return { t, q: [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k] };
}
