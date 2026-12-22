// Robustness sweep, wolf × build.limbs (creature-robust-fixtures.ts): thicker legs meet the same trunk.

import { describe, expect, it } from 'bun:test';
import { connections } from '../qa/index.ts';
import { nudged, WOLF } from './creature-robust-fixtures.ts';

describe('connections stay green under ±5 % of limbs: wolf', () => {
  for (const k of [0.95, 1.05])
    it(`build.limbs × ${k}`, () => {
      expect(connections(nudged(WOLF, 'limbs', k)).map((f) => f.message)).toEqual([]);
    }, 600_000);
});
