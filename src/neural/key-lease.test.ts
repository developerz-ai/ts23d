// keyLease + leasedFetch against a fake router and a fake platform (WireFetch stubs): no network.

import { describe, expect, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { keyLease, keyRouterReady, LEASE_MARGIN_MS, leasedFetch } from './key-lease.ts';
import type { WireFetch, WireInit, WireReply } from './wire.ts';

const ROUTER = 'https://router.test';
const T0 = Date.parse('2026-12-06T10:00:00Z');

const reply = (
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {},
): WireReply => {
  const bytes = new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    arrayBuffer: async () => bytes.buffer as ArrayBuffer,
  };
};

interface Call {
  url: string;
  init: WireInit;
}

/** A router that hands out sk_<account> keys, account `a1`, `a2`, … unless pinned. */
function fakeRouter(refuse?: WireReply) {
  const calls: Call[] = [];
  let n = 0;
  const fetch: WireFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/v1/leases')) {
      if (refuse) return refuse;
      const want = JSON.parse(String(init.body)) as { accountId?: string };
      n++;
      const accountId = want.accountId ?? `a${n}`;
      return reply(201, {
        leaseId: `L${n}`,
        accountId,
        credential: `sk_live_${accountId}`,
        authHeader: 'X-API-Key',
        authScheme: 'raw',
        baseUrl: 'https://api.kubeez.com',
        expiresAt: new Date(T0 + 900_000).toISOString(),
      });
    }
    return reply(url.endsWith('/release') ? 204 : 200);
  };
  return { calls, fetch, reports: () => calls.filter((c) => c.url.endsWith('/report')) };
}

const err = async (p: Promise<unknown>): Promise<Ts23dError> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  if (!(e instanceof Ts23dError)) throw new Error(`expected a Ts23dError, got ${String(e)}`);
  return e;
};

describe('keyLease: failures first', () => {
  test('router 402 → T3D_NEURAL_FAILED naming credit, never the router key', async () => {
    const r = fakeRouter(reply(402, { error: 'all exhausted' }));
    const e = await err(keyLease({ url: ROUTER, key: 'mar_live_secret', fetch: r.fetch }).get());
    expect(e.code).toBe('T3D_NEURAL_FAILED');
    expect(e.fix).toContain('out of credit');
    expect(`${e.message}${e.fix}`).not.toContain('mar_live_secret');
  });
  test('router 429 → the fix names Retry-After', async () => {
    const r = fakeRouter(reply(429, {}, { 'retry-after': '42' }));
    const e = await err(keyLease({ url: ROUTER, key: 'k', fetch: r.fetch }).get());
    expect(e.fix).toContain('42 s');
  });
  test('router 403 / 404 name scope and pool', async () => {
    const f = (s: number) =>
      err(keyLease({ url: ROUTER, key: 'k', fetch: fakeRouter(reply(s)).fetch }).get());
    expect((await f(403)).fix).toContain('scoped');
    expect((await f(404)).fix).toContain('KEY_ROUTER_POOL');
  });
  test('a missing url or key is refused before any call', () => {
    expect(keyRouterReady({ url: ROUTER, key: '' })).toBe(false);
    expect(() => keyLease({ url: undefined, key: 'k' })).toThrow(Ts23dError);
  });
});

describe('keyLease: cache and pinning', () => {
  test('cached until 60 s before expiry, then leased again; body names the pool', async () => {
    const r = fakeRouter();
    let now = T0;
    const l = keyLease({ url: `${ROUTER}/`, key: 'k', fetch: r.fetch, now: () => now });
    const a = await l.get();
    now = T0 + 900_000 - LEASE_MARGIN_MS - 1;
    expect((await l.get()).leaseId).toBe(a.leaseId);
    now += 1;
    expect((await l.get()).leaseId).not.toBe(a.leaseId);
    expect(r.calls[0]?.url).toBe(`${ROUTER}/v1/leases`);
    expect(r.calls[0]?.init.headers['authorization']).toBe('Bearer k');
    expect(JSON.parse(String(r.calls[0]?.init.body))).toEqual({ pool: 'kubeez' });
  });
  test('a pin for another account leases that account; report drops the cache', async () => {
    const r = fakeRouter();
    const l = keyLease({ url: ROUTER, key: 'k', pool: 'imgs', fetch: r.fetch, now: () => T0 });
    const a = await l.get();
    const b = await l.get('a9');
    expect([a.accountId, b.accountId]).toEqual(['a1', 'a9']);
    expect(JSON.parse(String(r.calls[1]?.init.body))).toEqual({ pool: 'imgs', accountId: 'a9' });
    await l.report(b, 'exhausted');
    expect((await l.get('a9')).leaseId).not.toBe(b.leaseId);
    await l.release();
    expect(r.calls.at(-1)?.url).toEndWith('/release');
  });
});

describe('leasedFetch', () => {
  const platform = (answers: WireReply[]) => {
    const seen: string[] = [];
    const inner: WireFetch = async (_u, i) => {
      seen.push(String(i.headers['X-API-Key']));
      return answers.shift() ?? reply(200, { ok: true });
    };
    return { seen, inner };
  };
  const cases: [string, WireReply, string, number | undefined][] = [
    ['402', reply(402), 'exhausted', undefined],
    [
      '400 insufficient_credits',
      reply(400, '{"error":"insufficient_credits"}'),
      'exhausted',
      undefined,
    ],
    ['401', reply(401), 'invalid', undefined],
    ['429', reply(429, {}, { 'retry-after': '30' }), 'rate_limited', 30],
  ];
  for (const [name, first, state, retry] of cases)
    test(`${name} → report ${state}, retry once on a fresh lease`, async () => {
      const r = fakeRouter();
      const p = platform([first]);
      const f = leasedFetch(
        keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 }),
        p.inner,
        {},
      );
      const res = await f('https://api.kubeez.com/v1/x', {
        method: 'POST',
        headers: {},
        body: '{}',
      });
      expect(res.status).toBe(200);
      expect(p.seen).toEqual(['sk_live_a1', 'sk_live_a2']);
      const rep = JSON.parse(String(r.reports()[0]?.init.body));
      expect(rep.state).toBe(state);
      expect(rep.retryAfterSeconds).toBe(retry);
      expect(r.reports()[0]?.url).toBe(`${ROUTER}/v1/leases/L1/report`);
    });
  test('a second refusal is returned, not retried again; another 400 is untouched', async () => {
    const r = fakeRouter();
    const p = platform([reply(402), reply(402), reply(400, '{"error":"bad model"}')]);
    const f = leasedFetch(
      keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 }),
      p.inner,
      {},
    );
    const init: WireInit = { method: 'GET', headers: {} };
    expect((await f('https://k/v1/a', init)).status).toBe(402);
    const bad = await f('https://k/v1/b', init);
    expect([bad.status, new TextDecoder().decode(await bad.arrayBuffer())]).toEqual([
      400,
      '{"error":"bad model"}',
    ]);
    expect(r.reports().length).toBe(1);
  });
  test('a pinned scope re-leases the same account', async () => {
    const r = fakeRouter();
    const p = platform([reply(429)]);
    const scope = { pin: 'a7' };
    const f = leasedFetch(
      keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 }),
      p.inner,
      scope,
    );
    await f('https://k/v1/poll', { method: 'GET', headers: {} });
    expect(p.seen).toEqual(['sk_live_a7', 'sk_live_a7']);
    const pins = r.calls
      .filter((c) => c.url.endsWith('/v1/leases'))
      .map((c) => JSON.parse(String(c.init.body)).accountId);
    expect(pins).toEqual(['a7', 'a7']);
  });
});
