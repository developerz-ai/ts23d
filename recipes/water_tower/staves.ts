// The tub's staves: one 14 ft cypress board each, so their strip has no butt joints, only long
// grain and a dark seam between boards. (On the library's pine strip every stave showed the ends
// of metre-long boards and the smear at the strip's edges: a tub built of offcuts.)

import {
  defineMaterial,
  dmath,
  type MaterialPainter,
  type Mesh,
  merge,
  planar,
  tiled,
  type Vec3,
} from '@developerz.ai/ts23d';

/** Boards to the strip; staves use the two in the middle, clear of the strip's smeared edges. */
export const STAVE_BAND = 4;
/** Painted board width, metres (22 ft tub, 120 staves). */
const WIDTH = 0.1755;

const cypress: MaterialPainter = (s, kit) => {
  kit.each((i, xm, ym) => {
    const board = Math.floor(ym / WIDTH);
    const y = ym - board * WIDTH;
    // Wide enough to darken a whole texel row (11 mm) each side of the joint.
    const seam = kit.smooth(0.004, 0.02, Math.min(y, WIDTH - y));
    // Growth rings sawn lengthwise: long streaks, finer fibre over them.
    const ring = kit.noise(xm, ym, 1.8, 0.022, 3 + board, 2);
    const fibre = kit.noise(xm, ym, 0.35, 0.011, 9, 2);
    s.tone[i] = (0.8 + 0.16 * ring + 0.1 * fibre) * (0.3 + 0.7 * seam);
    s.height[i] = -0.005 * (1 - seam) + 0.0006 * ring + 0.0004 * fibre;
  });
};

export const STAVES_MAT = defineMaterial({
  id: 'water_tower_staves',
  kind: 'flat',
  scaleMetres: STAVE_BAND * WIDTH,
  roughness: 0.78,
  paint: cypress,
  description: 'Oiled cypress tank staves (vertex colour = wood): full-length boards, long grain.',
});

/** Staves and floor: 3 in stuff "somewhat reduced by planing" (README, Specs). */
export const STAVE_T = 0.07;

export interface Tub {
  /** Outer radius at the stave joints, metres. */
  readonly r: number;
  /** Underside of the floor, and the top of the staves. */
  readonly z0: number;
  readonly z1: number;
  /** Staves round it, an even number. */
  readonly staves: number;
  readonly color: Vec3;
}

const ring = (n: number, r: number, z: number): Vec3[] =>
  Array.from({ length: n }, (_, k): Vec3 => {
    const a = (k / n) * Math.PI * 2;
    return [dmath.cos(a) * r, dmath.sin(a) * r, z];
  });

/** The floor's underside, corner to corner with the staves: boards across the joists (along Y), cut
 *  from one stave joint to its opposite number as wide as the strip, which costs no triangle. */
export function tubFloor(o: Tub): Mesh {
  const rim = ring(o.staves, o.r, o.z0);
  const far = o.staves / 2;
  const x = (k: number): number => rim[k]?.[0] ?? 0;
  const out: Mesh[] = [];
  for (let from = 0; from < far; ) {
    let to = from + 1;
    while (to < far && x(from) - x(to + 1) <= STAVE_BAND * WIDTH) to++;
    // Clockwise from above, so it faces down. Turned to begin with the long cut: the grain runs
    // along a face's first edge.
    const loop = [...rim.slice(o.staves - to, o.staves - from + 1).reverse()];
    loop.push(
      ...rim
        .slice(from, to + 1)
        .filter((p) => !loop.includes(p))
        .reverse(),
    );
    const start = loop.indexOf(rim[to < far ? o.staves - to : from] ?? [0, 0, 0]);
    const points = [...loop.slice(start), ...loop.slice(0, start)];
    out.push(planar({ points, color: o.color, strip: STAVES_MAT }));
    from = to;
  }
  return merge(out);
}

/** What makes the staves a tub with a wall and a floor: the inner wall and the rim, one facet to
 *  two staves (only a camera inside sees them), and the floor's two faces. */
export function tubInside(o: Tub): Mesh {
  const n = o.staves / 2;
  const rim = ring(o.staves, o.r, o.z1);
  const [top, foot] = [ring(n, o.r - STAVE_T, o.z1), ring(n, o.r - STAVE_T, o.z0 + STAVE_T)];
  const out: Mesh[] = [tubFloor(o), planar({ points: foot, color: o.color, strip: STAVES_MAT })];
  const at = (of: readonly Vec3[], k: number): Vec3 => of[k % of.length] ?? [0, 0, 0];
  for (let k = 0; k < n; k++) {
    const [a, b, c] = [at(foot, k), at(foot, k + 1), at(top, k)];
    out.push(
      tiled({
        origin: a,
        u: [0, 0, c[2] - a[2]],
        v: [b[0] - a[0], b[1] - a[1], 0],
        color: o.color,
        strip: STAVES_MAT,
      }),
      planar({
        points: [
          at(rim, 2 * k),
          at(rim, 2 * k + 1),
          at(rim, 2 * k + 2),
          at(top, k + 1),
          at(top, k),
        ],
        color: o.color,
        strip: STAVES_MAT,
      }),
    );
  }
  return merge(out);
}
