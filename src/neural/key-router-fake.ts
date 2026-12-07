// Test double of a multi-ai-router key pool for key-lease.test.ts and leased-fetch.test.ts (not
// exported): a scripted WireFetch that hands out sk_live_<account> keys for accounts a1, a2, …
// (or the pinned one) and records every call. No network.

import { expect } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import type { WireFetch, WireInit, WireReply } from './wire.ts';

export const ROUTER = 'https://router.test';
/** The fake clock; leases expire 15 min later. */
export const T0 = Date.parse('2026-12-06T10:00:00Z');

export const reply = (
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {},
): WireReply => {
  const bytes = new TextEncoder().encode(typeof body === 'string' ? body : JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
    arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer,
  };
};

export interface Call {
  readonly url: string;
  readonly init: WireInit;
}

/** `refuse` answers every lease request; `gate` holds lease replies until it resolves. */
export function fakeRouter(refuse?: WireReply, gate?: Promise<void>) {
  const calls: Call[] = [];
  let n = 0;
  const fetch: WireFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/v1/leases')) {
      if (refuse) return refuse;
      const want = JSON.parse(String(init.body)) as { accountId?: string };
      n++;
      const id = n;
      if (gate) await gate;
      const accountId = want.accountId ?? `a${id}`;
      return reply(201, {
        leaseId: `L${id}`,
        accountId,
        credential: `sk_live_${accountId}`,
        authHeader: 'X-API-Key',
        authScheme: 'raw',
        baseUrl: 'https://api.kubeez.com',
        expiresAt: '2026-12-06T10:15:00.000Z',
      });
    }
    return reply(url.endsWith('/release') ? 204 : 200);
  };
  const ending = (s: string): Call[] => calls.filter((c) => c.url.endsWith(s));
  return {
    calls,
    fetch,
    leases: () => ending('/v1/leases'),
    reports: () => ending('/report'),
    releases: () => ending('/release'),
  };
}

export const err = async (p: Promise<unknown>): Promise<Ts23dError> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(Ts23dError);
  return e as Ts23dError;
};
