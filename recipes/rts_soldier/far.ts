// The Warden at LOD2: what near is a part of its own is a painted face of the limb under it, and what
// nobody sees is left off to pay for his belt, straps and lit cell (load.ts, carbine.ts).

import { marked, without } from '../_lib/rts/far-marks.ts';
import type { FigurePoints } from '../_lib/rts/figure.ts';
import { type Kit, role } from '../_lib/rts/finish.ts';
import { BONE, JACKET } from '../_lib/rts/style.ts';

export function farMarks(kit: Kit, pts: FigurePoints): void {
  // (The limbs' canvas strip tints what it is given.)
  const pale = role(BONE, 'canvas').color ?? BONE;
  // The greaves are the shins' own front, cop and gauntlet the whole forearm, over dark cloth.
  kit.post(
    (n) => n.startsWith('shin_'),
    (m) => marked(m, pale, ({ n }) => n[0] > 0.6),
  );
  kit.post(
    (n) => /^arm_[lr]_fore$/.test(n),
    (m) => marked(m, pale, () => true),
  );
  // The breast and belly plates are the torso's own front and the gorget its topmost ring; sides and
  // back are the jacket between them.
  const gorget = 1.43;
  kit.post(
    (n) => n === 'torso',
    (m) => marked(m, JACKET, ({ n, at }) => n[0] < 0.5 && !at.every((p) => p[2] > gorget)),
  );
  // The skull inside the helmet, and the crotch side of the thighs inside the seat.
  const brow = pts.head[2] + 0.02;
  kit.post(
    (n) => n === 'head',
    (m) => without(m, ({ at }) => at.every((p) => p[2] > brow)),
  );
  for (const [k, side] of [
    ['l', 1],
    ['r', -1],
  ] as const)
    kit.post(
      (n) => n === `thigh_${k}`,
      (m) => without(m, ({ n, at }) => n[1] * side < -0.6 && at.every((p) => p[2] > 0.84)),
    );
}
