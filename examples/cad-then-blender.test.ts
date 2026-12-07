// The CAD → Blender chain without a kernel or Blender: a fixture `cad` output stands in for the
// kernel's, and the test reads the `blender` ask the asset makes from it.

import { afterEach, describe, expect, it } from 'bun:test';
import {
  box,
  clearNeuralSources,
  compile,
  type NeuralRequest,
  provideNeuralSource,
  sha256Hex,
} from '@developerz.ai/ts23d';
import { cadGlb, cadReport, serveCad } from '../src/kinds/cad-part-fixture.ts';
import { cad_then_blender, finishRequest } from './cad-then-blender.ts';

const SOLID = box({ size: [0.12, 0.08, 0.04], color: [1, 1, 1] });
type Ask = {
  task: string;
  request: NeuralRequest<'blender'>;
  ask?: { inputs?: ReadonlyMap<string, Uint8Array> };
};

afterEach(() => clearNeuralSources());

describe('cad-then-blender', () => {
  it('no outputs at all: the code-built stand-in, no Blender ask (nothing to send it)', () => {
    // A recording source that misses every task: the cad ask is made, a blender one never is.
    const asks: string[] = [];
    provideNeuralSource(['cad_then_blender'], {
      get(task) {
        asks.push(task);
        return null;
      },
    });
    const c = compile(cad_then_blender, { lod: 0 });
    const block = c.parts.find((p) => p.name === 'block');
    expect(block?.cad).toBeUndefined();
    expect(block?.textures).toBeUndefined();
    expect(asks).toContain('cad');
    expect(asks.filter((t) => t === 'blender')).toEqual([]);
  });

  it("the blender request's mesh is the cad output's sha256, its bytes sent along", () => {
    const glb = cadGlb(SOLID, () => false, 'unused');
    const asks = serveCad('cad_then_blender', glb, cadReport(1e-4)) as Ask[];
    const c = compile(cad_then_blender, { lod: 0 });
    const blender = asks.find((a) => a.task === 'blender');
    if (!blender) throw new Error('no blender ask');
    const mesh = blender.request.mesh;
    expect(mesh?.sha256).toBe(sha256Hex(glb));
    expect(blender.ask?.inputs?.get(sha256Hex(glb))).toBe(glb);
    if (mesh) expect(blender.request).toEqual(finishRequest(mesh).request);
    // Blender has not run: the CAD solid itself, with its evidence.
    expect(c.parts.find((p) => p.name === 'block')?.cad?.lod).toBe(0);
  });

  it('LOD1 and LOD2 are the CAD tessellations: no Blender ask below LOD0', () => {
    const asks = serveCad(
      'cad_then_blender',
      cadGlb(SOLID, () => false, 'unused'),
      cadReport(1e-4),
    ) as Ask[];
    for (const lod of [1, 2] as const) {
      const c = compile(cad_then_blender, { lod });
      expect(c.parts.find((p) => p.name === 'block')?.cad?.lod).toBe(lod);
    }
    expect(asks.filter((a) => a.task === 'blender')).toEqual([]);
  });
});
