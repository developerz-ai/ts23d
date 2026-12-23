// Download alternatives in one paid task. Only the injected transport sees the synthetic links.
import { expect, test } from 'bun:test';
import { encodePng } from '../core/index.ts';
import { runJob } from './adapter.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { memoryPending } from './pending-store.ts';
import { rodinAdapter } from './rodin-adapter.ts';
import { sha256Hex } from './sha256.ts';
import type { WireInit } from './wire.ts';

const png = encodePng(8, 8, new Uint8Array(256).fill(128));
const sha256 = sha256Hex(png);
const mesh = (textured = true) =>
  writeMeshGlb([{ name: 'box', mesh: cube(), ...(textured ? { png } : {}) }]);
const api = 'https://api.hyper3d.com/api/v2/';
const pbr = { name: 'pot_pbr.glb', url: 'https://file.hyper3d.com/pbr?sig=first' };
const next = { name: 'other_pbr.glb', url: 'https://file.hyper3d.com/other?sig=second' };
const plain = { name: 'model.glb', url: 'https://file.hyper3d.com/result?sig=third' };
const invalid = [
  { name: 'missing.glb' },
  { name: 'bad_pbr.glb', url: 'https://invalid.example/mesh.glb' },
];

function scenario(list: unknown[], ...files: (number | Uint8Array)[]) {
  const pending = memoryPending();
  const calls: { url: string; init: WireInit }[] = [];
  const adapter = rodinAdapter({
    pending,
    confirmUpload: true,
    apiKey: 'test-download-rodin',
    onWait: () => {},
    pause: async () => {},
    fetch: async (url, init) => {
      calls.push({ url, init });
      if (url === `${api}rodin`)
        return Response.json({
          uuid: 'task1',
          jobs: { subscription_key: 'sub-download', uuids: ['job1'] },
        });
      if (url === `${api}status`)
        return Response.json({ jobs: [{ uuid: 'job1', status: 'Done' }] });
      if (url === `${api}download`) return Response.json({ list });
      const file = files.shift();
      return file instanceof Uint8Array
        ? new Response(new Uint8Array(file), { headers: { 'content-type': 'model/gltf-binary' } })
        : new Response(null, { status: file ?? 500 });
    },
  });
  const run = () =>
    runJob(adapter, {
      task: 'mesh',
      request: { seed: 42, image: { sha256, mime: 'image/png' } },
      inputs: new Map([[sha256, png]]),
    });
  const gets = () => calls.filter((c) => c.init.method === 'GET');
  return { pending, run, calls, gets };
}

test('a refused PBR link tries other distinct PBR links before a regular GLB', async () => {
  const f = scenario([...invalid, plain, pbr, pbr, next], 410, mesh());
  await f.run();
  expect(f.gets().map((c) => c.url)).toEqual([pbr.url, next.url]);
  expect(f.calls).toHaveLength(5);
  for (const c of f.gets()) {
    expect(c.init.headers['authorization']).toBeUndefined();
    expect(c.init.redirect).toBe('manual');
  }
  expect(f.pending.map.size).toBe(0);
});

test('a textured GLB with a regular name works after a 403, without another purchase', async () => {
  const f = scenario([pbr, ...invalid, plain], 403, mesh());
  await f.run();
  expect(f.gets().map((c) => c.url)).toEqual([pbr.url, plain.url]);
  expect(f.calls.filter((c) => c.url === `${api}rodin`)).toHaveLength(1);
});

test('a regular GLB works when no PBR link is usable', async () => {
  const f = scenario([...invalid, plain], mesh());
  await f.run();
  expect(f.gets().map((c) => c.url)).toEqual([plain.url]);
});

test('a geometry-only alternative cannot settle a refused PBR download', async () => {
  const f = scenario([pbr, plain], 403, mesh(false));
  await expect(f.run()).rejects.toThrow(/texture/);
  expect(f.pending.map.size).toBe(1);
});

test('a refusal can skip a geometry-only alternative and recover a later textured file', async () => {
  const more = { name: 'more.glb', url: 'https://file.hyper3d.com/more.glb' };
  const f = scenario([pbr, plain, more], 401, mesh(false), mesh());
  await f.run();
  expect(f.gets().map((c) => c.url)).toEqual([pbr.url, plain.url, more.url]);
});

test('a service outage is not a file refusal', async () => {
  const f = scenario([pbr, plain], 503, mesh());
  await expect(f.run()).rejects.toThrow(/503/);
  expect(f.gets().map((c) => c.url)).toEqual([pbr.url]);
  expect(f.pending.map.size).toBe(1);
});

test('all links refused: retry fetches the original task again', async () => {
  const f = scenario([pbr, plain], 403, 404, mesh());
  await expect(f.run()).rejects.toThrow(/404/);
  expect(f.pending.map.size).toBe(1);
  await f.run();
  expect(f.gets().map((c) => c.url)).toEqual([pbr.url, plain.url, pbr.url]);
  expect(f.calls.filter((c) => c.url === `${api}rodin`)).toHaveLength(1);
  expect(f.pending.map.size).toBe(0);
});
