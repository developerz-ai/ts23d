// The bitten flank shows tears. Failure first: the bite was painted on skin corners 5 cm apart and
// came out as one pink ring, with nothing in it darker than the scales around.
import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { BITE } from './bite.ts';
import { hydra } from './hydra.ts';

describe('hydra bite', () => {
  it('LOD2: is still there, as dark tears', () => {
    // Failure first: the far flank had healed.
    const m = compiled(hydra, 2).parts.find((p) => p.name === 'bite')?.mesh;
    const dark = [...(m?.colors ?? [])].filter((c, i) => i % 3 === 1 && c < 0.05);
    expect(dark.length).toBeGreaterThan(20);
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: dark troughs between paler lips, in two bows on the right flank`, () => {
      const m = compiled(hydra, lod).parts.find((p) => p.name === 'bite')?.mesh;
      if (!m) throw new Error('no bite');
      const light: number[] = [];
      let between = 0;
      for (let v = 0; v < m.positions.length / 3; v++) {
        const [x = 0, y = 0, z = 0] = m.positions.slice(v * 3, v * 3 + 3);
        expect(y).toBeLessThan(-0.4);
        expect(dmath.hypot(x - BITE.at[0], z - BITE.at[2])).toBeLessThan(0.5);
        if (Math.abs(z - BITE.at[2]) < 0.03) between++;
        light.push([0, 1, 2].reduce((s, k) => s + (m.colors[v * 3 + k] ?? 0), 0));
      }
      // Whole skin between the marks of the two jaws.
      expect(between).toBe(0);
      light.sort((a, b) => a - b);
      const at = (k: number): number => light[Math.floor(light.length * k)] ?? 0;
      expect(at(0.1)).toBeLessThan(0.4 * at(0.9));
    });
});
