// Rodin with scripted replies only. Every adapter gets a fake fetch and an isolated pending store.
import { expect, test } from 'bun:test';
import { encodePng } from '../core/index.ts';
import { runJob } from './adapter.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { memoryPending } from './pending-store.ts';
import { neuralCache } from './recipe-cache.ts';
import { publishable } from './record.ts';
import { rodinAdapter } from './rodin-adapter.ts';
import { sha256Hex } from './sha256.ts';
import type { WireInit } from './wire.ts';

const png = encodePng(8, 8, new Uint8Array(256).fill(128));
const sha256 = sha256Hex(png);
const glb = writeMeshGlb([{ name: 'box', mesh: cube() }]);
const request = { seed: 42, image: { sha256, mime: 'image/png' }, maxTriangles: 10000 };
const job = { task: 'mesh', request, inputs: new Map([[sha256, png]]) } as const;
const api = 'https://api.hyper3d.com/api/v2/';
const url = 'https://file.hyper3d.com/obj.glb?sig=private%2Ftest';
const personal = 'test-rodin-personal';
const subscription = { subscription_key: 'status-token' };
const created = { uuid: 'example-uuid', jobs: { ...subscription, uuids: ['a', 'b'] } };
const states = (a: string, b: string) => ({
  jobs: [
    { uuid: 'a', status: a },
    { uuid: 'b', status: b },
  ],
});
const done = states('Done', 'Done');
const result = { list: [{ name: 'model.glb', url }] };

const formOf = (form?: WireInit) =>
  new Response(new Uint8Array(form?.body as Uint8Array), {
    headers: form?.headers ?? {},
  }).formData();

function fake(...replies: unknown[]) {
  const pending = memoryPending();
  const calls: { url: string; init: WireInit }[] = [];
  const delays: number[] = [];
  const notes: string[] = [];
  const options = {
    pending,
    confirmUpload: true,
    onWait: (m: string) => void notes.push(m),
    pause: async (ms: number) => void delays.push(ms),
    fetch: async (url: string, init: WireInit) => {
      calls.push({ url, init });
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      if (reply instanceof Response) return reply;
      if (reply === glb)
        return new Response(new Uint8Array(glb), {
          headers: { 'content-type': 'model/gltf-binary' },
        });
      return Response.json(reply ?? {}, { status: reply === undefined ? 500 : 200 });
    },
  };
  const run = (apiKey?: string) => runJob(rodinAdapter({ ...options, apiKey }), job);
  return { pending, calls, delays, notes, options, run };
}

test('listing, no upload approval and unsupported requests never send', async () => {
  const f = fake();
  const a = rodinAdapter({ ...f.options, confirmUpload: false });
  expect(a.paid).toBe(true);
  expect(a.estimate).toBeUndefined();
  expect(await a.models()).toHaveLength(1);
  await expect(runJob(a, job)).rejects.toThrow(/confirmUpload/);
  for (const bad of [
    { prompt: 'only', seed: 1 },
    { ...request, pose: 'a-pose' as const },
    { ...request, images: [request.image] },
    { ...request, seed: -1 },
    { ...request, maxTriangles: 20 },
    { ...request, params: { steps: 4 } },
  ])
    await expect(runJob(rodinAdapter(f.options), { ...job, request: bad })).rejects.toThrow();
  expect(f.calls).toHaveLength(0);
});

for (const apiKey of [undefined, personal]) {
  test(`refusal never changes credentials or replays a create (${apiKey ? 'personal' : 'trial'})`, async () => {
    const f = fake(new Response(personal, { status: 429 }));
    await expect(f.run(apiKey)).rejects.toThrow(
      expect.objectContaining({
        fix: expect.stringContaining(apiKey ? 'personal' : 'HYPER3D_API_KEY'),
      }),
    );
    expect(f.calls.map((c) => c.init.headers['authorization'])).toEqual([
      `Bearer ${apiKey ?? 'vibecoding'}`,
    ]);
    expect(f.pending.map.size).toBe(0);
    expect(f.notes.join(' ')).not.toContain(personal);
  });
}

test('ambiguous submission blocks a second purchase even after changing credentials', async () => {
  const f = fake(new Response(null, { status: 503 }));
  await expect(f.run()).rejects.toThrow();
  await expect(f.run(personal)).rejects.toThrow(/unknown/);
  expect(f.calls).toHaveLength(1);
});

test('a 201 refusal frees the claim for an explicit retry, an unknown outcome keeps it', async () => {
  const denied = Response.json(
    { error: 'API_INSUFFICIENT_FUNDS', message: personal },
    { status: 201 },
  );
  const f = fake(denied, created, done, result, glb);
  await expect(f.run()).rejects.toThrow(/API_INSUFFICIENT_FUNDS/);
  expect(f.pending.map.size).toBe(0);
  expect(f.calls).toHaveLength(1);
  await f.run(personal);
  expect(f.calls[1]?.init.headers['authorization']).toBe(`Bearer ${personal}`);
  for (const reply of [
    { error: 'API_UNKNOWN' },
    { ...created, error: 'INVALID_REQUEST' },
    { uuid: created.uuid, error: 'INVALID_REQUEST' },
    { jobs: created.jobs, error: 'INVALID_REQUEST' },
    new TypeError('connection lost'),
  ]) {
    const attempt = fake(reply);
    await expect(attempt.run()).rejects.toThrow(/unknown/);
    await expect(attempt.run()).rejects.toThrow(/unknown/);
    expect(attempt.calls).toHaveLength(1);
  }
});

test('each validation cap keeps its own pending job even at the tier ceiling', async () => {
  for (const [a, b] of [
    [500, 550],
    [1000000, 1000001],
  ] as const) {
    const lost = new Response(null, { status: 403 });
    const other = { ...created, uuid: 'another-uuid' };
    const finish = [done, result, glb];
    const f = fake(created, done, result, lost, other, ...finish, ...finish);
    const run = (maxTriangles: number) =>
      runJob(rodinAdapter(f.options), { ...job, request: { ...request, maxTriangles } });
    await expect(run(a)).rejects.toThrow();
    const held = [...f.pending.map];
    expect(held).toHaveLength(1);
    await run(b);
    expect([...f.pending.map]).toEqual(held);
    await run(a);
    const posts = f.calls.filter((c) => c.url === `${api}rodin`);
    const forms = await Promise.all(posts.map((c) => formOf(c.init)));
    expect(forms.map((form) => form.get('quality_override'))).toEqual(
      a === 500 ? ['500', '550'] : ['1000000', '1000000'],
    );
    expect(f.pending.map.size).toBe(0);
  }
});

test('an incomplete status or a mixed failure cannot settle or replace the task', async () => {
  for (const snapshot of [
    states('Done', '  '),
    states('Failed', 'Generating'),
    { jobs: done.jobs.slice(0, 1) },
    { jobs: [done.jobs[0], done.jobs[0]] },
  ]) {
    const f = fake(created, snapshot, states('Failed', 'Failed'));
    await expect(f.run()).rejects.toThrow();
    expect(f.calls).toHaveLength(2);
    expect(f.pending.map.size).toBe(1);
    await expect(f.run()).rejects.toThrow(/generation failed/);
    expect(f.pending.map.size).toBe(0);
    expect(f.calls.filter((c) => c.url === `${api}rodin`)).toHaveLength(1);
  }
});

test('skip unusable entries, prefer PBR, preserve the signed query and refuse redirects', async () => {
  const list = [
    { name: 'render.png', url },
    { name: 'first.glb' },
    { name: 'bad.glb', url: 'https://files.invalid/x' },
    { name: 'model.glb', url: 'https://file.hyper3d.com/geometry.glb' },
    { name: 'model_pbr.GLB', url },
  ];
  const f = fake(
    created,
    done,
    { list },
    new Response(null, { status: 307, headers: { location: 'https://other.hyper3d.com/x' } }),
  );
  await expect(f.run()).rejects.toThrow(/307/);
  expect(f.calls[3]?.url).toBe(url);
  expect(f.calls[3]?.init.redirect).toBe('manual');
  expect(f.calls).toHaveLength(4);
  expect(f.pending.map.size).toBe(1);
});

test('failed job stops even when a sibling is done', async () => {
  const f = fake(created, states('Done', 'Failed'));
  await expect(f.run()).rejects.toThrow(/failed/);
  expect(f.calls).toHaveLength(2);
  expect(f.pending.map.size).toBe(0);
});

test('reject insecure GLB links and links containing credentials', async () => {
  for (const bad of [
    'https://127.0.0.1/model.glb',
    'https://nothyper3d.com/x',
    'https://file.hyper3d.com.invalid/x',
    'https://file.hyper3d.com:8080/x',
    'https://user:p@file.hyper3d.com/x',
    'http://file.hyper3d.com/x',
    url + personal.replace('rodin', 'ro\ndin'),
    `${url}status\t-token`,
    url + personal,
    `${url}status-token`,
  ]) {
    const f = fake(created, done, { list: [{ name: 'model.glb', url: bad }] });
    await expect(f.run(personal)).rejects.toThrow();
    expect(f.calls).toHaveLength(3);
  }
});

test('a redirect cannot forward a PNG, and an echoed key cannot become a pending id', async () => {
  for (const reply of [
    new Response(null, { status: 307, headers: { location: url } }),
    { ...created, uuid: personal },
    { ...created, jobs: { ...created.jobs, subscription_key: personal } },
  ]) {
    const f = fake(reply);
    await expect(f.run(personal)).rejects.toThrow(/unknown/);
    expect(f.calls).toHaveLength(1);
    expect([...f.pending.map.values()].join()).not.toContain(personal);
  }
});

test('a malformed GLB does not settle the purchase', async () => {
  const f = fake(
    created,
    done,
    result,
    new Response('bad', { headers: { 'content-type': 'application/octet-stream' } }),
  );
  await expect(f.run()).rejects.toThrow(/T3D_NEURAL_OUTPUT_INVALID/);
  expect(f.pending.map.size).toBe(1);
});

test('held result resumes on the same key only and settles after validation', async () => {
  const f = fake(created, done, result, new Response(null, { status: 403 }), done, result, glb);
  await expect(f.run(personal)).rejects.toThrow();
  expect(f.pending.map.size).toBe(1);
  expect([...f.pending.map.values()].join()).not.toContain(personal);
  await expect(f.run()).rejects.toThrow(/another key/);
  await f.run(personal);
  expect(f.calls.filter((c) => c.url === `${api}rodin`)).toHaveLength(1);
  expect(f.pending.map.size).toBe(0);
});

for (const key of [undefined, '  ', `  ${personal}  `]) {
  test(`one PNG to cached GLB (${key === undefined ? 'absent' : key.trim() ? 'personal' : 'blank'})`, async () => {
    const f = fake(
      created,
      new Response(null, { status: 429, headers: { 'retry-after': '12' } }),
      states('Done', 'Generating'),
      done,
      result,
      glb,
    );
    const adapter = rodinAdapter({ ...f.options, apiKey: key });
    const cache = neuralCache({ recipe: 'box' });
    const arg = { ...job, keep: 'local' as const };
    const { entry } = await cache.fill(adapter, arg);
    expect((await cache.fill(adapter, arg)).cached).toBe(true);
    expect(f.notes[0]).toContain(key?.trim() ? 'personal' : 'trial');
    expect(f.delays).toEqual([5000, 12000, 10000]);
    expect(f.calls.map((c) => c.url)).toEqual(
      ['rodin', 'status', 'status', 'status', 'download'].map((x) => api + x).concat(url),
    );
    for (const { init } of f.calls.slice(0, -1)) {
      expect(init.headers['authorization']).toBe(`Bearer ${key?.trim() || 'vibecoding'}`);
      expect(init.redirect).toBe('manual');
    }
    const data = await formOf(f.calls[0]?.init);
    expect(data.get('tier')).toBe('Gen-2.5-Low');
    expect(data.get('geometry_file_format')).toBe('glb');
    expect(data.get('seed')).toBe('42');
    expect(data.get('quality_override')).toBe('10000');
    expect(new Uint8Array(await (data.get('images') as Blob).arrayBuffer())).toEqual(
      new Uint8Array(png),
    );
    expect(f.calls[1]?.init.body).toBe(JSON.stringify(subscription));
    expect(f.calls[4]?.init.body).toBe(JSON.stringify({ task_uuid: created.uuid }));
    expect(f.calls[5]?.init.headers['authorization']).toBeUndefined();
    expect(entry.record.outputs[0]?.sha256).toBe(sha256Hex(glb));
    expect(publishable(entry.record)).toBe(false);
    expect(JSON.stringify(entry.record)).not.toMatch(
      /test-rodin-personal|vibecoding|status-token|sig=/,
    );
  });
}
