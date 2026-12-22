import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { hairSculpt, scalpOf } from './hair.ts';
import { hairCap } from './hair-cap.ts';
import { hairlineOf } from './hairline.ts';
import { type FaceHead, faceHead } from './head.ts';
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

  it('leaves no wedge open between its quads, on a flat grid cut slantwise', () => {
    // Quads 1 cm wide; a lone one loses the wedges beside its cut, its neighbours cover them.
    const n = 10;
    const p = Array.from({ length: (n + 1) * (n + 1) }, (_, i) => [
      0.01 * (i % (n + 1)),
      0.01 * Math.floor(i / (n + 1)),
      0,
    ]).flat();
    const q = Array.from({ length: n * n }, (_, i) => {
      const a = i + Math.floor(i / n);
      return [a, a + 1, a + n + 2, a + n + 1];
    }).flat();
    const flat = {
      mesh: { p: Float64Array.from(p), q: Uint32Array.from(q) },
      scale: 1,
    } as unknown as FaceHead;
    for (const [k, c] of [
      [1, 0.045],
      [2, 0.05],
      [0.3, 0.062],
    ] as const) {
      const slant = (v: Vec3): number => (v[0] + k * v[1] - c) / dmath.hypot(1, k);
      const m = hairCap(flat, () => 0.005, slant, [0, 0, 0], 0);
      const over = (x: number, y: number): number => {
        let hits = 0;
        for (let t = 0; t < m.indices.length; t += 3) {
          const [a, b, d] = [0, 1, 2].map((e) => at(m, m.indices[t + e] ?? 0));
          if (!a || !b || !d) continue;
          const side = (u: Vec3, v: Vec3): number =>
            (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
          const s = [side(a, b), side(b, d), side(d, a)];
          if (s.every((v) => v > 0) || s.every((v) => v < 0)) hits++;
        }
        return hits;
      };
      let inside = 0;
      for (let x = 0.0004; x < 0.1; x += 0.0017)
        for (let y = 0.0006; y < 0.1; y += 0.0017) {
          const h = slant([x, y, 0]);
          // (A quad that reaches less than 2 mm in is not hair.)
          if (h < -0.002) expect([x, y, over(x, y)]).toEqual([x, y, 1]);
          if (h > 1e-4) expect([x, y, over(x, y)]).toEqual([x, y, 0]);
          if (h < -0.002) inside++;
        }
      expect(inside).toBeGreaterThan(150);
      for (const v of rim(m)) if (v[0] > 1e-9 && v[1] > 1e-9) expect(slant(v)).toBeLessThan(1e-4);
    }
  });

  it('keeps its rim on the scalp: a corner outside the line goes to where its quads cross it', () => {
    // Slid down the line's own slope, a corner left the head on a tangent: 2 mm over the orc's skin,
    // 8 over the elf's, and where the slope runs out on the dwarf's, 17 cm.
    for (const [name, b] of Object.entries(CHARACTERS)) {
      if (b.hair.cut === 'none') continue;
      const own = faceHead(b.character, createRng(1).fork('face'));
      const { field: skin } = scalpOf(own);
      for (const levels of [0, 1]) {
        const m = hairCap(own, () => 0, hairlineOf(own, b.hair), [0, 0, 0], levels);
        const off = rim(m).map(skin);
        expect(off.length).toBeGreaterThan(40);
        expect([name, levels, Math.max(...off) < 0.001]).toEqual([name, levels, true]);
      }
    }
  });
});

describe('the hair mass under the locks', () => {
  it('rises to meet them over the crown, where they stand off a round skull', () => {
    for (const name of ['human', 'elf', 'dwarf'] as const) {
      const { character, hair } = CHARACTERS[name];
      const bust = faceHead(character, createRng(1));
      const top = (lod: number): number => {
        const mesh = hairSculpt(bust, hair, lod)?.mesh;
        return mesh ? mesh.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.max(m, v) : m), 0) : 0;
      };
      // (On the same quads; the far cap has no locks over it. As low as that one, the slits between
      // the locks looked into a hollow: black slivers.)
      expect({ name, over: top(1) - top(2) > 0.0015 * bust.scale }).toEqual({ name, over: true });
    }
  });
});
