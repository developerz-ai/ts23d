// The files of one asset are one set: a build that is stopped, refused or killed, or that meets
// another build of the same asset, never leaves the meshes of one beside the manifest of another.

import { expect, it } from 'bun:test';
import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { box, defineAsset } from '../index.ts';
import { parseArgs } from './args.ts';
import { buildOne, startBuild } from './build-one.ts';
import { killedAfter } from './fixture-stopped.ts';

const block = (height: number) =>
  defineAsset({
    name: 'block',
    kind: 'prop',
    budget: { triangles: [12, 12, 12] },
    build: (ctx) => ctx.part('body', box({ size: [1, 1, height], color: [1, 1, 1] })),
  });

async function place() {
  const out = await mkdtemp(join(tmpdir(), 't3d-build-set-'));
  const args = parseArgs(['build', 'block.ts', '--no-shot', '--sheet', 'none', '--out', out]);
  return { out, args };
}

it('a build stopped before its end changes nothing: no new LOD beside an old manifest', async () => {
  const { out, args } = await place();
  const seen = async (): Promise<Record<string, string>> => {
    const files = (await readdir(join(out, 'block'))).sort();
    const hash = async (f: string) => {
      const at = join(out, 'block', f);
      // A draft of a stopped run is in a folder of its own.
      return (await stat(at)).isDirectory() ? 0 : Bun.hash(await Bun.file(at).bytes());
    };
    return Object.fromEntries(
      await Promise.all(files.map(async (f) => [f, (await hash(f)).toString(16)] as const)),
    );
  };
  try {
    await buildOne(block(1), args);
    const whole = await seen();
    // Where `--watch` ends a build on a save, or its images fail.
    const { promise, reject } = Promise.withResolvers<undefined>();
    const rest = await startBuild(block(2), args, undefined, { looks: promise });
    const ended = rest();
    await Bun.sleep(20);
    expect(await seen()).toEqual(whole);
    reject(new RangeError('stopped'));
    await expect(ended).rejects.toThrow('stopped');
    expect(await seen()).toEqual(whole);
    // Everything is drafted, and one file cannot be put in place: none is.
    const manifest = join(out, 'block/manifest.json');
    const text = await Bun.file(manifest).text();
    await rm(manifest);
    await mkdir(manifest);
    await expect(buildOne(block(2), args)).rejects.toThrow('manifest.json');
    await rm(manifest, { recursive: true });
    await Bun.write(manifest, text);
    expect(await seen()).toEqual(whole);
    // Killed after the first rename: new LOD0, old LOD1. No manifest is there to vouch for that.
    await killedAfter(
      'lod0.glb',
      `const { box, defineAsset } = await load('../index.ts');
const { buildOne } = await load('build-one.ts');
const { parseArgs } = await load('args.ts');
const block = defineAsset({ name: 'block', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: (ctx) => ctx.part('body', box({ size: [1, 1, 2], color: [1, 1, 1] })) });
await buildOne(block, parseArgs(['build', 'block.ts', '--no-shot', '--sheet', 'none', '--out', ${JSON.stringify(out)}]));`,
    );
    const mixed = await seen();
    expect(mixed['lod0.glb']).not.toBe(whole['lod0.glb'] ?? '');
    expect(mixed['lod1.glb']).toBe(whole['lod1.glb'] ?? '');
    expect(Object.keys(mixed)).not.toContain('manifest.json');
    expect(Object.keys(mixed).some((f) => f.startsWith('.t3d-manifest.json.'))).toBe(true);
    // The next build takes over its lock and leaves neither its drafts nor the old meshes.
    await buildOne(block(2), args);
    expect(Object.keys(await seen())).toEqual(Object.keys(whole));
    expect(await seen()).not.toEqual(whole);
    expect((await readdir(out)).filter((f) => f.startsWith('.'))).toEqual([]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 300_000);

it('two builds of one asset at once: one whole set, never the meshes of both', async () => {
  const { out, args } = await place();
  const files = ['block.glb', 'lod0.glb', 'lod1.glb', 'lod2.glb', 'manifest.json'];
  const set = async (): Promise<string> =>
    (await Promise.all(files.map((f) => Bun.file(join(out, 'block', f)).bytes())))
      .map((b) => Bun.hash(b).toString(16))
      .join();
  try {
    const alone: string[] = [];
    for (const height of [1, 2]) {
      await buildOne(block(height), args);
      alone.push(await set());
    }
    for (let round = 0; round < 6; round++) {
      await Promise.all([1, 2, 1, 2].map((height) => buildOne(block(height), args)));
      expect(alone).toContain(await set());
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}, 300_000);
