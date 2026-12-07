import { describe, expect, it } from 'bun:test';
import {
  type CadEvidence,
  type CompiledAsset,
  compile,
  defineAsset,
  dmath,
  type Mesh,
  merge,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { cad } from './cad.ts';
import { withCad } from './cad-fixtures.ts';
import { solidCensus } from './cad-mesh.ts';

const c: [number, number, number] = [0.5, 0.5, 0.5];
const cube = (size = 1, at: [number, number, number] = [0, 0, 0]): Mesh =>
  box({ size: [size, size, size], at, color: c });
const ok: CadEvidence = { lod: 0, chord: 1e-4, deviation: 0.8e-4 };

const inward = (m: Mesh): Mesh => {
  const indices = new Uint32Array(m.indices);
  for (let t = 0; t < indices.length; t += 3)
    [indices[t + 1], indices[t + 2]] = [indices[t + 2] ?? 0, indices[t + 1] ?? 0];
  return { ...m, indices };
};

const raw = (P: number[], I: number[]): Mesh => {
  const v = P.length / 3;
  return {
    positions: new Float32Array(P),
    normals: new Float32Array(v * 3),
    uvs: new Float32Array(v * 2),
    colors: new Float32Array(v * 3).fill(0.5),
    indices: new Uint32Array(I),
  };
};

function asset(mesh: Mesh, e: CadEvidence = ok): CompiledAsset {
  const a = compile(
    defineAsset({
      name: 'cad_solid_fixture',
      kind: 'prop',
      budget: { triangles: [99999, 99999, 99999] },
      build: (ctx) => ctx.part('flange', mesh),
    }),
    { lod: 0 },
  );
  return withCad(a, e);
}

const codes = (m: Mesh, e: CadEvidence = ok): string[] => cad(asset(m, e)).map((f) => f.code);

/** A 1 m square panel in the plane z = slope·y through the origin, its grid shifted by `dx`, `dy`,
 *  `k`×`k` quads (2k² triangles), facing +z or −z. */
function panel(k: number, slope: number, up: boolean, dx: number, dy: number): Mesh {
  const P: number[] = [];
  const I: number[] = [];
  for (let j = 0; j <= k; j++)
    for (let i = 0; i <= k; i++) {
      const [x, y] = [i / k - 0.5 + dx, j / k - 0.5 + dy];
      P.push(x, y, slope * y);
    }
  const at = (i: number, j: number): number => j * (k + 1) + i;
  for (let j = 0; j < k; j++)
    for (let i = 0; i < k; i++) {
      const [a, b, d, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (up) I.push(a, b, d, a, d, e);
      else I.push(a, d, b, a, e, d);
    }
  return raw(P, I);
}

/** A cone of `n` segments: an apex fan over a base fan (2n triangles), wound outward. */
function cone(n: number): Mesh {
  const P = [0, 0, 0, 0, 0, 1];
  const I: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    P.push(dmath.cos(a), dmath.sin(a), 0);
  }
  for (let i = 0; i < n; i++) I.push(0, 2 + ((i + 1) % n), 2 + i, 1, 2 + i, 2 + ((i + 1) % n));
  return raw(P, I);
}

describe('qa cad: solids that pass the edge census', () => {
  it('fails two outward cubes touching only at a corner: a non-manifold vertex', () => {
    const m = merge([cube(), cube(1, [1, 1, 1])]);
    const s = solidCensus(m);
    expect([s.open, s.nonManifold, s.reversed, s.pinched]).toEqual([0, 0, 0, 1]);
    const found = cad(asset(m));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_OPEN']);
    expect(found[0]?.message).toContain('1 non-manifold vertex(es)');
  });

  it('fails two cubes offset by 0.5 m or 0.25 m: their side faces overlap in one plane', () => {
    for (const dx of [0.5, 0.25]) {
      const m = merge([cube(), cube(1, [dx, 0, 0])]);
      expect(codes(m)).toEqual(['T3D_CAD_SELF_INTERSECT']);
    }
  });

  it('fails two cubes face to face (a zero-thickness wall), passes them a gap apart', () => {
    expect(codes(merge([cube(), cube(1, [1, 0.25, 0.25])]))).toEqual(['T3D_CAD_SELF_INTERSECT']);
    expect(codes(merge([cube(), cube(1, [1.001, 0.25, 0.25])]))).toEqual([]);
  });

  it('fails panels a few µrad apart that cross across their extent', () => {
    // 32 triangles each: each panel is a plane group of its own in the tree (cad-tree.ts). The grids
    // are shifted so the line where they cross (y = 0) runs inside rows, not along edges.
    const m = merge([panel(4, 0, true, 0, 0.05), panel(4, 1 / 32768, false, 0.1, 0.1)]);
    expect(solidCensus(m).crossings.count).toBeGreaterThan(0);
  });

  it('fails two triangles that share a corner and cross beyond it', () => {
    const m = raw([0, 0, 0, 2, 0, 0, 0, 2, 0, 0.5, 0.5, -1, 0.5, 0.5, 1], [0, 1, 2, 0, 3, 4]);
    expect(solidCensus(m).crossings.count).toBe(1);
    const apart = raw(
      [0, 0, 0, 2, 0, 0, 0, 2, 0, -0.5, -0.5, -1, -0.5, -0.5, 1],
      [0, 1, 2, 0, 3, 4],
    );
    expect(solidCensus(apart).crossings.count).toBe(0);
  });

  it('fails an inward cube beside an outward one even though the volumes sum positive', () => {
    const m = merge([cube(2), inward(cube(1, [3, 0, 0]))]);
    expect(solidCensus(m).volume).toBeCloseTo(7, 5);
    const found = cad(asset(m));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_WINDING']);
    expect(found[0]?.message).toContain('1 of 2 closed shells are inside out');
  });

  it('passes a cavity wound inward inside a body; fails it wound outward', () => {
    // box() stands on z = 0: lift the inner cube clear of the outer floor.
    expect(codes(merge([cube(2), inward(cube(1, [0, 0, 0.5]))]))).toEqual([]);
    expect(codes(merge([cube(2), cube(1, [0, 0, 0.5])]))).toEqual(['T3D_CAD_WINDING']);
  });

  it('passes separate outward bodies (a pattern of solids)', () => {
    expect(codes(merge([cube(), cube(1, [2, 0, 0]), cube(1, [0, 2, 0])]))).toEqual([]);
  });

  it('fails an infinite chord or deviation', () => {
    expect(codes(cube(), { lod: 0, chord: Infinity, deviation: Infinity })).toEqual([
      'T3D_CAD_DEVIATION',
    ]);
    expect(codes(cube(), { lod: 0, chord: Infinity, deviation: 1e-4 })).toEqual([
      'T3D_CAD_DEVIATION',
    ]);
  });

  it('walks a 30k-triangle cone without pairing its apex fan (cad-hub.ts)', () => {
    const s = solidCensus(cone(15000));
    expect([s.open, s.pinched, s.reversed, s.inverted, s.crossings.count]).toEqual([0, 0, 0, 0, 0]);
  });
});
