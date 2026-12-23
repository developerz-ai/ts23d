// D1317: wear sits where its cause is. Failure first: a stain on a ring whose next ring is half a metre
// off ran down the whole shaft of the lamp.

import { expect, it } from 'bun:test';
import type { Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { HYDRANT } from './hydrant.ts';
import { IN } from './inches.ts';
import { BLACK } from './materials.ts';
import { fire_hydrant, street_lamp } from './street_furniture.ts';

/** The colours of the vertices of `part` that `here` picks, linear. */
function coloursOf(
  asset: typeof street_lamp,
  part: string,
  here: (p: Vec3) => boolean,
): readonly Vec3[] {
  const m = compiled(asset, 0).parts.find((p) => p.name === part)?.mesh;
  if (!m) throw new Error(`no ${part}`);
  const at = (a: ArrayLike<number>, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  const found = Array.from({ length: m.positions.length / 3 }, (_, i) => i)
    .filter((i) => here(at(m.positions, i)))
    .map((i) => at(m.colors, i));
  expect(found.length).toBeGreaterThan(8);
  return found;
}
const mean = (of: readonly Vec3[], k: number): number =>
  of.reduce((sum, c) => sum + (c[k] ?? 0), 0) / of.length;

it('the plain shafts of the lamp keep their paint, the joints below them rust', () => {
  const shaft = coloursOf(street_lamp, 'post', (p) => p[2] > 9.8 * IN && p[2] < 35.8 * IN);
  expect(mean(shaft, 0)).toBeLessThan(BLACK[0] * 1.5);
  const wreath = coloursOf(street_lamp, 'post', (p) => p[2] > 38 * IN && p[2] < 39.2 * IN);
  expect(mean(wreath, 0)).toBeGreaterThan(BLACK[0] * 2);
  expect(mean(wreath, 0)).toBeGreaterThan(mean(wreath, 2) * 2);
});

it('the wrench bares the cap nuts of the hydrant, and nobody touches the caps behind them', () => {
  const nuts = coloursOf(fire_hydrant, 'caps', (p) => p[0] > HYDRANT.steamer - 0.01);
  expect(mean(nuts, 0)).toBeGreaterThan(BLACK[0] * 4);
  const top = coloursOf(
    fire_hydrant,
    'caps',
    (p) => p[0] > 5 * IN && p[0] < 6.4 * IN && p[2] > HYDRANT.outletZ + 0.05,
  );
  expect(mean(top, 0)).toBeLessThan(mean(nuts, 0) / 2);
});
