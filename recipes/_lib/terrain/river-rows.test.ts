// The rows of a river whose course has many points. Failure first: every bend was asked about between every
// two stops, and a course of 32,000 points took six seconds.

import { expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { type Point, riverRows } from './river-rows.ts';

it('takes a long, finely drawn course in its stride', () => {
  const path = Array.from({ length: 60_000 }, (_, i): Point => [i * 2, 30 * dmath.sin(i / 40)]);
  const before = process.cpuUsage();
  const rows = riverRows({ path, width: () => 8, level: () => 0 }, 4);
  const seconds = process.cpuUsage(before).user / 1e6;
  expect(rows.length).toBeGreaterThan(29_000);
  // (CPU time, not the clock: far under a second; it was twenty.)
  expect(seconds).toBeLessThan(5);
}, 120_000);

it('keeps every bend between two stops, in the order of the course', () => {
  const n = 1000;
  const path = Array.from(
    { length: n },
    (_, i): Point => [i, i && i < n - 1 ? 1 - 2 * (i % 2) : 0],
  );
  const rows = riverRows({ path, width: () => 1, level: () => 0 }, 4 * n);
  expect(rows.map((r) => r.at[0])).toEqual(path.map(([x]) => x));
});

it('keeps a bend that the way from stop to stop would leave out of the water', () => {
  const path: Point[] = [
    [0, 0],
    [40, 0],
    [50, 60],
    [60, 0],
    [100, 0],
  ];
  const rows = riverRows({ path, width: () => 6, level: () => 0 }, 90);
  expect(rows.some((r) => r.at[0] === 50 && r.at[1] === 60)).toBe(true);
});

it('keeps a bend that is wide itself, where the way past it is narrow', () => {
  // Failure first: it was measured against its own width, 12 m, and a strip of 2 m passed it by 5 m.
  const path: Point[] = [
    [0, 0],
    [10, 5],
    [20, 0],
  ];
  const rows = riverRows({ path, width: (x) => (x === 10 ? 12 : 2), level: () => 0 }, 30);
  expect(rows.some((r) => r.at[0] === 10 && r.at[1] === 5)).toBe(true);
});

it('runs from a source of no width to its end', () => {
  const path: Point[] = [
    [0, 0],
    [100, 0],
  ];
  const rows = riverRows({ path, width: (x) => x / 10, level: () => 0 }, 10);
  expect(rows[0]?.at[0]).toBe(0);
  expect(rows.at(-1)?.at[0]).toBe(100);
});

it('keeps the way out of a course that turns back on itself', () => {
  // Failure first: its end pushed the bend aside and was then drawn up onto the first row, or fell away
  // itself, and no water was left.
  const back: readonly Point[] = [
    [-2, 1],
    [2, 0],
    [-10, 0],
  ];
  // Of the 10 m out, rows close together may leave the last of them and the river's own width to the turn.
  const steps = [
    [30, 9.9],
    [3, 5],
    [1, 7],
  ] as const;
  for (const [end, [step, reach]] of back.flatMap((p) => steps.map((m) => [p, m] as const))) {
    const path: Point[] = [[0, 0], [10, 0], end];
    const rows = riverRows({ path, width: () => 2, level: () => 0 }, step);
    const xs = rows.flatMap((r) => r.plan.map(([x]) => x));
    expect(Math.min(...xs)).toBeCloseTo(0, 6);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(reach);
  }
});
