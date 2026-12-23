// Failure first: a hair card was drawn whole into the depth that ambient occlusion reads, and the head had a
// grey rectangle beside its ear.

import { afterAll, expect, it } from 'bun:test';

// three.js mints every object's UUID from Math.random, which the test preload seals: it is replaced for
// this file, and three is imported only after that.
const sealed = Math.random;
let tick = 0;
Math.random = () => (tick++ % 997) / 997;
afterAll(() => {
  Math.random = sealed;
});
const { Group, Mesh, MeshStandardMaterial } = await import('three');
const { withoutCutouts } = await import('./cutouts.ts');

const card = new Mesh(undefined, new MeshStandardMaterial({ alphaTest: 0.5 }));
const skin = new Mesh(undefined, new MeshStandardMaterial());
/** A part that hangs from the card: an ear ring in the hair. */
const ring = new Mesh(undefined, new MeshStandardMaterial());
card.add(ring);
const scene = new Group().add(card, skin);
const drawn = (): boolean[] => [card, skin, ring].map((m) => m.visible && m.layers.isEnabled(0));

it('takes the masked mesh alone out of the picture, and brings it back', () => {
  expect(drawn()).toEqual([true, true, true]);
  let during: boolean[] = [];
  withoutCutouts(scene, () => {
    during = drawn();
  });
  expect(during).toEqual([false, true, true]);
  expect(drawn()).toEqual([true, true, true]);
});

it('brings it back when the drawing throws', () => {
  expect(() =>
    withoutCutouts(scene, () => {
      throw new Error('lost context');
    }),
  ).toThrow('lost context');
  expect(drawn()).toEqual([true, true, true]);
});
