import { expect, test } from 'bun:test';
import { createRng, dmath } from '@developerz.ai/ts23d';
import { calm, dyed, fold, type Tailor } from './tailor.ts';

const lum = (c: readonly number[]): number =>
  0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);

test('cloth under a trim is calm: a cord sewn over live folds comes out lumpy', () => {
  const live = (a: number): number => 0.005 * dmath.sin(a * 20);
  const sewn = calm(live, () => 0.3, 0.1);
  for (let a = -3; a < 3; a += 0.1) {
    expect(sewn(a, 0.29, [0, 0, 0])).toBe(0);
    expect(sewn(a, 0.41, [0, 0, 0])).toBe(live(a));
  }
});

test('dye darkens and pales for a cause only: an open flat panel stays within a tenth (D580)', () => {
  const t: Pick<Tailor, 's' | 'rng'> = { s: 1, rng: createRng(7) };
  const colour = dyed(t as Tailor, 'panel', { color: [0.4, 0.2, 0.1], relief: 0.004 });
  const open: number[] = [];
  for (let x = 0; x < 0.3; x += 0.011)
    for (let z = 0; z < 0.3; z += 0.013)
      open.push(lum(colour({ a: 0, t: 0.5, h: 0, edge: 0.08, p: [0.1, x, z], n: [1, 0, 0] })));
  const mean = open.reduce((s, v) => s + v, 0) / open.length;
  for (const v of open) expect(Math.abs(v / mean - 1)).toBeLessThan(0.1);
  // A valley, a rubbed edge and a hem at the foot do change it.
  const q = { a: 0, t: 0.5, h: 0, edge: 0.08, p: [0.1, 0.1, 0.1], n: [1, 0, 0] } as const;
  const flat = lum(colour(q));
  expect(lum(colour({ ...q, h: -0.004 }))).toBeLessThan(flat * 0.8);
  expect(lum(colour({ ...q, edge: 0 }))).toBeGreaterThan(flat * 1.1);
  expect(lum(colour({ ...q, t: 0.99 }))).toBeLessThan(flat * 0.8);
});

test('a fold is written as angle, t pairs in degrees and millimetres', () => {
  const f = fold(2, [90, 0.2, 180, 0.4], 10, -3);
  expect(f.path.map(([a, t]) => [a / Math.PI, t])).toEqual([
    [0.5, 0.2],
    [1, 0.4],
  ]);
  expect(f.width).toBeCloseTo(0.02, 9);
  expect(f.amp).toBeCloseTo(-0.006, 9);
});

test('wear has a cause and a place: mud at the foot, sweat at the neck, sun on what faces up (D1411)', () => {
  const at = (lod: number) => ({ s: 1, lod, rng: createRng(7) }) as unknown as Tailor;
  const q = { a: 0, t: 0.5, h: 0, edge: 0.08, p: [0.1, 0.1, 0.1], n: [1, 0, 0] } as const;
  const base = { color: [0.3, 0.04, 0.04], dust: 0, soil: 0, edge: 0 } as const;
  const clean = dyed(at(0), 'c', base);
  const shift = (d: object, p: object, lod = 0): number =>
    lum(dyed(at(lod), 'c', { ...base, ...d })({ ...q, ...p })) / lum(clean({ ...q, ...p }));
  // Mud darkens the hem of a red cloak and leaves its breast alone. (Paler than the dye, it was
  // flaking paint.)
  expect(shift({ mud: 1 }, { t: 1 }, 2)).toBeLessThan(0.9);
  expect(shift({ mud: 1 }, { t: 0.35 }, 2)).toBe(1);
  // Sweat sits at the neckline, never at a hem as near its edge.
  expect(shift({ sweat: 1 }, { t: 0.1, edge: 0.002 })).toBeLessThan(0.7);
  expect(shift({ sweat: 1 }, { t: 0.95, edge: 0.002 })).toBe(1);
  // Sun pales a shoulder, not a side.
  expect(shift({ sun: 1 }, { n: [0, 0, 1] })).toBeGreaterThan(1.15);
  expect(shift({ sun: 1 }, {})).toBe(1);
  // Soot blackens what faces the fire and leaves the back alone; from afar it is one tone.
  const smudges = [0, 0.02, 0.05, 0.09, 0.13].map((y) => shift({ soot: 1 }, { p: [0.1, y, 0.2] }));
  expect(Math.min(...smudges)).toBeLessThan(0.6);
  expect(shift({ soot: 1 }, { n: [-1, 0, 0] })).toBe(1);
  expect(shift({ soot: 1 }, { p: [0.1, 0, 0.2] }, 2)).toBeCloseTo(
    shift({ soot: 1 }, { p: [0.1, 0.05, 0.2] }, 2),
    1,
  );
  // From afar mud is its mean: the same at every point of one height, or it is checkers.
  const far = dyed(at(2), 'c', { ...base, mud: 1 });
  const row = [0, 0.03, 0.07, 0.11].map((y) => lum(far({ ...q, t: 0.9, p: [0.1, y, 0.1] })));
  const plain = [0, 0.03, 0.07, 0.11].map((y) => lum(clean({ ...q, t: 0.9, p: [0.1, y, 0.1] })));
  const share = row.map((v, i) => v / (plain[i] ?? 1));
  expect(Math.max(...share) - Math.min(...share)).toBeLessThan(0.05);
});
