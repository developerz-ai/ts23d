// What names a part survives at LOD2. Failure first: far off the chair was a stool with two posts, the
// window a hole with glass in it, the crate a carton and the panelled door a slab.

import { expect, it } from 'bun:test';
import { type BuildContext, defineAsset } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { casement_window, crate, panel_door, seat } from './index.ts';

const far = defineAsset({
  name: 'far_parts',
  kind: 'prop',
  budget: { triangles: [20000, 6000, 1500] },
  build(ctx: BuildContext) {
    seat(ctx, 'chair', {}, { at: [0, 0, 0] });
    casement_window(ctx, 'window', {}, { at: [0, 2, 0.5] });
    crate(ctx, 'crate', {}, { at: [0, 4, 0] });
    panel_door(ctx, 'door', { swing: false }, { at: [0, 6, 0] });
  },
});
const mesh = (name: string) => {
  const found = compiled(far, 2).parts.find((p) => p.name === name)?.mesh;
  if (!found) throw new Error(`no ${name}`);
  return found;
};
const triangles = (name: string): number => mesh(name).indices.length / 3;

it('a chair keeps the top rail of its back', () => {
  // Seat, four legs and the rail.
  expect(triangles('chair')).toBe(6 * 12);
});

it('a window of two by three panes keeps its bars, and a crate the frame of its lid', () => {
  expect(triangles('window_sash')).toBe(3 * 12);
  expect(triangles('crate')).toBe(9 * 12);
});

it('a door keeps its six fields on both faces, a shade lighter than the leaf', () => {
  const { colors } = mesh('door_leaf');
  const greens = new Set<string>();
  for (let i = 0; i < colors.length; i += 3) greens.add((colors[i + 1] ?? 0).toFixed(4));
  expect(triangles('door_leaf')).toBeGreaterThanOrEqual(12 + 6 * 2 * 12);
  expect(greens.size).toBeGreaterThan(1);
});
