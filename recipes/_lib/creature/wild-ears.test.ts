// The two things a face is looked at for first, up close: hair in the ears, and an eye with colour in it.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  dmath,
  renderBeauty,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { brown_bear } from '../../brown_bear/brown_bear.ts';
import { fox } from '../../fox/fox.ts';
import { wolf } from '../../wolf/wolf.ts';

const SLOW = 240_000;
/** Vertices of the head's hair that stand in the left ear's cup: ahead of the ear bone, between a fifth
 *  and nine tenths of its height, within a third of it. */
function inEar(a: CompiledAsset): number {
  const bone = a.skeleton?.bones.find((b) => b.name === 'ear_l');
  if (!bone) throw new Error('no ear');
  const [root, tip] = [bone.head, bone.tail];
  const up: Vec3 = [tip[0] - root[0], tip[1] - root[1], tip[2] - root[2]];
  const tall = dmath.hypot(up[0], up[1], up[2]);
  let n = 0;
  for (const [name, mesh] of worldMeshes(a.parts)) {
    if (name !== 'head_fur') continue;
    const P = mesh.positions;
    for (let v = 0; v < P.length; v += 3) {
      const d = [0, 1, 2].map((c) => (P[v + c] ?? 0) - (root[c] ?? 0));
      const t = d.reduce((s, x, c) => s + x * (up[c] ?? 0), 0) / (tall * tall);
      const off = d.map((x, c) => x - t * (up[c] ?? 0));
      const far = dmath.hypot(off[0] ?? 0, off[1] ?? 0, off[2] ?? 0);
      if (t > 0.2 && t < 0.9 && (off[0] ?? 0) > 0 && far < 0.33 * tall) n++;
    }
  }
  return n;
}

/** How much colour the left eye shows from the side it looks to, 0 grey … 1, over its middle. */
function iris(a: CompiledAsset): number {
  const eye = a.parts.find((p) => p.name === 'eye_l');
  if (!eye?.mesh) throw new Error('no eye');
  const P = eye.mesh.positions;
  const [lo, hi] = [
    [9, 9, 9],
    [-9, -9, -9],
  ];
  P.forEach((x, i) => {
    const c = i % 3;
    lo[c] = Math.min(lo[c] ?? x, x);
    hi[c] = Math.max(hi[c] ?? x, x);
  });
  const at = [0, 1, 2].map((c) => ((lo[c] ?? 0) + (hi[c] ?? 0)) / 2 + (eye.at[c] ?? 0));
  const target: Vec3 = [at[0] ?? 0, at[1] ?? 0, at[2] ?? 0];
  const r = ((hi[0] ?? 0) - (lo[0] ?? 0)) / 2;
  const size = 48;
  const shot = renderBeauty(a, {
    eye: [target[0] + 7 * r, target[1] + 10 * r, target[2] + r],
    target,
    fovDeg: 5,
    width: size,
    height: size,
  });
  const sum = [0, 0, 0];
  for (let i = 0; i < size * size; i++)
    for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (shot.rgba[i * 4 + c] ?? 0);
  return 1 - Math.min(...sum) / Math.max(...sum);
}

describe('a face up close', () => {
  // Without the hair: 242, 221 and 72 vertices, the coat's own round the cup's rim.
  for (const [name, asset, least] of [
    ['fox', fox, 400],
    ['wolf', wolf, 400],
    ['brown bear', brown_bear, 200],
  ] as const)
    it(
      `D1422: the ${name} has hair in its ears, near and at LOD1`,
      () => {
        expect(inEar(compiled(asset, 0))).toBeGreaterThan(least);
        expect(inEar(compiled(asset, 1))).toBeGreaterThan(60);
      },
      SLOW,
    );

  // Under a full clear coat 0.45, 0.42 and 0.16: the whole sky lay on the iris as a grey film. (A
  // bear's iris is dark brown: there is less colour to see.)
  for (const [name, asset, least] of [
    ['fox', fox, 0.46],
    ['wolf', wolf, 0.46],
    ['brown bear', brown_bear, 0.185],
  ] as const)
    it(
      `D1423: the ${name}’s eye has its own colour and is no grey bead`,
      () => {
        expect(iris(compiled(asset, 0))).toBeGreaterThan(least);
      },
      SLOW,
    );
});
