// The HTTP plumbing every network adapter shares: one JSON request over fetch (injected or global)
// with a timeout, a byte cap enforced while the body arrives, and the reply's content type
// checked. With a job `deadline`, HTTP 429 is waited out (the longer of the exponential backoff and
// the server's Retry-After, seconds or an HTTP date). The clock is read by the last function that
// has the request before the transport (`send`, below whatever leases a key for it): nothing, above
// all no paid create, leaves once the time is up, however late a wait ends. Nothing else is asked
// again here: a POST may have been acted on (status polls: wire-poll.ts). Redirects
// are refused (a download follows them itself, wire-download.ts): fetch would hand an x-api-key, and on a
// 307/308 the job with its input files, to whatever host the redirect names. Network failures and
// HTTP errors are T3D_NEURAL_FAILED with a fix naming the endpoint (or the caller's `statusFix` /
// `downFix`); a reply of the wrong type or size is T3D_NEURAL_OUTPUT_INVALID. Errors never carry
// headers (API keys), a URL's query (signed URLs) or where a redirect leads. No Bun or Node API: it
// runs wherever fetch, AbortSignal and atob/btoa exist.

import { isTs23dError } from '../core/index.ts';
import { keepHeaders, keepUrl, quote, said, saidAddress } from './secrets.ts';
import { readBody, serverSaid } from './wire-body.ts';
import {
  didNothing,
  fault,
  invalid,
  refusal,
  shown,
  turnedDown,
  unanswered,
  unsent,
} from './wire-errors.ts';

export { fromBase64, toBase64 } from './base64.ts';
export { failed, httpStatus } from './wire-errors.ts';

/** A structural subset of fetch's init and Response (no DOM lib needed). */
export interface WireInit {
  readonly method: 'GET' | 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
  readonly signal?: WireSignal;
  /** fetch's redirect mode: never 'follow'. */
  readonly redirect?: 'error' | 'manual';
}
/** An AbortSignal, typed structurally: consumers may compile without the DOM lib. */
export interface WireSignal {
  readonly aborted: boolean;
}
export interface WireReply {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  /** The body as a stream, where the transport has one: read up to the cap, then dropped. */
  readonly body?: { getReader(): WireReader } | null;
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface WireReader {
  read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array | undefined }>;
  cancel(): Promise<void>;
}
export type WireFetch = (url: string, init: WireInit) => Promise<WireReply>;

export interface WireOptions {
  /** Headers sent with every request (API keys): the caller's, never read from the environment. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Longest one request may take including its body, ms. */
  readonly timeoutMs: number;
  /** Largest reply body accepted, bytes. */
  readonly maxBytes: number;
  readonly fetch?: WireFetch;
  /** The end of the job this request belongs to: HTTP 429 is waited out until then, and nothing is
   *  sent after it. Without one, a 429 is an error at once. */
  readonly deadline?: Deadline;
  /** Around the transport: what a request waits for before it can leave (a leased key), or where it
   *  goes on to (a download's redirects). The `send` it gets is the last to see the request, and refuses one whose time is up. */
  readonly through?: (send: WireFetch) => WireFetch;
  /** The URL is a server's words too: the address of a file it made. */
  readonly theirs?: boolean;
  /** First 429 backoff, ms, doubled per retry up to 30 s. Default 1000. */
  readonly backoffMs?: number;
  /** A fix per HTTP status, e.g. { 403: 'grant the key the generate:media scope' }. */
  readonly statusFix?: Readonly<Record<number, string>>;
  /** The fix when nothing answers; default: start the model server at the URL. */
  readonly downFix?: string;
  /** Add the server's own words (its JSON error) to an HTTP error. */
  readonly quoteErrors?: boolean;
  /** How a 429 or an outage waits; default `pause` (injectable for tests). */
  readonly pause?: (ms: number) => Promise<void>;
}

/** A 429 reply: how long the server asked to wait, when it said (Retry-After). */
interface RateLimited {
  readonly retryAfterMs: number | undefined;
}

/** Retry-After → ms: delta-seconds or an HTTP date; undefined when absent or unreadable. */
export function retryAfterMs(v: string | null, now = Date.now()): number | undefined {
  if (v === null || v.trim() === '') return undefined;
  if (/^\s*\d+\s*$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

/** The global fetch as a WireFetch: the signal must be a real AbortSignal (wire passes one). */
export const defaultFetch: WireFetch = (u, i) =>
  fetch(u, {
    method: i.method,
    headers: i.headers,
    ...(i.signal === undefined ? {} : { signal: i.signal as AbortSignal }),
    ...(i.redirect === undefined ? {} : { redirect: i.redirect }),
    ...(i.body === undefined
      ? {}
      : { body: typeof i.body === 'string' ? i.body : new Blob([new Uint8Array(i.body)]) }),
  }) as Promise<WireReply>;

/** A non-JSON request body (multipart uploads). */
export interface RawBody {
  readonly raw: Uint8Array;
  readonly type: string;
}

const isRaw = (b: unknown): b is RawBody =>
  typeof b === 'object' && b !== null && (b as Partial<RawBody>).raw instanceof Uint8Array;

export const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;

export function checkWire(o: { readonly timeoutMs: number; readonly maxBytes: number }): void {
  for (const [k, v] of [
    ['timeoutMs', o.timeoutMs],
    ['maxBytes', o.maxBytes],
  ] as const)
    if (!(Number.isFinite(v) && v > 0))
      throw fault('T3D_RECIPE_INVALID', {
        cause: `${k} is ${v}`,
        fix: `pass ${k} as a positive number`,
      });
}

/** A point in time a whole job must end by. */
export interface Deadline {
  /** Milliseconds left; ≤ 0 once it has passed. */
  left(): number;
  /** The option that sets it, for fixes; default `jobTimeoutMs`. */
  readonly option?: string;
}
export const deadlineIn = (ms: number, option?: string): Deadline => {
  const until = Date.now() + ms;
  return { left: () => until - Date.now(), ...(option ? { option } : {}) };
};
/** The time of day, for what is written down (the clock is read in this file alone). */
export const nowMs = (): number => Date.now();
const raise = (d: Deadline): string => `run again, or raise ${d.option ?? 'jobTimeoutMs'}`;

/** One request → body bytes and content type; `types` are the accepted content-type prefixes. */
export async function wireBytes(
  o: WireOptions,
  url: string,
  what: string,
  body?: unknown,
  types: readonly string[] = ['application/json'],
): Promise<{ readonly bytes: Uint8Array; readonly type: string }> {
  const { deadline } = o;
  const at = o.theirs ? saidAddress(url, shown(url)) : shown(url);
  const limited = ({ retryAfterMs: asked }: RateLimited): never =>
    refusal(
      429,
      `${what} ${at}: HTTP 429 rate limited${asked === undefined ? '' : ` (Retry-After ${Math.ceil(asked / 1000)} s)`}`,
      deadline ? `wait, then ${raise(deadline)}` : 'wait and run again',
    );
  let backoff = o.backoffMs ?? 1000;
  for (;;) {
    const r = await attempt(o, url, what, body, types);
    if (!('retryAfterMs' in r)) return r;
    const wait = Math.max(r.retryAfterMs ?? 0, backoff);
    if (!deadline || wait >= deadline.left()) return limited(r);
    await (o.pause ?? pause)(wait);
    // Again after the wait, which may have ended late: a create sent now is paid by a job given up.
    if (deadline.left() <= 0) return limited(r);
    backoff = Math.min(backoff * 2, 30_000);
  }
}

async function attempt(
  o: WireOptions,
  url: string,
  what: string,
  body: unknown,
  types: readonly string[],
): Promise<{ readonly bytes: Uint8Array; readonly type: string } | RateLimited> {
  // A GET ends with the job. A POST under way keeps its own time: cut short, nobody could tell
  // whether it was acted on, and paid.
  const ms =
    body === undefined && o.deadline
      ? Math.max(1, Math.min(o.timeoutMs, o.deadline.left()))
      : o.timeoutMs;
  const signal = AbortSignal.timeout(ms);
  const headers = o.headers ?? {};
  keepHeaders(headers);
  keepUrl(url);
  const at = o.theirs ? saidAddress(url, shown(url)) : shown(url);
  const type0 = isRaw(body) ? body.type : 'application/json';
  const init: WireInit = {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      accept: types.join(', '),
      ...(body === undefined ? {} : { 'content-type': type0 }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: isRaw(body) ? body.raw : JSON.stringify(body) }),
    signal,
    redirect: 'manual',
  };
  let gone = false; // it may have been acted on: sent, and not turned down
  const inTime = (): void => {
    if (o.deadline && o.deadline.left() <= 0)
      unsent(`${what} ${at}: not sent, the job's time was up`, raise(o.deadline));
  };
  const send: WireFetch = async (to, i) => {
    inTime();
    // Given up already: this answer is heard by nobody, but a create sent now would be paid.
    if (signal.aborted) unsent(`${what} ${at}: not sent within ${ms} ms`, 'run again');
    gone = true;
    const r = await (o.fetch ?? defaultFetch)(to, i);
    gone = !turnedDown(r.status);
    return r;
  };
  inTime(); // no key is leased for nothing
  const go = o.through?.(send) ?? send;
  const late = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );
  const down = (e: unknown): never => {
    // What is around the transport (the key router) may refuse with its own error and fix: keep it.
    if (isTs23dError(e)) throw gone ? e : didNothing(e);
    if (signal.aborted && !gone)
      return unsent(
        `${what} ${at}: not sent within ${ms} ms, no key was leased in time`,
        'run again',
      );
    const text = (e instanceof Error ? e.message : String(e)).replaceAll(url, at);
    const why = o.theirs ? 'the connection failed' : said(text); // it may name a signed address
    const cut = o.deadline && ms < o.timeoutMs ? raise(o.deadline) : undefined;
    return unanswered(
      `${what} ${at}: ${signal.aborted ? `no reply within ${ms} ms` : why}`,
      signal.aborted && cut
        ? cut
        : `${o.downFix ?? `start the model server at ${at} and check its log`}, or raise timeoutMs (now ${o.timeoutMs})`,
    );
  };
  const res = await Promise.race([go(url, init), late]).catch(down);
  if (res.status === 429) return { retryAfterMs: retryAfterMs(res.headers.get('retry-after')) };
  // (status 0: a browser hides what a redirect it did not follow answered)
  if ((res.status >= 300 && res.status < 400) || res.status === 0)
    refusal(
      res.status,
      `${what} ${at}: HTTP ${res.status}, a redirect to another address, which was not followed`,
      'set the URL in the adapter to the final address (`curl -I` on this one shows it): a job and its key go nowhere else',
    );
  if (!res.ok) {
    const words = o.quoteErrors ? await Promise.race([serverSaid(res), late]).catch(() => '') : '';
    refusal(
      res.status,
      `${what} ${at}: HTTP ${res.status}${words}`,
      o.statusFix?.[res.status] ??
        `check the model server log at ${at}; HTTP ${res.status} means it refused or crashed on the job`,
    );
  }
  const typed = res.headers.get('content-type') ?? '';
  const type = typed.toLowerCase();
  if (!types.some((t) => type.startsWith(t)))
    invalid(
      `${what} ${at}: reply is '${quote(typed, 100) || 'untyped'}', not ${types.join(' or ')}`,
      `the server must answer ${types.join(' or ')}`,
    );
  const bytes = await Promise.race([readBody(res, o.maxBytes), late]).catch(down);
  if (!bytes)
    return invalid(
      `${what} ${at}: reply is ${Number(res.headers.get('content-length')) || 'more'} bytes, cap ${o.maxBytes}`,
      "ask for smaller outputs, or raise the adapter's maxBytes in t3d.config.ts: http(url, model, { maxBytes: 256 * 1024 * 1024 })",
    );
  return { bytes, type };
}

/** One request → parsed JSON. `what` names the call in errors. */
export async function wireJson(
  o: WireOptions,
  url: string,
  what: string,
  body?: unknown,
): Promise<unknown> {
  const { bytes } = await wireBytes(o, url, what, body);
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return invalid(`${what} ${shown(url)}: reply is not JSON`, 'the server must answer valid JSON');
  }
}

/** Resolve after `ms` (job polling). */
export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
