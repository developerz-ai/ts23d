// A cask is built of staves: boards on end. Failure first: the lathe wraps the strip round the barrel,
// so its grain (and the ends of the strip's floor boards) lay across every stave.

import { describe, expect, it } from 'bun:test';
import { lathe, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { uprightShare } from '../_lib/wood/grain.ts';
import { finish_demo } from './finish_demo.ts';

/** The tall faces only: hoops, rivets and the bung are lower than a stave's 7 cm pieces (LOD0). */
const TALL = 0.05;

const cask = (lod: 0 | 1 | 2): Mesh => {
  const m = compiled(finish_demo, lod).parts.find((p) => p.name === 'cask')?.mesh;
  if (!m) throw new Error('no cask');
  return m;
};

describe('the cask', () => {
  it('sees a wrapped barrel: its grain runs round', () => {
    const wrapped = lathe({
      profile: [
        [0.24, 0],
        [0.28, 0.4],
        [0.24, 0.8],
      ],
      segments: 28,
      faceted: true,
      color: [1, 1, 1],
      strip: 'steel_painted',
      uv: 'metres',
    });
    expect(uprightShare(wrapped, TALL)).toBeLessThan(0.05);
  });
  for (const lod of [0, 1, 2] as const)
    it(`has its grain up the staves at LOD${lod}`, () => {
      expect(uprightShare(cask(lod), TALL)).toBeGreaterThan(0.95);
    });
});

// `wood` and `pine` are floors: the ends of their boards stood in the middle of planks, posts and braces.
describe('the sawn boards', () => {
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: no board of crate or pallet ends in its middle`, () => {
      for (const name of ['crate', 'pallet']) {
        const m = compiled(finish_demo, lod).parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        for (const id of ['wood', 'pine'] as const) {
          const { v0, v1 } = stripRect(id);
          const worn = m.uvs.filter((v, i) => i % 2 === 1 && v > v0 && v < v1).length;
          expect([name, id, worn]).toEqual([name, id, 0]);
        }
      }
    });
});

// Three boards share a row of `long_boards`, eight texels each: a batten as wide as a hand was smooth clay.
describe('the rough wood', () => {
  it('has at least twelve texels across every post and block', () => {
    for (const name of ['crate', 'pallet']) {
      const m = compiled(finish_demo, 0).parts.find((p) => p.name === name)?.mesh;
      if (!m) throw new Error(`no ${name}`);
      let posts = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const at = (k: number): number[] => ids.map((v) => m.positions[v * 3 + k] ?? 0);
        const span = (a: number[]): number => Math.max(...a) - Math.min(...a);
        // Faces of the corner posts, half a metre high and a hand wide, and of the pallet's blocks.
        const [x, y, z] = [span(at(0)), span(at(1)), span(at(2))];
        const wide = Math.max(x, y);
        const post =
          name === 'crate' ? z > 0.4 && wide < 0.07 : z > 0.06 && z < 0.09 && wide > 0.09;
        if (!post || Math.min(x, y) > 1e-4) continue;
        posts++;
        const rows = span(ids.map((v) => m.uvs[v * 2 + 1] ?? 0)) * 2048;
        expect([name, Math.round(rows) >= 12]).toEqual([name, true]);
      }
      expect([name, posts > 8]).toEqual([name, true]);
    }
  });
});

// It lay on the deck in lobes of one colour, nine corners each, like spilt paint.
describe('the grease on the deck', () => {
  it('is still there at LOD1', () => {
    const m = compiled(finish_demo, 1).parts.find((p) => p.name === 'pallet')?.mesh;
    if (!m) throw new Error('no pallet');
    const top = Array.from({ length: m.positions.length / 3 }, (_, v) => v).filter(
      (v) => (m.positions[v * 3 + 2] ?? 0) > 0.1443,
    );
    // A patch as long as a hand and as wide as two fingers, not a speck.
    const dark = top.filter((v) => (m.colors[v * 3] ?? 1) < 0.08);
    expect(dark.length).toBeGreaterThanOrEqual(4);
    const span = (c: 0 | 1): number => {
      const at = dark.map((v) => m.positions[v * 3 + c] ?? 0);
      return Math.max(...at) - Math.min(...at);
    };
    expect(span(0)).toBeGreaterThan(0.1);
    expect(span(1)).toBeGreaterThan(0.03);
  });

  it('has soaked in: nothing dark on the boards ends in an edge', () => {
    const m = compiled(finish_demo, 0).parts.find((p) => p.name === 'pallet')?.mesh;
    if (!m) throw new Error('no pallet');
    const [nail, rim] = [stripRect('iron'), new Map<string, number>()];
    const dark: string[] = [];
    const over: string[] = [];
    for (let i = 0; i < m.indices.length; i++) {
      const v = m.indices[i] ?? 0;
      const w = m.indices[i - (i % 3) + ((i + 1) % 3)] ?? 0;
      const z = m.positions[v * 3 + 2] ?? 0;
      const uv = m.uvs[v * 2 + 1] ?? 0;
      // What lies on the deck, less the heads of its nails.
      if (z < 0.1443 || (uv >= nail.v0 && uv <= nail.v1)) continue;
      const at = (q: number): string =>
        Array.from(m.positions.slice(q * 3, q * 3 + 2), (c) => c.toFixed(4)).join(' ');
      const key = [at(v), at(w)].sort().join('|');
      rim.set(key, (rim.get(key) ?? 0) + 1);
      over.push(key);
      if ((m.colors[v * 3] ?? 1) < 0.08) dark.push(at(v));
    }
    expect([over.length > 100, dark.length > 10]).toEqual([true, true]);
    const edge = new Set(over.filter((k) => rim.get(k) === 1).flatMap((k) => k.split('|')));
    expect(dark.filter((p) => edge.has(p))).toEqual([]);
  });
});
