// httpFinish against hostile servers: a server that never answers is one T3D_FINISH_MODEL within
// `timeoutMs`, and a reply with the wrong number of images is refused before the cache stores it.

import { describe, expect, it } from 'bun:test';
import { compile, Ts23dError } from '../core/index.ts';
import { mockAdapter, type NeuralAdapter, taskResult } from '../neural/index.ts';
import { cart } from './fixtures.ts';
import { finishAsset, httpFinish, memoryStore, neuralFinish } from './index.ts';

const SMALL = { views: 6, size: 64, atlas: 128 } as const;
const lod0 = compile(cart, { lod: 0 });

describe('httpFinish: failures', () => {
  it('a server that never answers + timeoutMs → T3D_FINISH_MODEL within 1 s', async () => {
    const server = Bun.serve({ port: 0, fetch: () => new Promise<Response>(() => {}) });
    try {
      const model = httpFinish({ endpoint: server.url.href, timeoutMs: 50 });
      const t0 = performance.now();
      const e = await finishAsset(lod0, { ...SMALL, prompt: 'x', model }).catch((x: unknown) => x);
      expect(e instanceof Ts23dError && e.code).toBe('T3D_FINISH_MODEL');
      expect(e instanceof Ts23dError && e.fix).toContain('timeoutMs');
      expect(performance.now() - t0).toBeLessThan(1000);
    } finally {
      server.stop(true);
    }
  });

  it('one image for six views → T3D_FINISH_MODEL, cache stays empty', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
    const model = httpFinish({
      endpoint: 'http://127.0.0.1:9/finish',
      fetch: async () => ({ ok: true, status: 200, json: async () => ({ images: [png] }) }),
    });
    const store = memoryStore();
    await expect(finishAsset(lod0, { ...SMALL, prompt: 'x', model, store })).rejects.toThrow(
      'T3D_FINISH_MODEL',
    );
    expect(store.size()).toBe(0);
  });

  it('a JSON null reply → T3D_FINISH_MODEL, not a raw TypeError', async () => {
    const model = httpFinish({
      endpoint: 'http://127.0.0.1:9/finish',
      fetch: async () => ({ ok: true, status: 200, json: async () => null }),
    });
    await expect(finishAsset(lod0, { ...SMALL, prompt: 'x', model })).rejects.toThrow(
      'T3D_FINISH_MODEL',
    );
  });

  it('runCached refuses any model whose image count is wrong, before storing', async () => {
    const model = { id: 'short', licence: 'test', run: async () => [new Uint8Array(4)] };
    const store = memoryStore();
    await expect(finishAsset(lod0, { ...SMALL, prompt: 'x', model, store })).rejects.toThrow(
      'T3D_FINISH_MODEL',
    );
    expect(store.size()).toBe(0);
  });

  it('a redirect is refused: neither the job nor the key goes on', async () => {
    const seen: string[] = [];
    const other = Bun.serve({ port: 0, fetch: () => new Response(`${seen.push('job')}`) });
    const server = Bun.serve({ port: 0, fetch: () => Response.redirect(other.url.href, 307) });
    try {
      const model = httpFinish({
        endpoint: server.url.href,
        headers: { 'x-api-key': 'k-1234567' },
      });
      const e = await finishAsset(lod0, { ...SMALL, prompt: 'x', model }).catch((x: unknown) => x);
      expect(String(e)).toMatch(/HTTP 307, a redirect/);
      expect(seen).toEqual([]);
    } finally {
      server.stop(true);
      other.stop(true);
    }
  });

  it('an endpoint with a secret in it is refused without being quoted', () => {
    const said = (endpoint: string, headers = {}): string => {
      try {
        httpFinish({ endpoint, headers });
        return 'none';
      } catch (e) {
        return String(e);
      }
    };
    for (const bad of [
      'https://me:pw-123456@h.example/f',
      'https://h.example/f?key=pw-123456',
      'pw-123456',
    ])
      expect(said(bad)).toMatch(
        /^T3D_FINISH_INVALID(?!.*pw-123456)|^Ts23dError: T3D_FINISH_INVALID(?!.*pw-123456)/,
      );
    expect(said('http://h.example/f', { authorization: 'Bearer pw-123456' })).toMatch(/not https/);
    expect(said('http://h.example/f')).toBe('none');
  });

  it('the address is named by its host alone, two of them there told apart: its path may hold a key', async () => {
    const down = async () => Promise.reject(new Error('x'));
    const at = (path: string) => httpFinish({ endpoint: `https://h.example/${path}`, fetch: down });
    expect(at('k-1/f').id).toMatch(/^http:default@https:\/\/h\.example#[0-9a-f]{8}$/);
    expect(at('k-1/f').id).not.toBe(at('k-2/f').id);
    const model = at('k-12345678/f');
    const e = await finishAsset(lod0, { ...SMALL, prompt: 'x', model }).catch((x: unknown) => x);
    expect(String(e)).toContain('https://h.example: request failed');
    expect(String(e)).not.toContain('k-12345678');
  });

  it('a credential in the host name is refused: errors and the provenance name the host', () => {
    const at = (host: string) => () =>
      httpFinish({ endpoint: `https://${host}/f`, headers: { 'x-api-key': 'Tenant-77aa31' } });
    expect(at('tenant-77aa31.h.example')).toThrow('T3D_FINISH_INVALID');
    expect(at('h.example')).not.toThrow();
  });

  it('headers are taken once: what the caller changes later is not sent', async () => {
    const seen: string[] = [];
    const headers: Record<string, string> = {};
    const model = httpFinish({
      endpoint: 'http://h.example/f',
      headers,
      fetch: async (_, init) => {
        seen.push(...Object.keys(init.headers));
        return { ok: true, status: 200, json: async () => null };
      },
    });
    headers['authorization'] = 'Bearer k-12345678';
    await finishAsset(lod0, { ...SMALL, prompt: 'x', model }).catch(() => {});
    expect(seen).toEqual(['content-type']);
  });

  it('a transport that quotes the headers in its error is not quoted', async () => {
    const model = httpFinish({
      endpoint: 'https://h.example/f',
      headers: { 'x-gateway': 'opaque' },
      fetch: async (_, init) => {
        const e = new Error(`refused ${JSON.stringify(init.headers)}`);
        throw Object.assign(e, { code: 'ECONNREFUSED' });
      },
    });
    const e = await finishAsset(lod0, { ...SMALL, prompt: 'x', model }).catch((x: unknown) => x);
    expect(String(e)).toMatch(/request failed \(ECONNREFUSED\)/);
    expect(String(e)).not.toContain('opaque');
  });

  it('nor is an error code that is none', async () => {
    const model = httpFinish({
      endpoint: 'https://h.example/f',
      headers: { 'x-api-key': 'k-12345678' },
      fetch: async (_, init) => {
        throw Object.assign(new Error('x'), {
          code: init.headers['x-api-key'],
          name: 'k-12345678',
        });
      },
    });
    const e = await finishAsset(lod0, { ...SMALL, prompt: 'x', model }).catch((x: unknown) => x);
    expect(String(e)).toMatch(/request failed \(no reason given\)/);
  });

  it('a non-positive timeoutMs → T3D_FINISH_INVALID', () => {
    expect(() => httpFinish({ endpoint: 'http://x/y', timeoutMs: 0 })).toThrow(
      'T3D_FINISH_INVALID',
    );
  });
});

describe('neuralFinish: any adapter through the image task', () => {
  it('an adapter answering the wrong size → T3D_NEURAL_OUTPUT_INVALID, cache stays empty', async () => {
    const small = await mockAdapter().run({
      task: 'image',
      request: { seed: 1, prompt: 'x', width: 2, height: 2 },
    });
    const wrong: NeuralAdapter = {
      ...mockAdapter(),
      run: async (job) => ({ ...small, result: taskResult(job.task, small.result.outputs) }),
    };
    const store = memoryStore();
    const model = neuralFinish(wrong);
    await expect(finishAsset(lod0, { ...SMALL, prompt: 'x', model, store })).rejects.toThrow(
      'T3D_NEURAL_OUTPUT_INVALID',
    );
    expect(store.size()).toBe(0);
  });

  it('one conditioned image job per view, each with control maps as inputs', async () => {
    const mock = mockAdapter();
    const seen: number[] = [];
    const spy: NeuralAdapter = {
      ...mock,
      run: (job) => {
        const r = job.request as { control?: readonly unknown[] };
        seen.push(r.control?.length ?? 0);
        return mock.run(job);
      },
    };
    const r = await finishAsset(lod0, { ...SMALL, prompt: 'rust', model: neuralFinish(spy) });
    expect(r.images.length).toBe(6);
    expect(seen).toEqual([4, 4, 4, 4, 4, 4]);
    expect(r.provenance.model).toBe('neural:mock:default');
  });
});
