// The arms as things that were weighed and held: the axe head weighs what the museum's does, the sword
// balances where a one-handed sword must, and the `hand` socket is inside what the hand closes on.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  type CompiledAsset,
  compile,
  dmath,
  massProperties,
} from '@developerz.ai/ts23d';
import { assertQaPass } from '@developerz.ai/ts23d/testing';
import { HILT } from './hilt.ts';
import { arming_sword, bearded_axe, round_shield } from './medieval_arms.ts';

const massOf = (a: CompiledAsset, part: string): number =>
  massProperties(a).parts.find((p) => p.name === part)?.mass ?? 0;

/** Half extents of `part` around the socket, along Y and Z, within 3 cm of it along X. */
function reach(a: CompiledAsset, part: string, socket: string): { y: number; z: number } {
  const at = a.parts.find((p) => p.name === socket)?.at ?? [9, 9, 9];
  const m = a.parts.find((p) => p.name === part)?.mesh;
  let [y, z] = [0, 0];
  for (let i = 0; m && i < m.positions.length; i += 3) {
    if (Math.abs((m.positions[i] ?? 0) - at[0]) > 0.03) continue;
    y = Math.max(y, Math.abs((m.positions[i + 1] ?? 0) - at[1]));
    z = Math.max(z, Math.abs((m.positions[i + 2] ?? 0) - at[2]));
  }
  return { y, z };
}

describe('medieval_arms', () => {
  for (const a of [arming_sword, bearded_axe, round_shield])
    it(`${a.name} passes QA at every LOD: size and mass of the piece it is after`, () => {
      assertQaPass(a);
    }, 60_000);

  it('forges the axe head to its 591 g', () => {
    const head = massOf(compile(bearded_axe, { lod: 0 }), 'head');
    expect(Math.abs(head / 0.591 - 1)).toBeLessThan(0.05);
  });

  it('balances the sword 10 to 15 cm in front of the guard', () => {
    const sword = massProperties(compile(arming_sword, { lod: 0 }));
    const guard = -(HILT.grip[0] + HILT.grip[1]) / 2;
    const balance = sword.centerOfMass[0] - guard;
    expect(balance).toBeGreaterThan(0.1);
    expect(balance).toBeLessThan(0.15);
  });

  it('puts the hand socket where a hand closes round the grip', () => {
    const held: readonly (readonly [Asset, string])[] = [
      [arming_sword, 'grip'],
      [bearded_axe, 'haft'],
    ];
    for (const [asset, part] of held) {
      const r = reach(compile(asset, { lod: 0 }), part, 'hand');
      for (const half of [r.y, r.z]) {
        expect(half).toBeGreaterThan(0.009);
        expect(half).toBeLessThan(0.023);
      }
    }
  });

  it('leaves a fist its room behind the boss of the shield', () => {
    const shield = compile(round_shield, { lod: 0 });
    const boss = shield.parts.find((p) => p.name === 'boss')?.mesh;
    let inside = 1;
    for (let i = 0; boss && i < boss.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = boss.positions.subarray(i, i + 3);
      if (dmath.hypot(y, z) < 0.02 && x > 0) inside = Math.min(inside, x);
    }
    // The start value, 1, is a boss with nothing over the hole.
    expect(inside).toBeWithin(0.055, 0.1);
  });
});
