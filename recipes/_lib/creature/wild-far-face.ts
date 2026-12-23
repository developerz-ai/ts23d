// The far face of an animal of the creature kind: where the line of its closed mouth runs and how its eyes open,
// read off the kind's own head layout, for `farFace` to lay on the head as it is meshed.

import { type CreatureInfo, dmath, type Mesh } from '@developerz.ai/ts23d';
import { farFace, type LineStation } from './far-face.ts';
import { pitched } from './wild-parts.ts';

/** The closed mouth and the eyes a far head is told by, on the far head as meshed. */
export function faceOn(head: Mesh, info: CreatureInfo): Mesh {
  const { L, lc, rt, zm, corner, eye } = info.head;
  const frame = info.bones.head;
  const long = L - lc;
  const half = 0.13 * rt;
  const place = (x: number, z: number, turn: number, h: number): LineStation => ({
    from: pitched(frame, [x, 0, z]),
    out: pitched(frame, [dmath.cos(turn), dmath.sin(turn), 0]),
    half: h,
  });
  const side = Math.PI / 2;
  const open = ((eye.aperture ?? 0) * Math.PI) / 180;
  const front = L - 0.9 * rt;
  return farFace(
    head,
    L,
    [
      [
        place(front, zm, 0, half),
        place(front, zm, side / 2, half),
        ...[1, 0.75, 0.5, 0.25, 0].map((t) => place(lc + t * (long - 0.85 * rt), zm, side, half)),
        place(0.95 * lc, 0.6 * zm + 0.4 * corner[2], side, 0.7 * half),
        place(corner[0], corner[2], side, 0),
      ],
    ],
    {
      centre: pitched(frame, eye.centre),
      out: pitched(frame, [dmath.cos(open), dmath.sin(open), 0]),
      size: [0.95 * eye.r, 0.76 * eye.r],
      proud: [0.9 * eye.r, 0.5 * eye.r],
      iris: eye.colours.iris,
    },
  );
}
