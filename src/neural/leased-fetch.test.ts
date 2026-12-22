// leasedFetch against a fake router (key-router-fake.ts) and a scripted platform: no network.

import { describe, expect, test } from 'bun:test';
import { type KeyLease, keyLease } from './key-lease.ts';
import { fakeRouter, ROUTER, reply, T0 } from './key-router-fake.ts';
import { type LeaseScope, leasedFetch } from './leased-fetch.ts';
import { type WireFetch, type WireInit, type WireReply, wireJson } from './wire.ts';
import { refused } from './wire-errors.ts';

const platform = (answers: WireReply[]) => {
  const seen: string[] = [];
  const inits: WireInit[] = [];
  const inner: WireFetch = async (_u, i) => {
    seen.push(String(i.headers['X-API-Key']));
    inits.push(i);
    return answers.shift() ?? reply(200, { ok: true });
  };
  return { seen, inits, inner };
};

const setup = (answers: WireReply[], scope: LeaseScope = {}) => {
  const r = fakeRouter();
  const p = platform(answers);
  const f = leasedFetch(
    keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 }),
    p.inner,
    scope,
    () => T0,
  );
  return { r, p, f };
};

const LEASE = {
  leaseId: 'L1',
  accountId: 'a1',
  authHeader: 'x-api-key',
  authScheme: 'raw',
  expiresAt: '2999-01-01T00:00:00Z',
};
const GET: WireInit = { method: 'GET', headers: {} };
const reported = (r: ReturnType<typeof fakeRouter>) =>
  r.reports().map((c) => JSON.parse(String(c.init.body)) as Record<string, unknown>);

describe('leasedFetch: refusals', () => {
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
    [
      '429 with an HTTP date',
      reply(429, {}, { 'retry-after': new Date(T0 + 45_000).toUTCString() }),
      'rate_limited',
      45,
    ],
  ];
  for (const [name, first, state, retry] of cases)
    test(`${name} → report ${state}, send once more on a fresh lease`, async () => {
      const { r, p, f } = setup([first]);
      const res = await f('https://api.kubeez.com/v1/x', { ...GET, method: 'POST', body: '{}' });
      expect(res.status).toBe(200);
      expect(p.seen).toEqual(['sk_live_a1', 'sk_live_a2']);
      expect(reported(r)[0]?.['state']).toBe(state);
      expect(reported(r)[0]?.['retryAfterSeconds']).toBe(retry);
      expect(r.reports()[0]?.url).toBe(`${ROUTER}/v1/leases/L1/report`);
    });
  test('a second refusal is reported too and returned, with no third request', async () => {
    const { r, p, f } = setup([reply(402), reply(402)]);
    expect((await f('https://k/v1/a', GET)).status).toBe(402);
    expect(p.seen.length).toBe(2);
    expect(reported(r).map((b) => b['state'])).toEqual(['exhausted', 'exhausted']);
    expect(r.reports().map((c) => c.url)).toEqual([
      `${ROUTER}/v1/leases/L1/report`,
      `${ROUTER}/v1/leases/L2/report`,
    ]);
    expect((await f('https://k/v1/b', GET)).status).toBe(200);
    expect(p.seen[2]).toBe('sk_live_a3');
  });
  test('another 400 is untouched and its body kept', async () => {
    const { r, f } = setup([reply(400, '{"error":"bad model"}')]);
    const bad = await f('https://k/v1/b', GET);
    expect([bad.status, new TextDecoder().decode(await bad.arrayBuffer())]).toEqual([
      400,
      '{"error":"bad model"}',
    ]);
    expect(r.reports()).toEqual([]);
  });
});

describe('leasedFetch: a create whose time runs out while a key is leased', () => {
  /** Asks for a paid create; the `slow`th lease takes the rest of the job's time. */
  const create = async (answers: WireReply[], slow: number) => {
    let left = 1000;
    let leases = 0;
    const r = fakeRouter();
    const p = platform(answers);
    const lease = keyLease({
      url: ROUTER,
      key: 'k',
      now: () => T0,
      fetch: async (url, init) => {
        if (url.endsWith('/v1/leases') && ++leases === slow) left = -1;
        return r.fetch(url, init);
      },
    });
    const o = {
      timeoutMs: 60_000,
      maxBytes: 1024,
      deadline: { left: () => left },
      fetch: p.inner,
      through: (send: WireFetch) => leasedFetch(lease, send, {}),
    };
    const e = await wireJson(o, 'https://k/v1/create', 'create', {}).catch((x: unknown) => x);
    return { e, seen: p.seen };
  };

  test('is not sent, and the error proves that nothing was created', async () => {
    const { e, seen } = await create([], 1);
    expect([seen, refused(e), String(e)]).toEqual([[], true, expect.stringContaining('not sent')]);
  });

  test('is not sent again with a swapped key either', async () => {
    const { e, seen } = await create([reply(402)], 2);
    expect([seen, refused(e)]).toEqual([['sk_live_a1'], true]);
  });

  test('is not sent with a credential that no header can hold: nothing was created either', async () => {
    const p = platform([]);
    const bad = { ...LEASE, credential: 'two\nlines-7' };
    const lease = keyLease({ url: ROUTER, key: 'k', fetch: async () => reply(201, bad) });
    const o = {
      timeoutMs: 60_000,
      maxBytes: 1024,
      fetch: p.inner,
      through: (send: WireFetch) => leasedFetch(lease, send, {}),
    };
    const e = await wireJson(o, 'https://k/v1/create', 'create', {}).catch((x: unknown) => x);
    expect([p.seen, refused(e)]).toEqual([[], true]);
    expect(`${String(e)}${(e as { fix: string }).fix}`).not.toContain('lines-7');
  });

  test('is not made when the key was refused and the router never answers the report', async () => {
    const r = fakeRouter();
    const p = platform([reply(402)]);
    const fetch: WireFetch = (url, init) =>
      url.endsWith('/report') ? new Promise(() => {}) : r.fetch(url, init);
    const lease = keyLease({ url: ROUTER, key: 'k', now: () => T0, fetch });
    const o = {
      timeoutMs: 100,
      maxBytes: 1024,
      fetch: p.inner,
      through: (send: WireFetch) => leasedFetch(lease, send, {}),
    };
    const e = await wireJson(o, 'https://k/v1/create', 'create', {}).catch((x: unknown) => x);
    expect([p.seen.length, refused(e)]).toEqual([1, true]);
  });

  test('is not sent by a lease that comes after the request was given up', async () => {
    const r = fakeRouter();
    const p = platform([]);
    let give = (): void => {};
    const held = new Promise<void>((resolve) => {
      give = resolve;
    });
    let answered: Promise<unknown> = Promise.resolve();
    const lease = keyLease({ url: ROUTER, key: 'k', now: () => T0, fetch: r.fetch });
    const slow: KeyLease = { ...lease, get: (id) => held.then(() => lease.get(id)) };
    const through = (send: WireFetch): WireFetch => {
      const f = leasedFetch(slow, send, {});
      return (url, init) => {
        const answer = f(url, init);
        answered = answer.catch((e: unknown) => e);
        return answer;
      };
    };
    const o = { timeoutMs: 50, maxBytes: 1024, fetch: p.inner, through };
    const e = await wireJson(o, 'https://k/v1/create', 'create', {}).catch((x: unknown) => x);
    expect(refused(e)).toBe(true); // so the marker of a paid job is cleared, and the next run buys it
    give();
    expect(String(await answered)).toContain('not sent');
    expect(p.seen).toEqual([]);
  });
});

describe('leasedFetch: pinning and transport', () => {
  test('a pinned 429 keeps the key: no report, no swap, the wire backs off', async () => {
    const scope = { pin: 'a7' };
    const { r, p, f } = setup([reply(429, {}, { 'retry-after': '5' })], scope);
    expect((await f('https://k/v1/poll', GET)).status).toBe(429);
    expect((await f('https://k/v1/poll', GET)).status).toBe(200);
    expect(p.seen).toEqual(['sk_live_a7', 'sk_live_a7']);
    expect(r.reports()).toEqual([]);
    expect(r.leases().length).toBe(1);
  });
  test('a pinned 402 re-leases the same account', async () => {
    const { r, p, f } = setup([reply(402)], { pin: 'a7' });
    await f('https://k/v1/poll', GET);
    expect(p.seen).toEqual(['sk_live_a7', 'sk_live_a7']);
    expect(r.leases().map((c) => JSON.parse(String(c.init.body)).accountId)).toEqual(['a7', 'a7']);
  });
  test('platform requests refuse redirects and keep the caller signal', async () => {
    const { p, f } = setup([]);
    const signal = new AbortController().signal;
    await f('https://k/v1/x', { ...GET, signal });
    expect(p.inits[0]?.redirect).toBe('error');
    expect(p.inits[0]?.signal).toBe(signal);
  });
});
