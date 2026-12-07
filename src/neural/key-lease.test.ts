// keyLease against a fake router (key-router-fake.ts): no network.

import { describe, expect, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { keyLease, keyRouterReady, LEASE_MARGIN_MS, LEASE_MAX_BYTES } from './key-lease.ts';
import { err, fakeRouter, ROUTER, reply, T0 } from './key-router-fake.ts';
import type { WireFetch } from './wire.ts';

describe('keyLease: failures first', () => {
  test('router 402 → T3D_NEURAL_FAILED naming credit, never the router key', async () => {
    const r = fakeRouter(reply(402, { error: 'all exhausted' }));
    const e = await err(keyLease({ url: ROUTER, key: 'mar_live_secret', fetch: r.fetch }).get());
    expect(e.code).toBe('T3D_NEURAL_FAILED');
    expect(e.fix).toContain('out of credit');
    expect(`${e.message}${e.fix}`).not.toContain('mar_live_secret');
  });
  test('a transport rejection quoting a credential is not echoed', async () => {
    const fetch: WireFetch = async () => {
      throw new TypeError('connect failed: authorization Bearer mar_live_secret');
    };
    const e = await err(keyLease({ url: ROUTER, key: 'mar_live_secret', fetch }).get());
    expect(e.code).toBe('T3D_NEURAL_FAILED');
    expect(`${e.message}${e.fix}`).not.toContain('mar_live_secret');
  });
  test('router 429 → the fix names Retry-After, seconds or an HTTP date', async () => {
    const f = (ra: string) =>
      err(
        keyLease({
          url: ROUTER,
          key: 'k',
          fetch: fakeRouter(reply(429, {}, { 'retry-after': ra })).fetch,
          now: () => T0,
        }).get(),
      );
    expect((await f('42')).fix).toContain('after 42 s');
    expect((await f(new Date(T0 + 90_000).toUTCString())).fix).toContain('after 90 s');
  });
  test('router 403 / 404 name scope and pool', async () => {
    const f = (s: number) =>
      err(keyLease({ url: ROUTER, key: 'k', fetch: fakeRouter(reply(s)).fetch }).get());
    expect((await f(403)).fix).toContain('scoped');
    expect((await f(404)).fix).toContain('KEY_ROUTER_POOL');
  });
  test('a missing url or key, plain http or userinfo is refused before any call', () => {
    expect(keyRouterReady({ url: ROUTER, key: '' })).toBe(false);
    const r = fakeRouter();
    for (const url of [undefined, 'http://router.example.com', 'https://u:hunter2@router.test']) {
      let e: unknown;
      try {
        keyLease({ url, key: 'k', fetch: r.fetch });
      } catch (x) {
        e = x;
      }
      expect(e).toBeInstanceOf(Ts23dError);
      expect(String((e as Ts23dError).message)).not.toContain('hunter2');
    }
    expect(r.calls).toEqual([]);
    expect(() => keyLease({ url: 'http://127.0.0.1:4000', key: 'k' })).not.toThrow();
  });
  test('an oversized lease body is refused, declared or not', async () => {
    const big = reply(201, 'x'.repeat(LEASE_MAX_BYTES + 1));
    const e = await err(keyLease({ url: ROUTER, key: 'k', fetch: async () => big }).get());
    expect(e.message).toContain('no usable lease');
    const declared = reply(201, {}, { 'content-length': String(LEASE_MAX_BYTES + 1) });
    const read = { n: 0 };
    const fetch: WireFetch = async () => ({
      ...declared,
      arrayBuffer: async () => {
        read.n++;
        return new ArrayBuffer(0);
      },
    });
    await err(keyLease({ url: ROUTER, key: 'k', fetch }).get());
    expect(read.n).toBe(0);
  });
});

describe('keyLease: transport', () => {
  test('router calls refuse redirects and carry the caller signal', async () => {
    const r = fakeRouter();
    const caller = new AbortController();
    await keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 }).get(
      undefined,
      caller.signal,
    );
    const init = r.calls[0]?.init;
    expect(init?.redirect).toBe('error');
    expect(init?.signal?.aborted).toBe(false);
    caller.abort();
    expect(init?.signal?.aborted).toBe(true);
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
  test('leases are cached per account: alternating pins lease each once, release returns both', async () => {
    const r = fakeRouter();
    const l = keyLease({ url: ROUTER, key: 'k', pool: 'imgs', fetch: r.fetch, now: () => T0 });
    for (let i = 0; i < 3; i++) {
      await l.get('a8');
      await l.get('a9');
    }
    expect(r.leases().map((c) => JSON.parse(String(c.init.body)))).toEqual([
      { pool: 'imgs', accountId: 'a8' },
      { pool: 'imgs', accountId: 'a9' },
    ]);
    await l.release();
    expect(r.releases().map((c) => c.url)).toEqual([
      `${ROUTER}/v1/leases/L1/release`,
      `${ROUTER}/v1/leases/L2/release`,
    ]);
  });
  test('concurrent gets share one acquisition', async () => {
    let open = (): void => undefined;
    const r = fakeRouter(
      undefined,
      new Promise<void>((res) => {
        open = res;
      }),
    );
    const l = keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 });
    const both = Promise.all([l.get('a5'), l.get('a5')]);
    open();
    const [x, y] = await both;
    expect(x.leaseId).toBe(y.leaseId);
    expect(r.leases().length).toBe(1);
  });
  test('report drops the cached lease and sends state, delay and detail', async () => {
    const r = fakeRouter();
    const l = keyLease({ url: ROUTER, key: 'k', fetch: r.fetch, now: () => T0 });
    const b = await l.get('a9');
    await l.report(b, { state: 'rate_limited', retryAfterSeconds: 30, detail: 'HTTP 429' });
    expect(JSON.parse(String(r.reports()[0]?.init.body))).toEqual({
      state: 'rate_limited',
      retryAfterSeconds: 30,
      detail: 'HTTP 429',
    });
    expect((await l.get('a9')).leaseId).not.toBe(b.leaseId);
  });
});
