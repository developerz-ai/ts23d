import { describe, expect, it } from 'bun:test';
import { compile, createRng, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { face_dwarf, face_elf, face_human } from '../../face_demo/face_demo.ts';
import { sideburnOf } from './hairline.ts';
import { faceHead } from './head.ts';
import { LEFT } from './landmarks.ts';

/** The mean colour of the vertices of `m` that `on` names. */
function mean(m: Mesh, on: (p: Vec3) => boolean): { c: Vec3; n: number } {
  const c: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < m.positions.length; i += 3) {
    if (!on([m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0])) continue;
    n++;
    for (const k of [0, 1, 2] as const) c[k] += m.colors[i + k] ?? 0;
  }
  return { c: [c[0] / n, c[1] / n, c[2] / n], n };
}

const lum = (v: Vec3): number => 0.21 * v[0] + 0.72 * v[1] + 0.07 * v[2];

describe('the painted strip in front of the ears', () => {
  for (const [name, asset] of [
    ['human', face_human],
    ['elf', face_elf],
    ['dwarf', face_dwarf],
  ] as const)
    for (const lod of [1, 2] as const)
      it(`fails on an orange patch beside the hair: ${name}, LOD${lod}, in the hair's own tone`, () => {
        const c = compile({ ...asset, creases: [] }, { lod });
        const { character } = CHARACTERS[name];
        const head = faceHead(character, createRng(1));
        const eye = c.parts.find((p) => p.name === 'eye_l');
        const lift = (eye?.at[2] ?? 0) - head.map(LEFT.eye)[2];
        // (Above the beard, which has a tone of its own.)
        const strip = sideburnOf(head);
        const inStrip = (p: Vec3): boolean =>
          strip([p[0], p[1], p[2] - lift]) < -0.004 * head.scale;
        const of = (part: string): Mesh => {
          const m = c.parts.find((p) => p.name === part)?.mesh;
          if (!m) throw new Error(`no ${part}`);
          return m;
        };
        const paint = mean(of('skin'), inStrip);
        expect(paint.n).toBeGreaterThan(4);
        // Beside it: the locks over the temple, or at LOD2 the cap, which is all the hair there is.
        const top = head.map(LEFT.euryon);
        const beside = mean(
          of(lod === 2 ? 'hair' : 'hair_strands'),
          (p) => p[0] > top[0] - 0.02 && Math.abs(p[2] - lift - top[2]) < 0.03,
        );
        expect(beside.n).toBeGreaterThan(4);
        const [a, b] = [paint.c, beside.c];
        // Its hue (red against blue) and its value.
        expect(a[0] / a[2] / (b[0] / b[2])).toBeLessThan(1.25);
        expect(a[0] / a[2] / (b[0] / b[2])).toBeGreaterThan(0.8);
        expect(lum(a) / lum(b)).toBeGreaterThan(0.75);
        expect(lum(a) / lum(b)).toBeLessThan(1.3);
      }, 120_000);
});
