import { describe, expect, spyOn, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { cube } from './fixtures.ts';
import { readGlb } from './glb-read.ts';
import { writeMeshGlb } from './glb-write.ts';
import { type RefineCache, type RefineHttpInit, refine } from './refine.ts';

const store = (): RefineCache & { size: () => number } => {
  const m = new Map<string, Uint8Array>();
  return { get: (k) => m.get(k), set: (k, v) => void m.set(k, v), size: () => m.size };
};

describe('refine (mock local server)', () => {
  test('offline miss → T3D_REFINE_FAILED naming the key', async () => {
    const e = await refine(
      { mesh: cube(), prompt: 'weathered' },
      { endpoint: 'http://x', model: 'm', cache: store(), offline: true },
    ).catch((x: unknown) => x);
    expect(e instanceof Ts23dError && e.code).toBe('T3D_REFINE_FAILED');
  });
  test('a non-GLB answer → T3D_REFINE_FAILED', async () => {
    const fetch = async (): Promise<Response> => new Response('oops', { status: 500 });
    const e = await refine(
      { mesh: cube(), prompt: 'p' },
      { endpoint: 'http://x', model: 'm', cache: store(), fetch },
    ).catch((x: unknown) => x);
    expect(e instanceof Ts23dError && e.code).toBe('T3D_REFINE_FAILED');
  });
  test('a GLB header over garbage → T3D_NEURAL_OUTPUT_INVALID, nothing cached', async () => {
    const junk = new Uint8Array(32);
    junk.set([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 32]);
    const fetch = async (): Promise<Response> => new Response(new Blob([junk]));
    const cache = store();
    const e = await refine(
      { mesh: cube(), prompt: 'p' },
      { endpoint: 'http://x', model: 'm', cache, fetch },
    ).catch((x: unknown) => x);
    expect(e instanceof Ts23dError && e.code).toBe('T3D_NEURAL_OUTPUT_INVALID');
    expect(cache.size()).toBe(0);
  });
  test('a server that never answers + timeoutMs → T3D_REFINE_FAILED', async () => {
    // The time is up when the request is there, and not by the clock of this machine.
    const ends = new AbortController();
    const asked: number[] = [];
    const timeout = spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      asked.push(ms);
      return ends.signal;
    });
    const server = Bun.serve({
      port: 0,
      fetch: () => {
        ends.abort(new DOMException('timed out', 'TimeoutError'));
        return new Promise<Response>(() => {});
      },
    });
    try {
      const e = await refine(
        { mesh: cube(), prompt: 'p' },
        { endpoint: server.url.href, model: 'm', cache: store(), timeoutMs: 50 },
      ).catch((x: unknown) => x);
      expect(e instanceof Ts23dError && e.code).toBe('T3D_REFINE_FAILED');
      expect(e instanceof Ts23dError && e.message).toContain('did not answer within 50 ms');
      expect(e instanceof Ts23dError && e.fix).toContain('timeoutMs');
      expect(asked).toEqual([50]);
    } finally {
      timeout.mockRestore();
      server.stop(true);
    }
  });
  test('a body that fails to read → T3D_REFINE_FAILED, not a raw throw', async () => {
    const fetch = async () => ({
      ok: true,
      status: 200,
      arrayBuffer: () => Promise.reject(new TypeError('connection reset')),
    });
    const e = await refine(
      { mesh: cube(), prompt: 'p' },
      { endpoint: 'http://x', model: 'm', cache: store(), fetch },
    ).catch((x: unknown) => x);
    expect(e instanceof Ts23dError && e.code).toBe('T3D_REFINE_FAILED');
  });
  test('a redirect is not followed: the mesh goes to no other host', async () => {
    const posted: string[] = [];
    const server = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch(req) {
        const { pathname } = new URL(req.url);
        posted.push(pathname);
        return new Response('', { status: 307, headers: { location: '/elsewhere' } });
      },
    });
    try {
      const endpoint = `http://127.0.0.1:${server.port}/refine`;
      const e = await refine(
        { mesh: cube(), prompt: 'p' },
        { endpoint, model: 'm', cache: store() },
      ).catch((x: unknown) => x);
      expect(posted).toEqual(['/refine']);
      expect((e as Ts23dError).fix).toContain('set the endpoint to the final address');
      // The same of a transport of the caller's own, such as the global fetch itself.
      const own = { endpoint, model: 'own', cache: store(), fetch };
      await refine({ mesh: cube(), prompt: 'p' }, own).catch(() => undefined);
      expect(posted).toEqual(['/refine', '/refine']);
    } finally {
      server.stop(true);
    }
  });
  test('a server that streams without end is stopped, and a password in the endpoint not shown', async () => {
    let sent = 0;
    const server = Bun.serve({
      port: 0,
      fetch: () =>
        new Response(
          new ReadableStream({
            async pull(c) {
              sent += 1 << 20;
              c.enqueue(new Uint8Array(1 << 20));
              await Bun.sleep(0);
            },
          }),
        ),
    });
    try {
      const endpoint = `http://me:hunter2@127.0.0.1:${server.port}/refine`;
      const e = await refine(
        { mesh: cube(), prompt: 'p' },
        { endpoint, model: 'm', cache: store(), maxBytes: 4 << 20, timeoutMs: 20_000 },
      ).catch((x: unknown) => x);
      expect(e instanceof Ts23dError && [e.code, e.message]).toEqual([
        'T3D_REFINE_FAILED',
        expect.stringContaining(`more than ${4 << 20} bytes`),
      ]);
      expect(sent).toBeLessThan(64 << 20);
      expect(`${String(e)}${(e as Ts23dError).fix}`).not.toContain('hunter2');
    } finally {
      server.stop(true);
    }
  });
  test('posts a Y-up GLB once, then serves the cache', async () => {
    const calls: string[] = [];
    const answer = writeMeshGlb([{ name: 'refined', mesh: cube([2, 2, 2]) }]);
    const fetch = async (url: string, init: RefineHttpInit): Promise<Response> => {
      calls.push(url);
      const body = JSON.parse(String(init.body)) as { model: string; prompt: string; mesh: string };
      expect(body.model).toBe('trellis-2');
      const glb = Uint8Array.from(atob(body.mesh), (c) => c.charCodeAt(0));
      expect(readGlb(glb).json['meshes']).toBeDefined();
      return new Response(new Blob([new Uint8Array(answer)]));
    };
    const cache = store();
    const o = { endpoint: 'http://127.0.0.1:8190/refine', model: 'trellis-2', cache, fetch };
    const a = await refine({ mesh: cube(), prompt: 'add pores', seed: 3 }, o);
    const b = await refine({ mesh: cube(), prompt: 'add pores', seed: 3 }, o);
    expect(calls.length).toBe(1);
    expect([a.cached, b.cached]).toEqual([false, true]);
    expect(b.key).toBe(a.key);
    expect(Buffer.from(b.glb).equals(Buffer.from(answer))).toBe(true);
    const c = await refine({ mesh: cube(), prompt: 'add pores', seed: 4 }, o);
    expect(c.key).not.toBe(a.key);
    expect(cache.size()).toBe(2);
  });
});
