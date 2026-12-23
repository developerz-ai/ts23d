// The recipes gate's second build, beside other recipes' materials: it finds an asset that reads
// what else the process defined, and leaves nothing behind.

import { afterAll, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh } from '../../src/core/index.ts';
import {
  builtinMaterialsOnly,
  CREATURE_MATERIALS,
  defineMaterial,
} from '../../src/material/index.ts';
import { customIds, customIndex } from '../../src/material/slots.ts';
import { box } from '../../src/primitives/index.ts';
import { unsteady } from './recipe-gate.ts';
import { amongStrangers, lateMaterials, rowClashes } from './strangers.ts';

afterAll(builtinMaterialsOnly());

const crate = (name: string, mesh: () => Mesh) =>
  defineAsset({
    name,
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', mesh()),
  });
const plain = (strip?: Parameters<typeof box>[0]['strip']): Mesh =>
  box({ size: [1, 1, 1], color: [1, 1, 1], ...(strip ? { strip } : {}) });
const wrong = (name: string, mesh: () => Mesh): string[] => {
  const asset = crate(name, mesh);
  return unsteady(asset, compile(asset, { lod: 2 }), 'x.ts').map((v) => v.message);
};
const granite = defineMaterial({ id: 'strangers_granite', roughness: 0.9, row: 4 });

it('fails an asset that wears whatever the process defined on a row (D299)', () => {
  const onRow4 = (): Mesh => plain(customIds().find((id) => customIndex(id) === 4) as 'oak');
  expect(wrong('looks_up', onRow4)).toEqual([
    "looks_up LOD2 maps onto [strangers_granite] alone and onto [another_recipes_row_4] beside other recipes' materials",
  ]);
});

it('fails an asset whose bytes follow what the process defined', () => {
  const sized = (): Mesh => box({ size: [1, 1, customIds().length], color: [1, 1, 1] });
  expect(wrong('counts', sized)).toEqual(['counts LOD2 is not byte-deterministic']);
});

it('D1345: fails an asset whose mesh does not say what its UVs are mapped onto', () => {
  // As `restrip` did: UVs moved onto another strip, and nobody told.
  const moved = (): Mesh => {
    const { mapped: _, ...mesh } = plain(granite);
    return mesh;
  };
  const [why = ''] = wrong('mute', moved);
  expect(why).toStartWith('mute LOD2 does not build beside other recipes: ');
  expect(why).toContain("holds for 'strangers_granite'");
});

it('passes an asset with materials of its own, or none, and forgets the strangers', () => {
  const before = customIds();
  expect(wrong('own', () => plain(granite))).toEqual([]);
  expect(wrong('none', () => plain('oak'))).toEqual([]);
  expect(amongStrangers(() => customIds().length)).toBeGreaterThan(before.length);
  expect(customIds()).toEqual(before);
});

it('names a material that only building defines, but for the library’s own', () => {
  const [own, other] = [CREATURE_MATERIALS.fur_clumps.id, 'strangers_moss'];
  expect(lateMaterials(['strangers_granite'], ['strangers_granite', own, other])).toEqual([other]);
  expect(lateMaterials([other], [other])).toEqual([]);
});

it('fails: names two materials one asset holds on the same row, and nothing for one per row', () => {
  const rowOf = (id: string): number => ({ granite: 4, scales: 4, bark: 9 })[id] ?? -1;
  expect(rowClashes(['granite', 'bark', 'scales'], rowOf)).toEqual([
    "'granite' and 'scales' both hold row 4",
  ]);
  expect(rowClashes(['granite', 'bark'], rowOf)).toEqual([]);
});
