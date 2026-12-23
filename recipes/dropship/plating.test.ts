// The hull is built of sheets on frames, close up too. Failure first: ahead of the sponsons three
// metres of flank had no joint, fastener or hatch on it, the starboard portholes ran forward from
// their frame and slid under the older plate beside them, and the crew door stood off the hull.
import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { dropship } from './dropship.ts';

const near = compiled(dropship, 0);

function pointsOf(name: string, keep: (p: Vec3) => boolean): Vec3[] {
  const m = near.parts.find((p) => p.name === name)?.mesh;
  if (!m) throw new Error(`no part ${name}`);
  const out: Vec3[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    const p: Vec3 = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
    if (keep(p)) out.push(p);
  }
  return out;
}

describe('dropship plating', () => {
  for (const s of [-1, 1])
    it(`no bare half metre on the ${s < 0 ? 'starboard' : 'port'} flank`, () => {
      const detail = pointsOf('hull_detail', (p) => p[1] * s > 1.3 && p[0] > 3);
      let bare = 0;
      for (let x = 4; x <= 5.4; x += 0.1)
        for (let z = 1.8; z <= 3.8; z += 0.1)
          bare = Math.max(bare, Math.min(...detail.map((p) => dmath.hypot(p[0] - x, p[2] - z))));
      expect(bare).toBeLessThan(0.5);
    });

  it('the portholes stand opposite each other', () => {
    // Glass is the only thing 4 mm proud of the tumblehome between their sills and heads.
    const span = (s: number): number => {
      const xs = pointsOf(
        'hull_detail',
        (p) => p[1] * s > 1.5 && Math.abs(p[2] - 3.1) < 0.012 && p[0] < 3.7,
      ).map((p) => p[0]);
      return Math.max(...xs);
    };
    expect(span(1)).toBeCloseTo(span(-1), 2);
  });

  it('no frame of the hull runs through a porthole', () => {
    // Heads down a frame stand 5.5 cm to either side of it; the glass is 34 cm wide.
    const sills = pointsOf(
      'hull_detail',
      (p) => Math.abs(p[1]) > 1.5 && Math.abs(p[2] - 3.1) < 0.012,
    );
    for (const frame of [2.95, 0.95, -0.95, -2.95])
      expect(Math.min(...sills.map((p) => Math.abs(p[0] - frame)))).toBeGreaterThan(0.12);
  });
});
