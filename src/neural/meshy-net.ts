// What Meshy's replies say about waiting, around wire.ts: a fetch wrapper that remembers the last
// reply's Retry-After, so polls can honour it, and which of the two kinds the last HTTP 429 was:
// "Rate limit exceeded", or NoMorePendingTasks / NoMoreConcurrentTasks (the plan's task slots are
// full). The waiting itself is the wire's (`retryForMs`): it bounds every single request, while a
// wait in here would run into that bound and leave a loop posting after the caller has given up.

import { defaultFetch, retryAfterMs, type WireFetch } from './wire.ts';
import { readBody } from './wire-body.ts';

export interface MeshyNet {
  readonly fetch: WireFetch;
  /** Retry-After of the last reply, ms, when it named one. */
  retryAfterMs(): number | undefined;
  /** The kind of the last 429 seen, if any. */
  last429(): 'rate' | 'slots' | undefined;
}

const SLOTS = /NoMore(Pending|Concurrent)Tasks/;
/** Largest 429 body read to tell the kinds apart, bytes. */
const REASON_MAX_BYTES = 64 * 1024;

export function meshyNet(inner: WireFetch | undefined): MeshyNet {
  const go = inner ?? defaultFetch;
  let after: number | undefined;
  let kind: 'rate' | 'slots' | undefined;
  return {
    fetch: async (url, init) => {
      const r = await go(url, init);
      after = retryAfterMs(r.headers.get('retry-after'));
      if (r.status === 429) {
        const text = new TextDecoder().decode(await readBody(r, REASON_MAX_BYTES));
        kind = SLOTS.test(text) ? 'slots' : 'rate';
      }
      return r;
    },
    retryAfterMs: () => after,
    last429: () => kind,
  };
}
