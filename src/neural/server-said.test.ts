// What a server says in a reply that is no refusal (why a job waits, why it failed, who ran it) goes
// to the terminal, into errors and into record.json: a key it repeats must not. A stub fetch: no
// network, no real key.

import { describe, expect, test } from 'bun:test';
import { runJob } from './adapter.ts';
import { comfyAdapter } from './comfy-adapter.ts';
import { sentHeaders } from './credential-url.ts';
import { httpAdapter } from './http-adapter.ts';
import { ROUTER, reply } from './key-router-fake.ts';
import { kubeezAdapter } from './kubeez-adapter.ts';
import { meshyTasks } from './meshy-task.ts';
import { mockAdapter } from './mock-adapter.ts';
import { openaiImageAdapter } from './openai-image-adapter.ts';
import { memoryPending } from './pending-store.ts';
import { deadlineIn, toBase64, type WireFetch, type WireInit } from './wire.ts';

const KEY = 'Sk-Fake-Key-9';
const REQ = { seed: 1, prompt: 'x', width: 4, height: 4 };
const job = { task: 'image' as const, request: REQ };
const png = (await mockAdapter().run(job)).result.outputs[0]?.bytes ?? new Uint8Array();

/** Answers each path from `routes`: the first entry that has not been used, the last for ever. */
const stub = (routes: Readonly<Record<string, readonly unknown[]>>) => {
  const seen: WireInit[] = [];
  const used = new Map<string, number>();
  const fetch: WireFetch = async (url, init) => {
    seen.push(init);
    const { pathname } = new URL(url);
    const n = used.get(pathname) ?? 0;
    used.set(pathname, n + 1);
    const list = routes[pathname] ?? [];
    return reply(200, list[Math.min(n, list.length - 1)], { 'content-type': 'application/json' });
  };
  return { fetch, seen };
};
const said = (p: Promise<unknown>): Promise<string> =>
  p.then(
    () => expect.unreachable(),
    (e: unknown) => `${String(e)} ${(e as { fix: string }).fix}`,
  );
const quick = { pollMs: 1, backoffMs: 1 };
const headers = { 'x-api-key': KEY };

describe('a key the server repeats', () => {
  const http = (...polls: unknown[]) =>
    stub({
      '/v1/models': [[{ id: 'm', task: 'image', licence: 'MIT' }]],
      '/v1/jobs': [{ id: 'j1' }],
      '/v1/jobs/j1': polls,
    });
  const url = 'https://gpu.test';

  test('t3d-neural/1: not in the wait message, the failure or the recorded server', async () => {
    const waits: string[] = [];
    const queued = { status: 'queued', waiting: `gpu busy: ${KEY}` };
    const o = { url, headers, pollMs: 1, onWait: (m: string) => waits.push(m) };
    const bad = http(queued, { status: 'failed', error: `no weights for ${KEY}` });
    expect(await said(runJob(httpAdapter({ ...o, fetch: bad.fetch }), job))).toContain(
      'failed: no weights for …',
    );
    expect(waits).toEqual([expect.stringContaining('gpu busy: …')]);
    const outputs = [{ mime: 'image/png', data: toBase64(png) }];
    const good = http({ status: 'done', server: `rig ${KEY}`, outputs });
    const run = await runJob(httpAdapter({ ...o, fetch: good.fetch }), job);
    expect(run.server).toBe('rig …');
    // Also where no `runJob` is around it to clean what comes out.
    const bare = httpAdapter({ ...o, fetch: good.fetch });
    expect((await bare.run(job)).server).toBe('rig …');
    // The model's name is the server's too, and in front of every one of these messages.
    for (const id of [KEY, `m-${KEY}`]) {
      waits.length = 0;
      const named = stub({
        '/v1/models': [[{ id, task: 'image', licence: 'MIT' }]],
        '/v1/jobs': [{ id: 'j1' }],
        '/v1/jobs/j1': [queued, { status: 'failed', error: 'no weights' }],
      });
      const all = await said(runJob(httpAdapter({ ...o, fetch: named.fetch }), job));
      expect([all, ...waits].join('\n')).not.toContain(KEY);
      expect(all).toContain('lists a model');
    }
  });

  test('ComfyUI: not in the failed node’s exception', async () => {
    const node = { node_type: 'Loader', exception_message: `denied: ${KEY}` };
    const status = { status_str: 'error', messages: [['execution_error', node]] };
    const { fetch } = stub({
      '/prompt': [{ prompt_id: 'p1' }],
      '/history/p1': [{ p1: { status } }],
    });
    const a = comfyAdapter({ url, headers, workflow: {}, outputs: ['9'], ...quick, fetch });
    expect(await said(runJob(a, job))).toContain('Loader: denied: …');
  });

  test('Kubeez and Meshy: not in the reason of a failed job, also with a leased key', async () => {
    const kubeez = stub({
      '/v1/models': [{ models: [{ model_id: 'nano' }] }],
      '/v1/generate/media': [{ generation_id: 'g1' }],
      '/v1/generate/media/g1': [{ status: 'failed', error_message: `refused ${KEY}` }],
    });
    const o = { ...quick, baseUrl: 'https://service.test', pending: memoryPending() };
    const own = kubeezAdapter({ ...o, apiKey: KEY, fetch: kubeez.fetch });
    expect(await said(runJob(own, job))).toContain('failed: refused …');
    const lease = {
      leaseId: 'L1',
      accountId: 'a1',
      credential: KEY,
      authHeader: 'x-api-key',
      authScheme: 'raw',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    };
    const fetch: WireFetch = async (to, init) =>
      to.startsWith(ROUTER) ? reply(201, lease) : kubeez.fetch(to, init);
    const keyRouter = { url: ROUTER, key: 'mar_fake', pool: undefined };
    const leased = kubeezAdapter({ ...o, apiKey: undefined, keyRouter, fetch });
    expect(await said(runJob(leased, job))).toContain('failed: refused …');

    const failure = { status: 'FAILED', task_error: { message: `refused ${KEY}` } };
    const meshy = stub({
      '/openapi/v1/image-to-3d': [[], { result: 't-1' }],
      '/openapi/v1/image-to-3d/t-1': [failure],
    });
    const m = meshyTasks({ ...o, apiKey: KEY, fetch: meshy.fetch });
    const run = m.run('v1/image-to-3d', {}, 'image-to-3d', deadlineIn(60_000));
    expect(await said(run)).toContain('refunded): refused …');
  });
});

describe('the caller’s headers', () => {
  const plain = 'http://10.0.0.5:8190';
  test('are taken once: a key put into the object after the check is not sent over plain http', async () => {
    const make = [
      (o: { headers: Record<string, string>; fetch: WireFetch }) =>
        httpAdapter({ url: plain, ...quick, ...o }),
      (o: { headers: Record<string, string>; fetch: WireFetch }) =>
        comfyAdapter({ url: plain, workflow: {}, outputs: ['9'], ...quick, ...o }),
      (o: { headers: Record<string, string>; fetch: WireFetch }) =>
        openaiImageAdapter({ url: plain, model: 'm', ...o }),
    ];
    for (const adapter of make) {
      const later: Record<string, string> = {};
      const { fetch, seen } = stub({});
      const a = adapter({ headers: later, fetch });
      later['x-api-key'] = KEY;
      await said(runJob(a, job));
      expect(seen.length).toBeGreaterThan(0);
      expect(JSON.stringify(seen)).not.toContain(KEY);
    }
  });

  test('one that Fetch would refuse, quoting it, is refused here without its value', () => {
    expect(sentHeaders({ 'x-api-key': ` ${KEY}\n` })).toEqual({ 'x-api-key': KEY });
    let e = '';
    try {
      httpAdapter({ url: 'https://gpu.test', headers: { 'x-api-key': `${KEY}\nx` } });
    } catch (x) {
      e = `${String(x)} ${(x as { fix: string }).fix}`;
    }
    expect(e).toContain("header 'x-api-key'");
    expect(e).not.toContain(KEY);
  });
});
