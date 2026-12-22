import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, type IntendedCrease } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { lazyList, liveList } from './lazy-list.ts';

describe('lazyList', () => {
  it('a make that throws leaves the list unmade: the next read asks again', () => {
    let calls = 0;
    const list = lazyList(() => {
      if (++calls === 1) throw new RangeError('first');
      return [1, 2];
    });
    expect(() => list.length).toThrow('first');
    expect(list.length).toBe(2);
    expect(calls).toBe(2);
  });

  it('cannot be frozen, and still reads after someone tried', () => {
    const list = lazyList(() => [1, 2]);
    expect(() => Object.freeze(list)).toThrow(TypeError);
    expect(Object.keys(list)).toEqual(['0', '1']);
    expect([...list]).toEqual([1, 2]);
  });

  it('is an array to everyone, and made once, on the first read', () => {
    let calls = 0;
    const list = lazyList(() => {
      calls++;
      return ['a', 'b', 'c'];
    });
    expect(Array.isArray(list)).toBe(true);
    const carried = { ...{ list } };
    expect(calls).toBe(0);
    expect([...carried.list]).toEqual(['a', 'b', 'c']);
    expect(list.map((x) => x.toUpperCase())).toEqual(['A', 'B', 'C']);
    expect(list[1]).toBe('b');
    expect(1 in list).toBe(true);
    expect(Object.keys(list)).toEqual(['0', '1', '2']);
    expect(JSON.stringify(list)).toBe('["a","b","c"]');
    expect(list.concat(['d'])).toEqual(['a', 'b', 'c', 'd']);
    expect(calls).toBe(1);
  });

  it('a live list follows what it reads from', () => {
    let now: readonly number[] = [1];
    const list = liveList(() => now);
    expect([...list]).toEqual([1]);
    now = [2, 3];
    expect([...list]).toEqual([2, 3]);
    expect(list.at(-1)).toBe(3);
    now = [];
    expect(list.length).toBe(0);
    expect(Object.keys(list)).toEqual([]);
  });

  it('an asset defined with lazy creases makes them when it compiles, not before', () => {
    let calls = 0;
    const crease: IntendedCrease = {
      name: 'fold',
      part: 'crate',
      at: [0, 0, 0],
      radius: 0.02,
      why: 'the lid',
    };
    const asset = defineAsset({
      name: 'lazy_crate',
      kind: 'prop',
      budget: { triangles: [100, 100, 100] },
      creases: lazyList(() => {
        calls++;
        return [crease];
      }),
      build(ctx) {
        ctx.part('crate', box({ size: [1, 1, 1], color: [0.5, 0.4, 0.3] }));
      },
    });
    expect(calls).toBe(0);
    expect(compile(asset, { lod: 0 }).creases).toEqual([crease]);
    expect(compile(asset, { lod: 1 }).creases).toEqual([crease]);
    // The compiled asset holds a plain copy: a worker can post it (a proxy cannot be cloned).
    expect(structuredClone(compile(asset, { lod: 2 })).creases).toEqual([crease]);
    expect(calls).toBe(1);
  });
});
