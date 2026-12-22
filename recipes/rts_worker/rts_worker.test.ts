// The Delver from a command view: his halves part in value, and his front is dressed on every LOD.
// As he was, coat and trousers were one olive and the far chest was bare.

import { describe, expect, it } from 'bun:test';
import { compile, dmath, type Lod, type Mesh, sub, type Vec3 } from '@developerz.ai/ts23d';
import { assertOutward } from '@developerz.ai/ts23d/testing';
import { rts_worker } from './rts_worker.ts';
import { CABLE_R, coil, PACK_SIDE } from './tools.ts';

const part = (lod: Lod, name: string): Mesh => {
  const m = compile(rts_worker, { lod }).parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no ${name} at LOD${lod}`);
  return m;
};
const light = (m: Mesh): number => {
  let sum = 0;
  for (let i = 0; i < m.colors.length; i += 3)
    sum +=
      0.2126 * (m.colors[i] ?? 0) +
      0.7152 * (m.colors[i + 1] ?? 0) +
      0.0722 * (m.colors[i + 2] ?? 0);
  return sum / (m.colors.length / 3);
};

describe('rts_worker value groups', () => {
  for (const lod of [0, 1, 2] as const) {
    it(`LOD${lod}: trousers a good step darker than the coat`, () => {
      expect(light(part(lod, 'thigh_l'))).toBeLessThan(0.6 * light(part(lod, 'torso')));
    });

    it(`LOD${lod}: the apron covers him from the thighs to the chest`, () => {
      const z = part(lod, 'apron').positions.filter((_, i) => i % 3 === 2);
      expect(Math.max(...z)).toBeGreaterThan(1.28);
      expect(Math.min(...z)).toBeLessThan(0.8);
    });
  }
});

it('no face of the Delver is turned inward, the ridge on his hat among them', () => {
  for (const lod of [0, 1, 2] as const) assertOutward(compile(rts_worker, { lod }));
});

describe('rts_worker cable coil', () => {
  /** Metres between the nearest two places of the cable that are half a turn or more apart. */
  const apart = (path: readonly Vec3[], turns: number): number => {
    const half = Math.ceil((path.length - 1) / turns / 2);
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < path.length; i++)
      for (let j = i + half; j < path.length; j++)
        least = Math.min(least, dmath.hypot(...sub(path[i] as Vec3, path[j] as Vec3)));
    return least;
  };
  /** Share of the cable's first turn that lies against the pack's side. */
  const seated = (path: readonly Vec3[], turns: number): number => {
    const first = path.slice(0, Math.floor((path.length - 1) / turns));
    return first.filter((p) => -PACK_SIDE - p[1] < CABLE_R).length / first.length;
  };

  it('sees the coil as it was: turns 12 mm apart in a 25 mm cable, hung clear of the pack', () => {
    const old = Array.from({ length: 31 }, (_, i): Vec3 => {
      const a = (i / 30) * Math.PI * 5;
      return [dmath.cos(a) * 0.07, -0.165 - (i / 30) * 0.03, dmath.sin(a) * 0.075];
    });
    expect(apart(old, 2.5)).toBeLessThan(2 * CABLE_R);
    expect(seated(old, 2.5)).toBe(0);
  });

  it('lies on the pack and its turns lie on each other, not in each other', () => {
    const { path, turns } = coil(0);
    expect(turns).toBeGreaterThan(2);
    expect(apart(path, turns)).toBeGreaterThanOrEqual(2 * CABLE_R);
    expect(seated(path, turns)).toBeGreaterThan(0.6);
    expect(seated(coil(1).path, 1)).toBe(1);
  });
});
