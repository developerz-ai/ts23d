// leasedFetch against a fake router (key-router-fake.ts) and a scripted platform: no network.

import { describe, expect, test } from 'bun:test';
import { keyLease } from './key-lease.ts';
import { fakeRouter, ROUTER, reply, T0 } from './key-router-fake.ts';
import { type LeaseScope, leasedFetch } from './leased-fetch.ts';
import type { WireFetch, WireInit, WireReply } from './wire.ts';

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
