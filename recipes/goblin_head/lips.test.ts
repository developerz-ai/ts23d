// The goblin's lower lip runs down into its receding chin: a lip that overhangs it is a corner no
// mesh cell holds, and in the picture a torn pale line round the mouth.

import { describe, expect, it } from 'bun:test';
import { sculptField, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { bustEdits } from '../_lib/bust/bust.ts';
import { frontAt } from '../_lib/bust/face-check.ts';
import { SKIN_WET } from '../_lib/face/skin-strip.ts';
import { GOBLIN_BUST } from './build.ts';
import { goblin_head } from './goblin_head.ts';
import { SK } from './spec.ts';

describe('the goblin’s lower lip', () => {
  it('fails if it overhangs the chin: no step deeper than a cell under it', () => {
    const opts = { color: GOBLIN_BUST.spec.skin, mirror: 'y' as const };
    const { field } = sculptField(bustEdits(GOBLIN_BUST, 4, 0).edits, opts);
    const [x, , z] = SK.stomion;
    // Before: 8.3 mm back within 1.5 mm of height, in the middle; 5.5 mm half way to the corner.
    for (const y of [0.004, 0.012]) {
      const down = Array.from({ length: 11 }, (_, i) =>
        frontAt(field, y, z - 0.0055 - i * 0.0015, x + 0.04, x - 0.05),
      );
      const steps = down.slice(1).map((at, i) => (down[i] ?? at) - at);
      expect(Math.max(...steps)).toBeLessThan(0.003);
    }
  }, 120_000);
});

describe('the goblin’s mouth corners', () => {
  // On the wet strip the folds at the corners lit up as white threads.
  it('wear no wet strip', () => {
    const wet = stripRect(SKIN_WET);
    const uvs = compiled(goblin_head, 0).parts.find((p) => p.name === 'head')?.mesh?.uvs ?? [];
    expect(uvs.length).toBeGreaterThan(1000);
    expect(Array.from(uvs).filter((v, i) => i % 2 === 1 && v > wet.v0 && v < wet.v1).length).toBe(
      0,
    );
  }, 120_000);
});
