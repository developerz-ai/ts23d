// The dropship's hull paint lies at true scale. Failure first: its 1.5 m plates used to squeeze
// one 0.5 m band of the paint strip over themselves, which drew every chip as a long black dash.
import { describe, expect, it } from 'bun:test';
import { backViews, type Lod } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backOf } from '../_lib/backs.ts';
import { HULL_ENAMEL_FAR } from '../_lib/hull/enamel.ts';
import { HULL_RAINED } from '../_lib/hull/rained.ts';
import { coveredShare, stretchedShare } from '../_lib/hull/stretch.ts';
import { dropship, FAR_SPREAD } from './dropship.ts';

/** The hull's parts, and the least share of each one's area on its paint, near to far. The rest is bare on
 *  purpose: vents, soot-black slats, stripes, numbers and, at LOD0, the bare bores of the tail nozzles
 *  (3.3 % of the boom). */
const HULL = {
  fuselage: [0.999, 0.999, 0.999],
  tail_boom: [0.88, 0.938, 0.954],
  dorsal: [0.966, 0.999, 0.999],
  sponson_l: [0.947, 0.99, 0.988],
  wing_l: [0.936, 0.95, 0.94],
  nacelle_l: [0.958, 0.956, 0.95],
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
    }, 60_000);
});

describe('the exhaust pipes', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: one looks into a pipe, not through its skin`, () => {
      const c = compiled(dropship, lod);
      for (const v of backViews(c)) expect([v.view, v.share < 0.002]).toEqual([v.view, true]);
      expect(backOf(c, 'tail_boom', 0.04)).toBeLessThan(0.02);
    }, 60_000);
});
