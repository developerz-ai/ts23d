// The shop floor: plates cut from drawings, pins with their keepers, bolt circles, hoses. Pieces come out
// painted and shaded; colours are the vertex colour over near-white paint, so one sheet row serves
// every livery.

import {
  box,
  dmath,
  extrudeSvg,
  hex,
  lathe,
  type Mesh,
  type StripId,
  type Vec2,
  type Vec3,
  weightedNormals,
} from '@developerz.ai/ts23d';
import { noise } from '../_lib/surface/noise.ts';
import { type Board, cutToBoard } from '../_lib/surface/sheet-map.ts';
import { PAINT } from './materials.ts';
import type { Lod } from './plan.ts';

export const COLOR = {
  body: hex('#dc6a22'),
  frame: hex('#454c52'),
  cream: hex('#e4ddcd'),
  dark: hex('#23272a'),
  steel: hex('#c9c6c0'),
  mud: hex('#6f5a43'),
} as const;

/** What shows where the paint has gone. */
export const PRIMER: Vec3 = [0.3, 0.28, 0.26];

const TURN = Math.PI * 2;

/** Metres on a flat sheet for a point of a face that looks along one axis more than the others. */
export function boxed(p: Vec3, n: Vec3): Vec2 {
  const [x, y, z] = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
  if (y >= x && y >= z) return [p[0] + 3, p[2] + 6];
  return x >= z ? [p[1] + 5, p[2] + 6] : [p[0] + 3, p[1] + 6];
}

export interface Coat {
  /** One paint for the whole piece; left out, the piece keeps the colours it has. */
  readonly color?: Vec3;
  readonly lod: Lod;
  readonly board?: Board;
  readonly hardAngle?: number;
  /** Texture enlargement; far LODs take more of it unless the pattern has to keep its size. */
  readonly spread?: number;
  /** How much forest sticks to a point with this normal: 0 clean … 1 nothing but mud. */
  readonly dirt?: (p: Vec3, n: Vec3) => number;
  /** Bevels rubbed down to primer in patches: 0 new … 1 all of them. */
  readonly worn?: number;
}

/** Patches about `size` metres across, 0..1. */
const patchy = (p: Vec3, size: number, seed: number): number =>
  noise((p[0] + 0.37 * p[1]) / size + 500, (p[2] + 0.61 * p[1]) / size + 500, 4096, 4096, seed);

/**
 * Mud splashed up from the ground and dust lying on whatever looks up. `base` is the height of the
 * piece's own origin over the ground, `top` how high the mud reaches.
 */
export const grimy =
  (base: number, top: number, strength: number) =>
  (p: Vec3, n: Vec3): number => {
    const t = Math.min(1, Math.max(0, (p[2] + base) / top));
    const splash = strength * (1 - t) * (1 - t) * (0.35 + 1.3 * patchy(p, 0.17, 61));
    const dust = n[2] > 0.6 ? 0.14 + 0.32 * patchy(p, 0.3, 62) : 0;
    return Math.min(0.92, Math.max(splash, dust));
  };

/** Paint that has looked at the sun for years: paler and less of a colour, dark paint hardly. */
function bleached(c: Vec3, much: number): Vec3 {
  const grey = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const fade = (v: number): number =>
    Math.min(1, (v + (grey - v) * 0.6 * much) * (1 + 0.45 * much));
  return [fade(c[0]), fade(c[1]), fade(c[2])];
}

/** Puts paint on: texture at true scale, wear on the bevels, dirt over it, light led by big faces. */
export function coat(mesh: Mesh, o: Coat): Mesh {
  const colors = new Float32Array(mesh.colors.length);
  const read = (a: Float32Array, i: number): Vec3 => [a[i] ?? 0, a[i + 1] ?? 0, a[i + 2] ?? 0];
  for (let i = 0; i < colors.length; i += 3) {
    const [p, n] = [read(mesh.positions, i), read(mesh.normals, i)];
    const dirt = o.dirt?.(p, n) ?? 0;
    // A bevel is the only flat face on these pieces that looks two ways at once.
    const slant = Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2]));
    const bare = o.worn && slant > 0.68 && slant < 0.74 && patchy(p, 0.11, 63) < o.worn ? 0.6 : 0;
    const color = o.color ?? read(mesh.colors, i);
    const sun = !o.board && n[2] > 0.75 ? 0.4 + 0.5 * patchy(p, 0.4, 64) : 0;
    const faded = sun ? bleached(color, sun) : color;
    for (let c = 0; c < 3; c++) {
      const paint = (faded[c] ?? 0) * (1 - bare) + (PRIMER[c] ?? 0) * bare;
      colors[i + c] = Math.min(1, paint * (1 - dirt) + (COLOR.mud[c] ?? 0) * dirt);
    }
  }
  const spread = o.spread ?? ([1, 4, 20] as const)[o.lod];
  const cut = cutToBoard({ ...mesh, colors }, o.board ?? PAINT, boxed, [spread, spread]);
  return weightedNormals(cut, { hardAngle: o.hardAngle ?? 32 });
}

/** A corner of an outline: where, and the radius it is rounded with. */
export type Corner = readonly [x: number, z: number, r?: number];

/** The outline with its corners rounded; `lod` decides how many points an arc gets. */
export function rounded(corners: readonly Corner[], lod: Lod): Vec2[] {
  return corners.flatMap(([x, z, r = 0], i): Vec2[] => {
    const a = corners[(i + corners.length - 1) % corners.length] ?? [0, 0];
    const b = corners[(i + 1) % corners.length] ?? [0, 0];
    if (r === 0 || lod === 2) return [[x, z]];
    const [ax, az] = [a[0] - x, a[1] - z];
    const [bx, bz] = [b[0] - x, b[1] - z];
    const [la, lb] = [dmath.hypot(ax, az), dmath.hypot(bx, bz)];
    const cos = (ax * bx + az * bz) / (la * lb);
    const half = dmath.acos(Math.min(1, Math.max(-1, cos))) / 2;
    const cut = Math.min(r / dmath.tan(half), la * 0.49, lb * 0.49);
    const from: Vec2 = [x + (ax / la) * cut, z + (az / la) * cut];
    const to: Vec2 = [x + (bx / lb) * cut, z + (bz / lb) * cut];
    const steps = Math.max(
      1,
      Math.round(
        ((Math.PI - 2 * half) / (Math.PI / 2)) * (lod > 0 ? 1 : r < 0.045 ? 2 : r < 0.12 ? 4 : 6),
      ),
    );
    // A quadratic through the corner is within 2 % of the arc at these angles.
    return Array.from({ length: steps + 1 }, (_, k): Vec2 => {
      const t = k / steps;
      const [p, q, s] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      return [from[0] * p + x * q + to[0] * s, from[1] * p + z * q + to[1] * s];
    });
  });
}

export interface PlateSpec extends Coat {
  readonly outline: readonly Corner[];
  /** Thickness along Y, straddling `y`. */
  readonly thick: number;
  readonly y?: number;
  readonly holes?: readonly (readonly [x: number, z: number, r: number])[];
  /** Cut-outs with corners of their own. */
  readonly windows?: readonly (readonly Corner[])[];
  readonly bevel?: number;
}

/** The bare shape of a plate, no paint: panes of glass are cut with it too. */
export function cutout(
  o: Pick<PlateSpec, 'outline' | 'thick' | 'y' | 'holes' | 'windows' | 'bevel' | 'lod'> & {
    readonly color: Vec3;
    readonly strip?: StripId;
  },
): Mesh {
  const path = (pts: readonly Vec2[]): string =>
    `M${pts.map(([x, z]) => `${x.toFixed(5)} ${(-z).toFixed(5)}`).join('L')}Z`;
  const n = ([14, 8, 0] as const)[o.lod];
  const holes = (o.holes ?? []).map(([x, z, r]) =>
    path(
      Array.from({ length: n }, (_, i): Vec2 => {
        const a = (i / n) * TURN;
        return [x + r * dmath.cos(a), z + r * dmath.sin(a)];
      }),
    ),
  );
  const cuts =
    o.lod === 2 ? [] : [...holes, ...(o.windows ?? []).map((w) => path(rounded(w, o.lod)))];
  return extrudeSvg([path(rounded(o.outline, o.lod)), ...cuts].join(' '), {
    scale: 1,
    origin: [0, 0],
    view: 'side',
    depth: o.thick,
    bevel: o.lod === 0 ? (o.bevel ?? Math.min(0.004, o.thick * 0.22)) : 0,
    tolerance: 0.0005,
    at: [0, o.y ?? 0, 0],
    color: o.color,
    ...(o.strip ? { strip: o.strip } : {}),
  });
}

/** A plate cut from a drawing in the XZ plane, edges eased, painted. */
export const plate = (o: PlateSpec): Mesh =>
  coat(cutout({ ...o, color: [1, 1, 1] }), o.lod === 0 ? { worn: 0.42, ...o } : o);

/** A painted block with eased edges, centred on `at`. */
export const block = (size: Vec3, at: Vec3, o: Coat & { readonly bevel?: number }): Mesh =>
  coat(
    box({
      size,
      at: [at[0], at[1], at[2] - size[2] / 2],
      color: [1, 1, 1],
      bevel: o.lod === 0 ? Math.min(o.bevel ?? 0.006, 0.3 * Math.min(...size)) : 0,
    }),
    o.lod === 0 ? { worn: 0.42, ...o } : o,
  );

/** A turned piece about the Y axis (or `axis`) through `at`; the profile is [radius, along]. */
export const turned = (
  profile: readonly Vec2[],
  at: Vec3,
  o: Coat & {
    readonly segments?: readonly [number, number, number];
    readonly axis?: 'x' | 'y' | 'z';
    /** A profile that closes on itself: a tube, no lids. */
    readonly hollow?: boolean;
  },
): Mesh =>
  coat(
    lathe({
      profile,
      segments: (o.segments ?? [24, 12, 8])[o.lod],
      axis: o.axis ?? 'y',
      caps: !o.hollow,
      at,
      color: [1, 1, 1],
    }),
    o,
  );
