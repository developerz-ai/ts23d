// A track belt seen from far away (LOD2), shared by the tracked recipes: one closed ribbon round the
// belt line, and the sheet that stands for what fills it behind the wheels. Slabs laid one per
// station, each on its own tangent, fan open round the end wheels and leave the ground showing
// through the running gear, which is the first thing the eye reads as "not a tank".

import {
  BeltLoop,
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  planar,
  type StripId,
  stripRect,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';

/**
 * The belt laid along `line` (clockwise, x forward, z up) as `n` slabs that share their corners: a
 * loose slab per station, each on its own tangent, fanned open round sprocket and idler. Outer
 * face, inner face and outboard edge; corners sit on the line's own frame one pitch apart and every
 * slab carries the same colour and UV, so the run clip can put each in its neighbour's place.
 */
export function farBelt(
  line: readonly Vec2[],
  n: number,
  o: {
    /** Track centre; its sign is the side, and the outboard edge is the one drawn. */
    readonly y: number;
    readonly width: number;
    readonly thickness: number;
    readonly color: Vec3;
    readonly strip: StripId;
  },
): Mesh {
  const loop = new BeltLoop(line.map(([x, z]) => [x, o.y, z]));
  const pitch = loop.length / n;
  const side = o.y > 0 ? 1 : -1;
  const f = new Float64Array(6);
  /** The line at station `i`: its point, and the way out of the loop (left of the run). */
  const at = (i: number): { p: Vec2; out: Vec2 } => {
    loop.frame((i % n) * pitch, f);
    return { p: [f[0] ?? 0, f[2] ?? 0], out: [-(f[5] ?? 0), f[3] ?? 0] };
  };
  const strip = stripRect(o.strip);
  const uSpan = ((strip.u1 - strip.u0) * pitch) / strip.metres;
  const b = new MeshBuilder();
  const outer = o.y + (side * o.width) / 2;
  const half = o.thickness / 2;
  for (let i = 0; i < n; i++) {
    const ends = [at(i), at(i + 1)] as const;
    const corner = (end: 0 | 1, off: number, y: number, normal: Vec3, v: number): number => {
      const { p, out } = ends[end];
      return b.vertex({
        p: [p[0] + out[0] * off, y, p[1] + out[1] * off],
        n: normal,
        uv: [strip.u0 + end * uSpan, strip.v0 + v * (strip.v1 - strip.v0)],
        color: o.color,
      });
    };
    /** Across the belt at `off` from the line, facing `way` (+1 the road, −1 the wheels). */
    const face = (off: number, way: 1 | -1): void => {
      const normal = (end: 0 | 1): Vec3 => [ends[end].out[0] * way, 0, ends[end].out[1] * way];
      const [y0, y1] =
        way > 0 ? [o.y - o.width / 2, o.y + o.width / 2] : [o.y + o.width / 2, o.y - o.width / 2];
      b.quad(
        corner(0, off, y1, normal(0), 0.9),
        corner(0, off, y0, normal(0), 0.1),
        corner(1, off, y0, normal(1), 0.1),
        corner(1, off, y1, normal(1), 0.9),
      );
    };
    face(half, 1);
    face(-half, -1);
    const flat: Vec3 = [0, side, 0];
    const [lo, hi] = side > 0 ? [half, -half] : [-half, half];
    b.quad(
      corner(0, lo, outer, flat, 0.1),
      corner(1, lo, outer, flat, 0.1),
      corner(1, hi, outer, flat, 0.2),
      corner(0, hi, outer, flat, 0.2),
    );
  }
  return mappedOnto(b.build(), o.strip);
}

/** The `n` stations of a belt line as drawn by `farBelt`, in side view. */
export function farStations(line: readonly Vec2[], n: number): Vec2[] {
  const loop = new BeltLoop(line.map(([x, z]) => [x, 0, z]));
  const f = new Float64Array(6);
  return Array.from({ length: n }, (_, i): Vec2 => {
    loop.frame((i / n) * loop.length, f);
    return [f[0] ?? 0, f[2] ?? 0];
  });
}

/** A station this far off the line between its neighbours is a bend of the belt (metres). */
const BEND = 0.01;

/**
 * The inner rows as one dark sheet a side, just outboard of the hull: from above, the eye passes
 * over the front row, under the belly and out to the lit ground beyond, which read as wheels
 * standing loose in an empty hoop. Its corners are the drawn belt's own, where the belt bends.
 */
export function innerRows(line: readonly Vec2[], n: number, y: number, color: Vec3): Mesh {
  const all = farStations(line, n);
  const outline = all.filter((p, i) => {
    const [a, b] = [all[(i + n - 1) % n], all[(i + 1) % n]] as [Vec2, Vec2];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    return Math.abs(dx * (p[1] - a[1]) - dz * (p[0] - a[0])) / dmath.hypot(dx, dz) > BEND;
  });
  return planar({
    // Clockwise in (x, z) faces +Y; the right side takes it the other way round.
    points: (y > 0 ? outline : outline.reverse()).map(([x, z]): Vec3 => [x, y, z]),
    color,
  });
}
