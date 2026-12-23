// A coat drawn over a model's own skin: locks of hair that lie along the flow and overlap like
// shingles, each with a pointed tip and a shadow under it, and single hairs inside them. For a
// place where the generator drew fur as smooth swirls, which light up as wet clay.

import type { Vec3 } from '@developerz.ai/ts23d';
import { noiseField, sstep } from './noise.ts';
import type { Dab, Maps } from './paint.ts';
import type { RestBone } from './rest.ts';
import { type Box, boxed, EVERYWHERE } from './surface.ts';
import { meanColour } from './tone.ts';

export interface Fur {
  /** 0..1 per position. */
  readonly where: (p: Vec3) => number;
  /** A box that holds the whole patch: nothing outside it is asked. */
  readonly within?: Box;
  /** The way the hair lies, root to tip. */
  readonly flow: Vec3;
  /** A lock's width and its visible length, metres. */
  readonly lock: number;
  readonly length: number;
  /** 0..1: how far the shadow between locks darkens the coat. */
  readonly depth: number;
  readonly seed: number;
  /** Linear colour the coat leans to, and how far. */
  readonly tint?: { readonly to: Vec3; readonly amount: number };
}

/** How high a lock's tip stands off the skin, as a part of its width. */
const LIFT = 0.1;

export function fur(maps: Maps, o: Fur): void {
  const [f, a, b] = basis(o.flow);
  const clumps = noiseField(o.lock, o.seed);
  const rags = noiseField(o.lock * 0.4, o.seed + 3);
  const hairs = noiseField(o.lock * 0.16, o.seed + 7);
  const grown = (p: Vec3): { readonly rise: number; readonly hair: number } => {
    const x = dot(p, a);
    const y = dot(p, b);
    const z = dot(p, f);
    const clump = clumps(x, y, z * 0.12);
    const ragged = rags(x, y, z * 0.12);
    const hair = hairs(x, y, z * 0.06);
    // Tips end lock by lock, and hair by hair inside a lock: no clean edge anywhere.
    const row = z / o.length + 2.2 * clump + 0.7 * ragged + 0.5 * hair + 100;
    return { rise: row - Math.floor(row), hair };
  };
  const { within = EVERYWHERE } = o;
  const mean = meanColour(maps, 3 * o.lock, within);
  maps.dab((p): Dab | null => {
    const m = o.where(p);
    const base = m > 0 ? mean(p) : null;
    if (!base) return null;
    const { rise, hair } = grown(p);
    // Dark where the lock comes out from under the tip above it, paler to its own tip.
    const root = 1 - sstep(0, 0.5, rise) * (1 - 0.6 * sstep(0.8, 1, rise));
    const value = 1 + o.depth * (0.35 - root) + 0.7 * (hair - 0.5);
    const lean = o.tint?.amount ?? 0;
    const to = (k: 0 | 1 | 2) => (base[k] * (1 - lean) + (o.tint?.to[k] ?? 0) * lean) * value;
    return { tint: { to: [to(0), to(1), to(2)], amount: m } };
  }, within);
  maps.flatten((p) => 1 - 0.85 * Math.max(0, o.where(p)), within);
  const height = (p: Vec3) => {
    const { rise, hair } = grown(p);
    // The tip falls back to the skin over a fifth of the row, not in one texel.
    const lock = rise < 0.8 ? rise / 0.8 : (1 - rise) / 0.2;
    return o.lock * (LIFT * lock + 0.05 * hair);
  };
  maps.emboss(o.where, height, o.lock * 0.06, within);
}

/** 0..1: the chest of a quadruped, from under the jaw down to where the forelegs leave it. */
export function chest(bone: (name: string) => RestBone, h: number): (p: Vec3) => number {
  const [shoulder, neck, head] = ['fore_r_0', 'neck_0', 'head'].map((n) => bone(n).head) as [
    Vec3,
    Vec3,
    Vec3,
  ];
  const rise = (head[2] - neck[2]) / (head[0] - neck[0]);
  return (p) =>
    sstep(-0.03 * h, 0.06 * h, p[0] - shoulder[0]) *
    // Metres below the line of the neck.
    sstep(-0.02 * h, 0.06 * h, neck[2] + rise * (p[0] - neck[0]) - p[2]) *
    sstep(0.42 * h, 0.52 * h, p[2]) *
    (1 - sstep(-0.02 * h, 0.05 * h, p[0] - head[0]));
}

/** The box that holds all of `chest`. */
export function chestBox(bone: (name: string) => RestBone, h: number): Box {
  const [shoulder, head] = [bone('fore_r_0').head, bone('head').head];
  return boxed({
    x: [shoulder[0] - 0.03 * h, head[0] + 0.05 * h],
    z: [0.42 * h, Number.POSITIVE_INFINITY],
  });
}

const dot = (p: Vec3, q: Vec3): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];

/** The flow, and two directions across it. */
function basis(flow: Vec3): readonly [Vec3, Vec3, Vec3] {
  const unit = (v: Vec3): Vec3 => {
    const l = Math.sqrt(dot(v, v)) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (p: Vec3, q: Vec3): Vec3 => [
    p[1] * q[2] - p[2] * q[1],
    p[2] * q[0] - p[0] * q[2],
    p[0] * q[1] - p[1] * q[0],
  ];
  const f = unit(flow);
  const a = unit(cross(f, [0, 1, 0]));
  return [f, a, cross(f, a)];
}
