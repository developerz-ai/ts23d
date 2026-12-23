// kubeezAdapter with keyRouter: keys leased from a fake multi-ai-router (one WireFetch stub serves
// router, Kubeez and CDN): no network.

import { afterEach, describe, expect, test } from 'bun:test';
import { encodePng, Ts23dError } from '../core/index.ts';
import { runJob } from './adapter.ts';
import { roomFor, startClock, stopClock, timed } from './clock-fake.ts';
import { kubeezAdapter } from './kubeez-adapter.ts';
import { memoryPending } from './pending-store.ts';
import type { WireFetch, WireReply } from './wire.ts';

const ROUTER = 'https://router.test';
const API = 'https://api.kubeez.test';
const PNG8 = encodePng(8, 8, new Uint8Array(8 * 8 * 4).fill(200));
const REQ = { seed: 9, prompt: 'cobblestone', width: 4, height: 4 };

const reply = (status: number, body: unknown, type = 'application/json'): WireReply => {
  const bytes = body instanceof Uint8Array ? body : new TextEncoder().encode(JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n) => (n.toLowerCase() === 'content-type' ? type : null) },
    arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
  };
};

/** `leaseMs` under the 60 s margin makes every request lease again; `refuse` answers leases. */
function fake(generate: number[], polls = 1, leaseMs = 900_000, refuse?: number) {
  const kubeez: { path: string; key: string | undefined }[] = [];
  const router: { path: string; body: Record<string, unknown> }[] = [];
  let n = 0;
  let left = polls;
  const fetch: WireFetch = async (url, init) => {
    const u = new URL(url);
    if (u.origin === ROUTER) {
      const body = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>;
      router.push({ path: u.pathname, body });
      if (u.pathname !== '/v1/leases') return reply(200, {});
      if (refuse) return reply(refuse, { error: 'refused' });
      n++;
      const accountId = typeof body['accountId'] === 'string' ? body['accountId'] : `acct${n}`;
      return reply(201, {
        leaseId: `L${n}`,
        accountId,
        credential: `sk_live_${accountId}`,
        authHeader: 'X-API-Key',
        authScheme: 'raw',
        baseUrl: 'https://ignored.test',
        expiresAt: new Date(Date.now() + leaseMs).toISOString(),
      });
    }
    kubeez.push({ path: u.pathname, key: init.headers['X-API-Key'] ?? init.headers['x-api-key'] });
    if (u.pathname === '/v1/models')
      return reply(200, { models: [{ model_id: 'nano', cost_per_generation: 2 }] });
    if (u.pathname === '/v1/generate/media') {
      const s = generate.shift() ?? 200;
      return s === 200
        ? reply(200, { generation_id: 'g1' })
        : reply(s, { error: 'insufficient_credits' });
    }
    if (u.pathname === '/v1/generate/media/g1')
      return reply(
        200,
        left-- > 0
          ? { status: 'processing' }
          : { status: 'completed', outputs: [{ url: `${API}/cdn/out.png` }] },
      );
    if (u.pathname === '/cdn/out.png') return reply(200, PNG8, 'image/png');
    return reply(404, {});
  };
  return { fetch, kubeez, router };
}

const opts = (f: WireFetch) => ({
  apiKey: undefined,
  keyRouter: { url: ROUTER, key: 'mar_live_routerkey', pool: undefined },
  baseUrl: API,
  pollMs: 1,
  backoffMs: 1,
  fetch: f,
  pending: memoryPending(),
});

afterEach(startClock);

describe('kubeezAdapter keyRouter: failures first', () => {
  test('no apiKey and no complete keyRouter → fix names both sources', () => {
    let e: unknown;
    try {
      kubeezAdapter({ apiKey: '', keyRouter: { url: ROUTER, key: undefined } });
    } catch (x) {
      e = x;
    }
    expect(e instanceof Ts23dError && e.fix).toContain('KEY_ROUTER_URL');
    expect(e instanceof Ts23dError && e.fix).toContain('KUBEEZ_API_KEY');
  });
  test('leased keys go only to https (or loopback): a plain http baseUrl is refused', () => {
    expect(() =>
      kubeezAdapter({ ...opts(fake([]).fetch), baseUrl: 'http://api.kubeez.test' }),
    ).toThrow('not https');
    expect(() =>
      kubeezAdapter({ ...opts(fake([]).fetch), baseUrl: 'http://127.0.0.1:9000' }),
    ).not.toThrow();
  });
  test("a router refusal keeps the router's fix through the wire layer", async () => {
    const f = fake([], 1, 900_000, 402);
    const e = await runJob(kubeezAdapter(opts(f.fetch)), { task: 'image', request: REQ }).then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e instanceof Ts23dError && e.fix).toContain('out of credit');
  });
  // The router hands out one key, for the model list, and then refuses. A lease this short is asked
  // for again by the create, which is then never sent; a longer one is used, and refused by Kubeez.
  for (const [name, f, posts] of [
    ['before the create is sent', fake([], 1, 30_000), 0],
    ['after Kubeez refused the first key', fake([402]), 1],
  ] as const)
    test(`no key to be had ${name}: nothing was made, so there is nothing to look up`, async () => {
      let leases = 0;
      const fetch: WireFetch = async (url, init) =>
        url === `${ROUTER}/v1/leases` && leases++ > 0 ? reply(429, {}) : f.fetch(url, init);
      const o = opts(fetch);
      const e = await runJob(kubeezAdapter(o), { task: 'image', request: REQ }).then(
        () => undefined,
        (x: unknown) => x,
      );
      expect(String(e)).toContain('lease from pool');
      expect(String(e)).not.toContain('may be made');
      expect(f.kubeez.filter((k) => k.path === '/v1/generate/media').length).toBe(posts);
      expect(o.pending.map.size).toBe(0);
    });
  test('out of credits twice → T3D_NEURAL_FAILED, both keys reported, no key in the error', async () => {
    const f = fake([402, 402]);
    const e = await runJob(kubeezAdapter(opts(f.fetch)), { task: 'image', request: REQ }).then(
      () => undefined,
      (x: unknown) => x,
    );
    expect(e instanceof Ts23dError && e.code).toBe('T3D_NEURAL_FAILED');
    expect(String(e)).not.toContain('sk_live_');
    expect(String(e)).not.toContain('mar_live_routerkey');
    expect(f.router.filter((r) => r.path.endsWith('/report')).map((r) => r.body['state'])).toEqual([
      'exhausted',
      'exhausted',
    ]);
  });
});

describe('kubeezAdapter keyRouter: the API', () => {
  test('credit 400 → re-lease; polls pinned to the creating account; CDN gets no key', async () => {
    const f = fake([400], 2);
    await runJob(kubeezAdapter(opts(f.fetch)), { task: 'image', request: REQ });
    const gen = f.kubeez.filter((k) => k.path === '/v1/generate/media').map((k) => k.key);
    expect(gen).toEqual(['sk_live_acct1', 'sk_live_acct2']);
    const polls = f.kubeez.filter((k) => k.path === '/v1/generate/media/g1').map((k) => k.key);
    expect(polls).toEqual(['sk_live_acct2', 'sk_live_acct2', 'sk_live_acct2']);
    expect(f.kubeez.find((k) => k.path === '/cdn/out.png')?.key).toBeUndefined();
    expect(f.router[0]?.body).toEqual({ pool: 'kubeez' });
  });
  test('a renewed lease while polling is pinned to the creating account', async () => {
    const f = fake([400], 2, 30_000);
    await runJob(kubeezAdapter(opts(f.fetch)), { task: 'image', request: REQ });
    const leases = f.router.filter((r) => r.path === '/v1/leases').map((r) => r.body['accountId']);
    // models, upload-free generate (refused, then retried), then three polls, each a fresh lease
    expect(leases.slice(-3)).toEqual(['acct3', 'acct3', 'acct3']);
    const polls = f.kubeez.filter((k) => k.path === '/v1/generate/media/g1').map((k) => k.key);
    expect(polls).toEqual(['sk_live_acct3', 'sk_live_acct3', 'sk_live_acct3']);
  });
  test('a resumed generation is polled with the account that made it', async () => {
    const pending = memoryPending();
    const slow = fake([], 1_000_000);
    const job = { task: 'image' as const, request: REQ };
    stopClock();
    const short = { ...opts(timed(slow.fetch)), pending, jobTimeoutMs: roomFor(20) };
    await runJob(kubeezAdapter(short), job).then(
      () => expect.unreachable(),
      () => undefined,
    );
    expect([...pending.map.values()]).toEqual(['g1@acct1']);
    startClock();
    const next = fake([], 0);
    await runJob(kubeezAdapter({ ...opts(next.fetch), pending }), job);
    expect(next.kubeez.some((k) => k.path === '/v1/generate/media')).toBe(false);
    const polls = next.kubeez.filter((k) => k.path === '/v1/generate/media/g1').map((k) => k.key);
    expect(polls).toEqual(['sk_live_acct1']);
  });
  test('apiKey wins over keyRouter: the router is never called', async () => {
    const f = fake([]);
    await runJob(kubeezAdapter({ ...opts(f.fetch), apiKey: 'sk_live_own' }), {
      task: 'image',
      request: REQ,
    });
    expect(f.router).toEqual([]);
    expect(
      f.kubeez.filter((k) => k.path.startsWith('/v1/')).every((k) => k.key === 'sk_live_own'),
    ).toBe(true);
  });
});
