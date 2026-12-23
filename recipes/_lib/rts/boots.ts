// A work boot as horizontal outlines from the ground up: a lugged sole with its toe sprung off the
// floor and an arch before the heel, a full toe box, the instep running back to the ankle and a shaft
// that goes up inside the trouser. Foot frame: ankle over the origin, toe toward +X.

import {
  dmath,
  type Lod,
  loft,
  type Mesh,
  merge,
  place,
  planar,
  type Vec3,
} from '@developerz.ai/ts23d';
import { RUBBER } from './style.ts';

/** One outline of the last at height z: toe and heel reach, half width at the ball and at the heel. */
interface Outline {
  readonly z: number;
  readonly toe: number;
  readonly heel: number;
  readonly ball: number;
  readonly back: number;
}

/** Half width along the foot: narrow heel, waist at the arch, widest at the ball, rounded toe. */
const outline = (o: Outline, segments: number, spring: number): Vec3[] =>
  Array.from({ length: segments }, (_, k): Vec3 => {
    const a = ((k + 0.5) / segments) * Math.PI * 2;
    const [c, s] = [dmath.cos(a), dmath.sin(a)];
    const soft = (v: number, e: number): number => (v < 0 ? -1 : 1) * dmath.pow(Math.abs(v), e);
    const x = soft(c, 0.72) * (c > 0 ? o.toe : o.heel);
    const fore = Math.min(1, Math.max(0, x / 0.11));
    const y = soft(s, 0.62) * (o.back + (o.ball - o.back) * fore);
    // Toe spring: the last 7 cm of the sole curve off the ground; 6 mm of arch before the heel.
    const lift = spring * Math.max(0, (x - 0.11) / 0.09) + (x > -0.02 && x < 0.05 ? spring / 2 : 0);
    return [x, y, o.z + lift];
  });

const SOLE: readonly Outline[] = [
  { z: 0, toe: 0.188, heel: 0.078, ball: 0.05, back: 0.038 },
  { z: 0.03, toe: 0.203, heel: 0.088, ball: 0.057, back: 0.044 },
];
const UPPER: readonly (Outline & { readonly lod: Lod })[] = [
  { z: 0.028, toe: 0.193, heel: 0.08, ball: 0.051, back: 0.039, lod: 2 },
  { z: 0.062, toe: 0.189, heel: 0.079, ball: 0.051, back: 0.041, lod: 2 },
  { z: 0.088, toe: 0.158, heel: 0.075, ball: 0.045, back: 0.041, lod: 1 },
  { z: 0.112, toe: 0.092, heel: 0.071, ball: 0.043, back: 0.042, lod: 0 },
  { z: 0.15, toe: 0.062, heel: 0.066, ball: 0.045, back: 0.045, lod: 1 },
  { z: 0.225, toe: 0.06, heel: 0.068, ball: 0.052, back: 0.052, lod: 2 },
];

/** One boot with its ankle at `ankle` (x, y; the sole stays on z = 0), toe turned `yaw`. */
export function boot(lod: Lod, ankle: Vec3, yaw: number, color: Vec3): Mesh {
  const n = lod === 0 ? 14 : lod === 1 ? 8 : 4;
  const rings = UPPER.filter((o) => o.lod >= lod);
  // Far: the upper alone, its first outline dropped to the ground (the sole is a pixel).
  if (lod === 2) {
    // Its shaft ends slimmer than the trouser over it, which has four sides too: no look down inside.
    const [foot, ...rest] = rings.map((o) =>
      outline(o.z > 0.2 ? { ...o, toe: 0.04, heel: 0.04, ball: 0.04, back: 0.04 } : o, n, 0),
    );
    const down = (foot ?? []).map((p): Vec3 => [p[0], p[1], 0]);
    // The sole as one quad: a loft's cap is a fan of twice the triangles.
    const sole = planar({ points: down.toReversed(), color });
    return place(merge([loft({ rings: [down, ...rest], color }), sole]), {
      at: [ankle[0], ankle[1], 0],
      yaw,
    });
  }
  return place(
    merge([
      loft({
        rings: SOLE.map((o) => outline(o, n, 0.012)),
        color: RUBBER,
        capStart: true,
        capEnd: true,
      }),
      loft({ rings: rings.map((o) => outline(o, n, 0.006)), color }),
    ]),
    { at: [ankle[0], ankle[1], 0], yaw },
  );
}
