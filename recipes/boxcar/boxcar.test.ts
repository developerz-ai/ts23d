// The sliding door's stops: the same block at both ends of the track, clear of the door's travel.
// The wheels: flanges face outwards on both rails (the right ones were drawn from the inside).
import { describe, expect, test } from 'bun:test';
import { compile, massProperties } from '@developerz.ai/ts23d';
import { backsSeen } from '../_lib/backs.ts';
import { boxcar, DOOR_SLIDE, DOOR_STOPS } from './boxcar.ts';

const DOOR_W = 1.83;

describe('boxcar door stops', () => {
  test('both stops are the same 6 cm block', () => {
    for (const [x0, x1] of DOOR_STOPS) expect(x1 - x0).toBeCloseTo(0.06, 9);
  });

  test('each stop sits 4 cm beyond the door edge that meets it', () => {
    const [closed, open] = DOOR_STOPS;
    expect((closed?.[0] ?? 0) - DOOR_W / 2).toBeCloseTo(0.04, 9);
    expect(-(DOOR_W / 2 + DOOR_SLIDE) - (open?.[1] ?? 0)).toBeCloseTo(0.04, 9);
  });
});

describe('boxcar as an engine draws it', () => {
  // Both doors' boards, the flanges and the rivets of one side were built facing the car.
  test.each([
    [0, 0.015],
    [1, 0.015],
    [2, 0.1],
  ] as const)('LOD%i: no part shows the back of its faces', (lod, most) => {
    const shown = [...backsSeen(compile(boxcar, { lod }), 0.02)].filter(([, m2]) => m2 > most);
    expect(shown).toEqual([]);
  });

  // Together the rivets of one side are a square decimetre: under the limit above.
  test('LOD0: the rivets on both sides dome outward', () => {
    const shown = backsSeen(compile(boxcar, { lod: 0 }), 0.01).get('body_framing') ?? 0;
    expect(shown).toBeLessThan(0.003);
  });
});

describe('boxcar doors', () => {
  test('weigh their boards as wood and their irons as steel, which slide with them', () => {
    const car = compile(boxcar, { lod: 0 });
    const kg = (name: string): number =>
      massProperties(car).parts.find((p) => p.name === name)?.mass ?? 0;
    for (const door of ['door_l', 'door_r']) {
      expect(car.parts.find((p) => p.name === `${door}_irons`)?.parent).toBe(door);
      expect(kg(door)).toBeWithin(90, 140);
      expect(kg(`${door}_irons`)).toBeWithin(90, 140);
    }
  });
});

describe('boxcar wheelsets', () => {
  test('no flange faces its axle, on either rail', () => {
    const set = compile(boxcar, { lod: 1 }).parts.find((p) => p.name === 'axle_a_0_set')?.mesh;
    if (!set) throw new Error('no axle_a_0_set at LOD1');
    const { positions: P, normals: N } = set;
    const rims = [0, 0];
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
      const r = Math.sqrt(x * x + z * z);
      if (r < 0.43 || Math.abs(N[i + 1] ?? 0) > 0.9) continue;
      const side = y > 0 ? 0 : 1;
      rims[side] = (rims[side] ?? 0) + 1;
      expect(((N[i] ?? 0) * x + (N[i + 2] ?? 0) * z) / r).toBeGreaterThan(0);
    }
    expect(Math.min(...rims)).toBeGreaterThan(8);
  });
});
