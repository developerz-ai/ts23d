import { describe, expect, it } from 'bun:test';
import type { CadEvidence } from '../core/index.ts';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  dmath,
  type Lod,
  type Mesh,
  merge,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { cad, DEVIATION_SLACK } from './cad.ts';
import { withCad } from './cad-fixtures.ts';
import { solidCensus } from './cad-mesh.ts';
import { runQa } from './gates.ts';
import { crossingPairs, weldIds } from './self-intersect.ts';

const c: [number, number, number] = [0.5, 0.5, 0.5];
const cube = (): Mesh => box({ size: [1, 1, 1], color: c });
const ok = (lod: Lod = 0): CadEvidence => ({ lod, chord: 1e-4, deviation: 0.8e-4, key: 'abc123' });

/** One part (`flange`), CAD-tagged with `e` unless `e` is null, compiled at `lod`. */
function asset(mesh: Mesh, e: CadEvidence | null = ok(), lod: Lod = 0): CompiledAsset {
  const a = compile(
    defineAsset({
      name: 'cad_fixture',
      kind: 'prop',
      budget: { triangles: [99999, 99999, 99999] },
      build: (ctx) => ctx.part('flange', mesh),
    }),
    { lod },
  );
  return e ? withCad(a, e) : a;
}

const codes = (a: CompiledAsset): string[] => cad(a).map((f) => f.code);

const flipTriangle = (m: Mesh, t: number): Mesh => {
  const indices = new Uint32Array(m.indices);
  [indices[t * 3 + 1], indices[t * 3 + 2]] = [indices[t * 3 + 2] ?? 0, indices[t * 3 + 1] ?? 0];
  return { ...m, indices };
};

/** A fan-capped cylinder of `n` segments (4n triangles), wound outward, as a kernel writes one. */
function fanCylinder(n: number, r: number, h: number): Mesh {
  const P = [0, 0, 0, 0, 0, h];
  const I: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    P.push(r * dmath.cos(a), r * dmath.sin(a), 0, r * dmath.cos(a), r * dmath.sin(a), h);
  }
  for (let i = 0; i < n; i++) {
    const [b0, b1] = [2 + 2 * i, 2 + 2 * ((i + 1) % n)];
    I.push(0, b1, b0, 1, b0 + 1, b1 + 1, b0, b1, b1 + 1, b0, b1 + 1, b0 + 1);
  }
  const v = P.length / 3;
  return {
    positions: new Float32Array(P),
    normals: new Float32Array(v * 3),
    uvs: new Float32Array(v * 2),
    colors: new Float32Array(v * 3).fill(0.5),
    indices: new Uint32Array(I),
  };
}

describe('qa cad', () => {
  it('fails a solid with one triangle deleted: T3D_CAD_OPEN, nothing else', () => {
    const m = cube();
    const found = cad(asset({ ...m, indices: m.indices.slice(3) }));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_OPEN']);
    expect(found[0]?.message).toContain('3 open edge(s)');
    expect(found[0]?.fix).toContain('zero-thickness face, a failed boolean');
  });

  it('fails two interpenetrating boxes merged into one shell: T3D_CAD_SELF_INTERSECT', () => {
    const m = merge([cube(), box({ size: [1, 1, 1], at: [0.4, 0.3, 0.2], color: c })]);
    const found = cad(asset(m));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_SELF_INTERSECT']);
    expect(found[0]?.message).toMatch(
      /\d+ triangle pair\(s\) cross or overlap in one plane, the first near \[/,
    );
  });

  it('fails a deviation twice the chord: T3D_CAD_DEVIATION', () => {
    const found = cad(asset(cube(), { lod: 0, chord: 1e-4, deviation: 2e-4, key: 'abc123' }));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_DEVIATION']);
    expect(found[0]?.message).toContain(
      'deviates 0.200 mm from the solid; chord tolerance 0.100 mm',
    );
    expect(found[0]?.fix).toContain('cad job abc123');
  });

  it('fails a deviation that is not a number, a chord ≤ 0 and another LOD’s evidence', () => {
    expect(codes(asset(cube(), { lod: 0, chord: 1e-4, deviation: Number.NaN }))).toEqual([
      'T3D_CAD_DEVIATION',
    ]);
    expect(codes(asset(cube(), { lod: 0, chord: 0, deviation: 0 }))).toEqual(['T3D_CAD_DEVIATION']);
    const wrong = cad(asset(cube(), ok(0), 2));
    expect(wrong.map((f) => f.code)).toEqual(['T3D_CAD_DEVIATION']);
    expect(wrong[0]?.message).toContain('LOD0 evidence at LOD2');
  });

  it('fails a deviation just above the 5 % slack', () => {
    const over = { lod: 1 as const, chord: 1e-3, deviation: 1e-3 * DEVIATION_SLACK * 1.001 };
    expect(codes(asset(cube(), over, 1))).toEqual(['T3D_CAD_DEVIATION']);
  });

  it('passes a deviation within the 5 % slack', () => {
    expect(
      codes(asset(cube(), { lod: 1, chord: 1e-3, deviation: 1e-3 * DEVIATION_SLACK }, 1)),
    ).toEqual([]);
  });

  it('fails one flipped triangle: T3D_CAD_WINDING, not open', () => {
    const found = cad(asset(flipTriangle(cube(), 4)));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_WINDING']);
    expect(found[0]?.message).toContain('3 edge(s) are walked the same way');
  });

  it('fails a closed shell turned inside out: T3D_CAD_WINDING', () => {
    let m = cube();
    for (let t = 0; t < m.indices.length / 3; t++) m = flipTriangle(m, t);
    const found = cad(asset(m));
    expect(found.map((f) => f.code)).toEqual(['T3D_CAD_WINDING']);
    expect(found[0]?.message).toContain('inside out');
  });

  it('fails a CAD part with no triangles', () => {
    expect(codes(asset({ ...cube(), indices: new Uint32Array(0) }))).toEqual(['T3D_CAD_OPEN']);
  });

  it('passes a clean closed box', () => {
    expect(cad(asset(cube()))).toEqual([]);
    expect(solidCensus(cube()).volume).toBeCloseTo(1, 6);
  });

  it('never checks parts without CAD evidence', () => {
    const m = cube();
    const broken = merge([
      { ...m, indices: m.indices.slice(3) },
      box({ size: [1, 1, 1], at: [0.4, 0, 0], color: c }),
    ]);
    expect(cad(asset(broken, null))).toEqual([]);
  });

  it('runs in the default gates', () => {
    const m = cube();
    expect(runQa(asset(cube())).filter((f) => f.gate === 'cad')).toEqual([]);
    expect(runQa(asset({ ...m, indices: m.indices.slice(3) })).map((f) => f.code)).toContain(
      'T3D_CAD_OPEN',
    );
  });

  it('counts the crossings crossingPairs counts', () => {
    const m = merge([cube(), box({ size: [1, 1, 1], at: [0.4, 0.3, 0.2], color: c })]);
    const all = Array.from({ length: m.indices.length / 3 }, (_, t) => t);
    const grid = crossingPairs(m.positions, m.indices, all, weldIds(m.positions));
    expect(grid).toBeGreaterThan(0);
    expect(solidCensus(m).crossings.count).toBe(grid);
  });

  it('walks a 30k-triangle fan-capped cylinder without pairing its fans', () => {
    const m = fanCylinder(7500, 1, 0.01);
    const s = solidCensus(m);
    expect([s.open, s.nonManifold, s.reversed, s.crossings.count]).toEqual([0, 0, 0, 0]);
    expect(s.volume).toBeGreaterThan(0);
  });
});
