// Lettering that lies on the jar's wall. `text` seats a raised letter stroke by stroke, each on one straight
// slab: right on a pipe, but a jar's shoulder leans inwards, and there every upright stroke stood off it by
// its own height, like a thorn. Here flat lettering is cut small and each corner laid on the wall as the
// lathe builds it, facets and all.

import { dmath, type Mesh, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { tessellate } from '../_lib/finish/finish.ts';

/** The outer wall: its profile (radius, height) from the foot up, and the lathe's sides. */
export interface Wall {
  readonly profile: readonly Vec2[];
  readonly sides: number;
}

/** Radius of the wall at height `z`, and how much it changes with the height there. */
function wallAt({ profile }: Wall, z: number): { r: number; lean: number } {
  const i = Math.max(
    1,
    profile.findIndex((p) => p[1] >= z),
  );
  const [[r0, z0], [r1, z1]] = [profile[i - 1] ?? [0, 0], profile[i] ?? [0, 1]];
  const lean = (r1 - r0) / (z1 - z0 || 1);
  return { r: r0 + (z - z0) * lean, lean };
}

/** The spot of the wall at height `z` and bearing `a`, and which way it looks. A facet is flat: its middle
 *  lies nearer the axis than its two edges. */
export function spotOn(wall: Wall, z: number, a: number): { at: Vec3; n: Vec3 } {
  const side = (2 * Math.PI) / wall.sides;
  const { r, lean } = wallAt(wall, z);
  // The lathe's first corner is at −Y.
  const from = a + Math.PI / 2;
  const off = from - (Math.floor(from / side) + 0.5) * side;
  const flatR = (r * dmath.cos(side / 2)) / dmath.cos(off);
  const [c, s] = [dmath.cos(a), dmath.sin(a)];
  const k = dmath.hypot(1, lean);
  return { at: [flatR * c, flatR * s, z], n: [c / k, s / k, -lean / k] };
}

/** Longest edge of a letter's pieces, m: a third of the rows' distance on the wall. */
const PIECE = 0.005;

/**
 * `flat` (lettering in the YZ plane, centred on the origin, that rises along +X) on the wall at height `z`
 * and bearing `yaw`, its height measured up the slope.
 */
export function onWall(flat: Mesh, wall: Wall, z: number, yaw: number): Mesh {
  const m = tessellate(flat, PIECE);
  const here = wallAt(wall, z);
  const slope = dmath.hypot(1, here.lean);
  const positions = new Float32Array(m.positions.length);
  const normals = new Float32Array(m.normals.length);
  for (let v = 0; v < positions.length; v += 3) {
    const [rise, along, up] = [
      m.positions[v] ?? 0,
      m.positions[v + 1] ?? 0,
      m.positions[v + 2] ?? 0,
    ];
    const a = yaw + along / here.r;
    const { at, n } = spotOn(wall, z + up / slope, a);
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    /** From the letter's own axes (out of the wall, along it, up it) into the world. */
    const turn = (x: number, y: number, h: number): Vec3 => {
      const level = n[0] * c + n[1] * s;
      const out = x * level - h * n[2];
      return [out * c - y * s, out * s + y * c, h * level + x * n[2]];
    };
    const [dx, dy, dz] = turn(rise, 0, 0);
    positions.set([at[0] + dx, at[1] + dy, at[2] + dz], v);
    normals.set(turn(m.normals[v] ?? 0, m.normals[v + 1] ?? 0, m.normals[v + 2] ?? 0), v);
  }
  return { ...m, positions, normals };
}
