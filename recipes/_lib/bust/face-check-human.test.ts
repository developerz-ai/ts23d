import { beforeAll, describe, expect, it } from 'bun:test';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { BUILD } from './bust-checks.ts';
import { closedLips, faceStructure, landmarks, skinOf } from './face-bands.ts';
import { measureNeck } from './face-check.ts';

describe('face structure on the built skin (D570–D572)', () => {
  faceStructure('human', HUMAN_BUST, 0.032, 0.0065);
});

describe('neck (D575)', () => {
  let column: ReturnType<typeof measureNeck>;
  let n: ReturnType<typeof measureNeck>;
  beforeAll(() => {
    column = measureNeck(skinOf(HUMAN_BUST, true), landmarks(HUMAN_BUST));
    n = measureNeck(skinOf(HUMAN_BUST), landmarks(HUMAN_BUST));
  }, BUILD);
  it('human: the base neck is a column (front length over 0.74 of its breadth)', () => {
    expect(column.ratio).toBeGreaterThan(0.74);
  });
  it('human: the neck is a man’s, 115–125 mm across under an 85 mm front', () => {
    expect(n.ratio).toBeLessThanOrEqual(0.74);
    expect(n.breadth).toBeGreaterThanOrEqual(0.115);
    expect(n.breadth).toBeLessThanOrEqual(0.125);
  });
});

describe('mouth', () => {
  closedLips('human', HUMAN_BUST);
});
