// Leases a platform API key from a multi-ai-router key pool (POST /v1/leases) instead of holding
// one: the router round-robins the pool's keys and parks a key an app reports spent. `keyLease`
// caches one lease until 60 s before it expires; `leasedFetch` wraps a WireFetch so each request
// carries the leased key, and on the platform's 402 / 400 insufficient_credits (exhausted), 401
// (invalid) or 429 (rate limited) reports the key, leases another and retries once. A scope pins
// later requests to the account that served an earlier one (a generation is polled with the key
// that created it). The credential lives in memory only: never in an error, record or log.

import { Ts23dError } from '../core/index.ts';
import { defaultFetch, failed, type WireFetch, type WireInit, type WireReply } from './wire.ts';

/** Where to lease from. Configured only when both `url` and `key` are non-empty. */
export interface KeyRouterOptions {
  /** The router's origin, e.g. https://router.example.com (KEY_ROUTER_URL). */
  readonly url: string | undefined;
  /** A router key scoped to the pool (KEY_ROUTER_KEY). */
  readonly key: string | undefined;
  /** Pool name, default 'kubeez' (KEY_ROUTER_POOL). */
  readonly pool?: string | undefined;
}

export interface Lease {
  readonly leaseId: string;
  readonly accountId: string;
  readonly credential: string;
  readonly authHeader: string;
  readonly authScheme: 'raw' | 'bearer';
  /** ms since the epoch. */
  readonly expiresAt: number;
}

export type LeaseReportState = 'exhausted' | 'rate_limited' | 'invalid';

export interface KeyLease {
  /** The cached lease, or a new one; pinned to `accountId` when given. */
  get(accountId?: string): Promise<Lease>;
  /** Tells the router what the platform said; the key is dropped from the cache. */
  report(
    lease: Lease,
    state: LeaseReportState,
    retryAfterSeconds?: number,
    detail?: string,
  ): Promise<void>;
  /** Returns the cached lease early (it also expires on its own). */
  release(): Promise<void>;
}

/** A lease is reused until this long before it expires. */
export const LEASE_MARGIN_MS = 60_000;

const ROUTER_FIX: Readonly<Record<number, string>> = {
  402: 'every key in the pool is out of credit: top one up; the router re-tests it on its own',
  403: 'the router key is not scoped to this pool: mint a key whose scope lists the pool',
  404: 'the pool is unknown: check KEY_ROUTER_POOL (default kubeez)',
  409: 'the router refused the lease (conflict): the pinned account is not leasable now; run again',
};

export const keyRouterReady = (r: KeyRouterOptions | undefined): boolean =>
  !!r && typeof r.url === 'string' && r.url !== '' && typeof r.key === 'string' && r.key !== '';

const str = (v: unknown): v is string => typeof v === 'string' && v !== '';

function readLease(v: unknown, url: string): Lease {
  const b = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const at = Date.parse(String(b['expiresAt']));
  const scheme = b['authScheme'];
  if (
    !str(b['leaseId']) ||
    !str(b['accountId']) ||
    !str(b['credential']) ||
    !str(b['authHeader']) ||
    (scheme !== 'raw' && scheme !== 'bearer') ||
    Number.isNaN(at)
  )
    failed(
      `${url}/v1/leases answered no usable lease`,
      'check KEY_ROUTER_URL points at the router',
    );
  return {
    leaseId: b['leaseId'] as string,
    accountId: b['accountId'] as string,
    credential: b['credential'] as string,
    authHeader: b['authHeader'] as string,
    authScheme: scheme,
    expiresAt: at,
  };
}

export function keyLease(
  o: KeyRouterOptions & { readonly fetch?: WireFetch; readonly now?: () => number },
): KeyLease {
  if (!keyRouterReady(o) || !/^https?:\/\/[^/]/.test(o.url ?? ''))
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `key router url '${o.url ?? ''}' or key is missing`,
      fix: 'pass keyRouter: { url: process.env.KEY_ROUTER_URL, key: process.env.KEY_ROUTER_KEY }',
    });
  const base = (o.url ?? '').replace(/\/+$/, '');
  const pool = o.pool || 'kubeez';
  const go = o.fetch ?? defaultFetch;
  const now = o.now ?? Date.now;
  let cached: Lease | undefined;

  const call = async (path: string, body: unknown): Promise<WireReply> => {
    const init: WireInit = {
      method: 'POST',
      headers: { authorization: `Bearer ${o.key}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    };
    return go(`${base}${path}`, init).catch((e: unknown) =>
      failed(
        `key router ${base}${path}: ${e instanceof Error ? e.message : String(e)}`,
        'check KEY_ROUTER_URL and that the router is up',
      ),
    );
  };

  return {
    async get(accountId) {
      if (cached && now() < cached.expiresAt - LEASE_MARGIN_MS)
        if (accountId === undefined || cached.accountId === accountId) return cached;
      const res = await call('/v1/leases', { pool, ...(accountId ? { accountId } : {}) });
      if (res.status !== 201 && res.status !== 200) {
        const ra = res.headers.get('retry-after');
        failed(
          `key router: lease from pool '${pool}' refused, HTTP ${res.status}`,
          res.status === 429
            ? `every key in the pool is cooling down: run again${ra ? ` after ${ra} s (Retry-After)` : ' later'}`
            : (ROUTER_FIX[res.status] ?? `check the router log; HTTP ${res.status}`),
        );
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(new TextDecoder().decode(await res.arrayBuffer()));
      } catch {
        parsed = undefined;
      }
      cached = readLease(parsed, base);
      return cached;
    },
    async report(lease, state, retryAfterSeconds, detail) {
      if (cached?.leaseId === lease.leaseId) cached = undefined;
      const res = await call(`/v1/leases/${encodeURIComponent(lease.leaseId)}/report`, {
        state,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        ...(detail ? { detail: detail.slice(0, 500) } : {}),
      });
      // 404 / 410: the lease already ended (expired, released); the key is out of our hands.
      if (!res.ok && res.status !== 404 && res.status !== 410)
        failed(`key router: report ${state} answered HTTP ${res.status}`, 'check the router log');
    },
    async release() {
      const l = cached;
      cached = undefined;
      if (!l) return;
      const res = await call(`/v1/leases/${encodeURIComponent(l.leaseId)}/release`, {});
      if (!res.ok && res.status !== 404 && res.status !== 410)
        failed(`key router: release answered HTTP ${res.status}`, 'check the router log');
    },
  };
}

/** Which report a platform reply calls for; a read body comes back as a fresh reply. */
async function verdict(
  r: WireReply,
): Promise<{ state?: LeaseReportState; retryAfter?: number; reply: WireReply }> {
  if (r.status === 402) return { state: 'exhausted', reply: r };
  if (r.status === 401) return { state: 'invalid', reply: r };
  if (r.status === 429) {
    const s = Number(r.headers.get('retry-after') ?? Number.NaN);
    return { state: 'rate_limited', ...(Number.isFinite(s) ? { retryAfter: s } : {}), reply: r };
  }
  if (r.status !== 400) return { reply: r };
  const bytes = await r.arrayBuffer();
  const reply: WireReply = {
    ok: r.ok,
    status: r.status,
    headers: r.headers,
    arrayBuffer: async () => bytes,
  };
  const credit = /insufficient_credits/.test(new TextDecoder().decode(bytes));
  return credit ? { state: 'exhausted', reply } : { reply };
}

/** A pin/used pair shared by the requests of one job. */
export interface LeaseScope {
  /** Lease only this account (set after the creating request). */
  pin?: string;
  /** The account the last request went out with. */
  used?: string;
}

export function leasedFetch(lease: KeyLease, inner: WireFetch, scope: LeaseScope): WireFetch {
  const send = async (url: string, init: WireInit): Promise<{ l: Lease; r: WireReply }> => {
    const l = await lease.get(scope.pin);
    scope.used = l.accountId;
    const value = l.authScheme === 'bearer' ? `Bearer ${l.credential}` : l.credential;
    return {
      l,
      r: await inner(url, { ...init, headers: { ...init.headers, [l.authHeader]: value } }),
    };
  };
  return async (url, init) => {
    const first = await send(url, init);
    const v = await verdict(first.r);
    if (!v.state) return v.reply;
    await lease.report(first.l, v.state, v.retryAfter, `platform answered HTTP ${first.r.status}`);
    return (await send(url, init)).r;
  };
}
