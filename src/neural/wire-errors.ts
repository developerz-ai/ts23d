// The errors of the neural layer and what callers may ask about them. `fault` is the only place
// they are made: whatever a cause or a fix quotes, no credential is in it (secrets.ts;
// wire-errors.test.ts holds the rule). About a T3D_NEURAL_FAILED of the HTTP plumbing (wire.ts):
// the HTTP status behind it, whether it was an outage (no reply, 5xx) that asking again may cure,
// and whether it proves that nothing was created (`refused`: a paid create may be sent again). Kept
// beside the error object, not read back out of its text: a server's quoted words may say
// "HTTP 404" too, and a Meshy create misread as refused would be posted, and charged, twice.

import { type ErrorCode, isTs23dError, Ts23dError } from '../core/index.ts';
import { clean } from './secrets.ts';

const statuses = new WeakMap<object, number>();
const outages = new WeakSet<object>();
const idle = new WeakSet<object>();

const has = (set: WeakSet<object>, e: unknown): boolean =>
  typeof e === 'object' && e !== null && set.has(e);

/** A coded error whose texts carry no credential. */
export const fault = (code: ErrorCode, o: { cause: string; fix: string }): Ts23dError =>
  new Ts23dError(code, { cause: clean(o.cause), fix: clean(o.fix) });

/** What went wrong, for the cause of another error: a coded one without its code. */
export const causeOf = (e: unknown): string =>
  isTs23dError(e) ? e.message.slice(e.code.length + 2) : e instanceof Error ? e.message : String(e);

/** `e`, made anew when another layer put a credential into it (core quotes what it cannot read). */
export function withoutSecrets(e: unknown): unknown {
  if (!isTs23dError(e) || clean(e.message + e.fix) === e.message + e.fix) return e;
  return fault(e.code, { cause: causeOf(e), fix: e.fix });
}

export const httpStatus = (e: unknown): number | undefined =>
  typeof e === 'object' && e !== null ? statuses.get(e) : undefined;

export const isOutage = (e: unknown): boolean => has(outages, e);

export function failed(cause: string, fix: string): never {
  throw fault('T3D_NEURAL_FAILED', { cause, fix });
}

export function invalid(cause: string, fix: string): never {
  throw fault('T3D_NEURAL_OUTPUT_INVALID', { cause, fix });
}

/** The server answered, with an HTTP status that is not a success. */
export function refusal(status: number, cause: string, fix: string): never {
  const e = fault('T3D_NEURAL_FAILED', { cause, fix });
  statuses.set(e, status);
  if (status >= 500) outages.add(e);
  throw e;
}

/** Mark `e` as the error of a request the service never acted on, and return it. */
export function didNothing(e: unknown): unknown {
  if (typeof e === 'object' && e !== null) idle.add(e);
  return e;
}

/** The service never acted on the request behind `e`: it did not leave, or its key was refused. */
export const isIdle = (e: unknown): boolean => has(idle, e);

/** The request was not sent: the job's time was up. */
export function unsent(cause: string, fix: string): never {
  throw didNothing(fault('T3D_NEURAL_FAILED', { cause, fix }));
}

/** Statuses with which a server says that it did not take the request: malformed, not allowed, not
 *  paid, not there, too large, too often. Not in it, so unknown: 409 (it may be this very request,
 *  sent before), 408 and 425 (when it gave up is not said), any other 4xx, 5xx, and a redirect (a
 *  303 names the job that was made). */
const NOT_TAKEN = new Set([
  400, 401, 402, 403, 404, 405, 406, 407, 411, 413, 414, 415, 417, 422, 426, 428, 429, 431, 451,
]);

/** Whether a reply with this status proves that the request was not taken. */
export const turnedDown = (status: number): boolean => NOT_TAKEN.has(status);

/** The one answer to "may a paid create be sent again?": only when nothing can have been created,
 *  because it never left or was answered with a clear refusal. A lost reply, one that cannot be
 *  read and every other status are unknown: the marker stays (pending-create.ts). */
export function refused(e: unknown): boolean {
  const status = httpStatus(e);
  return isIdle(e) || (status !== undefined && turnedDown(status));
}

/** Nothing answered (refused, dropped, timed out). */
export function unanswered(cause: string, fix: string): never {
  const e = fault('T3D_NEURAL_FAILED', { cause, fix });
  outages.add(e);
  throw e;
}

/** `statusFix` entries for a hosted service: its log is not the user's to read. */
export const outageFix = (site: string): Readonly<Record<number, string>> =>
  Object.fromEntries(
    [500, 502, 503, 504].map((s) => [
      s,
      `${site} has a problem on its side: check its status page, then run again in a few minutes`,
    ]),
  );

/** A URL as errors show it: a query may sign the request, a user name may come with a password.
 *  Built from the parsed parts, never cut out of the text: `http:me:password@host` is a URL too. */
export function shown(url: string): string {
  let u: URL | undefined;
  try {
    u = new URL(url);
  } catch {
    u = undefined;
  }
  // `me:password@host` parses too, as a URL of the scheme `me`.
  if (!u || !/^https?:$/.test(u.protocol)) return '(not an http URL)';
  return `${u.protocol}//${u.host}${u.pathname}${u.search === '' ? '' : '?…'}`;
}
