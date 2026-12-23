// The hall's gable ends for the crowd camera: the oak frame, and in front the round window in its stone
// ring, as flat faces laid on the plaster. Near they are beams, a turned ring and a rose (roof.ts).

import { dmath, type Mesh, MeshBuilder, merge, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { BONE_DARK, GLOW } from '../_lib/rts/style.ts';
import { EAVES, HALF_X, HALF_Y, WALL_T } from './plan.ts';
import { RIDGE, TIMBER } from './roof.ts';

/** How far each layer stands off the plaster, metres: beams, over them the ring, over that the glass. (An
 *  engine tells no two millimetres apart from a hundred metres: the layers would flicker.) */
export const LAYER = { beam: 0.02, ring: 0.035, glass: 0.05 } as const;
/** Width of a beam; a little more than the near one's 26 cm, which was a hair from up there. */
const BEAM = 0.32;
const SIDES = 8;
const HEART = EAVES + 1.25;

type Yz = readonly [number, number];
const PLAIN: [number, number] = ((r) => [(r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2])(stripRect('plain'));

/** A flat face on the front (`end` 1) or rear (−1) wall, its corners counter-clockwise from outside. */
function face(end: 1 | -1, off: number, ring: readonly Yz[], color: Vec3): Mesh {
  const b = new MeshBuilder();
  const ids = ring.map(([y, z]) =>
    b.vertex({
      p: [end * (HALF_X + WALL_T / 2 + off), end * y, z],
      n: [end, 0, 0],
      uv: PLAIN,
      color,
    }),
  );
  for (let i = 1; i + 1 < ids.length; i++) b.tri(ids[0] ?? 0, ids[i] ?? 0, ids[i + 1] ?? 0);
  return b.build();
}

/** The four corners of a beam between two points of the wall. */
function beam([ay, az]: Yz, [by, bz]: Yz): Yz[] {
  const len = dmath.hypot(by - ay, bz - az);
  const [u, v] = [((by - ay) / len) * (BEAM / 2), ((bz - az) / len) * (BEAM / 2)];
  return [
    [ay + v, az - u],
    [by + v, bz - u],
    [by - v, bz + u],
    [ay - v, az + u],
  ];
}

const disc = (r: number): Yz[] =>
  Array.from({ length: SIDES }, (_, i) => {
    const a = ((i + 0.5) / SIDES) * 2 * Math.PI;
    return [r * dmath.cos(a), HEART + r * dmath.sin(a)];
  });

/** Tie beam, king post and two struts on both ends, the window's stone ring on the front. */
export function farFrame(): Mesh {
  const [foot, h] = [EAVES + 0.14, RIDGE - EAVES];
  const beams = [
    beam([-HALF_Y + 0.2, foot], [HALF_Y - 0.2, foot]),
    beam([0, foot], [0, RIDGE - 0.35]),
    beam([-HALF_Y * 0.55, foot], [-0.12, EAVES + h * 0.62]),
    beam([0.12, EAVES + h * 0.62], [HALF_Y * 0.55, foot]),
  ];
  return merge([
    ...([1, -1] as const).flatMap((end) => beams.map((b) => face(end, LAYER.beam, b, TIMBER))),
    face(1, LAYER.ring, disc(0.84), BONE_DARK),
  ]);
}

/** The lit round window: it belongs to the part that glows (`windows`). */
export const farOculus = (): Mesh => face(1, LAYER.glass, disc(0.62), GLOW);
