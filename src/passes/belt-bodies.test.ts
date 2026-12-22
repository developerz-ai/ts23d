import { expect, it } from 'bun:test';
import { VertexGrid } from './belt-bodies.ts';

it('finds a vertex across a cell border that rounding would step over', () => {
  // z = −1e−18 lies in cell −1, but −1e−18 + cell rounds to the cell itself, two cells on: cell 0
  // was never looked in, and a belt with a vertex on that plane was refused as not repeating.
  const grid = new VertexGrid([1, 1, 0], 0.05);
  for (const at of [
    [1, 1, -1e-18],
    [1, 1, 1e-18],
    [1, 1, 0],
    [1 + 1e-17, 1 - 1e-17, -1e-18],
  ] as const) {
    const found: number[] = [];
    grid.near(at[0], at[1], at[2], 0.01, (v) => found.push(v));
    expect(found).toEqual([0]);
  }
});

it('visits every vertex within reach once, and none beyond it', () => {
  const pos: number[] = [];
  for (let i = -6; i <= 6; i++)
    for (let j = -6; j <= 6; j++) for (let k = -6; k <= 6; k++) pos.push(i / 50, j / 50, k / 50);
  const grid = new VertexGrid(pos, 0.05);
  for (const p of [
    [0, 0, 0],
    [-0.05, 0.05, -1e-19],
    [0.013, -0.049, 0.05],
  ] as const) {
    const found: number[] = [];
    grid.near(p[0], p[1], p[2], 0.05, (v) => found.push(v));
    const want: number[] = [];
    for (let v = 0; v < pos.length / 3; v++) {
      const d = [0, 1, 2].map((k) => (pos[v * 3 + k] ?? 0) - (p[k] ?? 0));
      if (d.reduce((s, x) => s + x * x, 0) <= 0.05 * 0.05) want.push(v);
    }
    expect(found.sort((a, b) => a - b)).toEqual(want);
  }
});

it('visits a vertex once however far out it lies: there, neighbouring cells share a number', () => {
  for (const at of [
    [0, 0, 1e6],
    [-3, 5e8, 1e6],
  ] as const) {
    const grid = new VertexGrid(at, 1);
    const found: number[] = [];
    grid.near(at[0], at[1], at[2], 0.5, (v) => found.push(v));
    expect(found).toEqual([0]);
  }
});
