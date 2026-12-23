// The far seams run on. Failure first: a seam was cut out of the planes it crosses, and with one broad place on it
// the whole of it was left out: four almonds lay where near by one long seam branches over the rock.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, heightfield, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { type Blocks, farSeams } from './far-seams.ts';

/** Level rock 12 m wide in planes of a metre, its corners a little off the round metre. */
const rock = heightfield({
  rect: [-6, -6, 6, 6],
  cells: [12, 12],
  height: () => 0,
  color: [1, 1, 1],
});
/** Three blocks: 1 west, 2 east of x = 0.3 and north of y = 0.4, 3 south of it. */
const blockAt = (p: Vec3): number => (p[0] < 0.3 ? 1 : p[1] > 0.4 ? 2 : 3);
const cracks = (filled: Blocks['filled'] = () => true): Blocks => ({
  block: 0,
  seek(p) {
    (this as { block: number }).block = blockAt(p);
  },
  filled,
  side: (p, a, b) => {
    const d = a === 1 || b === 1 ? p[0] - 0.3 : 0.4 - p[1];
    return a < b ? d : -d;
  },
});
const seams = (most: number, filled?: Blocks['filled']): Mesh =>
  farSeams(rock, cracks(filled), createRng(1), {
    half: 0.12,
    lift: 0.01,
    most,
    lens: [0, 0, 1],
    tint: () => [1, 1, 1],
  });
const corners = (m: Mesh): Vec3[] =>
  Array.from({ length: m.positions.length / 3 }, (_, v) => [
    m.positions[v * 3] ?? 0,
    m.positions[v * 3 + 1] ?? 0,
    m.positions[v * 3 + 2] ?? 0,
  ]);
/** How many separate pieces a mesh is in, by the places its triangles share. */
const pieces = (m: Mesh): number => {
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r) ?? r;
    return r;
  };
  const at = corners(m).map((p) => p.map((v) => Math.round(v * 1e3)).join());
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2])
      root.set(find(at[m.indices[t + k] ?? 0] ?? ''), find(at[m.indices[t] ?? 0] ?? ''));
  return new Set(at.map(find)).size;
};

describe('farSeams', () => {
  it('draws one net where three seams meet, along the cracks and over them all', () => {
    const m = seams(26);
    expect(pieces(m)).toBe(1);
    const all = corners(m);
    // Metres along the crack between west and east, and metres off it to the east.
    const ys = all.map((p) => p[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(2.5);
    expect(Math.max(...all.map((p) => p[0]))).toBeGreaterThan(2);
    for (const p of all) {
      expect(Math.min(Math.abs(p[0] - 0.3), Math.abs(p[1] - 0.4))).toBeLessThan(0.62);
      expect(p[2]).toBeCloseTo(0.01, 6);
    }
  });

  it('keeps one width, looks outwards, and comes to a point where it ends', () => {
    const m = seams(400, (a, b) => Math.min(a, b) === 1 && Math.max(a, b) === 2);
    let size = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => corners(m)[m.indices[t + k] ?? 0] ?? [0, 0, 0]) as [
        Vec3,
        Vec3,
        Vec3,
      ];
      const twice = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      expect(twice).toBeGreaterThan(0);
      size += twice / 2;
    }
    const ys = corners(m).map((p) => p[1]);
    const long = Math.max(...ys) - Math.min(...ys);
    expect(long).toBeGreaterThan(5);
    expect(size / long).toBeWithin(0.14, 0.34);
    for (const end of [Math.min(...ys), Math.max(...ys)]) {
      const tip = corners(m).filter((p) => Math.abs(p[1] - end) < 1e-6);
      expect(new Set(tip.map((p) => p[0].toFixed(4))).size).toBe(1);
    }
    // Where block 3 begins the crack goes on unfilled: the ore pinches out in the middle of that plane, not at its
    // edge, where it was cut off square.
    const inside = corners(m).filter((p) => p[0] > 0.6);
    expect(inside.length).toBe(1);
    expect(dmath.hypot((inside[0]?.[0] ?? 0) - 2 / 3, (inside[0]?.[1] ?? 0) - 1 / 3)).toBeLessThan(
      1e-3,
    );
  });

  it('stays within its triangles, and draws nothing without any', () => {
    for (const most of [60, 30, 12]) {
      const n = seams(most).indices.length / 3;
      expect(n).toBeLessThanOrEqual(most);
      expect(n).toBeGreaterThan(most / 3);
      expect(pieces(seams(most))).toBeLessThanOrEqual(2);
    }
    for (const none of [0, -30]) expect(seams(none).indices.length).toBe(0);
  });
});
