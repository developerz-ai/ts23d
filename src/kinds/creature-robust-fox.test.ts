// Robustness sweep, fox × build.width (creature-robust-fixtures.ts): a thin ruff and 2 cm paws.
// (× 0.95 fails with the old blend floor, both with the old claw roots, D329.)

import { describe, expect, it } from 'bun:test';
import { connections } from '../qa/index.ts';
import { FOX, nudged } from './creature-robust-fixtures.ts';

describe('connections stay green under ±5 % of width: fox', () => {
  for (const k of [0.95, 1.05])
    it(`build.width × ${k}`, () => {
      expect(connections(nudged(FOX, 'width', k)).map((f) => f.message)).toEqual([]);
    }, 600_000);
});
