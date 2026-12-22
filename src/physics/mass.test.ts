import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  defineAsset,
  type Mesh,
  type Part,
  quatRotate,
} from '../core/index.ts';
import { defineMaterial, stripRect } from '../material/index.ts';
import { boxMesh, cylinderMesh } from './fixtures.ts';
import { massProperties } from './mass.ts';

const part = (name: string, mesh: Mesh, extra: Partial<Part> = {}): Part => ({
  name,
  mesh,
  at: [0, 0, 0],
  parent: null,
  yaw: 0,
  motion: null,
  ...extra,
});
const asset = (parts: Part[], extra: Partial<CompiledAsset> = {}): CompiledAsset => ({
  name: 'probe',
  kind: 'prop',
  lod: 0,
  budget: { triangles: [1e6, 1e6, 1e6] },
  real: null,
  checks: [],
  parts,
  ...extra,
});
const dropFace = (m: Mesh): Mesh => ({ ...m, indices: m.indices.slice(0, m.indices.length - 6) });
const flip = (m: Mesh): Mesh => {
  const indices = Uint32Array.from(m.indices);
  for (let i = 0; i < indices.length; i += 3)
    [indices[i + 1], indices[i + 2]] = [indices[i + 2] ?? 0, indices[i + 1] ?? 0];
  return { ...m, indices };
};

describe('massProperties', () => {
  it('flags an open shell and fills it (hull only where rays fall through the hole), not a meaningless signed sum', () => {
    const p = massProperties(
      asset([part('lid_missing', dropFace(boxMesh([1, 1, 1], [5, 0, 0], 'iron')))]),
    );
    expect(p.openShells).toBe(1);
    expect(p.mass).toBeCloseTo(7850, 3);
  });

  it('a unit iron cube weighs 7850 kg with its centre where it sits', () => {
    const p = massProperties(asset([part('cube', boxMesh([1, 1, 1], [0, 0, 0.5], 'iron'))]));
    expect(p.openShells).toBe(0);
    expect(p.parts[0]?.volume).toBeCloseTo(1, 6);
    expect(p.parts[0]?.strip).toBe('iron');
    expect(p.mass).toBeCloseTo(7850, 3);
    expect(p.centerOfMass[2]).toBeCloseTo(0.5, 6);
  });

  it('box inertia matches m/12·(b² + c²) on each axis', () => {
    const [a, b, c] = [2, 1, 0.5];
    const p = massProperties(asset([part('slab', boxMesh([a, b, c], [1, 2, 3], 'oak'))]));
    const m = 750 * a * b * c;
    expect(p.mass).toBeCloseTo(m, 3);
    expect(p.inertia[0][0]).toBeCloseTo((m / 12) * (b * b + c * c), 3);
    expect(p.inertia[1][1]).toBeCloseTo((m / 12) * (a * a + c * c), 3);
    expect(p.inertia[2][2]).toBeCloseTo((m / 12) * (a * a + b * b), 3);
    expect(Math.abs(p.inertia[0][1])).toBeLessThan(1e-6);
    expect(p.inertiaDiagonal[0]).toBeCloseTo((m / 12) * (a * a + b * b), 3);
  });

  it('an inside-out shell still counts positive mass', () => {
    const p = massProperties(asset([part('inv', flip(boxMesh([1, 1, 1], [0, 0, 0], 'iron')))]));
    expect(p.mass).toBeCloseTo(7850, 3);
    expect(p.parts[0]?.invertedShells).toBe(1);
  });

  it('a hollow shell weighs area × wall × density, capped at solid', () => {
    const hollow = massProperties(asset([part('tank', boxMesh([2, 2, 2], [0, 0, 0], 'iron'))]), {
      shell: 0.01,
    });
    expect(hollow.mass).toBeCloseTo(24 * 0.01 * 7850, 3);
    const thick = massProperties(
      asset([part('tank', boxMesh([2, 2, 2], [0, 0, 0], 'iron'), { shell: 5 })]),
    );
    expect(thick.mass).toBeCloseTo(8 * 7850, 3);
  });

  it('density overrides: per strip on the asset, per part on the part', () => {
    const m = boxMesh([1, 1, 1], [0, 0, 0], 'plain');
    expect(massProperties(asset([part('a', m)])).mass).toBeCloseTo(1000, 3);
    expect(massProperties(asset([part('a', m)]), { density: { plain: 7850 } }).mass).toBeCloseTo(
      7850,
      3,
    );
    expect(massProperties(asset([part('a', m, { density: 2400 })])).mass).toBeCloseTo(2400, 3);
  });

  it('a project material weighs its own density; one without weighs as water, whatever its row', () => {
    const steel = defineMaterial({ id: 'mass_steel', roughness: 0.5, row: 3, density: 7850 });
    const foam = defineMaterial({ id: 'mass_foam', roughness: 0.9, row: 4 });
    const cubes = compile(
      defineAsset({
        name: 'cubes',
        kind: 'prop',
        budget: { triangles: [24, 24, 24] },
        build: (ctx) => {
          ctx.part('steel', boxMesh([1, 1, 1], [0, 0, 0], steel));
          ctx.part('foam', boxMesh([1, 1, 1], [3, 0, 0], foam));
        },
      }),
    );
    const kg = (phys?: { density: Record<string, number> }): number[] =>
      massProperties(cubes, phys).parts.map((p) => Math.round(p.mass));
    expect(kg()).toEqual([7850, 1000]);
    // What the recipe says about its custom strips still wins, and of one of them over all.
    expect(kg({ density: { custom: 500 } })).toEqual([500, 500]);
    expect(kg({ density: { mass_steel: 700 } })).toEqual([700, 1000]);
    expect(kg({ density: { mass_steel: 700, custom: 500 } })).toEqual([700, 500]);
  });

  it('two project materials do not vote as one: iron on 40% outweighs foam on 35, steel on 25', () => {
    const foam = defineMaterial({ id: 'mass_light', roughness: 0.9, row: 5, density: 100 });
    const steel = defineMaterial({ id: 'mass_heavy', roughness: 0.5, row: 6, density: 7850 });
    // Sides ab : bc : ca = 40 : 35 : 25.
    const size = [0.5345, 0.7483, 0.4677] as const;
    const m = boxMesh([...size], [0, 0, 0], 'iron');
    const uvs = m.uvs.slice();
    for (let i = 0; i < uvs.length / 2; i++) {
      const [x, y] = [Math.abs(m.normals[i * 3] ?? 0), Math.abs(m.normals[i * 3 + 1] ?? 0)];
      const r = stripRect(x > 0.5 ? foam : y > 0.5 ? steel : 'iron');
      uvs[i * 2 + 1] = (r.v0 + r.v1) / 2;
    }
    const [block] = massProperties(
      compile(
        defineAsset({
          name: 'block',
          kind: 'prop',
          budget: { triangles: [12, 12, 12] },
          build: (ctx) => ctx.part('block', { ...m, uvs }),
        }),
      ),
    ).parts;
    expect((block?.mass ?? 0) / (block?.volume ?? 1)).toBeCloseTo(7850, 3);
    expect(block?.strip).toBe('iron');
  });

  it('a mass override keeps the distribution and reports the computed mass', () => {
    const p = massProperties(asset([part('c', cylinderMesh(0.5, 2, 32, 'steel_painted'))]), {
      mass: 100,
    });
    expect(p.mass).toBeCloseTo(100, 6);
    expect(p.computedMass).toBeGreaterThan(4000);
    // Solid cylinder: Izz = m r² / 2 (polygonal, so a little under).
    expect(p.inertia[2][2]).toBeCloseTo(100 * 0.25 * 0.5, 0);
  });

  it('a declared mass on a flat part with no volume is kept, spread as a sheet', () => {
    // One 1 × 1 m face, no `shell`: computed mass 0 used to win and export as infinite mass.
    const box = boxMesh([1, 1, 0.01], [0, 0, 0.5]);
    const face: Mesh = { ...box, indices: box.indices.slice(24, 30) };
    const p = massProperties(asset([part('sign', face)], { physics: { mass: 5 } }));
    expect(p.computedMass).toBe(0);
    expect(p.mass).toBeCloseTo(5, 6);
    expect(p.centerOfMass[2]).toBeCloseTo(0.505, 6);
    // Thin square plate: m·a²/12 in its plane, m·a²/6 about its normal.
    expect(p.inertia[0][0]).toBeCloseTo(5 / 12, 6);
    expect(p.inertia[1][1]).toBeCloseTo(5 / 12, 6);
    expect(p.inertia[2][2]).toBeCloseTo(5 / 6, 6);
  });

  it('an offset compound matches the parallel-axis theorem, products of inertia included', () => {
    const boxes = [
      { size: [1, 2, 0.5], at: [2, 0, 1], rho: 7850, strip: 'iron' },
      { size: [0.5, 0.5, 3], at: [-1, 3, -2], rho: 750, strip: 'oak' },
    ] as const;
    const p = massProperties(
      asset(boxes.map((b, i) => part(`b${i}`, boxMesh(b.size, b.at, b.strip)))),
    );
    const m = boxes.map((b) => b.rho * b.size[0] * b.size[1] * b.size[2]);
    const total = (m[0] ?? 0) + (m[1] ?? 0);
    const axes = [0, 1, 2] as const;
    const com = axes.map((k) => boxes.reduce((t, b, i) => t + (m[i] ?? 0) * b.at[k], 0) / total);
    const want = (r: 0 | 1 | 2, c: 0 | 1 | 2): number =>
      boxes.reduce((t, b, i) => {
        const d = axes.map((k) => b.at[k] - (com[k] ?? 0));
        const far = r === c ? axes.reduce<number>((q, k) => q + (d[k] ?? 0) * (d[k] ?? 0), 0) : 0;
        const own =
          r === c ? axes.reduce<number>((q, k) => q + (k === r ? 0 : b.size[k] * b.size[k]), 0) : 0;
        return t + (m[i] ?? 0) * (own / 12 + far - (d[r] ?? 0) * (d[c] ?? 0));
      }, 0);
    expect(p.mass / total).toBeCloseTo(1, 6);
    for (const k of axes) expect(p.centerOfMass[k]).toBeCloseTo(com[k] ?? 0, 5);
    const scale = want(0, 0);
    for (const r of axes)
      for (const c of axes) expect(p.inertia[r][c] / scale).toBeCloseTo(want(r, c) / scale, 5);
  });

  it('the principal axes and orientation it exports rebuild the inertia tensor', () => {
    const p = massProperties(
      asset([
        part('a', boxMesh([1, 2, 0.5], [2, 0, 1])),
        part('b', boxMesh([1, 1, 3], [-1, 3, -2])),
      ]),
    );
    const axes = [0, 1, 2] as const;
    const to = (
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as const
    ).map((e) => quatRotate(p.inertiaOrientation, e));
    const scale = p.inertiaDiagonal[0];
    for (const r of axes)
      for (const c of axes) {
        const got = axes.reduce<number>(
          (t, k) => t + p.inertiaDiagonal[k] * (to[k]?.[r] ?? 0) * (to[k]?.[c] ?? 0),
          0,
        );
        expect(got / scale).toBeCloseTo(p.inertia[r][c] / scale, 5);
      }
  });

  it('is deterministic', () => {
    const a = asset([part('c', cylinderMesh(0.3, 1)), part('b', boxMesh([1, 2, 3], [2, 0, 0]))]);
    expect(JSON.stringify(massProperties(a))).toBe(JSON.stringify(massProperties(a)));
  });
});
