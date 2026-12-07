import { afterEach, describe, expect, it } from 'bun:test';
import {
  boundsOf,
  clearNeuralSources,
  compile,
  defineAsset,
  isTs23dError,
  type Lod,
  type Mesh,
} from '../core/index.ts';
import { hex } from '../material/index.ts';
import { type CadStep, neuralCache, provideNeural } from '../neural/index.ts';
import { box } from '../primitives/index.ts';
import { cad, runQa } from '../qa/index.ts';
import { CAD_FALLBACK_TOLERANCE, cadFallbackGap, cadPart, checkCadFallback } from './cad-part.ts';
import { cadGlb, cadReport, serveCad } from './cad-part-fixture.ts';

const STEEL = hex('#8a8d90');
const BRIGHT = hex('#d0d2d4');
const STEPS: readonly CadStep[] = [
  { op: 'box', id: 'block', size: [0.2, 0.1, 0.05], at: [0, 0, 0.025] },
  { op: 'paint', of: 'block', faces: { by: 'axis', axis: 'z', side: '+' }, strip: 'machined' },
];
/** The solid the fixture "kernel" returns: the program's block. */
const SOLID = box({ size: [0.2, 0.1, 0.05], color: [1, 1, 1] });
const topFace = (m: Mesh) => (t: number) => {
  const i = m.indices[t * 3] ?? 0;
  return (m.normals[i * 3 + 2] ?? 0) > 0.9;
};

const asset = (fallback?: () => Mesh, name = 'cad_block') =>
  defineAsset({
    name,
    kind: 'prop',
    description: 'one CAD block',
    budget: { triangles: [100, 100, 100] },
    build(ctx) {
      cadPart(ctx, {
        name: 'block',
        steps: STEPS,
        output: 'block',
        maxTriangles: 100,
        base: { color: STEEL, strip: 'steel_painted' },
        paint: { machined: { color: BRIGHT, strip: 'aluminium' } },
        ...(fallback ? { fallback } : {}),
      });
    },
  });

afterEach(() => clearNeuralSources());

describe('cadPart: failures first', () => {
  it('a miss with no fallback is T3D_NEURAL_MISSING naming the run and the fallback', () => {
    const e = (() => {
      try {
        compile(asset(), { lod: 0 });
      } catch (x) {
        return x;
      }
    })();
    expect(isTs23dError(e) && e.code).toBe('T3D_NEURAL_MISSING');
    const fix = (e as { fix?: string }).fix ?? '';
    expect(fix).toContain('bun run t3d neural run <recipe>');
    expect(fix).toContain('t3d setup tools');
    expect(fix).toContain('fallback');
  });

  it('the same miss in a build (offline committed cache) names the same fix', () => {
    provideNeural(neuralCache({ recipe: 'cad_block', offline: true }), ['cad_block']);
    let fix = '';
    try {
      compile(asset(), { lod: 1 });
    } catch (e) {
      fix = isTs23dError(e) && e.code === 'T3D_NEURAL_MISSING' ? (e.fix ?? '') : String(e);
    }
    expect(fix).toContain('t3d setup tools');
  });

  it('a fallback 10 % larger fails the bounds check (5 % per side)', () => {
    const off = box({ size: [0.22, 0.1, 0.055], color: [1, 1, 1] });
    expect(cadFallbackGap(SOLID, off)).toBeGreaterThan(CAD_FALLBACK_TOLERANCE);
    expect(() => checkCadFallback('block', SOLID, off)).toThrow(/bounds are 5.0 % off/);
    expect(() => checkCadFallback('block', SOLID, SOLID)).not.toThrow();
  });

  it('a strip the paint map does not name is T3D_NEURAL_OUTPUT_INVALID', () => {
    serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'chrome'), cadReport(0.0001));
    expect(() => compile(asset(), { lod: 0 })).toThrow(/paints faces 'chrome'/);
  });

  it('a strip named `constructor` is a missing strip, not Object.prototype.constructor', () => {
    serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'constructor'), cadReport(0.0001));
    expect(() => compile(asset(), { lod: 0 })).toThrow(/paints faces 'constructor'/);
  });

  it('a deviation above the chord fails the cad gate', () => {
    serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'machined'), cadReport(0.01));
    const codes = cad(compile(asset(), { lod: 0 })).map((f) => f.code);
    expect(codes).toEqual(['T3D_CAD_DEVIATION']);
  });

  it('a dress that scales the solid is T3D_RECIPE_INVALID: its deviation would be evidence for other geometry', () => {
    serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'machined'), cadReport(1e-4));
    const scaled = defineAsset({
      name: 'cad_block',
      kind: 'prop',
      description: 'scaled by dress',
      budget: { triangles: [100, 100, 100] },
      build(ctx) {
        cadPart(ctx, {
          name: 'block',
          steps: STEPS,
          output: 'block',
          maxTriangles: 100,
          base: { color: STEEL, strip: 'steel_painted' },
          paint: { machined: { color: BRIGHT, strip: 'aluminium' } },
          dress: (m) => ({ ...m, positions: m.positions.map((v) => v * 1.1) }),
        });
      },
    });
    expect(() => compile(scaled, { lod: 0 })).toThrow(/dress moved the solid's bounds 10\.000 mm/);
  });

  it('the same deviation still fails the cad gate when a parent places the part with ctx.use', () => {
    serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'machined'), cadReport(0.01));
    const yard = defineAsset({
      name: 'cad_yard',
      kind: 'prop',
      description: 'two blocks used from a child asset',
      budget: { triangles: [200, 200, 200] },
      build(ctx) {
        ctx.use(asset(), { prefix: 'a' });
        ctx.use(asset(), { prefix: 'b', at: [1, 0, 0] });
      },
    });
    const c = compile(yard, { lod: 0 });
    expect(c.parts.find((p) => p.name === 'a_block')?.cad?.deviation).toBe(0.01);
    expect(cad(c).map((f) => [f.code, f.part])).toEqual([
      ['T3D_CAD_DEVIATION', 'a_block'],
      ['T3D_CAD_DEVIATION', 'b_block'],
    ]);
  });
});

describe('cadPart', () => {
  it('a miss with a fallback builds the code mesh, without cad evidence', () => {
    const fallback = () => box({ size: [0.2, 0.1, 0.05], color: STEEL, strip: 'steel_painted' });
    const c = compile(asset(fallback), { lod: 0 });
    const part = c.parts.find((p) => p.name === 'block');
    expect(part?.cad).toBeUndefined();
    expect(part?.mesh?.indices.length).toBe(36);
  });

  it('a hit imports node lod<n> in the asset frame, painted per strip, with evidence', () => {
    const asks = serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'machined'), cadReport(4e-4));
    for (const lod of [0, 1, 2] as Lod[]) {
      const c = compile(asset(), { lod });
      const part = c.parts.find((p) => p.name === 'block');
      const m = part?.mesh;
      if (!m) throw new Error('no block');
      const b = boundsOf(m);
      expect([...b.min, ...b.max].map((v) => Math.round(v * 1000))).toEqual([
        -100, -50, 0, 100, 50, 50,
      ]);
      expect(part?.cad).toMatchObject({ lod, deviation: 4e-4 });
      expect(part?.cad?.chord).toBe([0.0005, 0.002, 0.005][lod]);
      // Top-facing corners are machined bright; the rest the painted steel.
      for (const i of m.indices) {
        const want = (m.normals[i * 3 + 2] ?? 0) > 0.9 ? BRIGHT : STEEL;
        expect(m.colors[i * 3]).toBeCloseTo(want[0], 5);
      }
      expect(runQa(c, [cad])).toEqual([]);
    }
    // The program bytes travel with the ask, so `t3d neural run` can send them.
    const ask = asks[0] as { ask: { inputs: Map<string, Uint8Array> } };
    expect(ask.ask.inputs.size).toBe(1);
  });

  it('dress runs on the imported mesh', () => {
    serveCad('cad_block', cadGlb(SOLID, topFace(SOLID), 'machined'), cadReport(1e-4));
    const tinted = defineAsset({
      name: 'cad_block',
      kind: 'prop',
      description: 'dressed',
      budget: { triangles: [100, 100, 100] },
      build(ctx) {
        const r = cadPart(ctx, {
          name: 'block',
          steps: STEPS,
          output: 'block',
          maxTriangles: 100,
          base: { color: STEEL, strip: 'steel_painted' },
          paint: { machined: { color: BRIGHT, strip: 'aluminium' } },
          fallback: () => SOLID,
          dress: (m) => ({ ...m, colors: m.colors.map(() => 0.5) }),
        });
        expect(r.from).toBe('cad');
      },
    });
    const m = compile(tinted, { lod: 0 }).parts.find((p) => p.name === 'block')?.mesh;
    expect(m?.colors.every((v) => v === 0.5)).toBe(true);
  });
});
