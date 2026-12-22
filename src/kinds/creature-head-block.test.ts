// Heads at the edges of what a spec may say: the shortest muzzle a face allows, a head preset given
// without its family, an animal of a few grams.

import { describe, expect, it } from 'bun:test';
import { dmath } from '../core/index.ts';
import type { DetailRegion } from '../primitives/index.ts';
import { detailBoxes, headDetail } from './creature-detail.ts';
import { headLayout } from './creature-head.ts';
import { headStations, jawStations } from './creature-head-block.ts';
import { sectionAt } from './creature-head-loft.ts';
import { bonesOf } from './creature-skeleton.ts';
import type { CreatureSpec } from './creature-spec.ts';

const base: CreatureSpec = {
  skeleton: 'quadruped',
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
const layout = (s: Partial<CreatureSpec>) => {
  const spec = { ...base, ...s };
  return headLayout(bonesOf(spec), spec);
};

describe('a measured head', () => {
  it('at the shortest muzzle its sections still run nose-ward: the chin was set behind the lip', () => {
    for (const preset of ['canid', 'felid', 'ursid', 'ungulate'] as const) {
      const l = layout({ face: { preset, muzzle: 0.1 } });
      if (!l.profile) throw new Error(`no profile for ${preset}`);
      for (const stations of [headStations(l, l.profile), jawStations(l, l.profile)]) {
        const xs = stations.map((s) => s.x);
        expect(xs).toEqual([...xs].sort((a, b) => a - b));
      }
    }
  });

  it('carries its eyes the same whether the spec names the family or only its head', () => {
    for (const name of ['canid', 'felid', 'ursid'] as const)
      expect(layout({ face: { preset: name } }).eye.centre).toEqual(
        layout({ family: name }).eye.centre,
      );
  });
});

// A brown bear beside two portraits (creature-head-profiles.ts): the first ursid head ran in one
// straight line from ear to nose, over a thin snout, and was read as a boar or a wolf.
describe('the ursid head is a bear’s', () => {
  const l = layout({
    family: 'ursid',
    face: { preset: 'ursid', width: 0.8, muzzle: 0.3, tip: 0.155, stop: 0.3, cheek: 0.22 },
  });
  const { L, lc, zm, profile } = l;
  if (!profile) throw new Error('no ursid profile');
  const upper = sectionAt(headStations(l, profile));
  const jaw = sectionAt(jawStations(l, profile));
  const top = (x: number): number => (upper(x)[0] + upper(x)[1] - zm) / L;
  const under = (x: number): number => (jaw(x)[0] - jaw(x)[1] - zm) / L;

  it('has a steep forehead: over 45° from the brow down to the bridge', () => {
    expect((top(0.89 * lc) - top(lc)) / ((0.11 * lc) / L)).toBeGreaterThan(1);
  });

  it('is domed over the eyes, well over the straight line from crown to nose', () => {
    const [a, z] = [0.15 * lc, L - 0.3 * l.rt];
    const x = 0.74 * lc;
    const line = top(a) + ((top(z) - top(a)) * (x - a)) / (z - a);
    expect(top(x) - line).toBeGreaterThan(0.09);
  });

  it('has a short deep muzzle under wide cheeks', () => {
    const mid = lc + 0.5 * (L - lc);
    expect(((top(mid) - under(mid)) * L) / (L - lc)).toBeGreaterThan(1.2);
    const cheeks = Math.max(...headStations(l, profile).map((s) => s.half));
    expect((2 * cheeks) / L).toBeGreaterThan(0.86);
  });
});

describe('a small head', () => {
  /** The base animal at another mass, its lengths by the cube root. */
  const sized = (mass: number, face: CreatureSpec['face'] = {}) => {
    const k = dmath.cbrt(mass / base.mass);
    return layout({ mass, length: base.length * k, height: base.height * k, face });
  };

  it('has its eyes in it: from 10 cm ahead the probe never reached a 2 cm head', () => {
    for (const mass of [0.02, 0.2, 1.5]) {
      const l = sized(mass);
      expect(l.eye.centre[0]).toBeGreaterThan(0.2 * l.L);
      expect(l.eye.centre[0]).toBeLessThan(l.L);
      expect(l.eye.centre[1]).toBeGreaterThan(0);
    }
  });

  it('gets no empty detail box where a form is smaller than the cells (LOD0 refused the animal)', () => {
    const open = (boxes: readonly DetailRegion[]): number =>
      Math.min(...boxes.flatMap(({ bounds: [lo, hi] }) => hi.map((v, k) => v - (lo[k] ?? v))));
    for (const preset of ['canid', 'felid', 'ursid', 'ungulate'] as const)
      for (const mass of [0.02, 0.2, 6]) {
        const l = sized(mass, { preset, muzzle: 0.1 });
        const boxes = headDetail(l, 0.017 * l.L);
        expect(boxes.length).toBeGreaterThanOrEqual(2);
        expect(open(boxes)).toBeGreaterThan(0);
      }
    // A mouse's paws, meshed at the kind's finest body cell and at one twice as coarse.
    const mouse = bonesOf({ ...base, mass: 0.02, length: 0.09, height: 0.06 });
    for (const res of [0.0025, 0.005]) expect(open(detailBoxes(mouse, res))).toBeGreaterThan(0);
  });
});
