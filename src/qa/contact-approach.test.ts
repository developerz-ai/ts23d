// The run-by-run walk gives the answers of asking point by point: the skips (an empty ball, the
// few triangles near a run) may never hide the surface or flip a side.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, merge } from '../core/index.ts';
import { box, lathe } from '../primitives/index.ts';
import { type Shell, splitShells } from './connections-shells.ts';
import { Approach } from './contact-approach.ts';
import { probeOf } from './contact-probe.ts';
import { samplesIn } from './contact-samples.ts';

const grey: [number, number, number] = [0.5, 0.5, 0.5];
const shell = (m: Mesh): Shell => {
  const [s] = splitShells('p', m);
  if (!s) throw new Error('no shell');
  return s;
};
/** A ball 1 m across standing on the ground: closed, `n` round and n / 2 up. */
const ballOf = (n: number): Mesh =>
  lathe({
    profile: Array.from({ length: n / 2 + 1 }, (_, i) => {
      const a = (i / (n / 2)) * Math.PI;
      return [i % (n / 2) === 0 ? 0 : dmath.sin(a) / 2, 0.5 - dmath.cos(a) / 2] as const;
    }),
    segments: n,
    color: grey,
  });
const ball = shell(ballOf(24));
const rod = shell(box({ size: [2, 0.03, 0.03], at: [0, 0.1, 0.8], color: grey }));
const slab = shell(box({ size: [1.2, 1.2, 0.05], at: [0, 0, 0.98], color: grey }));

describe('two walks at once', () => {
  it('keep their own triangles in mind', () => {
    const S = samplesIn(rod, null, 0, 0.05, 4000, 24);
    const [one, two] = [new Approach(ball, 0.3), new Approach(slab, 0.3)];
    for (let i = 0; i < S.count; ) {
      const next = one.ahead(S, i);
      two.ahead(S, i);
      for (let k = i; k < next; k++) {
        const [x = 0, y = 0, z = 0] = S.p.subarray(k * 3, k * 3 + 3);
        expect(one.dist(x, y, z)).toBe(probeOf(ball).distAt(x, y, z, 0.3));
      }
      i = next;
    }
  });
});

/** Every sample of `a` against `b`, walked in runs and asked one by one. */
function compare(
  a: Shell,
  b: Shell,
  reach: number,
  step: number,
): { near: number; in: number; out: number } {
  const S = samplesIn(a, null, 0, step, 4000, 24);
  const walk = new Approach(b, reach);
  const q = probeOf(b);
  const seen = { near: 0, in: 0, out: 0 };
  let next = 0;
  for (let i = 0; i < S.count; i++) {
    if (i === next) next = walk.ahead(S, i);
    const [x, y, z] = [S.p[i * 3] ?? 0, S.p[i * 3 + 1] ?? 0, S.p[i * 3 + 2] ?? 0];
    const d = walk.dist(x, y, z);
    expect(d).toBe(q.distAt(x, y, z, reach));
    if (d === 0) continue;
    expect(walk.inside()).toBe(q.insideAt(x, y, z));
    if (d < Infinity) seen.near++;
    if (walk.inside()) seen.in++;
    else seen.out++;
  }
  return seen;
}

describe('Approach', () => {
  it('sees a rod pass through a ball: near, inside and far samples all as asked one by one', () => {
    const seen = compare(rod, ball, 0.02, 0.004);
    expect(seen.near).toBeGreaterThan(10);
    expect(seen.in).toBeGreaterThan(100);
  });

  it('agrees for a slab that caps the ball, both ways round and at a wide reach', () => {
    for (const reach of [0.005, 0.02, 0.2]) {
      expect(compare(slab, ball, reach, 0.01).near).toBeGreaterThan(0);
      expect(compare(ball, slab, reach, 0.01).near).toBeGreaterThan(0);
    }
  });

  it('asks an open surface about the side of every point: its rays may leave by a hole', () => {
    // Holes over the centre and beside it: from the middle two of the three rays leave by them.
    const m = ballOf(64);
    const P = m.positions;
    const near = (v: number, x: number, y: number, z: number): boolean =>
      dmath.hypot((P[v * 3] ?? 0) - x, (P[v * 3 + 1] ?? 0) - y, (P[v * 3 + 2] ?? 0) - z) < 0.04;
    const kept = Array.from({ length: m.indices.length / 3 }, (_, t) => [
      ...m.indices.subarray(t * 3, t * 3 + 3),
    ]).filter((t) => !t.some((v) => near(v, 0, 0, 1) || near(v, 0, 0.5, 0.5)));
    const holed = shell({ ...m, indices: Uint32Array.from(kept.flat()) });
    expect([holed.closed, holed.solid]).toEqual([false, true]);
    const through = shell(box({ size: [0.8, 0.02, 0.02], at: [0, 0, 0.49], color: grey }));
    const seen = compare(through, holed, 0.02, 0.004);
    expect(seen.in).toBeGreaterThan(0);
    expect(seen.out).toBeGreaterThan(0);
  });

  it('is never inside an open sheet', () => {
    const m = merge([box({ size: [1, 1, 1], color: grey })]);
    const sheet = shell({ ...m, indices: m.indices.slice(0, 6) });
    expect(sheet.solid).toBe(false);
    expect(compare(rod, sheet, 0.02, 0.01).in).toBe(0);
  });
});
