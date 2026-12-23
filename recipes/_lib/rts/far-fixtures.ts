// For the tests of the far units' marks: how much of a part is one tone, face by face. A face that runs
// from one tone into another is no mark: far away it is a blur.

import { compile, cross, dmath, type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';

export type Tone = (c: Vec3) => boolean;
/** A vertex colour's mean, before the strip under it tints it. */
export const value = (c: Vec3): number => (c[0] + c[1] + c[2]) / 3;
/** Amber: what glows. */
export const lit: Tone = ([r, g, b]) => r > 0.4 && g > 0.2 && b < 0.4 * r;

/** The parts of an asset at LOD2, by name. */
export function farParts(asset: Parameters<typeof compile>[0]): (name: string) => Mesh | undefined {
  const { parts } = compile(asset, { lod: 2 });
  return (name) => parts.find((p) => p.name === name)?.mesh ?? undefined;
}

/** Share of `m`'s surface in faces of `tone` at every corner; 0 where the part is missing. */
export function toneShare(m: Mesh | undefined, tone: Tone): number {
  let [all, hit] = [0, 0];
  for (let i = 0; m && i < m.indices.length; i += 3) {
    const at = (a: ArrayLike<number>, k: number): Vec3 => {
      const v = (m.indices[i + k] ?? 0) * 3;
      return [a[v] ?? 0, a[v + 1] ?? 0, a[v + 2] ?? 0];
    };
    const p = at(m.positions, 0);
    const area = dmath.norm(cross(sub(at(m.positions, 1), p), sub(at(m.positions, 2), p)));
    all += area;
    if ([0, 1, 2].every((k) => tone(at(m.colors, k)))) hit += area;
  }
  return all > 0 ? hit / all : 0;
}
