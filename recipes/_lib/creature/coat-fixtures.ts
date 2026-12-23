// What a coat's tests measure on the built animal: how many times over its cards cover the hide they
// lie on, how much of that stands clear of the skin, and how a leg's section changes down its length.
// Painted skin between narrow cards, cards sunk under it and legs like tubes are what made the animals
// read as clay, and neither a count of cards nor of triangles sees them.

import {
  type Asset,
  type Bones,
  compile,
  dmath,
  type Lod,
  type Mesh,
  triBvh,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { rayHit } from '../finish/field.ts';

type Parts = ReadonlyMap<string, Mesh>;
const built = new WeakMap<Asset, Map<Lod, Parts>>();

/** The animal's parts by name, in the world (built once for all a test asks of it): the near one's. */
function near(asset: Asset, lod: Lod = 0): Parts {
  const lods = built.get(asset) ?? new Map<Lod, Parts>();
  built.set(asset, lods);
  const parts = lods.get(lod) ?? new Map(worldMeshes(compile(asset, { lod }).parts));
  lods.set(lod, parts);
  return parts;
}

const at = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];

/** Area of the triangles whose middle lies in `inside`, m². */
function area(m: Mesh | undefined, inside: (p: Vec3) => boolean): number {
  let sum = 0;
  for (let t = 0; m && t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(m, m.indices[t + k] ?? 0)) as [Vec3, Vec3, Vec3];
    const mid: Vec3 = [
      (a[0] + b[0] + c[0]) / 3,
      (a[1] + b[1] + c[1]) / 3,
      (a[2] + b[2] + c[2]) / 3,
    ];
    if (!inside(mid)) continue;
    const [u, v] = [b, c].map((q): Vec3 => [q[0] - a[0], q[1] - a[1], q[2] - a[2]]) as [Vec3, Vec3];
    sum +=
      dmath.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) /
      2;
  }
  return sum;
}

/** Card area ÷ hide area of the near animal (LOD0) where `inside` holds, parts by name. */
export function cover(asset: Asset, inside: (p: Vec3) => boolean): number {
  const parts = near(asset);
  return area(parts.get('fur'), inside) / area(parts.get('body'), inside);
}

/** Card area ÷ skin area of the head at a LOD. */
export function faceCover(asset: Asset, lod: Lod): number {
  const parts = near(asset, lod);
  return area(parts.get('head_fur'), () => true) / area(parts.get('head'), () => true);
}

/** Cards rooted where `inside` holds, for each m² of hide there. (Each card's vertices are its own and follow one
 *  another, so a card ends where no later triangle reaches back.) */
export function cardsPer(asset: Asset, inside: (p: Vec3) => boolean): number {
  const parts = near(asset);
  const fur = parts.get('fur');
  let [cards, top] = [0, -1];
  for (let t = 0; fur && t < fur.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => fur.indices[t + k] ?? 0);
    if (Math.min(...ids) > top && inside(at(fur, Math.min(...ids)))) cards++;
    top = Math.max(top, ...ids);
  }
  return cards / area(parts.get('body'), inside);
}

/** Hair closer over the skin than this, metres, reads as skin: the mesh of one cuts into the other. */
const CLEAR = 0.0008;

/** `cover`, of the cards that stand clear of the hide alone. The short cards of a leg were rooted 2 mm
 *  deep and rose 2.6 mm to their tips: they counted as cover and nobody ever saw them. */
export function standing(asset: Asset, inside: (p: Vec3) => boolean): number {
  const parts = near(asset);
  const hide = parts.get('body');
  if (!hide) return 0;
  const skin = triBvh(hide);
  const clear = (p: Vec3): boolean => skin.distance(p) > CLEAR && skin.winding(p) < 0.5;
  return area(parts.get('fur'), (p) => inside(p) && clear(p)) / area(hide, inside);
}

/** Width (y) and depth (x) of the left leg's hide between the heights, cut level at `slices` of them.
 *  `axis`: the x of the leg's own axis at a height, so the other legs stay out of it. (Cut through its
 *  triangles: counted by vertices, a bear's cell is as tall as a slice, and one had a single vertex.) */
export function sections(
  asset: Asset,
  axis: (z: number) => number,
  [lo, hi]: readonly [number, number],
  slices: number,
  lod: Lod = 0,
): { z: number; width: number; depth: number }[] {
  const hide = near(asset, lod).get('body');
  const step = (hi - lo) / slices;
  return Array.from({ length: slices }, (_, i) => {
    const z = lo + (i + 0.5) * step;
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let k = 0; hide && k < hide.indices.length; k++) {
      // Each side of each triangle that crosses the height.
      const next = k % 3 === 2 ? k - 2 : k + 1;
      const [a, b] = [at(hide, hide.indices[k] ?? 0), at(hide, hide.indices[next] ?? 0)];
      if (a[2] > z === b[2] > z) continue;
      const t = (z - a[2]) / (b[2] - a[2]);
      const [x, y] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (y < 0.004 || Math.abs(x - axis(z)) > (hi - lo) * 0.45) continue;
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
    }
    return { z, width: Math.max(0, y1 - y0), depth: Math.max(0, x1 - x0) };
  });
}

/** How many of the far animal's locks (LOD2, a triangle each) stand where `inside` holds. */
export function farLocks(asset: Asset, inside: (p: Vec3) => boolean): number {
  const fur = near(asset, 2).get('fur');
  let n = 0;
  for (let t = 0; fur && t < fur.indices.length; t += 3) {
    const [a, b] = [at(fur, fur.indices[t] ?? 0), at(fur, fur.indices[t + 1] ?? 0)];
    if (inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2])) n++;
  }
  return n;
}

/** One leg's joints, trunk → ground: shoulder or hip, elbow or stifle, wrist or hock, foot. */
export type LegJoints = readonly Vec3[];

/** The x of a leg's axis at a height, below its elbow or stifle. */
export function legAxis([, a, b, c]: LegJoints): (z: number) => number {
  return (z) => {
    if (!a || !b || !c) return 0;
    const [u, v] = z > b[2] ? [a, b] : [b, c];
    const t = Math.min(1, Math.max(0, (u[2] - z) / (u[2] - v[2] || 1)));
    return u[0] + (v[0] - u[0]) * t;
  };
}

/** Inside a slab of the lower legs: heights lo..hi, `reach` metres either way of the leg's axis. */
export function onLeg(
  joints: LegJoints,
  [lo, hi]: readonly [number, number],
  reach: number,
): (p: Vec3) => boolean {
  const axis = legAxis(joints);
  return (p) =>
    p[2] > lo && p[2] < hi && Math.abs(p[1]) > 0.004 && Math.abs(p[0] - axis(p[2])) < reach;
}

/** Narrowest of the shaft above a wrist or hock ÷ widest of the joint itself, across the leg: 1 is
 *  a tube, a bone with a joint at its end is under 0.85. Throws where a slice has no hide: a leg with a
 *  piece missing has no waist, and an empty slice is narrower than any bone. */
export function waistOf(asset: Asset, joints: LegJoints): number {
  const [, a, b, c] = joints;
  if (!a || !b || !c) return 1;
  const up = b[2] + (a[2] - b[2]) * 0.5;
  const cuts = sections(asset, legAxis(joints), [c[2], up], 14);
  const bare = cuts.find((s) => !(s.width > 0));
  if (bare) throw new Error(`the leg has no hide at z ${bare.z.toFixed(3)}`);
  const shaft = cuts.filter((s) => s.z > b[2] + (a[2] - b[2]) * 0.15).map((s) => s.width);
  const joint = cuts.filter((s) => s.z < b[2] + (a[2] - b[2]) * 0.12).map((s) => s.width);
  return Math.min(...shaft) / Math.max(...joint);
}

/** Of each far leg (LOD2), how much wider its wrist or hock is, across the leg, than the thinnest place of
 *  the shaft over it: 1 is a pipe. */
export function farJoints(asset: Asset, legs: readonly { readonly joints: LegJoints }[]): number[] {
  return legs.map(({ joints }) => {
    const [, a, b] = joints;
    if (!a || !b) return 1;
    const over = a[2] - b[2];
    const widths = (lo: number, hi: number): number[] =>
      sections(asset, legAxis(joints), [b[2] + over * lo, b[2] + over * hi], 9, 2).map(
        (s) => s.width,
      );
    return Math.max(...widths(-0.12, 0.1)) / Math.min(...widths(0.1, 0.5));
  });
}

/** The hide's profile (LOD1, no hair): how far before the shoulder joint the chest reaches at a height, and how
 *  high the belly's middle hangs at a share of the way from hip to shoulder; all ÷ the withers' height. */
export function profile(
  asset: Asset,
  b: Bones,
): { readonly chest: (z: number) => number; readonly belly: (t: number) => number } {
  const hide = near(asset, 1).get('body');
  const [hip, shoulder] = ['hind', 'fore'].map(
    (n) => b.legs.find((l) => l.name === n)?.joints[0]?.[0] ?? 0,
  ) as [number, number];
  const H = b.height;
  const cast = (o: Vec3, d: Vec3): Vec3 => {
    const hit = hide && rayHit(hide, o, d);
    if (!hit) throw new Error(`no hide before ${o.join(', ')}`);
    return hit;
  };
  return {
    chest: (z) => (cast([shoulder + H, 0.02 * H, z * H], [-1, 0, 0])[0] - shoulder) / H,
    belly: (t) => cast([hip + (shoulder - hip) * t, 0.02 * H, 0], [0, 0, 1])[2] / H,
  };
}
