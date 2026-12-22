// Clip evaluation for QA (ADR 013): a clip's keys sampled at a time (translation lerp, rotation
// nlerp — what glTF LINEAR does), and the joints' world heads and rotations under that pose, the
// same forward kinematics the GLB's joint nodes get (rest = translation only, keys relative).

import {
  type Armature,
  type Clip,
  dmath,
  type Quat,
  quatRotate,
  type Track,
  type Vec3,
} from '../core/index.ts';

export interface ClipPose {
  readonly rotation: Map<string, Quat>;
  /** Translation offset from the rest position, parent frame. */
  readonly translation: Map<string, Vec3>;
}

export interface JointWorld {
  readonly head: Vec3;
  readonly rot: Quat;
}

const qmul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];

/** The key a track is at: the last one at or before `time`, and how far on towards the next. */
function keyAt(t: Float32Array, time: number): readonly [key: number, on: number] {
  const n = t.length;
  if (time <= (t[0] ?? 0)) return [0, 0];
  if (time >= (t[n - 1] ?? 0)) return [n - 1, 0];
  // Binary search, because long clips are sampled at every frame.
  let i = 0;
  let hi = n - 2;
  while (i < hi) {
    const mid = (i + hi + 1) >> 1;
    if ((t[mid] ?? 0) <= time) i = mid;
    else hi = mid - 1;
  }
  return [i, (time - (t[i] ?? 0)) / ((t[i + 1] ?? 1) - (t[i] ?? 0))];
}

function rotationAt(tr: Track, time: number): Quat {
  const [i, u] = keyAt(tr.times, time);
  const v = tr.values;
  const o = i * 4;
  const [x, y, z, w] = [v[o] ?? 0, v[o + 1] ?? 0, v[o + 2] ?? 0, v[o + 3] ?? 0];
  // On a key (or past the ends) the key itself, as stored.
  if (u === 0 && (i === 0 || i === tr.times.length - 1)) return [x, y, z, w];
  const [p, q, r, s] = [v[o + 4] ?? 0, v[o + 5] ?? 0, v[o + 6] ?? 0, v[o + 7] ?? 0];
  // The short way round.
  const d = x * p + y * q + z * r + w * s < 0 ? -1 : 1;
  const a = x + (p * d - x) * u;
  const b = y + (q * d - y) * u;
  const c = z + (r * d - z) * u;
  const e = w + (s * d - w) * u;
  const l = dmath.hypot(a, b, c, e);
  return [a / l, b / l, c / l, e / l];
}

function translationAt(tr: Track, time: number): Vec3 {
  const [i, u] = keyAt(tr.times, time);
  const v = tr.values;
  const o = i * 3;
  const [x, y, z] = [v[o] ?? 0, v[o + 1] ?? 0, v[o + 2] ?? 0];
  if (u === 0) return [x, y, z];
  return [
    x + ((v[o + 3] ?? 0) - x) * u,
    y + ((v[o + 4] ?? 0) - y) * u,
    z + ((v[o + 5] ?? 0) - z) * u,
  ];
}

/** The clip's bone keys at `time` seconds. */
export function clipPose(clip: Clip, time: number): ClipPose {
  const rotation = new Map<string, Quat>();
  const translation = new Map<string, Vec3>();
  for (const tr of clip.tracks) {
    if (!('bone' in tr)) continue;
    if (tr.path === 'rotation') rotation.set(tr.bone, rotationAt(tr, time));
    else if (tr.path === 'translation') translation.set(tr.bone, translationAt(tr, time));
  }
  return { rotation, translation };
}

const NO_TURN: Quat = [0, 0, 0, 1];
const NO_SHIFT: Vec3 = [0, 0, 0];

/** Each skeleton's rest heads by bone name: a clip poses it hundreds of times. */
const restHeads = new WeakMap<Armature, ReadonlyMap<string, Vec3>>();

/** World head + rotation of every joint (parents precede children). */
export function jointWorlds(sk: Armature, pose: ClipPose): Map<string, JointWorld> {
  const out = new Map<string, JointWorld>();
  const rest = restHeads.get(sk) ?? new Map(sk.bones.map((b) => [b.name, b.head]));
  restHeads.set(sk, rest);
  for (const b of sk.bones) {
    const r = pose.rotation.get(b.name) ?? NO_TURN;
    const d = pose.translation.get(b.name) ?? NO_SHIFT;
    const p = b.parent === undefined ? undefined : out.get(b.parent);
    const ph = b.parent === undefined ? undefined : rest.get(b.parent);
    if (p && ph) {
      const o = quatRotate(p.rot, [
        b.head[0] - ph[0] + d[0],
        b.head[1] - ph[1] + d[1],
        b.head[2] - ph[2] + d[2],
      ]);
      out.set(b.name, {
        head: [p.head[0] + o[0], p.head[1] + o[1], p.head[2] + o[2]],
        rot: qmul(p.rot, r),
      });
    } else
      out.set(b.name, { head: [b.head[0] + d[0], b.head[1] + d[1], b.head[2] + d[2]], rot: r });
  }
  return out;
}
