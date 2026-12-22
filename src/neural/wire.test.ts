// wire.ts: HTTP 429 waits as long as the server's Retry-After asks (seconds or an HTTP date), never
// less than the backoff, and nothing is sent once the job's deadline has passed. A stub fetch, a
// clock of the test and a pause that moves it: no network, no real waiting.

import { describe, expect, it } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { type WireFetch, type WireReply, wireJson } from './wire.ts';
import { refused } from './wire-errors.ts';
import { wirePoll } from './wire-poll.ts';

const reply = (status: number, headers: Record<string, string> = {}): WireReply => {
  const h = new Map(Object.entries({ 'content-type': 'application/json', ...headers }));
  return {
    ok: status < 400,
    status,
    headers: { get: (n) => h.get(n.toLowerCase()) ?? null },
    arrayBuffer: () => Promise.resolve(new TextEncoder().encode('{"ok":1}').buffer as ArrayBuffer),
  };
};

/** Replies in order; a pause is recorded and moves the clock, `oversleep` ms too far. */
function stub(replies: WireReply[], budgetMs = 120_000, oversleep = 0) {
  const waits: number[] = [];
  const sent: string[] = [];
  let left = budgetMs;
  const fetch: WireFetch = (_, init) => {
    sent.push(init.method);
    return Promise.resolve(replies.shift() ?? reply(200));
  };
  const o = {
    timeoutMs: 60_000,
    maxBytes: 1024,
    fetch,
    deadline: { left: () => left },
    backoffMs: 10,
    pause: (ms: number) => {
      waits.push(ms);
      left -= ms + oversleep;
      return Promise.resolve();
    },
  };
  return { waits, sent, o };
}
const err = (p: Promise<unknown>): Promise<Ts23dError> =>
  p.then(
    () => expect.unreachable(),
    (e: unknown) => (e instanceof Ts23dError ? e : expect.unreachable()),
  );

describe('wire: HTTP 429 and Retry-After', () => {
  it('Retry-After in seconds is waited, not the 10 ms backoff', async () => {
    const { o, waits } = stub([reply(429, { 'retry-after': '7' }), reply(200)]);
    expect(await wireJson(o, 'http://x/a', 'call')).toEqual({ ok: 1 });
    expect(waits).toEqual([7000]);
  });

  it('Retry-After as an HTTP date waits until then', async () => {
    const at = new Date(Date.now() + 30_000).toUTCString();
    const { o, waits } = stub([reply(429, { 'retry-after': at }), reply(200)]);
    await wireJson(o, 'http://x/a', 'call');
    expect(waits.length).toBe(1);
    expect(waits[0]).toBeGreaterThan(27_000);
    expect(waits[0]).toBeLessThanOrEqual(30_000);
  });

  it('the backoff wins when longer; no or a bad Retry-After keeps the backoff', async () => {
    const { o, waits } = stub([
      reply(429, { 'retry-after': '0' }),
      reply(429, { 'retry-after': 'soon' }),
      reply(429),
      reply(200),
    ]);
    await wireJson(o, 'http://x/a', 'call');
    expect(waits).toEqual([10, 20, 40]);
  });

  it('a Retry-After past the deadline fails now, naming the wait; so does any without one', async () => {
    const { o, waits } = stub([
      reply(429, { 'retry-after': '600' }),
      reply(429, { 'retry-after': '1' }),
    ]);
    const e = await err(wireJson(o, 'http://x/a', 'call'));
    expect(e.code).toBe('T3D_NEURAL_FAILED');
    expect(e.message).toMatch(/HTTP 429.*Retry-After 600 s/);
    const { deadline: _, ...alone } = o;
    expect((await err(wireJson(alone, 'http://x/a', 'call'))).message).toContain('HTTP 429');
    expect(waits).toEqual([]);
  });
});

describe('wire: the job deadline is read before every dispatch', () => {
  it('a wait that fits but ends late: no second create, the 429 is the answer', async () => {
    const { o, sent, waits } = stub([reply(429)], 100, 500);
    const e = await err(wireJson(o, 'http://x/a', 'create', {}));
    expect(e.message).toContain('HTTP 429');
    expect([sent, waits, refused(e)]).toEqual([['POST'], [10], true]);
  });

  it('time up before the first dispatch: nothing is sent, and the error proves it', async () => {
    const { o, sent } = stub([], 0);
    const e = await err(wireJson(o, 'http://x/a', 'create', {}));
    expect(e.message).toContain('not sent');
    expect([sent, refused(e)]).toEqual([[], true]);
    expect(await wirePoll(o, 'http://x/a', 'poll', o.deadline)).toBeUndefined();
  });

  it('a poll asked again after a wait gets the time left now, not its first timeout', async () => {
    const { o } = stub([reply(429)], 5000, 4970);
    let asked = 0;
    const fetch: WireFetch = (u, i) =>
      asked++ === 0 ? o.fetch(u, i) : new Promise<WireReply>(() => {});
    const e = await err(wireJson({ ...o, fetch }, 'http://x/a', 'poll'));
    expect([asked, e.message]).toEqual([2, expect.stringContaining('no reply within 20 ms')]);
  });

  it('time used up while the body is written: nothing is sent', async () => {
    let left = 1000;
    const { o, sent } = stub([]);
    const big = {
      toJSON: () => {
        left = -1; // megabytes of base64
        return {};
      },
    };
    const e = await err(wireJson({ ...o, deadline: { left: () => left } }, 'http://x/a', 'c', big));
    expect([sent, refused(e)]).toEqual([[], true]);
  });

  it('a create under way is not cut short: nobody could tell whether it was made', async () => {
    const { o } = stub([], 20);
    const slow: WireFetch = async (u, i) => {
      await Bun.sleep(80);
      return o.fetch(u, i);
    };
    expect(await wireJson({ ...o, fetch: slow }, 'http://x/a', 'create', {})).toEqual({ ok: 1 });
  });
});
