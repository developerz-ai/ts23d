// What holds the machine together and feeds it: bolt heads, joint pins with their keepers, hoses and pipes.

import { dmath, lathe, type Mesh, merge, place, sweep, type Vec3 } from '@developerz.ai/ts23d';
import { block, COLOR, coat, turned } from './kit.ts';
import { STEEL } from './materials.ts';
import type { Lod } from './plan.ts';

const TURN = Math.PI * 2;

/** One hex bolt head on +Z, base at 0, `s` across the flats. */
function boltHead(s: number): Mesh {
  const r = s * 0.577;
  return lathe({
    profile: [
      [r, 0],
      [r, s * 0.58],
      [r * 0.84, s * 0.7],
    ],
    segments: 6,
    faceted: true,
    caps: true,
    color: [1, 1, 1],
  });
}

/** Which way a bolt head looks. */
export type Facing = 'x' | '-x' | 'y' | '-y' | 'z' | '-z';
const FACE: Readonly<Record<Facing, { readonly roll?: number; readonly pitch?: number }>> = {
  x: { pitch: Math.PI / 2 },
  '-x': { pitch: -Math.PI / 2 },
  y: { roll: -Math.PI / 2 },
  '-y': { roll: Math.PI / 2 },
  z: {},
  '-z': { roll: Math.PI },
};

/** Bolt heads at `spots`, all looking one way; LOD0 only. */
export function bolts(
  spots: readonly Vec3[],
  size: number,
  facing: Facing,
  o: { readonly lod: Lod; readonly color?: Vec3 },
): Mesh[] {
  if (o.lod > 0 || spots.length === 0) return [];
  const head = place(boltHead(size), FACE[facing]);
  const all = merge(spots.map((at) => place(head, { at })));
  return [coat(all, { color: COLOR.steel, ...o, board: STEEL, hardAngle: 25 })];
}

/** `n` places on a circle about the Y axis. */
export const circleY = (c: Vec3, r: number, n: number, phase = 0): Vec3[] =>
  Array.from({ length: n }, (_, i): Vec3 => {
    const a = phase + (i / n) * TURN;
    return [c[0] + r * dmath.cos(a), c[1], c[2] + r * dmath.sin(a)];
  });

/** A joint pin along Y: ground steel, a keeper plate with one bolt on each end. */
export function pin(at: Vec3, r: number, half: number, lod: Lod): Mesh {
  const color = COLOR.steel;
  const shaft = turned(
    lod === 0
      ? [
          [r * 0.9, -half - 0.006],
          [r, -half],
          [r, half],
          [r * 0.9, half + 0.006],
        ]
      : [
          [r, -half - 0.004],
          [r, half + 0.004],
        ],
    at,
    { color, lod, board: STEEL, segments: [16, 8, 5] },
  );
  if (lod > 0) return shaft;
  const keepers = ([1, -1] as const).flatMap((s) => {
    const y = at[1] + s * (half + 0.004);
    const c: Vec3 = [at[0] + r * 1.15, y, at[2]];
    return [
      block([r * 1.5, 0.008, r * 0.8], c, { color: COLOR.frame, lod, bevel: 0 }),
      ...bolts([[c[0] + r * 0.4, y + s * 0.004, c[2]]], r * 0.42, s > 0 ? 'y' : '-y', { lod }),
    ];
  });
  return merge([shaft, ...keepers]);
}

/** A rubber hose or a steel pipe along points, eased through its bends. */
export function hose(
  path: readonly Vec3[],
  radius: number,
  lod: Lod,
  o: { readonly pipe?: boolean } = {},
): Mesh[] {
  if (lod === 2 || (lod === 1 && radius < 0.013)) return [];
  const pts = lod === 0 ? eased(path) : path;
  return [
    sweep({
      section: { radius, segments: lod === 0 ? 8 : 5 },
      path: pts,
      color: o.pipe ? [0.4, 0.4, 0.4] : [0.55, 0.55, 0.55],
      strip: o.pipe ? 'steel_galvanised' : 'rubber',
    }),
  ];
}

/** Corners of a path cut twice (Chaikin): bends a hose can make. */
function eased(path: readonly Vec3[]): Vec3[] {
  const mid = (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  let pts = [...path];
  for (let k = 0; k < 2; k++)
    pts = pts.flatMap((p, i): Vec3[] => {
      const [q, r] = [pts[i - 1], pts[i + 1]];
      return q && r ? [mid(q, p, 0.75), mid(p, r, 0.25)] : [p];
    });
  return pts;
}
