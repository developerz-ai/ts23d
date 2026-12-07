// The flange's bolt circle and drilling for every size and bolt count: a resized flange derives
// its PCD from the rim, an explicit PCD that does not fit is refused, and 0 or 1 bolts give a
// program the CAD tier accepts (no pattern of fewer than two copies).

import { afterEach, describe, expect, it } from 'bun:test';
import {
  type BuildContext,
  cadRequest,
  clearNeuralSources,
  compile,
  defineAsset,
  dmath,
} from '@developerz.ai/ts23d';
import { cadFlange, flange, flangeSteps, nutSeats, pcdOf } from './index.ts';
import { METRIC } from './metric.ts';

const request = (bolts: number) =>
  cadRequest({
    seed: 1,
    steps: flangeSteps(flange.params({ bolts })),
    output: 'flange',
    maxTriangles: 20_000,
  });

const bench = (bolts: number) =>
  defineAsset({
    name: 'flange_bolts',
    kind: 'prop',
    description: 'a flange with few bolts',
    budget: { triangles: [6000, 3000, 1000] },
    build(ctx: BuildContext) {
      cadFlange(ctx, 'flange', { bolts });
    },
  });

afterEach(() => clearNeuralSources());

describe('flange: failures first', () => {
  it('refuses an explicit bolt circle that does not fit between hub and rim', () => {
    expect(() => flange.params({ pipe: 0.08, outer: 0.16, pcd: 0.18 })).toThrow(
      /0\.1800 m bolt circle of M16 holes does not fit/,
    );
  });
});

describe('flange', () => {
  it('DN100 derives EN 1092-1’s 180 mm circle from its 220 mm rim', () => {
    expect(pcdOf(flange.params({}))).toBeCloseTo(0.18, 9);
    expect(pcdOf(flange.params({ pcd: 0.2 }))).toBe(0.2);
  });

  it('a resized flange with no pcd derives a circle that fits: flange.mesh({ pipe: 0.08, outer: 0.16 })', () => {
    const p = flange.params({ pipe: 0.08, outer: 0.16 });
    expect(flange.mesh({ pipe: 0.08, outer: 0.16 }).indices.length).toBeGreaterThan(0);
    const hole = METRIC.M16.d + 0.002;
    const rn = 0.04 + (0.08 - 0.04) * 0.3;
    for (const [x = 0, y = 0] of nutSeats(p)) {
      const r = dmath.hypot(x, y);
      expect(r + hole / 2).toBeLessThanOrEqual(0.08);
      expect(r - hole / 2).toBeGreaterThanOrEqual(rn);
    }
  });

  it('0 bolts: no drill, the fillet runs on the body', () => {
    const steps = flangeSteps(flange.params({ bolts: 0 }));
    expect(steps.map((s) => s.op)).toEqual(['revolve', 'fillet', 'chamfer', 'paint']);
    expect(steps.find((s) => s.op === 'fillet')).toMatchObject({ of: 'body' });
    expect(() => request(0)).not.toThrow();
    expect(() => compile(bench(0), { lod: 0 })).not.toThrow();
  });

  it('1 bolt: one cutter where the first pattern copy would be, no pattern', () => {
    const steps = flangeSteps(flange.params({ bolts: 1 }));
    expect(steps.map((s) => s.op)).toEqual([
      'revolve',
      'cylinder',
      'subtract',
      'fillet',
      'chamfer',
      'paint',
    ]);
    const hole = steps.find((s) => s.op === 'cylinder');
    const [seat] = nutSeats(flange.params({ bolts: 1 }));
    expect(hole && 'at' in hole ? hole.at?.slice(0, 2) : []).toEqual(seat?.slice(0, 2) ?? [0]);
    expect(steps.find((s) => s.op === 'subtract')).toMatchObject({ a: 'body', b: 'hole' });
    expect(() => request(1)).not.toThrow();
    expect(() => compile(bench(1), { lod: 0 })).not.toThrow();
  });

  it('2+ bolts keep the polar pattern starting half a pitch off X', () => {
    const steps = flangeSteps(flange.params({ bolts: 4 }));
    expect(steps.find((s) => s.op === 'pattern')).toMatchObject({
      polar: { count: 4, start: Math.PI / 4 },
    });
    expect(() => request(8)).not.toThrow();
  });
});
