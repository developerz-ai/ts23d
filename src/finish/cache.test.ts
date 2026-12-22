// What the model cache may replay: never an answer the bake refused, never an answer to other
// inputs. Failure cases first.

import { describe, expect, it } from 'bun:test';
import { compile, encodePng, type Mesh, place } from '../core/index.ts';
import { controlViews } from './control.ts';
import { cart, cube } from './fixtures.ts';
import { finishAsset, finishScene, memoryStore, mockFinish } from './index.ts';
import type { FinishModel } from './types.ts';

const SMALL = { views: 2, size: 64, atlas: 256 } as const;

describe('finish cache', () => {
  it('does not store images the bake refuses: the next run asks the model again', async () => {
    const store = memoryStore();
    let wrong = true;
    const good = mockFinish();
    const model: FinishModel = {
      id: 'flaky',
      run: (req) =>
        wrong
          ? Promise.resolve(req.views.views.map(() => encodePng(8, 8, new Uint8Array(256))))
          : good.run(req),
    };
    const go = () => finishAsset(compile(cube), { ...SMALL, model, prompt: 'x', store });
    await expect(go()).rejects.toThrow(/image is 8×8/);
    expect(store.size()).toBe(0);
    wrong = false;
    expect((await go()).cache).toBe('miss');
    expect((await go()).cache).toBe('hit');
  });

  it('keys every control map: shading normals and the beauty render count, not only depth', () => {
    const lod0 = compile(cube);
    const hash = (parts: typeof lod0.parts, beauty = false): string =>
      controlViews(finishScene({ ...lod0, parts }, 256), { views: 1, size: 32, beauty }).hash;
    const tilted = (m: Mesh): Mesh => ({ ...m, normals: place(m, { yaw: 0.4 }).normals });
    const bent = lod0.parts.map((p) => (p.mesh ? { ...p, mesh: tilted(p.mesh) } : p));
    const plain = hash(lod0.parts);
    expect(hash(lod0.parts)).toBe(plain);
    expect(hash(bent)).not.toBe(plain);
    expect(hash(lod0.parts, true)).not.toBe(plain);
  });

  it('keys triangle ids: a model may read them, and no other map shows their order', () => {
    const lod0 = compile(cube);
    const hash = (parts: typeof lod0.parts): string =>
      controlViews(finishScene({ ...lod0, parts }, 256), { views: 1, size: 32 }).hash;
    const turned = (m: Mesh): Mesh => ({
      ...m,
      indices: Uint32Array.of(...m.indices.subarray(3), ...m.indices.subarray(0, 3)),
    });
    const parts = lod0.parts.map((p) => (p.mesh ? { ...p, mesh: turned(p.mesh) } : p));
    expect(hash(parts)).not.toBe(hash(lod0.parts));
  });

  it('leaves a part with its own texture set alone (ADR 016): its UVs address that set', async () => {
    const lod0 = compile(cart);
    const albedo = encodePng(4, 4, new Uint8Array(64).fill(200));
    const parts = lod0.parts.map((p) =>
      p.name === 'bed' ? { ...p, textures: { name: 'bed_set', albedo } } : p,
    );
    const r = await finishAsset(
      { ...lod0, parts },
      { ...SMALL, model: mockFinish(), prompt: 'rust' },
    );
    const bed = r.asset.parts.find((p) => p.name === 'bed');
    expect(bed).toBe(parts.find((p) => p.name === 'bed'));
    expect(r.controls.finishable[r.controls.parts.indexOf('bed')]).toBe(false);
  });
});
