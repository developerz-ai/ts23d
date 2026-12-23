// No hole in a far wall: an engine draws a face from its front alone. Failure first: at LOD2 one looked
// through the damaged roof at walls without an inside (5.3 % of the picture), past every corner into the
// open end of a side wall, and under tilted stones that have no underside.

import { describe, expect, it } from 'bun:test';
import { backViews } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import * as hall from './rts_barracks.ts';

const STATES = Object.values(hall).filter((a) => typeof a === 'object');

const PARTS = ['walls', 'rubble', 'debris', 'gate', 'porch'] as const;

describe('the far hall', () => {
  it('has every part that is looked at here in one of its states', () => {
    const names = new Set(STATES.flatMap((asset) => compiled(asset, 2).parts.map((p) => p.name)));
    for (const part of PARTS) expect([part, names.has(part)]).toEqual([part, true]);
  }, 120_000);
  for (const asset of STATES)
    it(`${asset.name}: shows no back of a wall, a stone or a beam`, () => {
      const far = compiled(asset, 2);
      for (const v of backViews(far)) expect([v.view, v.share < 0.002]).toEqual([v.view, true]);
      const seen = backsSeen(far, 0.05);
      for (const part of PARTS) expect([part, (seen.get(part) ?? 0) < 0.03]).toEqual([part, true]);
    }, 120_000);
});
