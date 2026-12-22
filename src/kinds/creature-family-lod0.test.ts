// A family the presets do not build, whole at LOD0 and through QA: a cloven-hoofed deer. The sculpt
// alone (`paint: false`): what can break here is the shape (an open hoof, a leg off the ground, a
// buried part), and the paint is a third of the build. Its far LODs, painted, are in
// creature-family.test.ts, so the colour gate judges a deer too.

import { expect, it } from 'bun:test';
import { compile } from '../core/index.ts';
import { runQa } from '../qa/index.ts';
import { defineCreature } from './creature.ts';

it('a cloven-hoofed deer is closed and stands at LOD0', () => {
  const deer = defineCreature({
    name: 'test_deer',
    options: { paint: false },
    spec: {
      skeleton: 'quadruped',
      family: 'cervid',
      stance: 'unguligrade',
      mass: 180,
      length: 2.0,
      height: 1.2,
      colours: {
        coat: [0.3, 0.28, 0.25],
        nose: [0.02, 0.02, 0.02],
        iris: [0.6, 0.4, 0.1],
        keratin: [0.1, 0.09, 0.08],
      },
    },
  });
  const c = compile(deer, { lod: 0 });
  expect(c.parts.map((p) => p.name)).toContain('body');
  expect(runQa(c).map((f) => `${f.gate}: ${f.message}`)).toEqual([]);
}, 600_000);
