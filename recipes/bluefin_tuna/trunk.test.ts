// The far trunk. Failure first: two of its rings stood 4 mm apart, one of the head's own and one of a
// joint's, and the shading jumped from one to the other: a hard edge round the head, like a mask.

import { describe, expect, it } from 'bun:test';
import { compiled } from '@developerz.ai/ts23d/testing';
import { bluefin_tuna } from './bluefin_tuna.ts';
import { T_HEAD, tOf } from './shape.ts';
import { farRings } from './trunk.ts';

const SIDES = 12;
const body = compiled(bluefin_tuna, 2).parts.find((p) => p.name === 'body')?.mesh;
if (!body) throw new Error('no body');
/** The trunk's rings from the snout back: where each is, and its corners. */
const rings = ((): { t: number; ids: number[] }[] => {
  const out: { t: number; ids: number[] }[] = [];
  for (let v = 0; v + SIDES < body.positions.length / 3; v += SIDES + 1) {
    // (By the corner at its side: rings lean over the back and under the throat.)
    const t = tOf(body.positions[(v + SIDES / 4) * 3] ?? 0);
    if (t <= (out.at(-1)?.t ?? -1)) break;
    out.push({ t, ids: Array.from({ length: SIDES }, (_, k) => v + k) });
  }
  return out;
})();
const at = (a: Float32Array, v: number): number[] => [0, 1, 2].map((k) => a[v * 3 + k] ?? 0);

describe('the far trunk', () => {
  it('has no two rings in one place, so that its shading runs on from each to the next', () => {
    expect(rings.length).toBeGreaterThan(18);
    for (const [i, { t, ids }] of rings.entries()) {
      const next = rings[i + 1];
      if (!next || t < 0.05 || t > 0.8) continue;
      expect(next.t - t).toBeGreaterThan(0.012);
      // (Under 18° from one ring to the next.)
      ids.forEach((v, k) => {
        const [n, m] = [at(body.normals, v), at(body.normals, next.ids[k] ?? 0)];
        const cos = n.reduce((s, c, j) => s + c * (m[j] ?? 0), 0);
        expect(cos).toBeGreaterThan(0.95);
      });
    }
  });

  it('draws the gill cover as a line: darker than the skin before it and behind it', () => {
    const i = rings.findIndex(({ t }) => Math.abs(t - T_HEAD) < 1e-3);
    const light = (ring: { ids: number[] } | undefined): number =>
      at(body.colors, ring?.ids[SIDES / 4] ?? -1).reduce((s, c) => s + c, 0);
    expect(light(rings[i])).toBeLessThan(0.6 * light(rings[i - 1]));
    expect(light(rings[i])).toBeLessThan(0.6 * light(rings[i + 1]));
  });
});

describe('farRings', () => {
  it('keeps a joint and gives up the ring beside it', () => {
    const got = farRings([0, 0.111, 0.2, 0.5], 0.985);
    expect(got).toContain(0.111);
    expect(got).not.toContain(0.115);
    expect(farRings([0, 0.15, 0.5], 0.985)).toContain(0.115);
  });
});
