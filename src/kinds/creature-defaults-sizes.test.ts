// First animals of a size or a make nobody had tried: a winged horse was over its far budget, an ogre
// stood on the tips of its claws, a goblin's brows folded where they met, and a bare hide showed the
// brisket's edge as a crease up the neck. Near bodies are built unpainted, as in
// creature-defaults-lod0.test.ts.

import { describe, expect, it } from 'bun:test';
import { compile, type Lod } from '../core/index.ts';
import { runQa } from '../qa/index.ts';
import { defineCreature } from './creature.ts';
import { FIRST } from './creature-defaults-fixtures.ts';
import type { CreatureSpec } from './creature-spec.ts';

const { biped, canid, equid, quadruped, winged } = FIRST;
const sized = (mass: number, length: number, height: number): CreatureSpec => ({
  ...biped,
  mass,
  length,
  height,
});

const cases: readonly (readonly [string, CreatureSpec, Lod])[] = [
  ['a winged horse', { ...equid, skeleton: 'winged' }, 2],
  ['a winged wolf', { ...canid, skeleton: 'winged' }, 2],
  ['an ogre', sized(350, 1.6, 2.6), 1],
  ['a goblin', sized(30, 0.6, 0.95), 0],
  ['a winged animal', winged, 0],
  ['a bare hide', { ...quadruped, surface: 'skin' }, 0],
];

describe('a first animal of an odd size passes the gates', () => {
  for (const [name, spec, lod] of cases)
    it(`${name} at LOD${lod}`, () => {
      const asset = defineCreature({ name: 'first', spec, options: { paint: lod !== 0 } });
      const findings = runQa(compile(asset, { lod }));
      expect(findings.map((f) => `${f.gate}: ${f.message}`)).toEqual([]);
    }, 300_000);
});
