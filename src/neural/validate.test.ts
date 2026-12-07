import { describe, expect, test } from 'bun:test';
import type { Mesh, NeuralRequest, NeuralResult } from '../core/index.ts';
import { FLANGE_STEPS } from './cad-flange.ts';
import { cadRequest } from './cad-steps.ts';
import { cube } from './fixtures.ts';
import { readGlb } from './glb-read.ts';
import { writeMeshGlb } from './glb-write.ts';
import { cadLodNode, validateOutputs } from './validate.ts';

const { request } = cadRequest({
  seed: 0,
  steps: FLANGE_STEPS,
  output: 'flange',
  maxTriangles: 20,
});
const REPORT = new TextEncoder().encode('{}');
const noTriangles: Mesh = { ...cube(), indices: new Uint32Array(0) };
const glbOf = (nodes: readonly { name: string; mesh: Mesh }[]): Uint8Array => writeMeshGlb(nodes);
const run = (glb: Uint8Array, req: NeuralRequest<'cad'> = request): void =>
  validateOutputs('cad', req, {
    outputs: [
      { bytes: glb, mime: 'model/gltf-binary' },
      { bytes: REPORT, mime: 'application/json' },
    ],
  } as NeuralResult<'cad'>);
const fails = (f: () => void): string => {
  try {
    f();
  } catch (e) {
    return `${String(e)} fix: ${(e as { fix?: string }).fix ?? ''}`;
  }
  return 'passed';
};

describe('validateOutputs, cad: failures first', () => {
  test("a node 'lod2_preview' does not stand in for 'lod2' (the import reads 'lod2' exactly)", () => {
    const glb = glbOf([
      { name: 'lod0', mesh: cube() },
      { name: 'lod1', mesh: cube() },
      { name: 'lod2_preview', mesh: cube() },
    ]);
    expect(fails(() => run(glb))).toContain("has no mesh node named 'lod2'");
    expect(cadLodNode(readGlb(glb).json, 2)).toBe(-1);
  });

  test('a LOD node without triangles is refused', () => {
    const glb = glbOf([
      { name: 'lod0', mesh: cube() },
      { name: 'lod1', mesh: noTriangles },
      { name: 'lod2', mesh: cube() },
    ]);
    expect(fails(() => run(glb))).toContain("node 'lod1' has no triangles");
  });

  test('LOD0 over the cap points at upTo and the chord, never at decimating', () => {
    const big = glbOf(['lod0', 'lod1', 'lod2'].map((name) => ({ name, mesh: cube() })));
    const out = fails(() => run(big, { ...request, maxTriangles: 11 }));
    expect(out).toContain('has 12 triangles, cap 11');
    expect(out).toContain('upTo');
    expect(out).not.toContain('decimate on the server');
  });
});

describe('validateOutputs, cad', () => {
  test('nodes lod0..2 pass; the cap counts LOD0 alone', () => {
    const glb = glbOf(['lod0', 'lod1', 'lod2'].map((name) => ({ name, mesh: cube() })));
    expect(fails(() => run(glb, { ...request, maxTriangles: 12 }))).toBe('passed');
    expect(cadLodNode(readGlb(glb).json, 1)).toBe(1);
  });
});
