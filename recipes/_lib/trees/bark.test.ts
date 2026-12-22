// Bark grain runs along the limb. Failure case first: the library's `sweep`, right for planks, lays the
// bark strips a quarter turn round, which drew their fissures as rings about every trunk.
import { describe, expect, it } from 'bun:test';
import { type Mesh, stripRect, sweep, type Vec3 } from '@developerz.ai/ts23d';
import { type BarkTube, barkTube } from './bark.ts';
import { grainShare } from './grain.ts';

const UP: Vec3 = [0, 0, 1];
const path: readonly Vec3[] = [0, 0.4, 1.1, 2, 3.2, 4].map((z) => [0.02 * z, 0, z]);
const radii = [0.65, 0.6, 0.55, 0.52, 0.45, 0.4];
const tube = (o: Partial<BarkTube> = {}): Mesh =>
  barkTube({ path, radii, sides: 12, strip: 'bark_oak', color: () => [1, 1, 1], ...o });

describe('bark grain on a vertical trunk', () => {
  it('a plain sweep fails: its fissures run round the trunk', () => {
    const rings = sweep({
      section: { radius: 1, segments: 12 },
      path,
      scale: radii,
      color: [1, 1, 1],
      strip: 'bark_oak',
    });
    expect(grainShare(rings, 'bark_oak', UP)).toBeLessThan(0.05);
  });

  for (const strip of ['bark_oak', 'bark_pine', 'bark_birch'] as const)
    it(`${strip}: runs up it, tapered and leaning`, () => {
      expect(grainShare(tube({ strip }), strip, UP)).toBeGreaterThan(0.98);
    });

  it("u: 'along' turns it round on purpose", () => {
    expect(grainShare(tube({ u: 'along' }), 'bark_oak', UP)).toBeLessThan(0.05);
  });
});

describe('bark bands', () => {
  const v = (m: Mesh, i: number): number => m.uvs[i * 2 + 1] ?? 0;

  it('stays inside the painted part of its own strip', () => {
    const r = stripRect('bark_oak');
    const m = tube({ caps: 'both' });
    for (let i = 0; i < m.uvs.length / 2; i++) {
      expect(v(m, i)).toBeGreaterThan(r.v0 + (r.v1 - r.v0) * 0.125);
      expect(v(m, i)).toBeLessThan(r.v1 - (r.v1 - r.v0) * 0.125);
    }
  });

  it('every ring steps along the bark: no face stretches one line of it over its length', () => {
    const m = tube();
    const r = stripRect('bark_oak');
    for (let ring = 0; ring + 1 < path.length; ring++) {
      const step = Math.abs(v(m, (ring + 1) * 13) - v(m, ring * 13)) / (r.v1 - r.v0);
      expect(step).toBeGreaterThan(0.2);
    }
  });

  it('a thin limb meets itself at the back: the first and last column show the same bark', () => {
    const m = tube({ radii: radii.map((k) => k * 0.2), sides: 5 });
    for (let ring = 0; ring < path.length; ring++)
      expect(m.uvs[ring * 6 * 2]).toBeCloseTo(m.uvs[(ring * 6 + 5) * 2] ?? -1, 6);
  });
});
