// Boards are laid the way a scaffolder lays them. Failure first: a deck was five planks 12.6 m long,
// and staggering them without looking at the bearers left short ends hanging in the air.

import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh } from '@developerz.ai/ts23d';
import { boards } from './timber.ts';

const LEN = 12.6;
const PUTLOGS = [-6, -4, -2, 2, 4, 6];

/** Each box of the mesh (24 vertices) as its extent along X. */
function spans(m: Mesh): [number, number][] {
  const out: [number, number][] = [];
  for (let v = 0; v < m.positions.length / 3; v += 24) {
    const xs = Array.from({ length: 24 }, (_, k) => m.positions[(v + k) * 3] ?? 0);
    out.push([Math.min(...xs), Math.max(...xs)]);
  }
  return out;
}

const unheld = (list: readonly [number, number][]): number =>
  list.filter(([a, b]) => PUTLOGS.filter((p) => p > a - 0.06 && p < b + 0.06).length < 2).length;

describe('boards', () => {
  it('counts a stub between two putlogs as unheld', () => {
    expect(unheld([[-1.2, 0.4]])).toBe(1);
  });
  it('every board bears on two putlogs, and none is longer than the timber comes', () => {
    const list = spans(boards(0, LEN, 1.2, createRng(5), PUTLOGS));
    expect(list.length).toBeGreaterThan(12);
    expect(unheld(list)).toBe(0);
    expect(Math.max(...list.map(([a, b]) => b - a))).toBeLessThanOrEqual(6.4);
  });
  it('neighbouring rows break over different putlogs', () => {
    const ends = spans(boards(0, LEN, 0.47, createRng(5), PUTLOGS)).map(([, b]) => Math.round(b));
    const [first, second] = [new Set(ends.slice(0, 3)), new Set(ends.slice(3))];
    expect([...first].filter((e) => second.has(e) && Math.abs(e) < LEN / 2 - 0.5)).toEqual([]);
  });
});
