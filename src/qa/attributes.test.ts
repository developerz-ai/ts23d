import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, encodePng, type Mesh, merge } from '../core/index.ts';
import { stripRect } from '../material/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { duplicateTriangles, stripCrossing, unitNormals, uvRange } from './attributes.ts';
import { build, c, cube, flip, swapped } from './finding-fixtures.ts';

const scaled = (by: number): Float32Array => cube.normals.map((v) => v * by);
const drum = cylinder({ radius: 0.5, length: 1, segments: 128, color: c });

describe('normal-length', () => {
  it('flags normals left scaled, halved or zero, with the worst length', () => {
    expect(unitNormals(swapped({ ...cube, normals: scaled(2) }))[0]?.message).toContain(
      '2.000 long',
    );
    expect(unitNormals(swapped({ ...cube, normals: scaled(0.5) }))[0]?.message).toContain(
      '0.500 long',
    );
    expect(unitNormals(swapped({ ...cube, normals: scaled(0) }))[0]?.message).toContain(
      '0.000 long',
    );
  });

  it('tells to rebuild a zero normal, whose face may be sound', () => {
    const [f] = unitNormals(swapped({ ...cube, normals: scaled(0) }));
    expect(f?.fix).toContain('rebuild a zero one from its faces');
    expect(f?.fix).toContain('drop a face only when it has no area');
  });

  it('flags a single bad one, and none that no triangle uses', () => {
    const one = cube.normals.map((v, i) => (i < 3 ? 0 : v));
    expect(unitNormals(swapped({ ...cube, normals: one }))[0]?.message).toContain(
      '1 of 24 vertex normals',
    );
    const indices = cube.indices.filter(
      (_, i) => ![...cube.indices.subarray(i - (i % 3), i - (i % 3) + 3)].includes(0),
    );
    expect(unitNormals(swapped({ ...cube, normals: one, indices }))).toEqual([]);
  });

  it('leaves rounding alone, and a NaN to non-finite', () => {
    expect(unitNormals(swapped({ ...cube, normals: scaled(1.0005) }))).toEqual([]);
    const nan = cube.normals.map((v, i) => (i === 0 ? Number.NaN : v));
    expect(unitNormals(swapped({ ...cube, normals: nan }))).toEqual([]);
  });
});

describe('uv-range', () => {
  const v = (f: (v: number) => number): Mesh => ({
    ...cube,
    uvs: cube.uvs.map((x, i) => (i % 2 === 1 ? f(x) : x)),
  });

  it('flags V past either edge of the sheet', () => {
    expect(uvRange(swapped(v((x) => x + 7)))[0]?.message).toMatch(/V from 7\.\d+ to 7\.\d+/);
    expect(uvRange(swapped(v((x) => x - 1.5)))).toHaveLength(1);
  });

  it('shows a V that is only a little off', () => {
    const [f] = uvRange(swapped(v((x) => (x > 0.5 * stripRect('plain').v1 ? 1.004 : 0.99))));
    expect(f?.message).toContain('V from 0.990 to 1.004');
  });

  it('lets U tile, V reach the edge, and a part tile its own texture set', () => {
    const u = cube.uvs.map((x, i) => (i % 2 === 0 ? x * 40 : x));
    expect(uvRange(swapped({ ...cube, uvs: u }))).toEqual([]);
    const top = stripRect('plain').v1;
    expect(uvRange(swapped(v((x) => (x > 0.5 * top ? 1 : 0))))).toEqual([]);
    const albedo = encodePng(4, 4, new Uint8Array(64).fill(128));
    const own = compile(
      defineAsset({
        name: 'own',
        kind: 'prop',
        budget: { triangles: [99, 99, 99], textureSets: { count: 1, size: 1024 } },
        build: (ctx) =>
          ctx.part(
            'body',
            v((x) => 3 + x),
            { textures: { name: 'own', albedo } },
          ),
      }),
    );
    expect(uvRange(own)).toEqual([]);
    expect(uvRange(swapped(v((x) => 3 + x)))).toHaveLength(1);
  });
});

describe('strip-crossing', () => {
  const steel = stripRect('steel_painted');
  const plain = stripRect('plain');
  /** The cube's V (on `plain`, both edges included) as `f` moves it. */
  const moved = (f: (v: number) => number): Mesh => ({
    ...cube,
    uvs: cube.uvs.map((x, i) => (i % 2 === 1 ? f(x) : x)),
  });

  it('flags a remap that leaves the corners on a shared edge behind', () => {
    // Told vertex by vertex, V = plain.v1 reads as the next strip and stays where it was.
    const [f] = stripCrossing(swapped(moved((v) => (v < plain.v1 ? v + steel.v0 : v))));
    expect(f?.code).toBe('T3D_QA_STRIP_CROSSING');
    expect(f?.message).toContain('of 12 triangles');
  });

  it('passes a strip used from edge to edge, moved whole, and any stretch of U', () => {
    expect(stripCrossing(swapped(cube))).toEqual([]);
    expect(stripCrossing(swapped(moved((v) => v + steel.v0)))).toEqual([]);
    const u = cube.uvs.map((x, i) => (i % 2 === 0 ? x * 40 : x));
    expect(stripCrossing(swapped({ ...cube, uvs: u }))).toEqual([]);
  });

  it('reads a V a hair off the sheet as its edge, as `uv-range` does', () => {
    const below = swapped(moved((v) => (v > 0.5 * plain.v1 ? 0.5 * plain.v1 : -0.03 * plain.v1)));
    expect(uvRange(below)).toEqual([]);
    expect(stripCrossing(below)).toEqual([]);
  });

  it('flags a triangle that runs from a strip into the cells', () => {
    const [f] = stripCrossing(swapped(moved((v) => (v > 0.5 * plain.v1 ? 0.9 : v))));
    expect(f?.message).toContain('of 12 triangles');
  });

  it('judges neither a cell, 4 strips high, nor a texture set of the part', () => {
    expect(stripCrossing(swapped(moved((v) => 0.875 + (v / plain.v1) * 0.0625)))).toEqual([]);
    const a = swapped(moved((v) => (v / plain.v1) * 0.8));
    expect(stripCrossing(a)).toHaveLength(1);
    const albedo = encodePng(4, 4, new Uint8Array(64).fill(128));
    const own = a.parts.map((p) => ({ ...p, textures: { name: 'own', albedo } }));
    expect(stripCrossing({ ...a, parts: own })).toEqual([]);
  });
});

describe('duplicate-triangles', () => {
  it('flags a body merged twice and a face drawn twice', () => {
    const twice = duplicateTriangles(build([['body', merge([cube, cube])]]));
    expect(twice[0]?.message).toContain('12 of 24 triangles');
    const indices = Uint32Array.from([...cube.indices, ...cube.indices.subarray(0, 6)]);
    expect(duplicateTriangles(swapped({ ...cube, indices }))[0]?.message).toContain(
      '2 of 14 triangles',
    );
  });

  it('finds the copy whichever corner its triangles start at', () => {
    const turned = cube.indices.map((_, i) => cube.indices[i - (i % 3) + ((i + 1) % 3)] ?? 0);
    const indices = Uint32Array.from([...cube.indices, ...turned]);
    expect(duplicateTriangles(swapped({ ...cube, indices }))).toHaveLength(1);
  });

  it('counts no layer of a stack or a roll as its neighbour, however thin', () => {
    const sheet = (z: number): Mesh =>
      box({ size: [0.21, 0.297, 0.00008], at: [0, 0, z], color: c });
    const ream = Array.from({ length: 60 }, (_, i) => sheet(i * 0.00008));
    expect(duplicateTriangles(build([['ream', merge(ream)]]))).toEqual([]);
    const twice = merge([...ream, ...ream.slice(0, 10)]);
    expect(duplicateTriangles(build([['ream', twice]]))[0]?.message).toContain('120 of 840');
  });

  it('tells two sheets 0.04 mm apart from one drawn twice, near the origin and 10 m from it', () => {
    const sheet = (x: number, z: number): Mesh => ({
      ...cube,
      positions: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0], (v, i) =>
        i % 3 === 0 ? v + x : i % 3 === 2 ? z : v,
      ),
      normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array(6),
      colors: new Float32Array(9).fill(0.5),
      indices: new Uint32Array([0, 1, 2]),
    });
    for (const x of [0, 10]) {
      expect(duplicateTriangles(build([['pair', merge([sheet(x, 0), sheet(x, 4e-5)])]]))).toEqual(
        [],
      );
      expect(duplicateTriangles(build([['pair', merge([sheet(x, 0), sheet(x, 2e-5)])]]))).toEqual(
        [],
      );
      const [f] = duplicateTriangles(build([['pair', merge([sheet(x, 1), sheet(x, 1)])]]));
      expect(f?.message).toContain('1 of 2 triangles lie on another');
    }
  });

  it("still finds a copy beside a NaN, which is non-finite's to report", () => {
    const twice = merge([cube, cube]);
    const positions = Float32Array.from(twice.positions, (v, i) => (i === 0 ? Number.NaN : v));
    expect(duplicateTriangles(swapped({ ...twice, positions }))).toHaveLength(1);
  });

  it('lets a two-sided card be, and a stray coincidence in a big mesh', () => {
    expect(duplicateTriangles(build([['card', merge([cube, flip(cube)])]]))).toEqual([]);
    const one = {
      ...drum,
      indices: Uint32Array.from([...drum.indices, ...drum.indices.slice(0, 3)]),
    };
    expect(duplicateTriangles(build([['drum', one]]))).toEqual([]);
  });
});
