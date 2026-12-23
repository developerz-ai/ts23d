// Which surface a pixel belongs to: the nearest front, unless a back stands before it; of several
// backs an undeclared one, for the eye looks through them all. Wherever the asset stands.

import { describe, expect, it } from 'bun:test';
import { planar } from '../primitives/index.ts';
import { compile, defineAsset, type PartOptions } from './asset.ts';
import { type BackMap, backMap, SHEET_EYES } from './backs.ts';
import type { Mesh } from './mesh.ts';
import type { Vec3 } from './vec.ts';

const color: Vec3 = [0.5, 0.5, 0.5];
const FLAT: readonly Vec3[] = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
];
const up = planar({ points: [...FLAT], color });
const down = planar({ points: FLAT.toReversed(), color });
/** The view `label` of the parts in this order; 'said' is declared open. */
const seen = (
  label: string,
  parts: readonly (readonly [string, Mesh, PartOptions?])[],
): BackMap => {
  const eye = SHEET_EYES.find((e) => e.label === label);
  if (!eye) throw new Error(`no eye ${label}`);
  const asset = compile(
    defineAsset({
      name: 'pair',
      kind: 'prop',
      budget: { triangles: [99, 99, 99] },
      gaps: [{ parts: ['said'], why: 'the next module stands here', open: true }],
      build(ctx) {
        for (const [name, mesh, o] of parts) ctx.part(name, mesh, o);
      },
    }),
  );
  return backMap(asset, eye);
};

describe('the surface a pixel belongs to', () => {
  it('is an undeclared back, though one that is declared open stands before it', () => {
    for (const z of [0.5, 0, -0.5]) {
      const m = seen('TOP', [
        ['said', down, { at: [0, 0, z] }],
        ['plain', down],
      ]);
      expect([z, m.share]).toEqual([z, 1]);
      expect(m.parts.map((p) => p.part)).toEqual(['plain']);
    }
    // A front between them hides it.
    const floor = seen('TOP', [
      ['said', down, { at: [0, 0, 0.5] }],
      ['plain', down],
      ['floor', up, { at: [0, 0, 0.2] }],
    ]);
    expect(floor.share).toBe(0);
    expect(floor.parts.map((p) => p.part)).toEqual(['said']);
  });

  it('is the undeclared of two in one place, on a slant that no 32-bit depth hits', () => {
    // On 5x − 4y + 3z = 5, square to the way the eye looks.
    const slant = planar({
      points: [
        [1, 0, 0],
        [0, -1.25, 0],
        [-0.6, -1.25, 1],
        [0.4, 0, 1],
      ],
      color,
    });
    const back: Mesh = { ...slant, indices: slant.indices.toReversed() };
    const share = (m: Mesh, names: readonly string[]): number =>
      seen(
        '3/4 FRONT',
        names.map((n) => [n, m] as const),
      ).share;
    const turned = share(slant, ['plain']) > 0 ? slant : back;
    expect(share(turned, ['plain', 'said'])).toBe(1);
    expect(share(turned, ['said', 'plain'])).toBe(1);
  });

  it('is told the same a kilometre from the origin', () => {
    for (const z of [0, 1000, -1000]) {
      const m = seen('TOP', [
        ['floor', up, { at: [0, 0, z] }],
        ['plate', down, { at: [0, 0, z + 5e-5] }],
      ]);
      expect([z, m.share]).toEqual([z, 1]);
      const [x, y, at] = m.parts[0]?.at ?? [];
      expect([x, y].every((v) => v !== undefined && v > 0 && v < 1)).toBe(true);
      expect(at).toBeCloseTo(z, 3);
      // The two sides of one sheet are in one place there too.
      const sheet = planar({ points: FLAT.map(([a, b]): Vec3 => [a, b, z + a / 3]), color });
      const both: Mesh = {
        ...sheet,
        indices: Uint32Array.from([...sheet.indices, ...sheet.indices.toReversed()]),
      };
      for (const { label } of SHEET_EYES) expect(seen(label, [['sheet', both]]).share).toBe(0);
    }
  });
});
