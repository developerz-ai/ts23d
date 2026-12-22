// The time a whole job may take, and what must keep to it: status polls (`wirePoll`) and the
// moment money is spent (`timeToBuy`). A poll is one request of a job that runs on without us, so an
// outage is asked again; but neither a stalled request, nor a rate limit, nor the waits between
// tries outlast the job's deadline.

import { type Deadline, failed, pause, type WireOptions, wireJson } from './wire.ts';
import { isOutage } from './wire-errors.ts';

/** Refuse to buy `what` once the job's time is up: its result could only wait for another run. */
export function timeToBuy(d: Deadline, what: string, jobMs: number): void {
  if (d.left() <= 0)
    failed(
      `${what}: the job's ${jobMs} ms were used up before it was sent; nothing was created`,
      `run again, or raise jobTimeoutMs (now ${jobMs})`,
    );
}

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
    const left = Math.max(1, deadline.left());
    const now = {
      ...o,
      timeoutMs: Math.min(o.timeoutMs, left),
      ...(o.retryForMs === undefined ? {} : { retryForMs: Math.min(o.retryForMs, left) }),
    };
    try {
      return await wireJson(now, url, what);
    } catch (e) {
      if (!isOutage(e)) throw e;
      if (deadline.left() <= 0) return undefined;
      if (n === POLL_TRIES) throw e;
    }
    await (o.pause ?? pause)(Math.min(wait, Math.max(0, deadline.left())));
    wait = Math.min(wait * 2, 30_000);
  }
}
