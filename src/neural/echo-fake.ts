// Test double for echo.test.ts (not exported): one job through every adapter that talks to a
// service, with the replies that service gives, by method and path. No network, no real key.

import { encodePng } from '../core/index.ts';
import type { NeuralAdapter, NeuralJob } from './adapter.ts';
import { comfyAdapter } from './comfy-adapter.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { httpAdapter } from './http-adapter.ts';
import { ROUTER } from './key-router-fake.ts';
import { kubeezAdapter } from './kubeez-adapter.ts';
import { meshyAdapter } from './meshy-adapter.ts';
import { openaiImageAdapter } from './openai-image-adapter.ts';
import type { PendingStore } from './pending-store.ts';
import { sha256Hex } from './sha256.ts';
import { toBase64, type WireFetch } from './wire.ts';

/** The credential every adapter is given; `ROUTER_KEY` buys a lease of it. */
export const KEY = 'Sk-Fake-Key-9x';
const ROUTER_KEY = 'Mar-Fake-Key-7y';
const API = 'https://service.test';
const CDN = 'https://cdn.test';
const png = encodePng(4, 4, new Uint8Array(64).fill(120));
export const glb = writeMeshGlb([{ name: 'm', mesh: cube() }]);
const ref = { sha256: sha256Hex(glb), mime: 'model/gltf-binary' };
const image = { task: 'image', request: { seed: 1, prompt: 'x', width: 4, height: 4 } } as const;
const mesh = { task: 'mesh', request: { seed: 1, prompt: 'x', maxTriangles: 500 } } as const;

export interface Reply {
  readonly status?: number;
  /** JSON, or the bytes of a file. */
  readonly body: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}
/** What the test hands to an adapter, and looks at afterwards. */
interface Given {
  readonly fetch: WireFetch;
  readonly onWait: (m: string) => void;
  readonly pending: PendingStore;
}
export interface Flow {
  readonly name: string;
  readonly make: (o: Given) => NeuralAdapter;
  readonly job: NeuralJob;
  /** Replies by method and path; the last one stays. */
  readonly routes: Readonly<Record<string, readonly Reply[]>>;
}

const fast = { pollMs: 1, backoffMs: 1, timeoutMs: 60, jobTimeoutMs: 60 };
const hosted = { ...fast, baseUrl: API };
const headers = { 'x-api-key': KEY };
const outputs = [{ mime: 'image/png', data: toBase64(png) }];
const generated = { status: 'completed', outputs: [{ url: `${CDN}/a.png` }] };
const kubeez = {
  'GET /v1/models': [
    { body: { models: [{ model_id: 'nano', generation_types: ['text-to-image'] }] } },
  ],
  'POST /v1/generate/media': [{ body: { generation_id: 'g1' } }],
  'GET /v1/generate/media/g1': [{ body: { status: 'processing' } }, { body: generated }],
  'GET /a.png': [{ body: png }],
};
const lease = {
  leaseId: 'L1',
  accountId: 'a1',
  credential: KEY,
  authHeader: 'x-api-key',
  authScheme: 'raw',
  expiresAt: '2999-01-01T00:00:00Z',
};
const task = (path: string, more: object) => ({
  [`GET /openapi/${path}`]: [{ body: [{ id: 'old', prompt: 'y' }] }],
  [`POST /openapi/${path}`]: [{ body: { result: 't1' } }],
  [`GET /openapi/${path}/t1`]: [
    { body: { id: 't1', status: 'SUCCEEDED', consumed_credits: 5, ...more } },
  ],
});
/** `routes` with the reply at `path` a failure: what comes after it (a file) is not asked for. */
const failing = (routes: Flow['routes'], path: string, body: unknown): Flow['routes'] => ({
  ...Object.fromEntries(Object.entries(routes).filter(([at]) => !/^GET \/(view|a.png)$/.test(at))),
  [path]: [{ body }],
});
const meshy = (o: Given): NeuralAdapter =>
  meshyAdapter({ ...hosted, ...o, apiKey: KEY, texture: false });
const rigging = {
  ...task('v1/rigging', { result: { rigged_character_glb_url: `${CDN}/m.glb` } }),
  ...task('v1/animations', { result: { animation_glb_url: `${CDN}/m.glb` } }),
  'GET /openapi/v1/animations/library': [
    { body: [{ action_id: 1, key: 'walk', name: 'Walk', category: 'c', sub_category: 's' }] },
  ],
  'GET /m.glb': [{ body: glb }],
};
const neural = {
  'GET /v1/models': [
    {
      body: [
        { id: 'sdxl', task: 'image', licence: 'MIT', terms: 't' },
        { id: 'tri', task: 'mesh', licence: 'MIT' },
      ],
    },
  ],
  'POST /v1/jobs': [{ body: { id: 'j1' } }],
  'GET /v1/jobs/j1': [
    { body: { status: 'queued', position: 1, waiting: 'gpu busy' } },
    { body: { status: 'done', server: 'rig/1', outputs } },
  ],
};
const http = (o: Given): NeuralAdapter => httpAdapter({ url: API, headers, ...fast, ...o });
const comfyRoutes = {
  'POST /prompt': [{ body: { prompt_id: 'p1' } }],
  'GET /history/p1': [
    {
      body: { p1: { outputs: { '9': { images: [{ filename: 'a', subfolder: '', type: 't' }] } } } },
    },
  ],
  'GET /view': [{ body: png }],
};
const comfy = (o: Given): NeuralAdapter =>
  comfyAdapter({ url: API, headers, workflow: {}, outputs: ['9'], ...fast, ...o });
const crash = ['execution_error', { node_type: 'Loader', exception_message: 'no file' }];

export const FLOWS: readonly Flow[] = [
  { name: 't3d-neural/1', make: http, job: image, routes: neural },
  {
    name: 't3d-neural/1, a job that fails',
    make: http,
    job: image,
    routes: failing(neural, 'GET /v1/jobs/j1', { status: 'failed', error: 'no weights' }),
  },
  {
    name: 't3d-neural/1, a mesh',
    make: http,
    job: mesh,
    routes: failing(neural, 'GET /v1/jobs/j1', {
      status: 'done',
      outputs: [{ mime: ref.mime, data: toBase64(glb) }],
    }),
  },
  { name: 'ComfyUI', make: comfy, job: image, routes: comfyRoutes },
  {
    name: 'ComfyUI, a node that fails',
    make: comfy,
    job: image,
    routes: failing(comfyRoutes, 'GET /history/p1', {
      p1: { status: { status_str: 'error', messages: [crash] } },
    }),
  },
  {
    name: 'OpenAI images',
    make: (o) => openaiImageAdapter({ url: API, model: 'm', headers, timeoutMs: 60, ...o }),
    job: image,
    routes: { 'POST /v1/images/generations': [{ body: { data: [{ b64_json: toBase64(png) }] } }] },
  },
  {
    name: 'Kubeez',
    make: (o) => kubeezAdapter({ ...hosted, ...o, apiKey: KEY }),
    job: image,
    routes: kubeez,
  },
  {
    name: 'Kubeez, a leased key and a generation that fails',
    make: (o) =>
      kubeezAdapter({
        ...hosted,
        ...o,
        apiKey: undefined,
        keyRouter: { url: ROUTER, key: ROUTER_KEY, pool: undefined },
      }),
    job: image,
    routes: {
      ...failing(kubeez, 'GET /v1/generate/media/g1', { status: 'failed', error_message: 'nsfw' }),
      'POST /v1/leases': [{ status: 201, body: lease }],
    },
  },
  {
    name: 'Meshy, a mesh',
    make: meshy,
    job: mesh,
    routes: {
      ...task('v2/text-to-3d', { model_urls: { glb: `${CDN}/m.glb?X-Signature=s1` } }),
      'GET /m.glb': [{ body: glb }],
    },
  },
  {
    name: 'Meshy, a task that fails',
    make: meshy,
    job: mesh,
    routes: failing(task('v2/text-to-3d', {}), 'GET /openapi/v2/text-to-3d/t1', {
      status: 'FAILED',
      task_error: { message: 'nsfw' },
    }),
  },
  {
    name: 'Meshy, a rig with a clip',
    make: meshy,
    job: {
      task: 'rig',
      request: { seed: 1, mesh: ref, clips: ['walk'] },
      inputs: new Map([[ref.sha256, glb]]),
    } as NeuralJob,
    routes: rigging,
  },
];
