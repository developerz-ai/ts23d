// The HTTP plumbing every network adapter shares: one JSON request over fetch (injected or global)
// with a deadline, a byte cap enforced while the body arrives, and the reply's content type
// checked. HTTP 429 is retried while a `retryForMs` budget lasts, each wait the longer of
// the exponential backoff and the server's Retry-After (seconds or an HTTP date); a Retry-After
// past the budget fails at once. `wirePoll` also rides out short outages (GETs only: a POST may
// have been acted on, so it is never repeated). A request with caller headers is not redirected:
// fetch would hand an x-api-key to whatever host the redirect names. Network failures and HTTP
// errors are T3D_NEURAL_FAILED with a fix naming the endpoint (or the caller's `statusFix` /
// `downFix`); a reply of the wrong type or size is T3D_NEURAL_OUTPUT_INVALID. Errors never carry
// headers (API keys) or a URL's query (signed URLs). No Bun or Node API: it runs wherever fetch,
// AbortSignal and atob/btoa exist.

import { isTs23dError, Ts23dError } from '../core/index.ts';
import { readBody, serverSaid } from './wire-body.ts';
import { invalid, isOutage, refusal, shown, unanswered } from './wire-errors.ts';

export { failed, httpStatus } from './wire-errors.ts';

/** A structural subset of fetch's init and Response (no DOM lib needed). */
export interface WireInit {
  readonly method: 'GET' | 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string | Uint8Array;
  readonly signal?: WireSignal;
  /** fetch's redirect mode; 'error' for requests carrying a credential a redirect could forward. */
  readonly redirect?: 'follow' | 'error' | 'manual';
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
  /** Deadline for one request including its body, ms. */
  readonly timeoutMs: number;
  /** Largest reply body accepted, bytes. */
  readonly maxBytes: number;
  readonly fetch?: WireFetch;
  /** Keep retrying HTTP 429 for this long, ms (default: no retry). */
  readonly retryForMs?: number;
  /** First 429 backoff, ms, doubled per retry up to 30 s. Default 1000. */
  readonly backoffMs?: number;
  /** A fix per HTTP status, e.g. { 403: 'grant the key the generate:media scope' }. */
  readonly statusFix?: Readonly<Record<number, string>>;
  /** The fix when nothing answers; default: start the model server at the URL. */
  readonly downFix?: string;
  /** Add the server's own words (its JSON error) to an HTTP error. Off where the request may carry
   *  a credential this layer does not know, so could not blank out (a leased key). */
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
      throw new Ts23dError('T3D_RECIPE_INVALID', {
        cause: `${k} is ${v}`,
        fix: `pass ${k} as a positive number`,
      });
}

/** A point in time a whole job must end by. */
export interface Deadline {
  /** Milliseconds left; ≤ 0 once it has passed. */
  left(): number;
}
export const deadlineIn = (ms: number): Deadline => {
  const until = Date.now() + ms;
  return { left: () => until - Date.now() };
};

/** One request → body bytes and content type; `types` are the accepted content-type prefixes. */
export async function wireBytes(
  o: WireOptions,
  url: string,
  what: string,
  body?: unknown,
  types: readonly string[] = ['application/json'],
): Promise<{ readonly bytes: Uint8Array; readonly type: string }> {
  const until = Date.now() + (o.retryForMs ?? 0);
  let backoff = o.backoffMs ?? 1000;
  for (;;) {
    const r = await attempt(o, url, what, body, types);
    if (!('retryAfterMs' in r)) return r;
    const left = until - Date.now();
    const asked = r.retryAfterMs;
    if (o.retryForMs === undefined || left <= 0 || (asked !== undefined && asked > left))
      refusal(
        429,
        `${what} ${shown(url)}: HTTP 429 rate limited${asked === undefined ? '' : ` (Retry-After ${Math.ceil(asked / 1000)} s)`}`,
        `wait and run again, or raise retryForMs (now ${o.retryForMs ?? 0})`,
      );
    await (o.pause ?? pause)(Math.min(Math.max(asked ?? 0, backoff), left));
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
  const signal = AbortSignal.timeout(o.timeoutMs);
  const headers = o.headers ?? {};
  const at = shown(url);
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
    ...(Object.keys(headers).length > 0 ? { redirect: 'manual' as const } : {}),
  };
  const go = o.fetch ?? defaultFetch;
  const late = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );
  const down = (e: unknown): never => {
    // An injected fetch (the key router) may refuse with its own coded error and fix: keep it.
    if (isTs23dError(e)) throw e;
    const said = (e instanceof Error ? e.message : String(e)).replaceAll(url, at);
    return unanswered(
      `${what} ${at}: ${signal.aborted ? `no reply within ${o.timeoutMs} ms` : said}`,
      `${o.downFix ?? `start the model server at ${at} and check its log`}, or raise timeoutMs (now ${o.timeoutMs})`,
    );
  };
  const res = await Promise.race([go(url, init), late]).catch(down);
  if (res.status === 429) return { retryAfterMs: retryAfterMs(res.headers.get('retry-after')) };
  // (status 0: a browser hides what a redirect it did not follow answered)
  if ((res.status >= 300 && res.status < 400) || res.status === 0)
    refusal(
      res.status,
      `${what} ${at}: HTTP ${res.status}, a redirect to ${shown(res.headers.get('location') ?? 'another address')}`,
      'set the URL in the adapter to the final address: a request that carries your key is never redirected',
    );
  if (!res.ok) {
    const said = o.quoteErrors
      ? await Promise.race([serverSaid(res, headers), late]).catch(() => '')
      : '';
    refusal(
      res.status,
      `${what} ${at}: HTTP ${res.status}${said}`,
      o.statusFix?.[res.status] ??
        `check the model server log at ${at}; HTTP ${res.status} means it refused or crashed on the job`,
    );
  }
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  if (!types.some((t) => type.startsWith(t)))
    invalid(
      `${what} ${at}: reply is '${type || 'untyped'}', not ${types.join(' or ')}`,
      `the server must answer ${types.join(' or ')}`,
    );
  const bytes = await Promise.race([readBody(res, o.maxBytes), late]).catch(down);
  if (!bytes)
    return invalid(
      `${what} ${at}: reply is ${res.headers.get('content-length') ?? 'more'} bytes, cap ${o.maxBytes}`,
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

/** Times a status poll is asked before an outage counts as one. */
const POLL_TRIES = 5;

/** `wireJson` for a job's status: the job runs on while its server restarts or a proxy hiccups, so
 *  a lost reply or an HTTP 5xx is asked again (backing off) before the job is given up. */
export async function wirePoll(o: WireOptions, url: string, what: string): Promise<unknown> {
  let wait = o.backoffMs ?? 1000;
  for (let n = 1; ; n++) {
    try {
      return await wireJson(o, url, what);
    } catch (e) {
      if (n === POLL_TRIES || !isOutage(e)) throw e;
    }
    await (o.pause ?? pause)(wait);
    wait = Math.min(wait * 2, 30_000);
  }
}

export function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s: string, what: string): Uint8Array {
  try {
    return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  } catch {
    return invalid(`${what} is not base64`, 'encode output bytes as standard base64');
  }
}

/** Resolve after `ms` (job polling). */
export const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
