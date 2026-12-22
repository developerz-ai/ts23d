// QA `chain-cross`: one long limb may not pass through another during a clip (arm through arm, neck
// through neck). Each bone of a long chain is a capsule: its radius is the median distance of the
// skin it carries from the bone, or 3 % of the chain's length on an unskinned rig. Clips are
// posed at 15 fps and at every key that moves a chain, so a flick between frames is seen. Bone
// pairs already close at rest (arms meeting at the hub) are exempt, and a contact shallower than
// PENETRATION_SHARE of the two radii is soft flesh pressing, not a crossing.
// Skeletons with fewer than two long chains (tanks, quadrupeds) cost nothing here.

import {
  type Armature,
  type Bone,
  type Clip,
  type CompiledAsset,
  dmath,
  SKIN_INFLUENCES,
  type Vec3,
} from '../core/index.ts';
import { type BoneChain, boneEnd, longChains } from './chain-bones.ts';
import { clipPose, jointWorlds } from './clip-pose.ts';
import { skinned } from './deform.ts';
import type { Finding, Gate } from './types.ts';

export const CROSS_FPS = 15;
/** Interpenetration beyond this share of the two radii fails. */
export const PENETRATION_SHARE = 0.2;
/** Bones nearer than this many radii-sums at rest are neighbours by design: never compared. */
const REST_CLEARANCE = 1.5;
/** Capsule radius of an unskinned bone, share of its chain's length (so LODs with fewer, longer
 *  bones keep the same limb). An estimate: a slender limb; real radii come from the skin. */
const UNSKINNED_RADIUS = 0.03;

type Segment = readonly [Vec3, Vec3];

/** Shortest distance between two segments (Ericson, Real-Time Collision Detection 5.1.9). */
export function segmentDistance([p1, q1]: Segment, [p2, q2]: Segment): number {
  const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const clamp = (v: number): number => Math.max(0, Math.min(1, v));
  const d1 = sub(q1, p1);
  const d2 = sub(q2, p2);
  const r = sub(p1, p2);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);
  let s = 0;
  let t = 0;
  if (a > 1e-12 || e > 1e-12) {
    if (a <= 1e-12) t = clamp(f / e);
    else {
      const c = dot(d1, r);
      if (e <= 1e-12) s = clamp(-c / a);
      else {
        const b = dot(d1, d2);
        const den = a * e - b * b;
        s = den > 1e-12 ? clamp((b * f - c * e) / den) : 0;
        t = (b * s + f) / e;
        if (t < 0) [s, t] = [clamp(-c / a), 0];
        else if (t > 1) [s, t] = [clamp((b - c) / a), 1];
      }
    }
  }
  const x = sub(
    [p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s],
    [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t],
  );
  return dmath.hypot(x[0], x[1], x[2]);
}

/** Capsule radius per bone name: median skin distance, or the unskinned estimate. */
function boneRadii(
  asset: CompiledAsset,
  sk: Armature,
  chains: readonly BoneChain[],
): Map<string, number> {
  const wanted = new Set(chains.flatMap((c) => c.bones.map((b) => b.name)));
  const dists = new Map<string, number[]>();
  for (const { mesh } of skinned(asset)) {
    const P = mesh.positions;
    for (let v = 0; v < P.length / 3; v++) {
      let top = -1;
      let weight = 0;
      for (let k = 0; k < SKIN_INFLUENCES; k++) {
        const w = mesh.weights?.[v * SKIN_INFLUENCES + k] ?? 0;
        if (w > weight) [top, weight] = [mesh.joints?.[v * SKIN_INFLUENCES + k] ?? -1, w];
      }
      const b = sk.bones[top];
      if (!b || !wanted.has(b.name)) continue;
      const p: Vec3 = [P[v * 3] ?? 0, P[v * 3 + 1] ?? 0, P[v * 3 + 2] ?? 0];
      const d = segmentDistance([p, p], [b.head, b.tail]);
      const list = dists.get(b.name);
      if (list) list.push(d);
      else dists.set(b.name, [d]);
    }
  }
  const radii = new Map<string, number>();
  for (const c of chains)
    for (const b of c.bones) {
      const d = dists.get(b.name)?.sort((x, y) => x - y);
      const skin = d?.[Math.floor(d.length / 2)];
      radii.set(b.name, skin ?? c.length * UNSKINNED_RADIUS);
    }
  return radii;
}

/** A posed bone: its axis, radius and the sphere round it that spares most distance tests. */
interface Posed {
  readonly segment: Segment;
  readonly radius: number;
  readonly mid: Vec3;
  readonly bound: number;
}

function capsule(p: Vec3, q: Vec3, radius: number): Posed {
  const half = dmath.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / 2;
  const mid: Vec3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  return { segment: [p, q], radius, mid, bound: half + radius };
}

interface Hit {
  readonly a: string;
  readonly b: string;
  readonly depth: number;
  readonly share: number;
  readonly time: number;
}

/** The chain bones and everything above them: the bones whose keys can move a chain. */
function movers(sk: Armature, chains: readonly BoneChain[]): Set<string> {
  const parent = new Map(sk.bones.map((b) => [b.name, b.parent]));
  const out = new Set<string>();
  for (const c of chains)
    for (const b of c.bones)
      for (let n: string | undefined = b.name; n !== undefined && !out.has(n); n = parent.get(n))
        out.add(n);
  return out;
}

/** Times to pose, ascending: the 15 fps frames plus every key of a moving bone. Keys are 32-bit
 *  floats, so times are compared at a microsecond or each frame's key would be posed twice. */
function sampleTimes(clip: Clip, moving: ReadonlySet<string>): number[] {
  const at = (t: number): number => Math.round(t * 1e6) / 1e6;
  const frames = Math.max(1, Math.round(clip.seconds * CROSS_FPS));
  const times = new Set<number>();
  for (let f = 0; f <= frames; f++) times.add(at((f * clip.seconds) / frames));
  for (const t of clip.tracks) {
    if (!('bone' in t) || !moving.has(t.bone)) continue;
    for (const v of t.times) if (v >= 0 && v <= clip.seconds) times.add(at(v));
  }
  return [...times].sort((a, b) => a - b);
}

/** A bone of a long chain, and its place among all of them. */
interface Link {
  readonly bone: Bone;
  readonly chain: number;
  readonly radius: number;
}

/** Pairs of links of two chains that are apart at rest, the only ones allowed to be judged: chain
 *  by chain, i, j, i, j, … into `links`. */
function judged(links: readonly Link[]): Int32Array {
  const out: number[] = [];
  const chains: Array<Array<readonly [number, Link]>> = [];
  links.forEach((l, i) => {
    const own = chains[l.chain] ?? [];
    chains[l.chain] = own;
    own.push([i, l]);
  });
  chains.forEach((one, a) => {
    for (const other of chains.slice(a + 1))
      for (const [i, x] of one)
        for (const [j, y] of other) {
          const rest = segmentDistance([x.bone.head, x.bone.tail], [y.bone.head, y.bone.tail]);
          if (rest >= (x.radius + y.radius) * REST_CLEARANCE) out.push(i, j);
        }
  });
  return Int32Array.from(out);
}

export function chainCrossFindings(asset: CompiledAsset): Finding[] {
  const sk = asset.skeleton;
  const clips = asset.clips ?? [];
  if (!sk || clips.length === 0) return [];
  const chains = longChains(sk);
  if (chains.length < 2) return [];
  const radii = boneRadii(asset, sk, chains);
  const links: Link[] = chains.flatMap((c, chain) =>
    c.bones.map((bone) => ({ bone, chain, radius: radii.get(bone.name) ?? 0 })),
  );
  const pairs = judged(links);
  const moving = movers(sk, chains);
  const out: Finding[] = [];
  for (const clip of clips) {
    let worst: Hit | null = null;
    const crossing = new Set<string>();
    for (const time of sampleTimes(clip, moving)) {
      const w = jointWorlds(sk, clipPose(clip, time));
      const posed = links.map(({ bone, radius }) => {
        const j = w.get(bone.name);
        return j ? capsule(j.head, boneEnd(bone, j), radius) : null;
      });
      for (let k = 0; k < pairs.length; k += 2) {
        const [i, j] = [pairs[k] ?? 0, pairs[k + 1] ?? 0];
        const p = posed[i];
        const q = posed[j];
        if (!p || !q) continue;
        const reach = p.bound + q.bound;
        const dx = p.mid[0] - q.mid[0];
        const dy = p.mid[1] - q.mid[1];
        const dz = p.mid[2] - q.mid[2];
        if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
        const sum = p.radius + q.radius;
        const depth = sum - segmentDistance(p.segment, q.segment);
        if (depth <= sum * PENETRATION_SHARE) continue;
        const [x, y] = [links[i]?.bone.name ?? '', links[j]?.bone.name ?? ''];
        crossing.add(`${x}|${y}`);
        if (!worst || depth / sum > worst.share)
          worst = { a: x, b: y, depth, share: depth / sum, time };
      }
    }
    if (worst)
      out.push({
        gate: 'chain-cross',
        code: 'T3D_QA_CHAIN_CROSS',
        message: `T3D_QA_CHAIN_CROSS clip '${clip.name}': '${worst.a}' passes ${(worst.depth * 100).toFixed(1)} cm into '${worst.b}' at ${worst.time.toFixed(3)} s, ${crossing.size} bone pair(s) in all`,
        fix: "spread the chains' phases or targets so their paths stay apart, or give each limb its own sector round the body",
      });
  }
  return out;
}

export const chainCross: Gate = (asset) => chainCrossFindings(asset);
