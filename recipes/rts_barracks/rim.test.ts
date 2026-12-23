// The yard ends the way ground does: worn, irregular, never cut. Failure first: sixty points with a
// random notch at each gave the outline metres of ruled edge and spikes a stride long.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, type Vec2, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { onPlinth, topAt } from './fall.ts';
import * as hall from './rts_barracks.ts';

const STATES = Object.values(hall).filter((a) => typeof a === 'object');

const part = (asset: (typeof STATES)[number], lod: 0 | 1 | 2, name: string): Mesh => {
  const m = [...worldMeshes(compiled(asset, lod).parts)].find(([n]) => n === name)?.[1];
  if (!m) throw new Error(`no ${name}`);
  return m;
};

/** The sheet's outer border as one closed line, a point every `every` metres. */
function outline(m: Mesh, every: number): Vec2[] {
  const at = (v: number): Vec2 => [m.positions[v * 3] ?? 0, m.positions[v * 3 + 1] ?? 0];
  const key = (p: Vec2): string => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`;
  const open = new Map<string, readonly [Vec2, Vec2]>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [at(m.indices[t + k] ?? 0), at(m.indices[t + ((k + 1) % 3)] ?? 0)];
      if (!open.delete(`${key(b)}|${key(a)}`)) open.set(`${key(a)}|${key(b)}`, [a, b]);
    }
  const next = new Map<string, readonly [Vec2, Vec2]>();
  for (const [a, b] of open.values())
    if (!onPlinth(a[0], a[1], 0.02) || !onPlinth(b[0], b[1], 0.02)) next.set(key(a), [a, b]);
  const line: Vec2[] = [];
  let [here] = [...next.values()];
  let left = 0;
  for (let i = 0; here && i < next.size; i++) {
    const [a, b] = here;
    const l = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    for (; left < l; left += every)
      line.push([a[0] + ((b[0] - a[0]) * left) / l, a[1] + ((b[1] - a[1]) * left) / l]);
    left -= l;
    here = next.get(key(b));
  }
  return line;
}

const turn = (a: Vec2, b: Vec2, c: Vec2): number => {
  const [p, q] = [
    [b[0] - a[0], b[1] - a[1]],
    [c[0] - b[0], c[1] - b[1]],
  ] as const;
  const [x, y] = [p[0] * q[0] + p[1] * q[1], p[0] * q[1] - p[1] * q[0]];
  return Math.abs(dmath.atan2(y, x)) * (180 / Math.PI);
};

/**
 * The sharpest turn the line takes over `step` points either way (degrees). A spike keeps its angle at
 * any distance (the cut outline: 74 to 87); a ragged edge is flat again a stride away.
 */
const spike = (line: readonly Vec2[], step: number): number =>
  Math.max(
    ...line.map((b, i) => {
      const n = line.length;
      return turn(line[(i + n - step) % n] ?? b, b, line[(i + step) % n] ?? b);
    }),
  );

/** The longest stretch, in points, that a ruler covers: nothing further than 4 cm off its line. */
function ruled(line: readonly Vec2[]): number {
  const n = line.length;
  let longest = 0;
  for (let i = 0; i < n; i++) {
    const a = line[i] ?? [0, 0];
    for (let k = longest + 1; k < n / 2; k++) {
      const b = line[(i + k) % n] ?? a;
      const l = dmath.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let off = 0;
      for (let j = 1; j < k; j++) {
        const p = line[(i + j) % n] ?? a;
        off = Math.max(
          off,
          Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l,
        );
      }
      if (off > 0.04) break;
      longest = k;
    }
  }
  return longest;
}

const EVERY = 0.1;
const ARM = 8;

describe('the rim of the yard', () => {
  it('sees a cut-paper outline: ruled edges and a spike', () => {
    // A long straight edge, a notch, a corner: what the hall stood on.
    const cut: Vec2[] = [];
    const corners: Vec2[] = [
      [8, -9],
      [8, -5],
      [7.4, -4.6],
      [9.6, -2],
      [7.5, 3],
      [-8, 9],
    ];
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length] ?? a;
      const l = dmath.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s < l; s += EVERY)
        cut.push([a[0] + ((b[0] - a[0]) * s) / l, a[1] + ((b[1] - a[1]) * s) / l]);
    });
    expect(spike(cut, ARM)).toBeGreaterThan(70);
    expect(ruled(cut) * EVERY).toBeGreaterThan(7);
  });
  for (const asset of STATES)
    it(`${asset.name}: worn, not cut`, () => {
      const line = outline(part(asset, 0, 'apron'), EVERY);
      expect(line.length * EVERY).toBeGreaterThan(40);
      expect(spike(line, ARM)).toBeLessThan(65);
      // (The front steps, 3.8 m wide, stand at the rim. The cut outlines had 8.6 to 15.7 m.)
      expect(ruled(line) * EVERY).toBeLessThan(6);
    });
  it('has stones and tufts lying across it', () => {
    const [m, earth] = [
      part(hall.rts_barracks, 0, 'yard_litter'),
      part(hall.rts_barracks, 0, 'apron'),
    ];
    let [on, off] = [0, 0];
    for (let v = 0; v < m.positions.length; v += 3)
      if (topAt(earth, m.positions[v] ?? 0, m.positions[v + 1] ?? 0) === null) off++;
      else on++;
    expect(on).toBeGreaterThan(40);
    expect(off).toBeGreaterThan(15);
  });
});
