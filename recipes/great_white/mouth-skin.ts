// Where the lower jaw meets the head. The jaw's skin is the head's own surface, so the two must
// move as one: the resting gape and the jaw bone's weight are one function of rest position, laid
// on the jaw and on the skin round it (the cheeks behind the mouth corners and the throat behind the
// hinge), so wherever the two surfaces touch at rest they stay together through every clip.

import { dmath, type Mesh, SKIN_INFLUENCES, type Vec3, WEIGHT_STEP } from '@developerz.ai/ts23d';
import { clamp, smooth } from '../_lib/body-plan-kit.ts';
import {
  axisZ,
  MOUTH,
  pocketMask,
  tOf,
  undersideZ,
  X_CORNER,
  X_HINGE,
  X_MOUTH,
} from './anatomy.ts';

/** The mouth hangs slightly open at rest, as in photos, so the teeth show. */
export const REST_GAPE = (6 * Math.PI) / 180;
/** Jaw hinge height: the lower jaw bone's head (great_white.ts SPEC). */
export const HINGE_Z = undersideZ(X_HINGE, 0) + 0.05;

/** Width of the band past the mouth pocket's sides over which the jaw's skin tucks under the cheek. */
export const TUCK_BAND = 0.02;

/** Half-width of the lower jaw's skin at x: just inside the mouth arc in front (the lip line);
 *  behind the corners `TUCK_BAND` past the mouth pocket's sides, where it tucks under the cheek. */
export function jawEdgeY(x: number): number {
  const arc = MOUTH.half * Math.sqrt(clamp((X_MOUTH - x) / MOUTH.depth));
  return arc + (MOUTH.half + TUCK_BAND - arc) * smooth(X_CORNER + 0.05, X_CORNER - 0.02, x);
}

/** Height of the jaw skin's lateral edge at x. */
export const jawEdgeZ = (x: number): number => undersideZ(x, jawEdgeY(x));

/** A point turned jaw-down about the hinge by `angle`. */
export function aboutHinge(p: Vec3, angle: number): Vec3 {
  const [dx, dz] = [p[0] - X_HINGE, p[2] - HINGE_Z];
  const [c, s] = [dmath.cos(angle), dmath.sin(angle)];
  return [X_HINGE + dx * c + dz * s, p[1], HINGE_Z - dx * s + dz * c];
}

/** Share of the lower jaw's motion a point of the head's skin takes (rest position): all of it on
 *  the rim the jaw tucks under behind the mouth corners, fading up the cheek over 5 cm and over 30 cm down the
 *  throat behind the hinge; none on the upper lip, the pocket's roof or above the axis. */
export function skinShare(p: Vec3): number {
  const [x, y, z] = p;
  if (z >= axisZ(tOf(x))) return 0;
  const cheek = smooth(jawEdgeZ(x) + 0.06, jawEdgeZ(x) + 0.01, z);
  const behind = smooth(X_CORNER + 0.03, X_CORNER - 0.01, x);
  const throat = smooth(X_HINGE - 0.3, X_HINGE - 0.01, x);
  return (1 - pocketMask(x, y)) * cheek * behind * throat;
}

/** Up to four (joint, weight) pairs renormalised onto the 1/255 grid, largest remainders first. */
function quantise(pairs: readonly (readonly [number, number])[]): [number, number][] {
  const top = [...pairs]
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, SKIN_INFLUENCES);
  const sum = top.reduce((s, [, w]) => s + w, 0);
  const raw = top.map(([, w]) => (w / sum) * 255);
  const q = raw.map(Math.floor);
  let left = 255 - q.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    q[i] = (q[i] ?? 0) + 1;
  }
  return top.map(([j], i): [number, number] => [j, q[i] ?? 0]).filter(([, w]) => w > 0);
}

/**
 * A skinned mesh with the jaw's share of each vertex (`share`, of its rest position) applied: the
 * resting gape turns it about the hinge by that share, and that share of its weight moves onto the
 * lower jaw's bone (joint index `jaw`).
 */
export function followJaw(m: Mesh, jaw: number, share: (p: Vec3) => number): Mesh {
  const js = m.joints;
  const ws = m.weights;
  if (!js || !ws) return m;
  const positions = new Float32Array(m.positions);
  const normals = new Float32Array(m.normals);
  const joints = new Uint16Array(js);
  const weights = new Float32Array(ws);
  for (let v = 0; v < m.positions.length / 3; v++) {
    const p: Vec3 = [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    const s = clamp(share(p));
    if (s <= 0) continue;
    const a = REST_GAPE * s;
    positions.set(aboutHinge(p, a), v * 3);
    const n = aboutHinge(
      [X_HINGE + (m.normals[v * 3] ?? 0), 0, HINGE_Z + (m.normals[v * 3 + 2] ?? 0)],
      a,
    );
    normals.set([n[0] - X_HINGE, m.normals[v * 3 + 1] ?? 0, n[2] - HINGE_Z], v * 3);
    const pairs: [number, number][] = [[jaw, s]];
    for (let k = 0; k < SKIN_INFLUENCES; k++) {
      const w = ws[v * SKIN_INFLUENCES + k] ?? 0;
      if (w > 0) pairs.push([js[v * SKIN_INFLUENCES + k] ?? 0, w * (1 - s)]);
    }
    const q = quantise(pairs);
    for (let k = 0; k < SKIN_INFLUENCES; k++) {
      joints[v * SKIN_INFLUENCES + k] = q[k]?.[0] ?? 0;
      weights[v * SKIN_INFLUENCES + k] = (q[k]?.[1] ?? 0) * WEIGHT_STEP;
    }
  }
  return { ...m, positions, normals, joints, weights };
}
