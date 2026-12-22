// Robustness sweep, wolf × build.width (creature-robust-fixtures.ts): the wide muscle and ruff blends and the braincase's.
// (× 1.05 fails with the old blend floor and with a hard braincase, D329.)

import { describe, expect, it } from 'bun:test';
import { connections } from '../qa/index.ts';
import { nudged, WOLF } from './creature-robust-fixtures.ts';

describe('connections stay green under ±5 % of width: wolf', () => {
  for (const k of [0.95, 1.05])
    it(`build.width × ${k}`, () => {
      expect(connections(nudged(WOLF, 'width', k)).map((f) => f.message)).toEqual([]);
    }, 600_000);
});
