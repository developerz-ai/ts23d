// What colour a slate is (LOD0). A roof is laid from batches and mended for years: the faction's red
// drifts from batch to batch and slate to slate, a few slates were replaced with whatever there was, and
// moss creeps up from the eaves. Mended and mossy slates are bare: they keep their colour in every livery.

import {
  dmath,
  hex,
  type Mesh,
  MeshBuilder,
  type Rng,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { TEAM, teamShade } from '../_lib/rts/style.ts';
import { hash } from '../_lib/surface/noise.ts';

/** Old brown clay, a dark quarry slate, sun-bleached grey, lichen. */
const MENDED: readonly Vec3[] = [hex('#80604a'), hex('#4d4742'), hex('#85786a'), hex('#8b8562')];
const MOSS: readonly Vec3[] = [hex('#5f6438'), hex('#747145')];
/** One slate in this many is a replaced one. */
const ODD = 0.055;

/** Mean of a slope's red over the plain team red: what the far roof, too small for slates, wears. */
export const MEAN_TONE = 0.84;

/** Is this slate's colour its own, not the faction's? */
export const isMended = (c: Vec3): boolean => c[1] > 0.25 * c[0];

/** Tone of the slate at (u, v) of a slope `vl` metres long; `k` is its own value (sun, eaves). */
export type SlateTone = (u: number, v: number, vl: number, k: number) => Vec3;

export function slateTones(rng: Rng): SlateTone {
  const seed = rng.fork('own').int(1, 1e6);
  const batch = valueNoise(rng.fork('batch'), { scale: 1.9, octaves: 2 });
  const damp = valueNoise(rng.fork('damp'), { scale: 1.3, octaves: 2 });
  return (u, v, vl, k) => {
    // Drawn from its place, so the same slate is the same at every LOD.
    const draw = (n: number): number => hash(Math.round(u * 50), Math.round(v * 50), seed + n);
    const [odd, each] = [draw(0), 0.73 + 0.39 * draw(1)];
    const pick = (from: readonly Vec3[], by: number): Vec3 => {
      const c = from[Math.floor(draw(2) * from.length)] ?? TEAM;
      return [c[0] * by, c[1] * by, c[2] * by];
    };
    // Moss likes the last metre before the gutter, where it stays wet.
    const wet = 1 - (vl - v) / 1.1 + 0.9 * damp([u, v, 4]);
    if (wet > 0.75 && odd < 0.45) return pick(MOSS, each);
    if (odd > 1 - ODD) return pick(MENDED, 0.9 * each);
    return teamShade(Math.min(1, k * each * (0.98 + 0.42 * batch([u, v, 0]))));
  };
}

/**
 * A tower's cone (axis through `at`, foot at z 0 of it) as courses of slates: every quad between two
 * rings and two segments its own slate, its lower edge in the shadow line of the lap.
 */
export function coneSlates(
  m: Mesh,
  at: Vec3,
  segs: number,
  rings: readonly number[],
  rng: Rng,
): Mesh {
  const tone = slateTones(rng);
  const seen = new Map<number, Vec3>();
  const slope = rings.at(-1) ?? 1;
  const b = new MeshBuilder();
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
    const ps = ids.map(
      (v): Vec3 => [
        (m.positions[v * 3] ?? 0) - at[0],
        (m.positions[v * 3 + 1] ?? 0) - at[1],
        (m.positions[v * 3 + 2] ?? 0) - at[2],
      ],
    );
    const z = ps.reduce((s, p) => s + p[2], 0) / 3;
    const [x, y] = [0, 1].map((k) => ps.reduce((s, p) => s + (p[k] ?? 0), 0)) as [number, number];
    const seg = Math.floor(((dmath.atan2(y, x) / (2 * Math.PI) + 1) % 1) * segs);
    const course = Math.max(0, rings.filter((r) => r < z).length - 1);
    const key = course * segs + seg;
    const own = seen.get(key) ?? tone(seg * 0.4, slope - z, slope, 0.94);
    seen.set(key, own);
    const [i = 0, j = 0, k = 0] = ids.map((v, n) => {
      const low = (ps[n]?.[2] ?? 0) < (rings[course] ?? 0) + 1e-3 ? 0.72 : 1;
      const read = (a: Float32Array): Vec3 => [a[v * 3] ?? 0, a[v * 3 + 1] ?? 0, a[v * 3 + 2] ?? 0];
      return b.vertex({
        p: read(m.positions),
        n: read(m.normals),
        uv: [m.uvs[v * 2] ?? 0, m.uvs[v * 2 + 1] ?? 0],
        color: [own[0] * low, own[1] * low, own[2] * low],
      });
    });
    b.tri(i, j, k);
  }
  return { ...m, ...b.build() };
}
