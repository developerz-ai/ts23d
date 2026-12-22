// A mesh is a value once it is handed over: every array of it counts, wherever the edit happens,
// and checking it costs one pass however many parts share it.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset } from './asset.ts';
import { definePart } from './define-part.ts';
import type { Mesh } from './mesh.ts';
import { MeshLedger, meshStamp } from './mesh-check.ts';
import { said, tile, wrong } from './wrong-fixtures.ts';

/** A tile on one bone with a morph target. */
const skinned = (): Mesh => ({
  ...tile(),
  joints: new Uint16Array(16),
  weights: Float32Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
  morphs: [{ name: 'puff', positions: new Float32Array(12) }],
});
const poke = (a: Float32Array | Uint16Array | undefined): void => {
  if (a) a[1] = 1;
};

describe('an edit after ctx.part is refused', () => {
  const edits: readonly (readonly [string, (m: Mesh) => void])[] = [
    ['joints', (m) => poke(m.joints)],
    ['weights', (m) => poke(m.weights)],
    ['a morph delta', (m) => poke(m.morphs?.[0]?.positions)],
    ['positions', (m) => poke(m.positions)],
  ];
  it.each(edits)('%s', (_, edit) => {
    expect(
      wrong((ctx) => {
        const m = skinned();
        ctx.part('hide', m);
        edit(m);
      }),
    ).toMatch(/mesh of part 'hide' in 'probe' was edited.*\| .*normals: mesh\.normals\.slice\(\)/);
  });
});

describe('a mesh without its arrays', () => {
  it('says which one is missing, positions too', () => {
    const bare = { ...tile(), positions: undefined };
    expect(wrong((ctx) => ctx.part('a', bare))).toMatch(/has no positions \|/);
  });
  it('names a skin or a morph target that is not one', () => {
    const add = (more: object) => wrong((ctx) => ctx.part('a', { ...tile(), ...more } as Mesh));
    for (const morphs of [[null], new Array(1)])
      expect(add({ morphs })).toMatch(/has morphs that are not a list/);
    expect(add({ joints: [0, 0, 0, 0] })).toMatch(/has joints that are not a Uint16Array/);
    expect(add({ weights: [1, 0, 0, 0] })).toMatch(/has weights that are not a Float32Array/);
  });
});

describe("a definePart's cached mesh", () => {
  const plate = () =>
    definePart({ name: 'plate', description: 'test', params: { size: 1 }, build: () => tile() });
  const edited = /the mesh of part 'plate' was edited/;

  it('refuses an edit made outside a build, in the next build and in the next call', () => {
    const a = plate();
    poke(a.mesh().positions);
    expect(wrong((ctx) => ctx.part('a', a.mesh()))).toMatch(edited);
    expect(said(() => a.mesh())).toMatch(edited);
    const b = plate();
    poke(b.pieces()[0]?.mesh?.normals);
    const asset = defineAsset({
      name: 'crate',
      kind: 'prop',
      budget: { triangles: [9, 9, 9] },
      build: (ctx) => b(ctx, 'plate_0', {}, { place: { at: [0, 0, 1] } }),
    });
    expect(said(() => compile(asset))).toMatch(edited);
  });

  it('is checked like any mesh when it becomes a part', () => {
    const nan = definePart({
      name: 'nan_plate',
      description: 'test',
      params: {},
      build: () => ({ ...tile(), positions: new Float32Array(12).fill(Number.NaN) }),
    });
    expect(wrong((ctx) => ctx.part('a', nan.mesh()))).toMatch(/has NaN in positions/);
  });

  it('may be used again and again, inside a build and outside', () => {
    const a = plate();
    a.mesh();
    expect(
      wrong((ctx) => {
        for (let i = 0; i < 3; i++) ctx.part(`p_${i}`, a.mesh());
      }),
    ).toBe('none');
    expect(said(() => a.mesh())).toBe('none');
  });
});

describe('the ledger', () => {
  it('reads a mesh once per build however many parts share it, and once more at the end', () => {
    const m = tile();
    let reads = 0;
    const counted = new Proxy(m, {
      get(target, key) {
        if (key === 'indices') reads++;
        return Reflect.get(target, key);
      },
    });
    meshStamp(counted);
    const perPass = reads;
    const ledger = new MeshLedger('probe');
    ledger.add('p_0', counted);
    const first = reads;
    for (let i = 1; i < 100; i++) ledger.add(`p_${i}`, counted);
    expect(reads).toBe(first);
    ledger.settle();
    expect(reads).toBe(first + perPass);
  });
});
