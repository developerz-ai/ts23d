// The nose is a pad with two nostrils on the end of the muzzle, not a ball stuck to it.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '../core/index.ts';
import { sculptField } from '../primitives/index.ts';
import { headLayout } from './creature-head.ts';
import { noseEdits, nosePad } from './creature-nose.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const base: CreatureSpec = {
  skeleton: 'quadruped',
  family: 'canid',
  mass: 40,
  length: 1.15,
  height: 0.8,
  colours: {
    coat: [0.4, 0.35, 0.3],
    nose: [0.02, 0.02, 0.02],
    iris: [0.6, 0.4, 0.1],
    keratin: [0.1, 0.09, 0.08],
  },
};

describe.each(['canid', 'felid', 'ursid'] as const)('a %s nose', (preset) => {
  const spec: CreatureSpec = { ...base, face: { preset } };
  const l = headLayout(bonesOf(spec), spec);
  const { at, size } = nosePad(l);

  it('is as wide as in the portraits (0.1–0.2 of the head) and no deeper than wide', () => {
    expect((2 * size[1]) / l.L).toBeGreaterThan(0.08);
    expect((2 * size[1]) / l.L).toBeLessThan(0.2);
    expect(size[0]).toBeLessThan(size[1]);
  });

  it('has two nostrils cut into its front, with a septum between them', () => {
    const f = sculptField(noseEdits(l, [0, 0, 0], 0.002, true), { color: [0, 0, 0] }).field;
    /** How deep a cut runs behind the pad's own front at (y, z), metres. */
    const cut = (y: number, z: number): number => {
      let x = at[0] + size[0] * 1.2;
      while (x > at[0] - size[0] && f([x, Math.abs(y), z] as Vec3) > 0) x -= size[0] / 100;
      const [u, v] = [y / size[1], (z - at[2]) / size[2]];
      const k = 1 - u * u - v * v;
      return at[0] + size[0] * Math.sqrt(Math.max(0, k)) - x;
    };
    let deepest = 0;
    for (let y = 0.2; y < 0.8; y += 0.05)
      for (let z = -0.5; z < 0.5; z += 0.05)
        deepest = Math.max(deepest, cut(y * size[1], at[2] + z * size[2]));
    expect(deepest).toBeGreaterThan(0.25 * size[0]);
    expect(cut(0, at[2] + 0.35 * size[2])).toBeLessThan(0.5 * deepest);
  });
});
