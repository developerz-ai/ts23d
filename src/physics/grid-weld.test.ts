import { describe, expect, it } from 'bun:test';
import { createRng } from '../core/index.ts';
import { gridWeld, slotOf } from './grid-weld.ts';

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

  it('finds a slot for each point of a regular grid after a few, whatever power of two its step is', () => {
    const n = 256;
    const size = 2 * n * n;
    for (const step of [1, 1024, 262_144]) {
      const p = new Float32Array(n * n * 3);
      const taken = new Uint8Array(size);
      let passed = 0;
      for (let i = 0; i < n * n; i++) {
        const [x, y] = [(i % n) * step, Math.floor(i / n) * step];
        p.set([x, y, 0], i * 3);
        let slot = slotOf(x, y, 0, size);
        for (; taken[slot] && passed < 8 * n * n; slot = (slot + 1) % size) passed++;
        taken[slot] = 1;
      }
      // By their low bits the points 2^18 apart all start at slot 0: two thousand million passed.
      expect([step, passed < 8 * n * n]).toEqual([step, true]);
      expect(gridWeld(p, 1).first.length).toBe(n * n);
    }
  });

  it('holds for no points at all', () => {
    expect(gridWeld(new Float32Array(0), 1e4)).toEqual({ ids: new Uint32Array(0), first: [] });
  });
});
