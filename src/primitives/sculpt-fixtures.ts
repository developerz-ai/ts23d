// Edit lists the sculpt tests share: every shape, op, blend and nesting the fold has to get right.

import { dmath, type Vec3 } from '../core/index.ts';
import type { SculptEdit } from './sculpt.ts';
import { scalePatch } from './vdm-library.ts';

export const SKIN: Vec3 = [0.4, 0.6, 0.3];
const RED: Vec3 = [0.9, 0.1, 0.1];

/** A busy sculpt: every shape and op, blends, rotations, mirror overrides, nested groups. */
export const BUSY: SculptEdit[] = [
  { shape: 'ellipsoid', at: [0, 0, 0.12], size: [0.09, 0.08, 0.11] },
  { shape: 'ellipsoid', at: [0.04, 0, 0.06], size: [0.07, 0.075, 0.05], blend: 0.03 },
  {
    shape: 'roundBox',
    at: [0.07, 0.03, 0.15],
    size: [0.04, 0.05, 0.02],
    round: 0.005,
    rotate: [0, 20, 10],
    blend: 0.01,
  },
  {
    shape: 'sphere',
    at: [0.07, 0.03, 0.125],
    size: 0.018,
    op: 'subtract',
    blend: 0.008,
    color: RED,
  },
  {
    group: [
      { shape: 'sphere', at: [0.064, 0.03, 0.125], size: 0.016 },
      { shape: 'roundBox', at: [0.064, 0.03, 0.105], size: [0.05, 0.05, 0.04], op: 'subtract' },
    ],
    blend: 0.003,
    color: [0.9, 0.85, 0.7],
  },
  {
    shape: 'cone',
    at: [0.09, 0, 0.09],
    size: [0.022, 0.008, 0.04],
    rotate: [0, 70, 0],
    blend: 0.012,
  },
  {
    shape: 'capsule',
    at: [0.106, -0.028, 0.05],
    to: [0.106, 0.028, 0.05],
    size: 0.009,
    op: 'subtract',
    blend: 0.006,
  },
  { shape: 'torus', at: [0.0, 0.0, 0.24], size: [0.03, 0.006], blend: 0.004, mirror: false },
  { shape: 'sphere', at: [0.077, 0.03, 0.127], size: 0.006, op: 'paint', blend: 0.002, color: RED },
  { shape: 'ellipsoid', at: [0, 0, 0.1], size: [0.12, 0.12, 0.2], op: 'intersect', blend: 0.01 },
];

const BALL: SculptEdit = { shape: 'sphere', at: [0, 0, 0], size: 0.1 };
const ARC: Vec3[] = [0, 1, 2, 3, 4].map((i) => {
  const a = -0.6 + 0.3 * i;
  return [0.1 * dmath.cos(a), 0.1 * dmath.sin(a), 0.01 * i];
});

/** Pushes on a ball, inside a group too: strokes, a stamp field, both kernels, a tapered cone. */
export const PUSHED: SculptEdit[] = [
  BALL,
  {
    shape: 'roundCone',
    at: [0.05, 0, 0.05],
    to: [0.14, 0.02, 0.1],
    size: [0.03, 0.012],
    blend: 0.02,
  },
  {
    shape: 'superellipsoid',
    at: [-0.06, 0.04, 0],
    size: [0.03, 0.02, 0.04],
    power: 5,
    blend: 0.01,
    kernel: 'quad',
  },
  { stroke: 'crease', path: ARC, radius: [0.025, 0.012], depth: 0.01 },
  {
    group: [
      BALL,
      { stroke: 'inflate', path: ARC, radius: [0.025, 0.012], depth: 0.02 },
      { shape: 'sphere', at: [0, 0, 0.1], size: 0.04, op: 'subtract', blend: 0.01 },
    ],
    blend: 0.015,
  },
  { stroke: 'flatten', path: ARC, radius: [0.025, 0.012], depth: 0.01, normal: [1, 0, 0] },
  { shape: 'sphere', at: [0, 0.05, -0.08], size: 0.03, op: 'subtract', blend: 0.012 },
  {
    vdm: scalePatch({ seed: 2 }),
    places: [0, 1, 2, 3, 4, 5].map((i) => {
      const n: Vec3 = [dmath.cos(i * 0.9) * 0.8, dmath.sin(i * 0.9) * 0.8, 0.6];
      return { at: [n[0] * 0.1, n[1] * 0.1, n[2] * 0.1], normal: n, scale: 0.05 };
    }),
  },
];

/**
 * A long limb of overlapping lumps, most of them far from any one point, carved and trimmed by
 * ready-made fields with and without a declared slope: what the short lists are for.
 */
export const LIMB: SculptEdit[] = [
  { shape: 'ellipsoid', at: [0, 0, 0], size: [0.12, 0.09, 0.07] },
  ...Array.from({ length: 24 }, (_, i): SculptEdit => {
    const x = 0.05 * i;
    if (i % 4 === 3)
      return {
        field: (p) => dmath.hypot(p[0] - x, p[1] - 0.02, p[2]) - 0.05,
        bounds: [
          [x - 0.06, -0.04, -0.06],
          [x + 0.06, 0.08, 0.06],
        ],
        blend: 0.01,
        ...(i % 8 === 3 ? { lipschitz: 1 } : {}),
      };
    return {
      shape: 'ellipsoid',
      at: [x, 0.01 * (i % 3), 0.02 * (i % 2)],
      size: [0.05, 0.03 + 0.004 * (i % 5), 0.04],
      rotate: [0, 7 * i, 11 * i],
      blend: i % 5 === 0 ? 0 : 0.012,
      color: [i / 24, 0.2, 1 - i / 24],
    };
  }),
  { shape: 'sphere', at: [0.6, 0.05, 0], size: 0.03, op: 'subtract', blend: 0.006 },
  {
    field: (p) => p[2] - 0.045,
    bounds: [
      [-2, -2, -2],
      [3, 2, 2],
    ],
    op: 'intersect',
    blend: 0.008,
    lipschitz: 1,
  },
  { shape: 'sphere', at: [0.9, 0.03, 0.02], size: 0.02, op: 'paint', blend: 0.004, color: RED },
];
