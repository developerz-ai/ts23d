// Leases a platform API key from a multi-ai-router key pool (POST /v1/leases) instead of holding
// one: the router round-robins the pool's keys and parks a key an app reports spent. `keyLease`
// caches one live lease per account until 60 s before it expires, and concurrent acquisitions for
// the same account (or for any account) share one request. The router must be https (http only to
// loopback, credential-url.ts), redirects are refused so the router key is never forwarded, and a
// caller's abort signal also aborts the router call. The credential lives in memory only: never in
// an error, record or log. leased-fetch.ts puts the leased key on platform requests.

import { credentialUrlProblem, sentHeaders } from './credential-url.ts';
import { holdsSecret, keepSecret, plainId } from './secrets.ts';
import {
  defaultFetch,
  failed,
  retryAfterMs,
  type WireFetch,
  type WireInit,
  type WireReply,
  type WireSignal,
} from './wire.ts';
import { readBody } from './wire-body.ts';
import { fault } from './wire-errors.ts';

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

export interface LeaseReport {
  readonly state: LeaseReportState;
  readonly retryAfterSeconds?: number;
  readonly detail?: string;
}

export interface KeyLease {
  /** A cached live lease, or a new one; pinned to `accountId` when given. */
  get(accountId?: string, signal?: WireSignal): Promise<Lease>;
  /** Tells the router what the platform said; the key is dropped from the cache. */
  report(lease: Lease, r: LeaseReport, signal?: WireSignal): Promise<void>;
  /** Returns every cached lease early (they also expire on their own). */
  release(): Promise<void>;
}

/** A lease is reused until this long before it expires. */
export const LEASE_MARGIN_MS = 60_000;
/** Largest lease body read from the router, bytes. */
export const LEASE_MAX_BYTES = 64 * 1024;
const ROUTER_TIMEOUT_MS = 30_000;

const ROUTER_FIX: Readonly<Record<number, string>> = {
  402: 'every key in the pool is out of credit: top one up; the router re-tests it on its own',
  403: 'the router key is not scoped to this pool: mint a key whose scope lists the pool',
  404: 'the pool is unknown: check KEY_ROUTER_POOL (default kubeez)',
  409: 'the router refused the lease (conflict): the pinned account is not leasable now; run again',
};

export const keyRouterReady = (r: KeyRouterOptions | undefined): boolean =>
  !!r && typeof r.url === 'string' && r.url !== '' && typeof r.key === 'string' && r.key !== '';

const str = (v: unknown): v is string => typeof v === 'string' && v !== '';

function readLease(bytes: Uint8Array | undefined, base: string): Lease {
  let v: unknown;
  try {
    v = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : undefined;
  } catch {
    v = undefined;
  }
  const b = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const at = Date.parse(String(b['expiresAt']));
  const scheme = b['authScheme'];
  const credential = b['credential'];
  if (str(credential)) keepSecret(credential); // before anything else of the reply is looked at
  // Both go into paths, the account also into the pending file; the header's name into errors.
  const leaseId = plainId(b['leaseId']);
  const accountId =
    str(b['accountId']) && !holdsSecret(b['accountId']) ? b['accountId'] : undefined;
  const authHeader = plainId(b['authHeader']);
  if (
    leaseId === undefined ||
    accountId === undefined ||
    authHeader === undefined ||
    !str(credential) ||
    (scheme !== 'raw' && scheme !== 'bearer') ||
    Number.isNaN(at)
  )
    failed(
      `${base}/v1/leases answered no usable lease (or one over ${LEASE_MAX_BYTES} bytes)`,
      'check KEY_ROUTER_URL points at the router',
    );
  return { leaseId, accountId, credential, authHeader, authScheme: scheme, expiresAt: at };
}

export function keyLease(
  o: KeyRouterOptions & { readonly fetch?: WireFetch; readonly now?: () => number },
): KeyLease {
  const problem = keyRouterReady(o) ? credentialUrlProblem(o.url) : 'or key is missing';
  if (problem !== undefined)
    throw fault('T3D_RECIPE_INVALID', {
      cause: `key router url (KEY_ROUTER_URL) ${problem}`,
      fix: 'pass keyRouter: { url: process.env.KEY_ROUTER_URL, key: process.env.KEY_ROUTER_KEY } with an https url',
    });
  const base = (o.url ?? '').replace(/\/+$/, '');
  const pool = o.pool || 'kubeez';
  const go = o.fetch ?? defaultFetch;
  const now = o.now ?? Date.now;
  const auth = sentHeaders({ authorization: `Bearer ${o.key}` });
  const cached = new Map<string, Lease>();
  const pending = new Map<string, Promise<Lease>>();
  const live = (l: Lease | undefined): l is Lease =>
    l !== undefined && now() < l.expiresAt - LEASE_MARGIN_MS;

  const call = async (path: string, body: unknown, signal?: WireSignal): Promise<WireReply> => {
    const own = AbortSignal.timeout(ROUTER_TIMEOUT_MS);
    const init: WireInit = {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([own, signal as AbortSignal]) : own,
      redirect: 'error',
    };
    // The transport's own text is dropped: it may quote the request.
    return go(`${base}${path}`, init).catch(() =>
      failed(
        `key router ${base}${path}: ${init.signal?.aborted ? 'no reply in time (or aborted)' : 'unreachable'}`,
        'check KEY_ROUTER_URL and that the router is up',
      ),
    );
  };

  const acquire = async (accountId: string | undefined, signal?: WireSignal): Promise<Lease> => {
    const res = await call('/v1/leases', { pool, ...(accountId ? { accountId } : {}) }, signal);
    if (res.status !== 201 && res.status !== 200) {
      const ms = retryAfterMs(res.headers.get('retry-after'), now());
      failed(
        `key router: lease from pool '${pool}' refused, HTTP ${res.status}`,
        res.status === 429
          ? `every key in the pool is cooling down: run again${ms === undefined ? ' later' : ` after ${Math.ceil(ms / 1000)} s (Retry-After)`}`
          : (ROUTER_FIX[res.status] ?? `check the router log; HTTP ${res.status}`),
      );
    }
    const lease = readLease(await readBody(res, LEASE_MAX_BYTES), base);
    cached.set(lease.accountId, lease);
    return lease;
  };

  return {
    get(accountId, signal) {
      const hit =
        accountId === undefined ? [...cached.values()].reverse().find(live) : cached.get(accountId);
      if (live(hit)) return Promise.resolve(hit);
      // Joiners share the first caller's request (and its signal).
      const slot = accountId ?? '';
      const inFlight = pending.get(slot);
      if (inFlight) return inFlight;
      const p = acquire(accountId, signal).finally(() => pending.delete(slot));
      pending.set(slot, p);
      return p;
    },
    async report(lease, r, signal) {
      if (cached.get(lease.accountId)?.leaseId === lease.leaseId) cached.delete(lease.accountId);
      const res = await call(
        `/v1/leases/${encodeURIComponent(lease.leaseId)}/report`,
        {
          state: r.state,
          ...(r.retryAfterSeconds !== undefined ? { retryAfterSeconds: r.retryAfterSeconds } : {}),
          ...(r.detail ? { detail: r.detail.slice(0, 500) } : {}),
        },
        signal,
      );
      // 404 / 410: the lease already ended (expired, released); the key is out of our hands.
      if (!res.ok && res.status !== 404 && res.status !== 410)
        failed(`key router: report ${r.state} answered HTTP ${res.status}`, 'check the router log');
    },
    async release() {
      const all = [...cached.values()];
      cached.clear();
      for (const l of all) {
        const res = await call(`/v1/leases/${encodeURIComponent(l.leaseId)}/release`, {});
        if (!res.ok && res.status !== 404 && res.status !== 410)
          failed(`key router: release answered HTTP ${res.status}`, 'check the router log');
      }
    },
  };
}
