// What the rig's modules share: the two colours that tell a joint's halves apart, turned parts
// along the arm's axis, part-rings (a housing with a window, a split clamp) and rings of bolts.

import {
  dmath,
  hex,
  lathe,
  type Mesh,
  merge,
  place,
  prism,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { hexHead } from '../_parts/hex_bolt.ts';
import { METRIC, type MetricSize } from '../_parts/metric.ts';

export type Lod = 0 | 1 | 2;
/** A field over space, -1 to 1: where paint has worn. */
export type Wear = (p: Vec3) => number;

/** The half a joint starts from is blue, the half it goes to is orange, on every joint. */
export const FROM = hex('#2c5f8f');
export const TO = hex('#d2691e');
export const ALLOY = hex('#c2c6ca');
export const CAST = hex('#3b4045');
/** A cut face, as teaching models paint them: metal you would not see on the real part. */
export const CUT = hex('#b3261e');

const SIDES: readonly [number, number, number] = [32, 12, 6];

/** A turned part along X: `[radius, x]` pairs. Open where it runs on into the next colour; an end
 *  you can see starts or stops on the axis (radius 0). */
export const turned = (profile: readonly Vec2[], color: Vec3, z: number, lod: Lod): Mesh =>
  lathe({
    profile,
    axis: 'x',
    segments: SIDES[lod],
    color,
    strip: color === ALLOY ? 'aluminium' : 'steel_painted',
    at: [0, 0, z],
  });

/** A band this short is a chamfer. */
const CHAMFER = 0.005;

/** `turned`, with the paint of its chamfered rims knocked off here and there, down to the metal. */
export function painted(
  profile: readonly Vec2[],
  color: Vec3,
  z: number,
  lod: Lod,
  wear: Wear,
): Mesh {
  const pieces: Mesh[] = [];
  let run: Vec2[] = profile.slice(0, 1);
  for (let i = 1; i < profile.length; i++) {
    const p: Vec2 = profile[i - 1] ?? [0, 0];
    const q: Vec2 = profile[i] ?? p;
    if (dmath.hypot(q[0] - p[0], q[1] - p[1]) > CHAMFER) {
      run.push(q);
      continue;
    }
    if (run.length > 1) pieces.push(turned(run, color, z, lod));
    pieces.push(rubbed(turned([p, q], color, z, lod), wear));
    run = [q];
  }
  if (run.length > 1) pieces.push(turned(run, color, z, lod));
  return merge(pieces);
}

function rubbed(m: Mesh, wear: Wear): Mesh {
  const colors = m.colors.slice();
  for (let v = 0; v < colors.length; v += 3) {
    const at = wear([m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0]);
    const bare = Math.min(1, Math.max(0, 0.35 + 1.6 * at));
    for (let k = 0; k < 3; k++)
      colors[v + k] = (colors[v + k] ?? 0) * (1 - bare) + (ALLOY[k] ?? 0) * 0.8 * bare;
  }
  return { ...m, colors };
}

/** Points round a circle in a plane, `from` to `to` degrees, both ends in. */
export const arc = (r: number, from: number, to: number, lod: Lod): Vec2[] => {
  const n = Math.max(2, Math.ceil((Math.abs(to - from) / 360) * SIDES[lod]));
  return Array.from({ length: n + 1 }, (_, i): Vec2 => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [r * dmath.cos(a), r * dmath.sin(a)];
  });
};

/** A tube along X from `x0` to `x1` that runs only from one angle to another (0 = +Y, 90 = up). */
export function openTube(
  o: { readonly r: number; readonly bore: number; readonly x0: number; readonly x1: number },
  from: number,
  to: number,
  z: number,
  lod: Lod,
): Mesh {
  const ring = prism({
    profile: [...arc(o.r, from, to, lod), ...arc(o.bore, to, from, lod)],
    plane: 'yz',
    depth: o.x1 - o.x0,
    centred: false,
    color: TO,
    strip: 'steel_painted',
  });
  return cutFaces(place(ring, { at: [o.x0, 0, z] }), z);
}

/** Paint red what a cut laid bare: faces that look neither along the axis nor away from it. */
function cutFaces(m: Mesh, z: number): Mesh {
  const colors = m.colors.slice();
  for (let v = 0; v < m.positions.length; v += 3) {
    const [y, up] = [m.positions[v + 1] ?? 0, (m.positions[v + 2] ?? 0) - z];
    const l = Math.sqrt(y * y + up * up) || 1;
    const radial = ((m.normals[v + 1] ?? 0) * y + (m.normals[v + 2] ?? 0) * up) / l;
    if (Math.abs(m.normals[v] ?? 0) < 0.5 && Math.abs(radial) < 0.5) colors.set(CUT, v);
  }
  return { ...m, colors };
}

/** Bolt heads on a flange face at `x`, on a circle `pcd` across, facing +X or −X. */
export function boltRing(
  o: {
    readonly x: number;
    readonly pcd: number;
    readonly count: number;
    readonly size: MetricSize;
    readonly face: 1 | -1;
    /** Nuts are taller than heads and show the shank's end. */
    readonly nut?: boolean;
  },
  z: number,
  lod: Lod,
): Mesh[] {
  if (lod === 2) return [];
  const m = METRIC[o.size];
  const head = hexHead(m.s, o.nut ? m.m : m.k, lod);
  return Array.from({ length: o.count }, (_, i) => {
    const a = ((i + 0.5) / o.count) * Math.PI * 2;
    const at: Vec3 = [o.x, (o.pcd / 2) * dmath.cos(a), z + (o.pcd / 2) * dmath.sin(a)];
    return place(head, { pitch: (o.face * Math.PI) / 2, at });
  });
}

export const solid = (pieces: readonly Mesh[]): Mesh => merge([...pieces]);
