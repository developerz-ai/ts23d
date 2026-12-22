// The dropship's hull paint lies at true scale. Failure first: its 1.5 m plates used to squeeze
// one 0.5 m band of the paint strip over themselves, which drew every chip as a long black dash.
import { describe, expect, it } from 'bun:test';
import { compile, type Lod } from '@developerz.ai/ts23d';
import { hullEnamel } from '../_lib/hull/enamel.ts';
import { stretchedShare } from '../_lib/hull/stretch.ts';
import { dropship } from './dropship.ts';

const HULL = ['fuselage', 'tail_boom', 'dorsal', 'sponson_l', 'wing_l', 'nacelle_l'];

describe('dropship hull paint', () => {
  for (const lod of [0, 1, 2] as const satisfies readonly Lod[])
    it(`LOD${lod}: no plate stretches the enamel`, () => {
      const c = compile(dropship, { lod });
      for (const name of HULL) {
        const mesh = c.parts.find((p) => p.name === name)?.mesh;
        if (!mesh) throw new Error(`no part ${name}`);
        // Box projection alone stretches a plate that slopes in all three axes up to √3 = 1.73.
        expect(stretchedShare(mesh, [hullEnamel(lod)], 1.75), name).toBeLessThan(0.001);
      }
    });
});
