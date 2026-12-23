// Comparing few pairs of many things: how many are compared, and that none that meets is missed.

import { expect, it } from 'bun:test';
import { createRng, type Vec2 } from '../core/index.ts';
import { anyPair, type Span } from './any-pair.ts';
import { CROWDED } from './svg-inset-fixtures.ts';

type Box = readonly [x: Span, y: Span];
const extent = (b: Box, axis: 0 | 1): Span => b[axis];

for (const [what, { outer, holes }] of Object.entries(CROWDED))
  it(`compares an edge of the ${what} with the few level with it, not with every other`, () => {
    const box = (l: readonly Vec2[]): Box[] =>
      l.map((a, i) => {
        const b = l[(i + 1) % l.length] ?? a;
        const span = (axis: 0 | 1): Span => [
          Math.min(a[axis], b[axis]),
          Math.max(a[axis], b[axis]),
        ];
        return [span(0), span(1)];
      });
    const edges = [outer, ...holes].flatMap(box);
    let compared = 0;
    const limit = 100 * edges.length;
    // Stops when it is over: the pairs of forty thousand edges are eight hundred million.
    anyPair(edges, extent, () => ++compared > limit);
    expect(compared).toBeGreaterThan(edges.length / 2);
    expect(compared).toBeLessThanOrEqual(limit);
  });

it('asks about every pair that overlaps or touches on both axes', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = createRng(seed);
    const span = (wide: number): Span => {
      const from = r.int(0, 20);
      return [from, from + r.int(0, wide)];
    };
    const boxes = Array.from({ length: 40 }, (): Box => [span(3), span(seed % 2 ? 3 : 12)]);
    const both = (a: Box, b: Box): boolean =>
      [0, 1].every(
        (k) => (a[k]?.[0] ?? 0) <= (b[k]?.[1] ?? 0) && (b[k]?.[0] ?? 0) <= (a[k]?.[1] ?? 0),
      );
    const key = (a: Box, b: Box): string => [boxes.indexOf(a), boxes.indexOf(b)].sort().join();
    const asked = new Set<string>();
    anyPair(boxes, extent, (a, b) => {
      asked.add(key(a, b));
      return false;
    });
    const want = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b) => (both(a, b) ? [key(a, b)] : [])),
    );
    expect(want.filter((k) => !asked.has(k))).toEqual([]);
    const first = want[0]?.split(',').map((i) => boxes[Number(i)]);
    expect(anyPair(boxes, extent, (a, b) => first?.includes(a) === true && first.includes(b))).toBe(
      want.length > 0,
    );
  }
});
