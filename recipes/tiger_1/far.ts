// The Tiger's far wheels (LOD2): each as two flat eight-sided polygons in their two overlapping
// rows, and the turret digits in single strokes. (The belt round them: `_lib/tracks/far-belt.ts`.)

import {
  cylinder,
  dmath,
  type Mesh,
  merge,
  planar,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface FarPaint {
  readonly tyre: Vec3;
  readonly disc: Vec3;
}

/**
 * One wheel: the rubber tyre and the painted disc 5 mm proud of it, one corner straight down on the
 * track; `cap` adds the hub's own polygon. `hub` reaches inboard to the axle stub from y and out to
 * the disc's face, so it touches without daylight along the axle.
 */
export function farDisc(r: number, y: number, paint: FarPaint, hub = 0, cap = false): Mesh {
  const gon = (rr: number, at: number, color: Vec3, sides = 8): Mesh =>
    planar({
      points: Array.from({ length: sides }, (_, i): Vec3 => {
        const a = -Math.PI / 2 - (i / sides) * Math.PI * 2;
        return [dmath.cos(a) * rr, at, dmath.sin(a) * rr];
      }),
      color,
    });
  return merge([
    gon(r, y + 0.04, paint.tyre),
    gon(r * 0.875, y + 0.045, paint.disc),
    ...(cap ? [gon(r * 0.3, y + 0.05, paint.tyre, 5)] : []),
    ...(hub > 0
      ? [
          cylinder({
            radius: 0.16,
            length: hub + 0.045,
            segments: 5,
            axis: 'y',
            at: [0, y + (0.045 - hub) / 2, 0],
            color: paint.disc,
          }),
        ]
      : []),
  ]);
}

/** The turret digits as single strokes on a 4 × 6 grid: 10 triangles for a 3, 8 for a 2. */
const STROKES: Readonly<Record<string, readonly Vec2[]>> = {
  '2': [
    [0, 6],
    [4, 6],
    [4, 3.4],
    [0, 0],
    [4, 0],
  ],
  '3': [
    [0, 6],
    [4, 6],
    [1.7, 3.5],
    [4, 2],
    [2.6, 0],
    [0, 0],
  ],
};

/** A far digit `height` tall, flat in the XY plane, centred on x = 0, stroke `weight` of the height. */
export function farDigit(digit: string, height: number, weight: number, color: Vec3): Mesh {
  const k = height / 6;
  const points = (STROKES[digit] ?? []).map(([x, y]): Vec2 => [(x - 2) * k, y * k]);
  const half = (weight * height) / 2;
  return merge(
    points.slice(1).map((b, i) => {
      const a = points[i] as Vec2;
      const l = dmath.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const d: Vec2 = [((b[0] - a[0]) / l) * half, ((b[1] - a[1]) / l) * half];
      return planar({
        points: [
          [a[0] - d[0] + d[1], a[1] - d[1] - d[0], 0],
          [b[0] + d[0] + d[1], b[1] + d[1] - d[0], 0],
          [b[0] + d[0] - d[1], b[1] + d[1] + d[0], 0],
          [a[0] - d[0] - d[1], a[1] - d[1] + d[0], 0],
        ],
        color,
      });
    }),
  );
}
