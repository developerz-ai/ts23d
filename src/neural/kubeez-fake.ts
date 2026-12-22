// Test double of the Kubeez API for the kubeez-*.test.ts files (not exported): a scripted server on
// 127.0.0.1, so uploads, headers and bodies are the ones really sent, and no other host is reached.

import { encodePng } from '../core/index.ts';
import { memoryPending } from './pending-store.ts';

export const KEY = 'sk_live_secret123';
const PNG8 = encodePng(8, 8, new Uint8Array(8 * 8 * 4).fill(200));

interface Script {
  /** HTTP status, or the JSON of a 200, per POST /v1/generate/media, in order; default a job. */
  generate: (number | object)[];
  /** HTTP status per GET /v1/models, in order; default 200. */
  models?: number[];
  /** The CDN never sends the image. */
  stuck?: boolean;
  /** A create is answered only once this resolves. */
  hold?: Promise<void>;
  /** Replies to polls, in order; default still processing. */
  polls: unknown[];
  /** HTTP status of an upload. */
  upload: number;
  /** The key whose account made the generation: any other gets HTTP 404. */
  owner?: string;
}

export function fakeKubeez() {
  const api = {
    seen: [] as { path: string; key: string | null; body: string }[],
    script: { generate: [], polls: [], upload: 200 } as Script,
    origin: '',
    reset(): void {
      api.seen = [];
      api.script = { generate: [], polls: [], upload: 200 };
    },
    /** A poll reply: finished, with the image on the CDN. */
    ready: () => finished(`${api.origin}/cdn/out.png`),
    stop: (): void => void server.stop(true),
    /** Adapter options that reach this server only. */
    options: () => ({
      apiKey: KEY,
      baseUrl: api.origin,
      pollMs: 1,
      backoffMs: 1,
      // Kept for this process only: no test writes to $TS23D_HOME.
      pending: memoryPending(),
    }),
  };
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(req): Promise<Response> {
      const u = new URL(req.url);
      const body = req.method === 'POST' ? await req.text() : '';
      api.seen.push({ path: u.pathname, key: req.headers.get('x-api-key'), body });
      const refusal = u.pathname === '/v1/models' ? api.script.models?.shift() : undefined;
      if (refusal) return Response.json({ error: 'no' }, { status: refusal });
      if (u.pathname === '/v1/models')
        return Response.json({
          models: [
            {
              model_id: 'nano',
              generation_types: ['text-to-image', 'image-to-image'],
              cost_per_generation: 2,
            },
            { model_id: 'flux', generation_types: ['text-to-image'] },
            { model_id: 'veo', generation_types: ['text-to-video'] },
          ],
        });
      if (u.pathname === '/v1/upload/media')
        return api.script.upload === 200
          ? Response.json({ success: true, urls: [`${api.origin}/cdn/src.png`] })
          : new Response('no', { status: api.script.upload });
      if (u.pathname === '/v1/generate/media') {
        await api.script.hold;
        const status = api.script.generate.shift() ?? 200;
        if (typeof status === 'object') return Response.json(status);
        if (status === 303)
          return new Response('', { status, headers: { location: '/v1/generate/media/g1' } });
        if (status === 429) return new Response('{"error":"rate_limit_exceeded"}', { status: 429 });
        if (status === 502) return new Response('bad gateway', { status });
        if (status === 403) return Response.json({ detail: 'missing scope' }, { status: 403 });
        return Response.json({ generation_id: 'g1', status: 'pending' });
      }
      if (u.pathname === '/v1/generate/media/g1') {
        if (api.script.owner && req.headers.get('x-api-key') !== api.script.owner)
          return Response.json({ detail: 'not found' }, { status: 404 });
        return Response.json(api.script.polls.shift() ?? { status: 'processing' });
      }
      if (u.pathname === '/cdn/out.png' && api.script.stuck) return new Promise(() => {});
      if (u.pathname === '/cdn/out.png')
        return new Response(new Blob([new Uint8Array(PNG8)]), {
          headers: { 'content-type': 'image/png' },
        });
      return new Response('no', { status: 404 });
    },
  });
  api.origin = server.url.origin;
  return api;
}

export const finished = (url: string | null) => ({ status: 'completed', outputs: [{ url }] });
