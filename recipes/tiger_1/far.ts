// The Tiger's far wheels (LOD2): each a tyre and a dished disc of a dozen sides in their two overlapping
// rows, and the turret digits in single strokes. (The belt round them: `_lib/tracks/far-belt.ts`.)

import { box, dmath, type Mesh, merge, planar, type Vec2, type Vec3 } from '@developerz.ai/ts23d';

export interface FarPaint {
  readonly tyre: Vec3;
  readonly disc: Vec3;
}

/** Corners of the rubber's outline, front row and the row behind it, which shows between the front discs. */
const TYRE = { front: 12, behind: 10 } as const;

/**
 * One wheel: the rubber tyre and the painted disc 5 mm proud of it, one corner straight down on the
 * track. In the `front` row the disc runs to a corner in its middle, so that the mud packed at its rim
 * fades to clean paint at the hub, as near. `hub` reaches inboard to the axle stub from y and out to
 * the disc's face, so it touches without daylight along the axle.
 */
export function farDisc(r: number, y: number, paint: FarPaint, hub = 0, front = true): Mesh {
  const ring = (rr: number, at: number, sides: number): Vec3[] =>
    Array.from({ length: sides }, (_, i): Vec3 => {
      const a = -Math.PI / 2 - (i / sides) * Math.PI * 2;
      return [dmath.cos(a) * rr, at, dmath.sin(a) * rr];
    });
  const rim = ring(r * 0.875, y + 0.045, TYRE[front ? 'front' : 'behind']);
  const middle: Vec3 = [0, y + 0.045, 0];
  return merge([
    planar({ points: ring(r, y + 0.04, hub > 0 ? 8 : rim.length), color: paint.tyre }),
    ...(front
      ? rim.map((p, i) =>
          planar({ points: [p, rim[(i + 1) % rim.length] ?? p, middle], color: paint.disc }),
        )
      : [planar({ points: rim, color: paint.disc })]),
    ...(hub > 0
      ? [
          box({
            size: [0.226, hub + 0.045, 0.226],
            at: [0, y + (0.045 - hub) / 2, 0],
            color: paint.disc,
            strip: 'plain',
            omit: ['left'],
          }),
        ]
      : []),
  ]);
}

/** An upright cross of arms `l` long and `t` half wide, as three bars that do not overlap (x to the right). */
export const farCross = (l: number, t: number): Vec2[][] =>
  [
    [-t, t, l],
    [t, l, t],
    [-l, -t, t],
  ].map(([x0 = 0, x1 = 0, h = 0]) => [
    [x0, -h],
    [x1, -h],
    [x1, h],
    [x0, h],
  ]);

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
