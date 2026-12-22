// Head appendages, head-local (+X along the skull, left = +Y): how tall the ears stand and which
// way they rise (the ear bones and the ear shells, creature-ears.ts, share it), and the upper
// canines as keratin tubes rooted above the lip line.

import { type Mesh, merge, place, type Vec3 } from '../core/index.ts';
import { v3 } from './creature-curve.ts';
import type { HeadLayout } from './creature-head.ts';
import { type CreatureSpec, faceOf } from './creature-spec.ts';
import { keratin } from './creature-tube.ts';

/** Ear height ÷ head length. */
export function earHeight(s: CreatureSpec): number {
  const shape = faceOf(s).ears;
  return shape === 'none' ? 0 : (s.face?.earLength ?? (shape === 'erect' ? 0.38 : 0.2));
}

/** The ear's rising direction (left), head-local. */
export const EAR_UP: Vec3 = v3.norm([-0.25, 0.4, 1]);

/** The ear's axes, head-local (left): up, out of the cup, and across toward the front edge. */
export function earFrame(): { up: Vec3; face: Vec3; side: Vec3 } {
  const up = EAR_UP;
  const f = v3.norm([1, 0.4, 0]);
  const face = v3.norm(v3.sub(f, v3.mul(up, v3.dot(f, up))));
  return { up, face, side: v3.cross(face, up) };
}

/** Upper canines, both sides: roots above the lip line, crowns outside the lower lip. */
export function fangs(l: HeadLayout, s: CreatureSpec, lod: number): Mesh | null {
  if (!s.face?.fangs) return null;
  const len = 0.11 * l.L;
  const one = keratin({
    base: [l.L - l.rt * 1.5, l.rt * 0.72, l.zm + len * 0.55],
    dir: [0.08, 0.06, -1],
    down: [-1, 0, 0],
    length: len,
    radius: 0.022 * l.L,
    curl: 18,
    segments: lod === 0 ? 6 : 3,
    sides: lod === 0 ? 8 : 5,
    colors: [
      [0.78, 0.72, 0.6],
      [0.88, 0.84, 0.74],
      [0.93, 0.9, 0.82],
    ],
  });
  return merge([one, place(one, { scale: [1, -1, 1] })]);
}
