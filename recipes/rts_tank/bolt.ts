// The Brinehound's one bolt: a six-sided head (18 triangles; a bevelled cube cost 44 and read as a
// cube), and its two seatings, on a face looking up and on one looking sideways.

import { lathe, type Mesh, place, type Vec3 } from '@developerz.ai/ts23d';
import { IRON } from '../_lib/rts/style.ts';

/** Head of radius `r` standing `h` proud on +X at the origin, its foot 6 mm in the plate. */
export function hexBolt(r: number, h: number): Mesh {
  return lathe({
    profile: [
      [r, -0.006],
      [r, h],
      [0, h],
    ],
    segments: 6,
    axis: 'x',
    color: IRON,
  });
}

/** On a face looking up; `lean` tips that face toward +X (radians). */
export const boltUp = (at: Vec3, r: number, h: number, lean = 0): Mesh =>
  place(hexBolt(r, h), { at, pitch: lean - Math.PI / 2 });

/** On a side face, `s` +1 for the left. */
export const boltSide = (at: Vec3, s: number, r: number, h: number): Mesh =>
  place(hexBolt(r, h), { at, yaw: (s * Math.PI) / 2 });
