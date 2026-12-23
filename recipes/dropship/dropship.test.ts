// The dropship's hull paint lies at true scale. Failure first: its 1.5 m plates used to squeeze
// one 0.5 m band of the paint strip over themselves, which drew every chip as a long black dash.
import { describe, expect, it } from 'bun:test';
import { backViews, dmath, type Lod } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backOf } from '../_lib/backs.ts';
import { HULL_ENAMEL_FAR } from '../_lib/hull/enamel.ts';
import { HULL_RAINED } from '../_lib/hull/rained.ts';
import { coveredShare, stretchedShare } from '../_lib/hull/stretch.ts';
import { dropship, FAR_SPREAD } from './dropship.ts';

/** The hull's parts, and the least share of each one's area on its paint, near to far. The rest is bare on
 *  purpose: vents, soot-black slats, stripes, numbers, the engines' latches, bolts and fins and, at LOD0, the bare bores of the tail nozzles
 *  (3.3 % of the boom). */
const HULL = {
  fuselage: [0.999, 0.999, 0.999],
  tail_boom: [0.88, 0.938, 0.954],
  dorsal: [0.966, 0.999, 0.999],
  // (At LOD1 the orange stripe takes its share too, since it is there.)
  sponson_l: [0.947, 0.98, 0.988],
  wing_l: [0.936, 0.95, 0.94],
  nacelle_l: [0.948, 0.956, 0.95],
} as const;

describe('dropship hull paint', () => {
  for (const lod of [0, 1, 2] as const satisfies readonly Lod[])
    it(`LOD${lod}: no plate stretches the enamel or falls off it`, () => {
      const c = compiled(dropship, lod);
      for (const [name, least] of Object.entries(HULL)) {
        const mesh = c.parts.find((p) => p.name === name)?.mesh;
        if (!mesh) throw new Error(`no part ${name}`);
        // Box projection alone stretches a plate that slopes in all three axes up to √3 = 1.73.
        // LOD1 wears the same painting enlarged, both ways alike.
        const limit = 1.75 * (lod === 1 ? FAR_SPREAD : 1);
        const strip = lod === 2 ? HULL_ENAMEL_FAR : HULL_RAINED;
        expect(stretchedShare(mesh, [strip], limit), name).toBeLessThan(0.001);
        expect(coveredShare(mesh, [strip]), name).toBeGreaterThan(least[lod]);
      }
    }, 120_000);
});

describe('the exhaust pipes', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: one looks into a pipe, not through its skin`, () => {
      const c = compiled(dropship, lod);
      for (const v of backViews(c)) expect([v.view, v.share < 0.002]).toEqual([v.view, true]);
      expect(backOf(c, 'tail_boom', 0.04)).toBeLessThan(0.02);
    }, 120_000);
});

describe('what a crew needs', () => {
  const hull = () => compiled(dropship, 0).parts.find((p) => p.name === 'hull_detail')?.mesh;

  it('hangs a boarding ladder from the port door, its last rung a step above the ground', () => {
    const m = hull();
    const low: number[] = [];
    for (let i = 0; m && i < m.positions.length; i += 3)
      if ((m.positions[i + 2] ?? 9) < 1.2) low.push(i);
    expect(low.length).toBeGreaterThan(50);
    // Nothing else of the hull's detail reaches down there: forward of the sponson, on the port side.
    for (const i of low) {
      expect(m?.positions[i] ?? 0).toBeWithin(4.4, 5.1);
      expect(m?.positions[i + 1] ?? 0).toBeGreaterThan(1.8);
    }
    expect(Math.min(...low.map((i) => m?.positions[i + 2] ?? 0))).toBeWithin(0.3, 0.5);
  });

  it('keeps the engines round far off: twelve sides, where eight read as a nut', () => {
    const pod = compiled(dropship, 2).parts.find((p) => p.name === 'nacelle_l')?.mesh;
    const rim = new Set<number>();
    for (let i = 0; pod && i < pod.positions.length; i += 3) {
      const [x = 0, y = 0, z = 0] = pod.positions.subarray(i, i + 3);
      if (Math.abs(z - 2.1) < 1e-3) rim.add(Math.round(dmath.atan2(y, x) * 24));
    }
    expect(rim.size).toBe(12);
  });
});
