// The queue behind the terrain searches: out of order in, smallest key first out.
import { describe, expect, it } from 'bun:test';
import { createRng } from '@developerz.ai/ts23d';
import { MinHeap } from './heap.ts';

describe('MinHeap', () => {
  it('gives the items back by key, each with its own', () => {
    const rng = createRng(5);
    const heap = new MinHeap();
    const keys = Array.from({ length: 500 }, () => rng.int(0, 90));
    keys.forEach((k, i) => {
      heap.push(k, i);
    });
    const out: number[] = [];
    for (let t = heap.pop(); t; t = heap.pop()) {
      expect(keys[t[1]]).toBe(t[0]);
      out.push(t[0]);
    }
    expect(out).toEqual([...keys].sort((a, b) => a - b));
    expect(heap.size).toBe(0);
    expect(heap.pop()).toBeUndefined();
  });
});
