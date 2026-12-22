import { describe, expect, it } from 'bun:test';
import { createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { scalpOf } from './hair.ts';
import { hairCap } from './hair-cap.ts';
import { hairlineOf } from './hairline.ts';
import { faceHead } from './head.ts';
import { HUMAN } from './spec.ts';

const tone = {
  base: [0.66, 0.45, 0.33],
  flush: [0.74, 0.38, 0.31],
  lips: [0.6, 0.3, 0.27],
  cool: [0.52, 0.42, 0.42],
  cavity: [0.3, 0.17, 0.13],
} as const;
const head = faceHead(
  { race: HUMAN, age: 0, weight: 0, asym: 0, tone, eyes: { iris: [0.3, 0.4, 0.5] } },
  createRng(1),
);
const line = hairlineOf(head, { cut: 'short' });
const { field } = scalpOf(head);

/** Thick as the hair is over the crown, rising from nothing at the line (hair.ts). */
const thick = (p: Vec3): number => 0.011 * Math.min(1, Math.max(0, -line(p) / 0.03));

const at = (m: Mesh, i: number): Vec3 => [
  m.positions[i * 3] ?? 0,
  m.positions[i * 3 + 1] ?? 0,
  m.positions[i * 3 + 2] ?? 0,
];
/** The vertices on the cap's open edge: on an edge only one triangle uses. */
function rim(m: Mesh): Vec3[] {
  const seen = new Map<string, number>();
  const edges = (f: (a: number, b: number, k: string) => void): void => {
    for (let t = 0; t < m.indices.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [m.indices[t + e] ?? 0, m.indices[t + ((e + 1) % 3)] ?? 0];
        f(a, b, a < b ? `${a}|${b}` : `${b}|${a}`);
      }
  };
  edges((_a, _b, k) => seen.set(k, (seen.get(k) ?? 0) + 1));
  const on = new Set<number>();
  edges((a, b, k) => {
    if (seen.get(k) === 1) on.add(a).add(b);
  });
  return [...on].map((v) => at(m, v));
}

describe('hair cap', () => {
  for (const levels of [0, 1])
    it(`ends on the hairline, not on the head's own quads (level ${levels})`, () => {
      const m = hairCap(head, thick, line, [0.2, 0.1, 0.05], levels);
      const edge = rim(m);
      expect(edge.length).toBeGreaterThan(40);
      // Kept or dropped whole, 12 mm quads left teeth up to a quad deep.
      const off = edge.map((p) => Math.abs(line(p))).sort((a, b) => a - b);
      expect(off[Math.floor(off.length * 0.9)] ?? 1).toBeLessThan(0.0025);
    });

  it('rises from nothing: its edge lies under the skin, with no wall round the forehead', () => {
    const m = hairCap(head, thick, line, [0.2, 0.1, 0.05], 1);
    // (The skin's field is a distance: positive outside.)
    for (const p of rim(m)) expect(field(p)).toBeLessThan(0.0015);
    const top = Array.from({ length: m.positions.length / 3 }, (_, i) => field(at(m, i)));
    expect(Math.max(...top)).toBeGreaterThan(0.009);
  });
});
