// Metal worn for years: dirt in its grooves, bright where it stands out, and one tone from afar.

import { expect, test } from 'bun:test';
import { createRng, type Mesh } from '@developerz.ai/ts23d';
import { HUMAN_BUST } from '../../../human_head/build.ts';
import { HERO_OUTFIT } from '../../../human_head/outfit.ts';
import { dressedBusts } from './dressed.ts';
import type { Tailor } from './tailor.ts';
import { hollows, tarnished } from './tarnish.ts';
import { boss } from './trim.ts';

const flat = () => ({ p: [0, 0, 0], n: [0, 0, 1] }) as const;
/** A dish with a rim, a groove inside it and a dome: rings of one height each. */
const brooch = boss(
  () => ({ p: [...flat().p], n: [...flat().n] }),
  [0, 0],
  [
    [0.016, 0],
    [0.016, 0.004],
    [0.013, 0.004],
    [0.011, 0.001],
    [0.009, 0.001],
    [0.005, 0.006],
    [0, 0.007],
  ],
  24,
  () => [0.75, 0.55, 0.2],
);
const ring = (_m: Mesh, i: number): number[] => Array.from({ length: 24 }, (_, k) => i * 24 + k);
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const red = (m: Mesh, at: readonly number[]): number => mean(at.map((v) => m.colors[v * 3] ?? 0));

const [human] = dressedBusts([['human_head', HUMAN_BUST, HERO_OUTFIT]], {});
const tailor = (lod: 0 | 1 | 2): Tailor => {
  if (!human) throw new Error('no bust');
  return {
    form: human.form,
    lod,
    s: 1,
    rng: createRng(1),
    pick: (v) => v[lod],
  };
};

test('a groove is hollow, a rim and a dome are not', () => {
  const h = hollows(brooch);
  const at = (i: number): number => mean(ring(brooch, i).map((v) => h[v] ?? 0));
  expect(at(3)).toBeGreaterThan(0.1);
  expect(at(1)).toBeLessThan(-0.1);
  expect(h[h.length - 1]).toBeLessThan(0);
});

test('D1421: dirt sits in the groove, the rim stays bright, and the face is blotched', () => {
  const old = tarnished(tailor(0), 'test', 'brass', brooch);
  const [groove, rim] = [red(old, ring(old, 3)), red(old, ring(old, 1))];
  expect(groove).toBeLessThan(0.55 * rim);
  expect(rim).toBeGreaterThan(0.85 * 0.75 * 1.378);
  const round = ring(old, 5).map((v) => old.colors[v * 3] ?? 0);
  expect(Math.max(...round) - Math.min(...round)).toBeGreaterThan(0.05);
});

test('no blotch from afar, and nothing but the colours changes', () => {
  const far = tarnished(tailor(2), 'test', 'brass', brooch);
  expect(new Set(far.colors.filter((_, i) => i % 3 === 0)).size).toBe(1);
  expect(far.positions).toBe(brooch.positions);
  expect(far.indices).toBe(brooch.indices);
});

test('bright gold and rust stay colours: nothing over 1', () => {
  const gold = { ...brooch, colors: brooch.colors.map((_, i) => [1, 0.8, 0.4][i % 3] ?? 0) };
  for (const metal of ['brass', 'silver', 'iron'] as const)
    for (const lod of [0, 1, 2] as const)
      expect(Math.max(...tarnished(tailor(lod), 'test', metal, gold).colors)).toBeLessThanOrEqual(
        1,
      );
});
