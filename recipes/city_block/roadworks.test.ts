// What the carriageway carries. Failure first: 130 m of West 10th Street were one even black band
// with lane paint, the paint ran on through the crossings, and trees stood straight in the concrete.
import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec2 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { city_block } from './city_block.ts';
import {
  CROSSWALK,
  isBare,
  laneTone,
  pathOf,
  ROAD_TOP,
  roadworks,
  stretches,
  WALK_REACH,
} from './roadworks.ts';

const street = pathOf([
  [0, 0],
  [40, 0],
  [100, 0],
]);
const WIDTH = 9.5;
const works = (seed: number) =>
  roadworks(street, [{ from: 0, to: 100 }], WIDTH, {
    rng: createRng(seed),
    color: [0.6, 0.6, 0.6],
    lod: 0,
  });

describe('roadworks', () => {
  it('a street bends with its map line, and metres run on over the joint', () => {
    const bent = pathOf([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    expect(bent.length).toBeCloseTo(20, 9);
    expect(bent.at(15).p).toEqual([10, 5]);
    expect(bent.at(15).u).toEqual([0, 1]);
  });

  it('two branches that share their asphalt have no stretch of their own', () => {
    // The other branch runs 6 m to the left: the middle line is clear of it, the left kerb is not.
    const clear = (p: Vec2): boolean => p[0] > 50 || Math.abs(p[1] - 6) > 2;
    expect(stretches(street, WIDTH, clear).map((s) => s.from)).toEqual([50.25]);
  });

  it('nothing lies on anything: trenches, covers and crosswalks keep apart', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { bare } = works(seed);
      expect(bare.length).toBeGreaterThan(5);
      const along = bare.map((b) => [b.from, b.to] as const).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < along.length; i++)
        expect(along[i]?.[0] ?? 0).toBeGreaterThanOrEqual(along[i - 1]?.[1] ?? 0);
      for (const b of bare) {
        expect(b.off[0]).toBeGreaterThanOrEqual(-WIDTH / 2);
        expect(b.off[1]).toBeLessThanOrEqual(WIDTH / 2);
      }
    }
  });

  it('lane paint stops at a crosswalk and its stop line', () => {
    const { bare } = works(3);
    expect(isBare([1, 0], bare)).toBe(true);
    expect(isBare([WALK_REACH - 0.05, 2.3], bare)).toBe(true);
    expect(isBare([WALK_REACH + 0.6, 2.3], bare)).toBe(false);
  });

  it('the stop line stands 4 ft clear of the crosswalk', () => {
    expect(CROSSWALK.ahead).toBeGreaterThanOrEqual(1.22);
  });

  it('wheels polish what oil darkens, both lanes alike', () => {
    const [wheel, drip, parked] = [WIDTH / 2 - 3, WIDTH / 2 - 3.7, WIDTH / 2 - 1.4];
    expect(laneTone(wheel, WIDTH)[0]).toBeGreaterThan(1.4 * laneTone(drip, WIDTH)[0]);
    expect(laneTone(parked, WIDTH)[0]).toBeLessThan(0.8);
    expect(laneTone(-wheel, WIDTH)).toEqual(laneTone(wheel, WIDTH));
  });
});

describe('the block as built', () => {
  const near = compiled(city_block, 0);
  const mesh = (name: string) => {
    const m = near.parts.find((p) => p.name === name)?.mesh;
    if (!m) throw new Error(`no part ${name}`);
    return m;
  };

  it('West 10th Street changes tone across and along itself', () => {
    const m = mesh('streets');
    const tones: number[] = [];
    for (let i = 0; i < m.positions.length; i += 3)
      if (Math.abs((m.positions[i + 2] ?? 0) - ROAD_TOP) < 1e-5) tones.push(m.colors[i] ?? 0);
    const [lo, hi] = [Math.min(...tones), Math.max(...tones)];
    // One tint over the whole of it before.
    expect(hi / lo).toBeGreaterThan(1.6);
  });

  it('every trunk stands in soil', () => {
    const [wood, beds] = [mesh('trees').positions, mesh('tree_beds').positions];
    for (let i = 0; i < wood.length; i += 3) {
      if ((wood[i + 2] ?? 1) > 1e-4) continue;
      let gap = Infinity;
      for (let k = 0; k < beds.length; k += 3)
        gap = Math.min(
          gap,
          dmath.hypot((beds[k] ?? 0) - (wood[i] ?? 0), (beds[k + 1] ?? 0) - (wood[i + 1] ?? 0)),
        );
      expect(gap).toBeLessThan(1.2);
    }
  });
});
