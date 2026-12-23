import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { spline, surface } from '../_lib/bust/kit.ts';
import { beardRegion, orcCardHair } from './hair.ts';
import { SK } from './spec.ts';
import { coil, KNOT, TAILS, tailCards, tailPath } from './topknot.ts';

/** A ball for a skull: the knot sits on it, the tail falls down its back. */
const skull = surface((p: Vec3) => dmath.hypot(p[0] + 0.02, p[1], p[2] - 0.49) - 0.1);

describe('the topknot', () => {
  it('fails on a bent hose: strands lie along every lock of the tail, past the binding to its end', () => {
    const m = tailCards(skull, 0);
    if (!m) throw new Error('the tail has no strands');
    const far = TAILS.map(([dy, dz]) =>
      Math.max(
        ...spline(tailPath(skull, dy, dz), 20)
          .slice(3)
          .map((q) => {
            let near = 1;
            for (let i = 0; i < m.positions.length; i += 3) {
              const [x = 0, y = 0, z = 0] = m.positions.slice(i, i + 3);
              near = Math.min(near, dmath.hypot(x - q[0], y - q[1], z - q[2]));
            }
            return near;
          }),
      ),
    );
    expect(Math.max(...far)).toBeLessThan(0.025);
  });

  it('winds in and up: stacked in equal rings it was a bellows', () => {
    const r = coil().map((p) => dmath.hypot(p[0] - KNOT[0], p[1] - KNOT[1]));
    expect((r[0] ?? 0) / (r.at(-1) ?? 1)).toBeGreaterThan(1.4);
    const z = coil().map((p) => p[2]);
    expect(z.every((h, i) => i === 0 || h > (z[i - 1] ?? 0))).toBe(true);
  });
});

describe('the beard', () => {
  const { layers, comb } = orcCardHair(skull);
  const beard = layers.filter((l) => l.name.startsWith('beard') && l.name !== 'beard_wisp');
  /** On the jaw's side, `turn` radians round from the front. */
  const jaw = (turn: number): Vec3 => [
    SK.tragion[0] + 0.1 * dmath.cos(turn),
    0.1 * dmath.sin(turn),
    SK.menton[2],
  ];

  it('fails on one flat dark fringe: paler strands lie over a darker base', () => {
    const tone = beard.map((l) => (l.tone?.[1] ?? 1) * (l.tint?.[0] ?? 1));
    expect(Math.max(...tone) / Math.min(...tone)).toBeGreaterThan(2.5);
  });

  it('gathers into points: longest in a lock’s middle, combed in to it from both sides', () => {
    const long = beard.find((l) => l.name === 'beard')?.length;
    if (typeof long !== 'function') throw new Error('the beard is cut level');
    const cut = Array.from({ length: 40 }, (_, i) => long(jaw(i * 0.02)));
    expect(Math.max(...cut) / Math.min(...cut)).toBeGreaterThan(1.4);
    const [a, b] = [-0.07, 0.07].map((turn) => jaw(turn));
    if (!a || !b) throw new Error('no jaw');
    expect(beardRegion(a)).toBeLessThan(0.01);
    expect(Math.sign(comb(a, [1, 0, 0])[1])).toBe(1);
    expect(Math.sign(comb(b, [1, 0, 0])[1])).toBe(-1);
  });
});

describe('the tail at LOD1', () => {
  // Before: strands ran to the near locks' ends, past where LOD1's coarse locks stop, and the last
  // tuft hung in the air behind the neck.
  it('no strand hangs below what is left of the locks', () => {
    const lowest = (lod: number): number => {
      const m = tailCards(skull, lod);
      if (!m) throw new Error('the tail has no strands');
      let z = 1;
      for (let i = 2; i < m.positions.length; i += 3) z = Math.min(z, m.positions[i] ?? 1);
      return z;
    };
    expect(lowest(1)).toBeGreaterThan(lowest(0) + 0.04);
  });
});
