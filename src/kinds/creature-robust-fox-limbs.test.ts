// Robustness sweep, fox × build.limbs (creature-robust-fixtures.ts): the claws' roots as the toes grow and shrink.
// (Both fail with the old claw roots, D329.)

import { describe, expect, it } from 'bun:test';
import { connections } from '../qa/index.ts';
import { FOX, nudged } from './creature-robust-fixtures.ts';

describe('connections stay green under ±5 % of limbs: fox', () => {
  for (const k of [0.95, 1.05])
    it(`build.limbs × ${k}`, () => {
      expect(connections(nudged(FOX, 'limbs', k)).map((f) => f.message)).toEqual([]);
    }, 600_000);
});
