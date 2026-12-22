// The wire against servers that redirect, stream without end or quote secrets: real HTTP on
// 127.0.0.1, no other network. What each case guards is a key or memory of the user's machine.

import { afterAll, describe, expect, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { reply } from './key-router-fake.ts';
import { type WireInit, wireBytes, wireJson } from './wire.ts';
import { wireDownload } from './wire-download.ts';

const KEY = 'Sk-Live-Secret-1234';
const elsewhere: { path: string; key: string | null }[] = [];
let sent = 0;
const other = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    elsewhere.push({ path: new URL(req.url).pathname, key: req.headers.get('x-api-key') });
    return Response.json({ ok: 1 });
  },
});
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/moved')
      return new Response('', {
        status: 307,
        headers: { location: `http://localhost:${other.port}/new?sig=abc` },
      });
    if (path === '/moved-echo')
      return new Response('', {
        status: 308,
        headers: { location: `http://${req.headers.get('x-api-key')}.example.test/jobs` },
      });
    if (path === '/typed-echo')
      return new Response('x', {
        headers: { 'content-type': `text/${req.headers.get('x-api-key')}` },
      });
    if (path === '/endless')
      return new Response(
        new ReadableStream({
          async pull(c) {
            sent += 65_536;
            c.enqueue(new Uint8Array(65_536));
            await Bun.sleep(0);
          },
        }),
        { headers: { 'content-type': 'image/png' } },
      );
    if (path === '/echo')
      return Response.json(
        { error: { message: `no\n  such key: ${req.headers.get('x-api-key')}` } },
        { status: 401 },
      );
    if (path === '/page') return new Response('<html>', { status: 502 });
    return new Response(`x`.repeat(1000), { status: 400 });
  },
});
afterAll(() => {
  server.stop(true);
  other.stop(true);
});
const at = (path: string): string => `${server.url.origin}${path}`;
const o = { timeoutMs: 5000, maxBytes: 1 << 20 };
const withKey = { ...o, headers: { 'x-api-key': KEY } };
const err = async (p: Promise<unknown>): Promise<Ts23dError> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  if (!(e instanceof Ts23dError)) throw new Error(`expected a Ts23dError, got ${String(e)}`);
  return e;
};

describe('wire: a redirect', () => {
  test('never carries the caller’s key to another host', async () => {
    const e = await err(wireJson(withKey, at('/moved'), 'generate', { prompt: 'x' }));
    expect(elsewhere).toEqual([]);
    expect(e.code).toBe('T3D_NEURAL_FAILED');
    expect(e.message).toContain('HTTP 307, a redirect to another address');
    expect(e.fix).toContain('set the URL in the adapter');
  });

  test('does not take a job without a key there either: its input files are the user’s', async () => {
    const e = await err(wireJson(o, at('/moved'), 'submit job', { inputs: { a: 'bWVzaA==' } }));
    expect(e.message).toContain('HTTP 307');
    expect(elsewhere).toEqual([]);
  });

  test('that repeats the key in its host name does not put it in the error', async () => {
    const e = await err(wireJson(withKey, at('/moved-echo'), 'generate', {}));
    expect(e.message).toContain('HTTP 308');
    // A URL parser lowers a host name: what is blanked out by its spelling would stay readable.
    expect(`${e.message}${e.fix}`.toLowerCase()).not.toContain(KEY.toLowerCase());
  });

  test('is followed by a download, which carries no key', async () => {
    const got = await wireDownload(o, at('/moved'), 'download', ['application/json']);
    expect(got.type).toContain('application/json');
    expect(elsewhere).toEqual([{ path: '/new', key: null }]);
  });

  test('but no further than https goes, and not for ever: the address may sign the request', async () => {
    const asked: string[] = [];
    const to = (location: string) => ({
      ...o,
      fetch: async (url: string, init: WireInit) => {
        asked.push(`${init.redirect} ${url}`);
        return reply(302, '', { location });
      },
    });
    const get = (location: string) =>
      err(wireDownload(to(location), 'https://cdn.test/a?sig=1', 'download', ['image/']));
    const plain = await get('http://cdn.test/a?sig=signed-value-1');
    expect(plain.message).toContain('redirected to an address that is not https');
    expect(`${plain.message}${plain.fix}`).not.toContain('signed-value-1');
    expect(asked).toEqual(['manual https://cdn.test/a?sig=1']);
    asked.length = 0;
    expect((await get('/a')).message).toContain('more than 5 times');
    expect(asked.length).toBe(6);
  });
});

test('a reply that never ends stops at the cap, not when memory does', async () => {
  const e = await err(wireBytes(o, at('/endless'), 'download', undefined, ['image/']));
  expect([e.code, e.message.includes(`cap ${1 << 20}`)]).toEqual([
    'T3D_NEURAL_OUTPUT_INVALID',
    true,
  ]);
  expect(sent).toBeLessThan(16 << 20);
});

describe('wire: what a refusal says', () => {
  const quoting = { ...withKey, quoteErrors: true };
  test('the server’s own words on one line, with the key it quotes blanked out', async () => {
    const e = await err(wireJson(quoting, at('/echo'), 'list'));
    expect(e.message).toEndWith('HTTP 401 (no such key: …)');
    expect(`${e.message}${e.fix}`).not.toContain(KEY);
  });

  test('a key too short to blank: the server’s words are withheld, ours are not', async () => {
    const short = { ...quoting, headers: { 'x-api-key': 'pw7', authorization: 'Bearer pw7' } };
    const e = await err(wireJson(short, at('/echo'), 'list'));
    expect(e.message).toContain("HTTP 401 ((the server's message is withheld: it holds");
    expect(e.message).not.toContain('pw7');
  });

  test('a key given with white space around it is blanked as it was sent: trimmed', async () => {
    const padded = {
      ...quoting,
      headers: { 'x-api-key': `${KEY} `, authorization: '\tBearer  Pad-Key-31 ' },
    };
    const e = await err(wireJson(padded, at('/echo'), 'list'));
    expect(e.message).toEndWith('HTTP 401 (no such key: …)');
  });

  test('a content type that repeats the key', async () => {
    const e = await err(wireJson(withKey, at('/typed-echo'), 'list'));
    expect(e.message).toContain("reply is 'text/…'");
  });

  test('nothing where the caller did not ask for it, or the body is no JSON', async () => {
    expect((await err(wireJson(withKey, at('/echo'), 'list'))).message).toEndWith('HTTP 401');
    expect((await err(wireJson(quoting, at('/page'), 'list'))).message).toEndWith('HTTP 502');
  });
});

test('a signed URL keeps its signature out of every error', async () => {
  const url = at('/page?X-Signature=hunter2');
  const dead = 'http://127.0.0.1:1/model.glb?X-Signature=hunter2';
  for (const [to, more] of [
    [url, o],
    [at('/endless?X-Signature=hunter2'), { ...o, maxBytes: 10 }],
    [dead, o],
  ] as const) {
    const e = await err(wireBytes(more, to, 'download', undefined, ['image/']));
    expect(`${e.message}${e.fix}`).not.toContain('hunter2');
  }
});
