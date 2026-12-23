// First animals: what an author writes before anything is tuned. A skeleton type, a family where it has
// one, mass, length, height and four colours; every other number is the kind's own default.

import { type CompiledAsset, compile, type Lod } from '../core/index.ts';
import { defineCreature } from './creature.ts';
import type { Family } from './creature-family.ts';
import type { CreatureSpec } from './creature-spec.ts';

const colours: CreatureSpec['colours'] = {
  coat: [0.3, 0.28, 0.25],
  nose: [0.02, 0.02, 0.02],
  iris: [0.6, 0.4, 0.1],
  keratin: [0.1, 0.09, 0.08],
};
const beast = (family: Family, mass: number, length: number, height: number): CreatureSpec => ({
  ...{ skeleton: 'quadruped', family, mass, length, height, colours },
});

/** One per family (a wolf, tiger, bear, horse, bull, deer and pig) and per other skeleton type. */
export const FIRST = {
  canid: beast('canid', 40, 1.15, 0.8),
  felid: beast('felid', 190, 1.95, 1),
  ursid: beast('ursid', 300, 2, 1.1),
  equid: beast('equid', 450, 2.2, 1.55),
  bovid: beast('bovid', 600, 2.4, 1.4),
  cervid: beast('cervid', 180, 2, 1.2),
  suid: beast('suid', 90, 1.4, 0.8),
  quadruped: { skeleton: 'quadruped', mass: 40, length: 1.15, height: 0.8, colours },
  winged: { skeleton: 'winged', mass: 60, length: 1.6, height: 0.7, colours },
  biped: { skeleton: 'biped', mass: 70, length: 0.9, height: 1.4, colours },
  bird: { skeleton: 'bird', mass: 5, length: 0.8, height: 0.5, colours },
  fish: { skeleton: 'fish', mass: 6, length: 0.85, height: 0.19, colours },
  serpent: { skeleton: 'serpent', mass: 3, length: 2, height: 0.07, colours },
} as const satisfies Readonly<Record<string, CreatureSpec>>;

/** A first animal, built at these LODs; `paint: false` for its shape alone, in about half the time. */
export function firstAt(
  name: keyof typeof FIRST,
  lods: readonly Lod[],
  paint = true,
): CompiledAsset[] {
  const asset = defineCreature({ name: `first_${name}`, spec: FIRST[name], options: { paint } });
  return lods.map((lod) => compile(asset, { lod }));
}
