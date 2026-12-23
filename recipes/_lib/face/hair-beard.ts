// The beard for the face busts: its body, a spade of hair hanging from the chin and jaw — three
// tapering lock chains from warped landmarks that blend into one volume, for the beard locks to
// lie on (a beard is a mass before it is locks) — and its card layers: beard, cheeks, moustache.

import {
  type CardLayer,
  dmath,
  type Field,
  type Mesh,
  merge,
  type SculptEdit,
  type Vec3,
} from '@developerz.ai/ts23d';
import { lock } from '../bust/hair.ts';
import { farFringe } from './far-fringe.ts';
import { type FarLock, farLocks } from './far-locks.ts';
import { beardlineOf } from './hairline.ts';
import type { FaceHead } from './head.ts';
import { LEFT, MIDLINE } from './landmarks.ts';

/** The beard's body: a spade of hair hanging from the chin and jaw (three tapering chains that
 *  blend into one volume) and the moustache's two locks over the upper lip, for the cards to lie
 *  on — a beard is a mass before it is locks. (The far LOD, without cards, has `farBeard`.) */
export function beardBody(head: FaceHead, root: Vec3, tip: Vec3): SculptEdit[] {
  const s = head.scale;
  const pog = head.map(MIDLINE.pogonion);
  const men = head.map(MIDLINE.menton);
  const jaw = head.map(LEFT.jawline);
  const out: SculptEdit[] = [];
  const n = 8;
  const chain = (a: Vec3, r0: number, long = 0.13): void => {
    const pts: Vec3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push([
        a[0] + 0.01 * s * t - 0.02 * s * t * t,
        a[1] * (1 - 0.55 * t),
        a[2] - long * s * t,
      ]);
    }
    out.push(...lock(pts, r0 * s, 0.01 * s, root, tip, { mirror: false, belly: 0.004 * s }));
  };
  chain([pog[0] - 0.012 * s, 0, (pog[2] + men[2]) / 2], 0.03);
  // (Along the whole jaw, shorter toward the ear: with one lock at the chin and one at the jaw's
  // angle, daylight showed between them from the side.)
  for (const side of [1, -1])
    for (const [k, r0, long] of [
      [0.3, 0.026, 0.122],
      [0.62, 0.025, 0.108],
      [1, 0.024, 0.088],
    ] as const)
      chain(
        [
          pog[0] - 0.012 * s + (jaw[0] - pog[0] + 0.012 * s) * k,
          side * Math.abs(jaw[1]) * 0.95 * dmath.sin((k * Math.PI) / 2),
          men[2] + (jaw[2] - men[2]) * k - 0.002 * s,
        ],
        r0,
        long,
      );
  // The moustache's body: a lock each side from under the nose, over the upper lip, down past
  // the mouth's corner, lying ON the lip (cards hugging the head's 4.5 mm field lay under the
  // lips' bulge, and the upper lip showed bare between the nose and the beard).
  const sub = head.map(MIDLINE.subnasale);
  const lab = head.map(MIDLINE.labraleSup);
  const mouth = head.map(MIDLINE.stomionSup);
  for (const side of [1, -1]) {
    const pts: Vec3[] = [
      [sub[0] - 0.002 * s, side * 0.003 * s, sub[2] - 0.003 * s],
      [lab[0] + 0.001 * s, side * 0.011 * s, (lab[2] + sub[2]) / 2 - 0.003 * s],
      [lab[0] - 0.003 * s, side * 0.026 * s, mouth[2] - 0.002 * s],
      [lab[0] - 0.008 * s, side * 0.034 * s, mouth[2] - 0.014 * s],
    ];
    out.push(...lock(pts, 0.0055 * s, 0.0025 * s, root, tip, { mirror: false }));
  }
  return out;
}

/** The far beard: a fringe round the jaw (./far-fringe.ts) under two locks of moustache, each from below the
 *  nose out past the mouth's corner. */
export function farBeard(head: FaceHead, skin: Field, root: Vec3, tip: Vec3): Mesh {
  const s = head.scale;
  const mouth = head.map(MIDLINE.stomionSup);
  // (Darker than one hair: the near beard is locks with their own shade between them.)
  const tone = (t: number): Vec3 => [
    (root[0] + (tip[0] - root[0]) * t) * 0.6,
    (root[1] + (tip[1] - root[1]) * t) * 0.6,
    (root[2] + (tip[2] - root[2]) * t) * 0.6,
  ];
  const fringe = farFringe({
    face: skin,
    region: beardlineOf(head),
    axis: head.map(LEFT.tragion)[0] + 0.012 * s,
    round: 1.45,
    mouth: mouth[2],
    chin: head.map(MIDLINE.menton)[2],
    long: [0.128 * s, 0.075 * s],
    notch: 0.64,
    full: [0.018 * s, 0.004 * s],
    tone,
    cols: 14,
  });
  return merge([fringe, builtMoustache(head, tone(0.1), tone(0.5), 0.0125, 1)]);
}

/** A moustache of two solid locks, each from below the nose out past the mouth's corner, `r` thick on a
 *  head of scale 1 and `reach` × as long as the far one. At LOD2 it is all there is; at LOD1 it lies
 *  under the cards, which are too few there to cover the lips (D1419). */
export function builtMoustache(
  head: FaceHead,
  root: Vec3,
  tip: Vec3,
  r: number,
  reach: number,
): Mesh {
  const s = head.scale;
  const sub = head.map(MIDLINE.subnasale);
  const mouth = head.map(MIDLINE.stomionSup);
  const lab = head.map(MIDLINE.labraleSup);
  const locks = [1, -1].map(
    (side): FarLock => ({
      from: [lab[0] + 0.002 * s, side * -0.004 * s, sub[2] - 0.001 * s],
      to: [lab[0] - 0.01 * reach * s, side * 0.05 * reach * s, mouth[2] - 0.024 * reach * s],
      r: r * s,
    }),
  );
  return farLocks(locks, root, tip);
}

/** The moustache's roots (≤ 0 inside): the upper lip between the nose and the mouth, in front,
 *  and the tuft under the lower lip. */
export function moustacheOf(head: FaceHead): Field {
  const s = head.scale;
  const mouth = head.map(MIDLINE.stomionSup);
  const sub = head.map(MIDLINE.subnasale);
  // The upper lip, and the tuft under the lower lip down to the beard (no bare chin band).
  const lip = (p: Vec3): number =>
    Math.max(
      mouth[2] + 0.002 * s - p[2],
      p[2] - (sub[2] - 0.001 * s),
      Math.abs(p[1]) - 0.034 * s,
      mouth[0] - 0.012 * s - p[0],
    );
  const tuft = (p: Vec3): number =>
    Math.max(
      mouth[2] - 0.024 * s - p[2],
      p[2] - (mouth[2] - 0.009 * s),
      Math.abs(p[1]) - 0.022 * s,
      mouth[0] - 0.014 * s - p[0],
    );
  return (p) => Math.min(lip(p), tuft(p));
}

/** The beard's card layers (lock style: coarse cells): the hanging beard rooted on `roots`, short
 *  hair lying on the cheeks inside `line`, and a moustache rooted on the upper lip that leaves it
 *  and lies over it (combed out and down by the bust's comb), past the mouth's corners. */
export function beardLayers(head: FaceHead, roots: Field, line: Field, warm: Vec3): CardLayer[] {
  const s = head.scale;
  return [
    {
      name: 'beard',
      kind: 'beard',
      region: roots,
      density: 6000,
      length: 0.06 * s,
      width: 0.012 * s,
      lift: 0.3,
      bend: 0.6,
      droop: 0.45,
      clump: 3,
      fold: 0,
      tone: [0.6, 1.1],
      tint: warm,
    },
    // Short hair lying on the cheeks and the jaw: the beard's upper edge grows out of the
    // skin, with no bare band of the mass between the cheek line and the hanging locks.
    {
      name: 'beard_cheek',
      kind: 'beard',
      // (Lifted off the mass: cards hugging it at their 3 mm root sink lay buried in it.)
      region: line,
      density: 11000,
      length: 0.034 * s,
      width: 0.013 * s,
      lift: 0.22,
      bend: 0.7,
      droop: 0.4,
      fold: 0,
      tone: [0.6, 1.05],
      tint: warm,
      hug: 0.5,
    },
    {
      name: 'moustache',
      kind: 'beard',
      region: moustacheOf(head),
      density: 60000,
      length: 0.026 * s,
      width: 0.008 * s,
      // Out off the lip, then down over it: the field the cards root on is the head meshed at
      // 4.5 mm, which sits inside the lips' bulge, so cards hugging it lay under the visible lip.
      lift: 0.45,
      bend: 0.85,
      droop: 0.5,
      clump: 2,
      fold: 0,
      tone: [0.6, 1.05],
      tint: warm,
      hug: 0.2,
    },
  ];
}
