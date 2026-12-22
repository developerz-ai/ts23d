import { describe, expect, it } from 'bun:test';
import { createRng } from '../core/index.ts';
import { gridWeld } from './grid-weld.ts';

describe('gridWeld', () => {
  it('keeps points a cell apart separate and joins those in one cell, either sign', () => {
    const p = new Float32Array([0, 0, 0, 0.001, 0, 0, 0.00001, 0, 0, -0.00001, 0, -0.00001]);
    const w = gridWeld(p, 1e4);
    expect([...w.ids]).toEqual([0, 1, 0, 0]);
    expect(w.first).toEqual([0, 1]);
  });

  it('numbers cells as a map keyed by the rounded coordinates would, collisions included', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = createRng(seed);
      const cells = r.pick([10, 1e4]);
      const p = new Float32Array(3 * 500).map(() => r.range(-0.6, 0.6));
      const seen = new Map<string, number>();
      const want = Array.from({ length: 500 }, (_, i) => {
        const key = [0, 1, 2].map((k) => Math.round((p[i * 3 + k] ?? 0) * cells) + 0).join();
        const id = seen.get(key) ?? seen.size;
        seen.set(key, id);
        return id;
      });
      expect([...gridWeld(p, cells).ids]).toEqual(want);
    }
  });

  it('holds for no points at all', () => {
    expect(gridWeld(new Float32Array(0), 1e4)).toEqual({ ids: new Uint32Array(0), first: [] });
  });
});
