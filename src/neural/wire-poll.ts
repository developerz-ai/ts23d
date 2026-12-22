// A status poll is one request of a job that runs on without us: an outage is asked again, but
// neither a stalled request, nor a rate limit, nor the waits between tries outlast the job's
// deadline.

import { type Deadline, pause, type WireOptions, wireJson } from './wire.ts';
import { isIdle, isOutage } from './wire-errors.ts';

/** Times a status poll is asked before an outage counts as one. */
const POLL_TRIES = 5;

/** `wireJson` for a job's status: the job runs on while its server restarts or a proxy hiccups, so
 *  a lost reply or an HTTP 5xx is asked again (backing off) before the job is given up. Undefined
 *  when `deadline` came first: the caller says what was not done in time. */
export async function wirePoll(
  o: WireOptions,
  url: string,
  what: string,
  deadline: Deadline,
): Promise<unknown> {
  let wait = o.backoffMs ?? 1000;
  for (let n = 1; ; n++) {
    try {
      return await wireJson({ ...o, deadline }, url, what);
    } catch (e) {
      if (deadline.left() <= 0 && (isOutage(e) || isIdle(e))) return undefined;
      if (!isOutage(e) || n === POLL_TRIES) throw e;
    }
    await (o.pause ?? pause)(Math.min(wait, Math.max(0, deadline.left())));
    wait = Math.min(wait * 2, 30_000);
  }
}
