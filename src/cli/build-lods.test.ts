// `t3d build --lods 2`: a file of one far LOD plays the asset's clips as the whole chain does.

import { expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { box, defineAsset, readGlbChunks } from '../index.ts';
import { parseArgs } from './args.ts';
import { buildOne } from './build-one.ts';

it('a far LOD built alone reads the weights of a clip in the order of the whole chain', async () => {
  const cube = box({ size: [1, 1, 1], color: [1, 1, 1] });
  const target = (name: string, z: number) => ({
    name,
    positions: cube.positions.map((_, i) => (i % 3 === 2 ? z : 0)),
  });
  const targets = [target('gone', 0.1), target('up', 0.2), target('high', 0.4)];
  const compiled: number[] = [];
  const face = defineAsset({
    name: 'face',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    clips: [
      {
        name: 'act',
        seconds: 1,
        loop: false,
        tracks: [
          {
            part: 'face',
            path: 'weights',
            times: Float32Array.of(0, 1),
            values: Float32Array.of(0, 0, 0, 0.1, 0.2, 0.3),
          },
        ],
      },
    ],
    build: (ctx) => {
      compiled.push(ctx.lod);
      ctx.part('face', { ...cube, morphs: targets.slice(ctx.lod === 2 ? 1 : 0) });
    },
  });
  const out = await mkdtemp(join(tmpdir(), 't3d-build-one-'));
  const flags = ['--no-shot', '--sheet', 'none', '--out', out];
  const weights = async (file: string): Promise<number[]> => {
    const { json, bin } = readGlbChunks(await Bun.file(join(out, 'face', file)).bytes());
    const doc = json as unknown as {
      animations: { name: string; samplers: { output: number }[] }[];
      accessors: { bufferView: number; count: number; byteOffset?: number }[];
      bufferViews: { byteOffset?: number }[];
      meshes: unknown[];
    };
    expect(doc.meshes).toHaveLength(1); // the LOD asked for, and no other
    const act = doc.animations.find((a) => a.name === 'act');
    const keys = doc.accessors[act?.samplers[0]?.output ?? -1];
    if (!keys || !bin) throw new Error(`${file} has no 'act'`);
    const at = (keys.byteOffset ?? 0) + (doc.bufferViews[keys.bufferView]?.byteOffset ?? 0);
    return [...new Float32Array(bin.slice(at, at + 4 * keys.count).buffer)];
  };
  try {
    // Pictures play no clip: they ask for LOD0 to draw beside it, never for the third.
    const look = [
      'shot',
      'f.ts',
      '--lods',
      '2',
      '--size',
      '96x54',
      '--sheet',
      'none',
      '--out',
      out,
    ];
    await buildOne(face, parseArgs(look));
    expect(new Set(compiled)).not.toContain(1);
    const manifest = await buildOne(face, parseArgs(['build', 'f.ts', '--lods', '2', ...flags]));
    expect(manifest.triangles).toEqual([12]);
    const f = Math.fround;
    for (const file of ['lod2.glb', 'face.glb'])
      expect([file, await weights(file)]).toEqual([file, [0, 0, f(0.2), f(0.3)]]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
