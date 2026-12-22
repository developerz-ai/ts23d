// The five necks: where each is rooted across the shoulders, how it is posed, and the head and jaw
// bones it carries, with the frame each head is sculpted in.

import { type ChainSpec, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { aimed, along, cross, rounded, unit } from './aim.ts';
import { DESIGN, NECK_LINKS, NECKS } from './design.ts';
import { neckRelief, neckTint } from './skin.ts';

/** One neck's pose: where its tip goes, how deep its S, where its head looks. */
export interface NeckPose {
  readonly tip: Vec3;
  /** Sideways and up bulge of the S, metres. */
  readonly bulge: number;
  readonly look: Vec3;
  readonly tone: number;
}

export const NECK_POSES: readonly NeckPose[] = [
  { tip: [2.42, -2.26, 2.78], bulge: 0.19, look: [0.86, -0.46, -0.2], tone: 0.0 },
  { tip: [2.3, -1.24, 3.3], bulge: 0.22, look: [0.92, -0.2, -0.34], tone: 0.1 },
  { tip: [2.16, 0.06, 3.8], bulge: 0.17, look: [0.97, 0.02, -0.24], tone: 0.04 },
  { tip: [2.46, 1.34, 2.92], bulge: 0.2, look: [0.9, 0.3, -0.06], tone: 0.12 },
  { tip: [2.66, 2.14, 2.3], bulge: 0.18, look: [0.82, 0.54, -0.26], tone: 0.02 },
];

export const NECK_IDS = NECK_POSES.map((_, k) => `neck_${k}`);
export const HEAD_IDS = NECK_POSES.map((_, k) => `head_${k}`);
export const JAW_IDS = NECK_POSES.map((_, k) => `jaw_${k}`);

/** Shoulder root of neck k, a row across the front of the trunk. */
export function neckRoot(k: number): Vec3 {
  const f = k / (NECKS - 1) - 0.5;
  return [0.9 - Math.abs(f) * 0.14, f * 0.72, 1.2 - Math.abs(f) * 0.08];
}

function neckPath(k: number): Vec3[] {
  const pose = NECK_POSES[k] as NeckPose;
  const r = neckRoot(k);
  const d: Vec3 = [pose.tip[0] - r[0], pose.tip[1] - r[1], pose.tip[2] - r[2]];
  const side = unit(cross(d, [0, 0, 1]));
  const up = unit(cross(side, d));
  return [0, 0.17, 0.36, 0.56, 0.76, 0.9, 1].map((t) => {
    // Leaves the shoulder forward and up, then an S: back over the shoulder, out to the head.
    // The S eases in: a thick neck cannot start it right at the shoulder.
    const ease = dmath.pow(Math.min(1, t / 0.3), 2) * (3 - 2 * Math.min(1, t / 0.3));
    const s = dmath.sin(t * Math.PI * 2) * (1 - t * 0.25) * ease;
    const rise = dmath.sin(t * Math.PI) * 0.16;
    const out = along(r, d, t * (0.55 + 0.45 * t));
    return along(
      along(out, up, pose.bulge * s + rise),
      side,
      pose.bulge * 0.3 * s * (k % 2 ? 1 : -1),
    );
  });
}

export function neckAimed(k: number) {
  const pose = NECK_POSES[k] as NeckPose;
  return aimed(neckSpec(k, pose), [0, 0, 1]);
}

/** Section angle of the top of neck k at arc fraction u: where its spine row runs. */
export const neckTop = (k: number, u: number): number => neckAimed(k).top(u);

function neckSpec(k: number, pose: NeckPose): ChainSpec {
  return {
    name: `neck_${k}`,
    parent: { chain: 'body', link: 1 },
    ...rounded(neckPath(k), [0.27, 0.215, 0.18, 0.155, 0.135, 0.12, 0.112]),
    links: NECK_LINKS,
    antiFold: true,
    blend: 0.15,
    blendWith: NECK_POSES.map((_, j) => `neck_${j}`).filter((_, j) => j !== k),
    detail: { rings: [4, 3, 1], sides: [32, 12, 7] },
    uvBands: 4,
    relief: neckRelief(k),
    tint: neckTint(pose.tone, k),
  };
}

/** The frame a head is sculpted in: +X toward the snout, +Z up the skull, origin at the occiput. */
export interface HeadFrame {
  readonly at: Vec3;
  readonly x: Vec3;
  readonly y: Vec3;
  readonly z: Vec3;
}

export function headFrame(k: number): HeadFrame {
  const pose = NECK_POSES[k] as NeckPose;
  const x = unit(pose.look);
  const y = unit(cross([0, 0, 1], x));
  return { at: pose.tip, x, y, z: cross(x, y) };
}

export const toWorld = (f: HeadFrame, p: Vec3): Vec3 => [
  f.at[0] + f.x[0] * p[0] + f.y[0] * p[1] + f.z[0] * p[2],
  f.at[1] + f.x[1] * p[0] + f.y[1] * p[1] + f.z[1] * p[2],
  f.at[2] + f.x[2] * p[0] + f.y[2] * p[1] + f.z[2] * p[2],
];

/** Hinge of the lower jaw, skull frame. */
export const JAW_HINGE: Vec3 = [0.03, 0, -0.06];

/** How far each mouth hangs open at rest, radians. */
export const JAW_REST: readonly number[] = [0.2, 0.09, 0.34, 0.14, 0.26];

export const headChain = (k: number): ChainSpec => {
  const f = headFrame(k);
  return {
    name: `head_${k}`,
    parent: { chain: `neck_${k}`, link: NECK_LINKS - 1 },
    path: [f.at, toWorld(f, [DESIGN.head * 0.5, 0, 0]), toWorld(f, [DESIGN.head, 0, 0])],
    radius: [0.12, 0.09, 0.04],
    links: 1,
    skin: false,
  };
};

/** Jaw tip in the skull frame, opened by `a` about the hinge. */
export function jawTip(a: number): Vec3 {
  const L = DESIGN.head * 0.78;
  return [JAW_HINGE[0] + dmath.cos(a) * L, 0, JAW_HINGE[2] - dmath.sin(a) * L];
}

export const jawChain = (k: number): ChainSpec => {
  const f = headFrame(k);
  return {
    name: `jaw_${k}`,
    parent: { chain: `head_${k}`, link: 0 },
    path: [toWorld(f, JAW_HINGE), toWorld(f, jawTip(JAW_REST[k] ?? 0.1))],
    radius: [0.08, 0.035],
    links: 1,
    skin: false,
  };
};
