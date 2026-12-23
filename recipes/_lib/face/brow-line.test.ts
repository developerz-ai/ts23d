import { describe, expect, it } from 'bun:test';
import { createRng, defineAsset, dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { builtUntil } from '../bust/built-until.ts';
import { faceBrows } from './brow-line.ts';
import { buildFaceBust } from './bust.ts';
import { faceHead } from './head.ts';
import { LEFT } from './landmarks.ts';
import { hit } from './skin-ray.ts';
import { skinFinish } from './skin-strip.ts';

const HAIRED = ['human', 'elf', 'dwarf', 'orc'] as const;

describe('the brow line', () => {
  it('runs from over the inner corner of the eye to past the outer one', () => {
    for (const name of HAIRED) {
      const head = faceHead(CHARACTERS[name].character, createRng(1).fork('face'));
      const [left, right] = faceBrows(head);
      const y = (at: Vec3): number => head.map(at)[1];
      const [first, last] = [left[0]?.[1] ?? 0, left.at(-1)?.[1] ?? 0];
      // (From the landmark over the pupil to the one over the corner it was half a brow.)
      expect({ name, head: first < y(LEFT.endocanthion) + 0.002 * head.scale }).toEqual({
        name,
        head: true,
      });
      expect({ name, tail: last > y(LEFT.exocanthion) }).toEqual({ name, tail: true });
      expect(right[0]?.[1] ?? 0).toBeLessThan(0);
    }
  });
});

/** The share of `hairs`' vertices that stand on `skin` or up to 2 mm off it, seen level from the
 *  axis at `x`. */
function onSkin(skin: Mesh, hairs: Mesh, x: number): number {
  const P = Float64Array.from(skin.positions);
  const T = skin.indices;
  let good = 0;
  for (let i = 0; i < hairs.positions.length; i += 3) {
    const [px = 0, py = 0, pz = 0] = hairs.positions.slice(i, i + 3);
    const far = dmath.hypot(px - x, py);
    const d: Vec3 = [(px - x) / far, py / far, 0];
    let front = -1;
    for (let t = 0; t < T.length; t += 3)
      front = Math.max(front, hit([x, 0, pz], d, P, T[t] ?? 0, T[t + 1] ?? 0, T[t + 2] ?? 0));
    if (far > front - 0.0003 && far < front + 0.003) good++;
  }
  return good / (hairs.positions.length / 3);
}

describe('the brows of a bust', () => {
  it('lie on the skin that ships, under a heavy ridge too', () => {
    for (const name of ['dwarf', 'orc'] as const) {
      const asset = defineAsset({
        name: `brow_${name}`,
        kind: 'character',
        budget: { triangles: [80000, 16500, 4400] },
        finishes: { cornea: { clearcoat: 1 }, skin: skinFinish('#8c7b72') },
        build: (ctx) => buildFaceBust(ctx, CHARACTERS[name]),
      });
      const got = builtUntil(asset, 1, ['skin', 'brows']);
      const [skin, hairs] = [got.get('skin'), got.get('brows')];
      if (!skin || !hairs) throw new Error(`${name} has no brows`);
      // (Rooted on the head without its sculpted ridge, they lay inside it: the orc had none.)
      expect({ name, on: onSkin(skin, hairs, 0.06) > 0.9 }).toEqual({ name, on: true });
    }
  }, 120_000);
});
