// The bust cut: vertices made where a plane crosses an edge are sound vertices.

import { describe, expect, it } from 'bun:test';
import { cylinder, dmath, type Vec3 } from '@developerz.ai/ts23d';
import { clipCap } from './clip.ts';

describe('clipCap', () => {
  it('leaves unit normals along a cut that runs between bent ones', () => {
    // Eight smooth sides: the normals at the two ends of an edge stand 45° apart, and their plain
    // average is 8 % short.
    const post = cylinder({ radius: 0.1, length: 1, segments: 8, color: [1, 1, 1] });
    const m = clipCap(post, [{ at: [0.03, 0, 0], normal: [1, 0, 0.2] }], [1, 0, 0]);
    expect(m.indices.length).toBeGreaterThan(30);
    for (const v of m.indices) {
      const n: Vec3 = [m.normals[v * 3] ?? 0, m.normals[v * 3 + 1] ?? 0, m.normals[v * 3 + 2] ?? 0];
      expect(dmath.norm(n)).toBeCloseTo(1, 5);
    }
  });
});
