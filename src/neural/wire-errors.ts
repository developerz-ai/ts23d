// The errors of the HTTP plumbing (wire.ts) and what callers may ask about them: the HTTP status
// behind a T3D_NEURAL_FAILED, whether it was an outage (no reply, 5xx) that asking again may cure,
// and whether it proves that the service did nothing (`refused`: a paid create may be sent again). Kept beside the error object, not read back out of its text: a server's quoted words may
// say "HTTP 404" too, and a Meshy create misread as refused would be posted, and charged, twice.

import { Ts23dError } from '../core/index.ts';

const statuses = new WeakMap<object, number>();
const outages = new WeakSet<object>();
const idle = new WeakSet<object>();

export const httpStatus = (e: unknown): number | undefined =>
  typeof e === 'object' && e !== null ? statuses.get(e) : undefined;

export const isOutage = (e: unknown): boolean =>
  typeof e === 'object' && e !== null && outages.has(e);

export function failed(cause: string, fix: string): never {
  throw new Ts23dError('T3D_NEURAL_FAILED', { cause, fix });
}

export function invalid(cause: string, fix: string): never {
  throw new Ts23dError('T3D_NEURAL_OUTPUT_INVALID', { cause, fix });
}

/** The server answered, with an HTTP status that is not a success. */
export function refusal(status: number, cause: string, fix: string): never {
  const e = new Ts23dError('T3D_NEURAL_FAILED', { cause, fix });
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
export const isIdle = (e: unknown): boolean => typeof e === 'object' && e !== null && idle.has(e);

/** The request was not sent: the job's time was up. */
export function unsent(cause: string, fix: string): never {
  throw didNothing(new Ts23dError('T3D_NEURAL_FAILED', { cause, fix }));
}

/** The request never left, or was answered with a refusal: nothing was created by it. */
export function refused(e: unknown): boolean {
  const status = httpStatus(e);
  return isIdle(e) || (status !== undefined && status < 500 && status !== 408);
}

/** Nothing answered (refused, dropped, timed out). */
export function unanswered(cause: string, fix: string): never {
  const e = new Ts23dError('T3D_NEURAL_FAILED', { cause, fix });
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
