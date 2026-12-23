// The apron he wipes his hands on. Failure first: it darkened evenly from the belly down, a gradient with
// no hand in it.
import { describe, expect, it } from 'bun:test';
import { box } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rts_worker } from './rts_worker.ts';
import { thickness, wiped } from './wipes.ts';

const PALE = [0.8, 0.7, 0.5] as const;
const red = (m: { colors: Float32Array }): number[] => [...m.colors].filter((_, i) => i % 3 === 0);

describe('a wiped hand', () => {
  const cloth = box({ size: [0.1, 0.6, 0.6], at: [0, 0, 0], color: [0.2, 0.1, 0.05] });
  const mark = { at: [0, 0.3] as const, drag: 10, long: 0.12, mud: 0.8 };

  it('lies on the front of the cloth, facing out, and fades out at its edges', () => {
    const m = wiped(cloth, [mark], [...PALE]);
    const n = cloth.positions.length / 3;
    expect(m.positions.length / 3).toBeGreaterThan(n + 35);
    let plain = 0;
    for (let v = n; v < m.positions.length / 3; v++) {
      expect((m.positions[v * 3] ?? 0) - 0.05).toBeWithin(0.001, 0.003);
      if (Math.abs((m.colors[v * 3] ?? 0) - 0.2) < 1e-6) plain++;
    }
    // All round it, and in the last row where the hand has lifted off.
    expect(plain / (m.positions.length / 3 - n)).toBeGreaterThan(0.4);
    expect(Math.max(...red(m))).toBeGreaterThan(0.55);
    for (let t = cloth.indices.length; t < m.indices.length; t += 3) {
      const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
      const at = (v: number, k: number): number => m.positions[v + k] ?? 0;
      const out =
        (at(b, 1) - at(a, 1)) * (at(c, 2) - at(a, 2)) -
        (at(c, 1) - at(a, 1)) * (at(b, 2) - at(a, 2));
      expect(out).toBeGreaterThan(0);
    }
  });

  it('is one soft smear, not four strokes', () => {
    // Failure first: four thin fingers with bare cloth between them were the scratches of claws.
    const across = Array.from({ length: 33 }, (_, i) => thickness(0.35, (i - 16) / 40));
    expect(Math.min(...across)).toBeGreaterThan(0.5 * Math.max(...across));
    for (const k of [0, 0.25, 0.5, 0.75, 1])
      for (const edge of [
        thickness(0, 2 * k - 1),
        thickness(1, 2 * k - 1),
        thickness(k, 1),
        thickness(k, -1),
      ])
        expect(edge).toBeCloseTo(0, 6);
  });

  it('ends where the cloth does', () => {
    const m = wiped(cloth, [{ ...mark, at: [0.29, 0.3] }], [...PALE]);
    for (let v = 0; v < m.positions.length; v += 3)
      expect(Math.abs(m.positions[v + 1] ?? 0)).toBeLessThanOrEqual(0.3001);
  });
});

describe('the worker', () => {
  it('has pale hand marks on his apron near by', () => {
    const m = compiled(rts_worker, 0).parts.find((p) => p.name === 'apron')?.mesh;
    if (!m) throw new Error('apron');
    const all = red(m).sort((a, b) => a - b);
    const middle = all[Math.floor(all.length / 2)] ?? 0;
    expect(all.filter((r) => r > middle + 0.12).length).toBeGreaterThan(30);
  });
});
