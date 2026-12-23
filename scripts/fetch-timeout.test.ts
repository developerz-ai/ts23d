import { describe, expect, it, spyOn } from 'bun:test';
import { BROWSER_HEADERS, withTimeout } from './fetch-timeout.ts';

/** The deadline in the hands of the test: what was asked for, and `pass` to let it go by. */
function deadline(): { asked: number[]; pass: () => void; [Symbol.dispose](): void } {
  const asked: number[] = [];
  const ends = new AbortController();
  const timeout = spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    asked.push(ms);
    return ends.signal;
  });
  return {
    asked,
    pass: () => ends.abort(new DOMException('timed out', 'TimeoutError')),
    [Symbol.dispose]: () => timeout.mockRestore(),
  };
}

describe('withTimeout', () => {
  it('a server that never answers fails when the deadline passes, naming the URL', async () => {
    using clock = deadline();
    // The request has arrived and is not answered: now the time is up.
    const server = Bun.serve({
      port: 0,
      fetch: () => {
        clock.pass();
        return new Promise<Response>(() => {});
      },
    });
    try {
      const e = await withTimeout(fetch, 50)(server.url.href).catch((x: unknown) => x);
      expect(String(e)).toContain(`GET ${server.url.href}: no complete answer within 0.05 s`);
      expect(clock.asked).toEqual([50]);
    } finally {
      server.stop(true);
    }
  });

  it('a body that never finishes fails too, and the request is told to stop', async () => {
    using clock = deadline();
    let told: AbortSignal | null | undefined;
    const stall = new ReadableStream({ start: (c) => c.enqueue(new Uint8Array([1])) });
    const get = async (_url: string, init?: RequestInit) => {
      told = init?.signal;
      setImmediate(clock.pass);
      return new Response(stall);
    };
    const e = await withTimeout(get, 50)('http://x/slow').catch((x: unknown) => x);
    expect(String(e)).toContain('no complete answer');
    expect([clock.asked, told?.aborted]).toEqual([[50], true]);
  });

  it('passes a prompt answer through, status and body intact', async () => {
    const get = async () => new Response('hello', { status: 201 });
    const res = await withTimeout(get, 1000)('http://x/ok');
    expect([res.status, await res.text()]).toEqual([201, 'hello']);
  });

  it('sends browser-like headers, caller headers winning', async () => {
    const seen: Headers[] = [];
    const get = async (_u: string, init?: RequestInit) => {
      seen.push(new Headers(init?.headers));
      return new Response('ok');
    };
    await withTimeout(get, 1000)('http://x/a');
    await withTimeout(get, 1000)('http://x/b', { headers: { 'user-agent': 'ts23d-data' } });
    expect(seen[0]?.get('user-agent')).toBe(BROWSER_HEADERS['User-Agent']);
    expect(seen[0]?.get('accept-language')).toBe('en-US,en;q=0.9');
    expect(seen[1]?.get('user-agent')).toBe('ts23d-data');
    expect(seen[1]?.get('accept')).toBe(BROWSER_HEADERS.Accept);
  });
});
