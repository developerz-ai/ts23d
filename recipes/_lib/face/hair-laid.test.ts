// The crown's locks at LOD1: none stands off the head, and none is lost or torn on the way down.

import { expect, test } from 'bun:test';
import { createRng, dmath, type Field, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { ELF_BUST } from '../../elf_head/build.ts';
import { elfCardHair } from '../../elf_head/hair.ts';
import { CHARACTERS } from '../../face_demo/characters.ts';
import { HUMAN_BUST } from '../../human_head/build.ts';
import { humanCardHair } from '../../human_head/hair.ts';
import { bustCards } from './bust.ts';
import { hairSculpt } from './hair.ts';
import { type CardHairStyle, styleCards } from './hair-cards.ts';
import { laidDown } from './hair-laid.ts';
import { faceHead } from './head.ts';
import { LEFT } from './landmarks.ts';
import { skullLandmarks, skullOf } from './skull.ts';
import { torsoForm } from './torso-form.ts';

/** A ball of 10 cm round the origin, and three points: on it, a little and far off it. */
const ball: Field = (p) => dmath.hypot(p[0], p[1], p[2]) - 0.1;
const lock = (...heights: number[]): Mesh => ({
  positions: Float32Array.from(heights.flatMap((h) => [0, 0, 0.1 + h])),
  normals: Float32Array.from(heights.flatMap(() => [0, 0, 1])),
  uvs: new Float32Array(heights.length * 2),
  colors: new Float32Array(heights.length * 3),
  indices: Uint32Array.from([0, 1, 2]),
});
const heightsOf = (m: Mesh): number[] =>
  Array.from({ length: m.positions.length / 3 }, (_, i) => (m.positions[i * 3 + 2] ?? 0) - 0.1);

test('a lock that stands off is brought under the top, and the order of the locks stays', () => {
  const laid = heightsOf(laidDown(lock(0.002, 0.008, 0.02), ball, { where: () => -1, top: 0.006 }));
  expect(laid[0]).toBeCloseTo(0.002, 6);
  expect(laid[1]).toBeLessThan(0.006);
  expect(laid[2]).toBeLessThan(0.0061);
  expect(laid[2]).toBeGreaterThan(laid[1] ?? 1);
  expect(laid[1]).toBeGreaterThan(laid[0] ?? 1);
});

test('outside the region nothing moves, and at its edge a lock moves half way', () => {
  const m = lock(0.02, 0.02, 0.02);
  expect(laidDown(m, ball, { where: () => 0.01, top: 0.006 }).positions).toEqual(m.positions);
  const [half = 0] = heightsOf(laidDown(m, ball, { where: () => -0.01, top: 0.006 }));
  const [full = 0] = heightsOf(laidDown(m, ball, { where: () => -1, top: 0.006 }));
  expect(half).toBeCloseTo((0.02 + full) / 2, 5);
});

/** How high the locks over the crown stand off the head: the 99th of 100. */
function standing(style: CardHairStyle, lod: number, from: number): number {
  const m = styleCards(style, lod, createRng(1));
  if (!m) throw new Error('no cards');
  const at = (i: number): Vec3 => [
    m.positions[i] ?? 0,
    m.positions[i + 1] ?? 0,
    m.positions[i + 2] ?? 0,
  ];
  const high: number[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    const p = at(i);
    if (p[2] > from) high.push(style.field(p));
  }
  high.sort((a, b) => a - b);
  expect(high.length).toBeGreaterThan(300);
  return high[Math.floor(0.99 * (high.length - 1))] ?? 0;
}

test.each([
  ['human', HUMAN_BUST, humanCardHair(HUMAN_BUST, 0), humanCardHair(HUMAN_BUST, 1)],
  ['elf', ELF_BUST, elfCardHair(ELF_BUST, 0, () => 1), elfCardHair(ELF_BUST, 1, () => 1)],
] as const)(
  'D1418: the %s’s locks stand no higher at LOD1 than at LOD0',
  (_, bust, near, mid) => {
    if (!bust.skull) throw new Error('a skull bust');
    const from = skullLandmarks(skullOf(bust.skull, bust.spec)).euryon[2] + 0.04;
    const [n, m] = [standing(near, 0, from), standing(mid, 1, from)];
    expect(m).toBeLessThan(1.15 * n);
  },
  120_000,
);

test.each(['human', 'elf', 'dwarf'] as const)(
  'D1418: the locks of the %s of the race faces stand no higher at LOD1 than at LOD0',
  (name) => {
    const b = CHARACTERS[name];
    const head = faceHead(b.character, createRng(1));
    const form = torsoForm(head, b.character.race.body.shoulders, b.outfit.inset);
    const from = head.map(LEFT.earTop)[2] + 0.08 * head.scale;
    const [near, mid] = ([0, 1] as const).map((lod) => {
      const hair = hairSculpt(head, b.hair, lod);
      const style = hair && bustCards(head, b, hair, form, lod);
      if (!style) throw new Error('no cards');
      return standing(style, lod, from);
    });
    expect(mid).toBeLessThan(1.15 * (near ?? 0));
  },
  120_000,
);
