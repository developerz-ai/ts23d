// wild-match.ts: a factor belongs to its region and hands over without an edge; evening out takes the
// chips from a far trunk and nothing from its legs.

import { describe, expect, it } from 'bun:test';
import { creaturePlan, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { evened, legShare, type Match, matched, RAMPS } from './wild-match.ts';
import { WOLF } from './wolf-spec.ts';

const { bones } = creaturePlan(WOLF);
const H = bones.height;
const grey = (k: number): Vec3 => [k, k, k];
const M: Match = {
  fore: [grey(0.1), grey(0.2), grey(0.3), grey(0.4)],
  hind: [grey(0.5), grey(0.6), grey(0.7), grey(0.8)],
  trunk: [grey(1), grey(1.1), grey(1.2), grey(1.3)],
  head: grey(2),
  tail: grey(3),
};
const at = matched(M, bones);
const leg = (name: 'fore' | 'hind'): NonNullable<(typeof bones.legs)[number]> => {
  const l = bones.legs.find((q) => q.name === name);
  if (!l) throw new Error(`no ${name} leg`);
  return l;
};

describe('matched', () => {
  it('reads each region its own factor, on both sides', () => {
    for (const side of [1, -1]) {
      for (const [name, paw] of [
        ['fore', 0.1],
        ['hind', 0.5],
      ] as const) {
        const { foot } = leg(name);
        expect(at([foot[0], foot[1] * side, 0.01])[0]).toBeCloseTo(paw, 6);
      }
      expect(at([0.05, 0.13 * side, RAMPS.trunk[2] * H])[0]).toBeCloseTo(1.2, 6);
    }
    expect(at(bones.nose)[1]).toBeCloseTo(2, 6);
    const tail = bones.tail[Math.floor(bones.tail.length / 2)]?.at ?? [0, 0, 0];
    expect(at(tail)[2]).toBeCloseTo(3, 6);
  });

  it('has no edge anywhere: a millimetre on is never a step', () => {
    let step = 0;
    for (let x = -0.7; x < 0.75; x += 0.05)
      for (const y of [0, 0.06, 0.12])
        for (let z = 0; z < 0.9; z += 0.001)
          step = Math.max(step, Math.abs(at([x, y, z + 0.001])[0] - at([x, y, z])[0]));
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(0.08);
  });

  it('lets the thigh reach further up than the upper arm, and neither into the back', () => {
    const [fore, hind] = [legShare(bones, 'fore'), legShare(bones, 'hind')];
    const [arm, thigh] = [leg('fore').joints[1], leg('hind').joints[1]] as [Vec3, Vec3];
    expect(fore([arm[0], arm[1], 0.46 * H])).toBeGreaterThan(0.9);
    expect(hind([thigh[0], thigh[1], 0.5 * H])).toBeGreaterThan(0.9);
    expect(hind([bones.tailRoot[0], 0, 0.95 * H])).toBe(0);
  });
});

describe('evened', () => {
  /** A strip of ten squares, one of its corners black. */
  const strip = (): Mesh => {
    const n = 11;
    const positions = new Float32Array(n * 2 * 3);
    const colors = new Float32Array(n * 2 * 3).fill(0.5);
    const indices: number[] = [];
    for (let i = 0; i < n; i++) {
      positions.set([i, 0, 0, i, 1, 0], i * 6);
      if (i + 1 < n) indices.push(i * 2, i * 2 + 2, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 1);
    }
    colors.fill(0, 30, 33);
    const flat = new Float32Array(positions.length);
    return {
      positions,
      colors,
      normals: flat,
      uvs: new Float32Array(n * 4),
      indices: new Uint32Array(indices),
    };
  };

  it('spreads a dark chip over its neighbours, further each round, and keeps an even coat', () => {
    const m = strip();
    const low = (k: Mesh): number => Math.min(...k.colors);
    const [once, twice] = [evened(m, 1), evened(m, 2)];
    expect(low(m)).toBe(0);
    expect(low(once)).toBeGreaterThan(0.25);
    expect(low(twice)).toBeGreaterThan(low(once));
    // The far end never had a dark neighbour.
    expect(once.colors[0]).toBeCloseTo(0.5, 6);
    expect(m.colors[30]).toBe(0);
  });
});
