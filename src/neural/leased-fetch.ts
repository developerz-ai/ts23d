// Wraps a WireFetch so each platform request carries a key leased from the key router
// (key-lease.ts). On the platform's 402 / 400 insufficient_credits (exhausted), 401 (invalid) or
// 429 (rate limited) it reports the key, leases another and sends the request once more, reporting
// that reply too when it is also refused; the wire's outer 429 loop may then call again. A scope
// pins later requests to the account that served an earlier one (a generation is polled with the
// key that created it); a pinned 429 is not reported or swapped, so the wire backs off on the same
// key within the job deadline instead of losing a paid generation. Redirects are refused: fetch
// would forward the key header to another origin. An error of the router (no key to be had) is
// marked as one where the platform did nothing: a create it stops is not taken for a paid one.

import { sentHeaders } from './credential-url.ts';
import type { KeyLease, Lease, LeaseReportState } from './key-lease.ts';
import { retryAfterMs, type WireFetch, type WireInit, type WireReply } from './wire.ts';
import { readBody } from './wire-body.ts';
import { didNothing } from './wire-errors.ts';

/** Largest error body read to classify a 400, bytes. */
const ERROR_MAX_BYTES = 64 * 1024;

/** Which report a platform reply calls for; a read body comes back as a fresh reply. */
async function verdict(
  r: WireReply,
  now: number,
): Promise<{ state?: LeaseReportState; retryAfter?: number; reply: WireReply }> {
  if (r.status === 402) return { state: 'exhausted', reply: r };
  if (r.status === 401) return { state: 'invalid', reply: r };
  if (r.status === 429) {
    const ms = retryAfterMs(r.headers.get('retry-after'), now);
    return {
      state: 'rate_limited',
      ...(ms === undefined ? {} : { retryAfter: Math.ceil(ms / 1000) }),
      reply: r,
    };
  }
  if (r.status !== 400) return { reply: r };
  // An oversized body is not read (or not kept): the wire fails a 400 on its status alone.
  const kept = (await readBody(r, ERROR_MAX_BYTES)) ?? new Uint8Array();
  const reply: WireReply = {
    ok: r.ok,
    status: r.status,
    headers: r.headers,
    arrayBuffer: async () => kept.slice().buffer as ArrayBuffer,
  };
  const credit = /insufficient_credits/.test(new TextDecoder().decode(kept));
  return credit ? { state: 'exhausted', reply } : { reply };
}

/** A pin/used pair shared by the requests of one job. */
export interface LeaseScope {
  /** Lease only this account (set after the creating request). */
  pin?: string;
  /** The account the last request went out with. */
  used?: string;
  /** The key header it carried: to blank it out of what the platform says. */
  sent?: Readonly<Record<string, string>>;
}

export function leasedFetch(
  lease: KeyLease,
  inner: WireFetch,
  scope: LeaseScope,
  now: () => number = Date.now,
): WireFetch {
  const unmoved = (e: unknown): never => {
    throw didNothing(e);
  };
  const send = async (url: string, init: WireInit): Promise<{ l: Lease; r: WireReply }> => {
    const l = await lease.get(scope.pin, init.signal).catch(unmoved);
    scope.used = l.accountId;
    const value = l.authScheme === 'bearer' ? `Bearer ${l.credential}` : l.credential;
    scope.sent = sentHeaders({ [l.authHeader]: value });
    const headers = { ...init.headers, ...scope.sent };
    const redirect = init.redirect === 'manual' ? 'manual' : 'error';
    return { l, r: await inner(url, { ...init, headers, redirect }) };
  };
  /** Reports a refused key; `swap` says another lease may serve the request. */
  const judge = async (
    s: { l: Lease; r: WireReply },
    init: WireInit,
  ): Promise<{ swap: boolean; reply: WireReply }> => {
    const v = await verdict(s.r, now());
    if (!v.state || (v.state === 'rate_limited' && scope.pin !== undefined))
      return { swap: false, reply: v.reply };
    const said = {
      state: v.state,
      ...(v.retryAfter === undefined ? {} : { retryAfterSeconds: v.retryAfter }),
      detail: `platform answered HTTP ${s.r.status}`,
    };
    await lease.report(s.l, said, init.signal).catch(unmoved);
    return { swap: true, reply: v.reply };
  };
  return async (url, init) => {
    const first = await judge(await send(url, init), init);
    if (!first.swap) return first.reply;
    return (await judge(await send(url, init), init)).reply;
  };
}
