// Test double for echo.test.ts (not exported): one job through every adapter that talks to a
// service, with the replies that service gives, by method and path. No network, no real key.

import { encodePng } from '../core/index.ts';
import type { NeuralAdapter, NeuralJob } from './adapter.ts';
import { comfyAdapter } from './comfy-adapter.ts';
import { cube } from './fixtures.ts';
import { readGlb } from './glb-read.ts';
import { packGlb, writeMeshGlb } from './glb-write.ts';
import { httpAdapter } from './http-adapter.ts';
import { ROUTER } from './key-router-fake.ts';
import { kubeezAdapter } from './kubeez-adapter.ts';
import { meshyAdapter } from './meshy-adapter.ts';
import { openaiImageAdapter } from './openai-image-adapter.ts';
import type { PendingStore } from './pending-store.ts';
import { sha256Hex } from './sha256.ts';
import { toBase64, type WireFetch } from './wire.ts';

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
  /** For one request and for the whole job. */
  readonly timeoutMs: number;
  readonly jobTimeoutMs: number;
}
export interface Flow {
  readonly name: string;
  /** What this adapter sends as credentials, no other flow's. */
  readonly keys: readonly string[];
  /** What the error says where the job is to fail; without it the job succeeds. */
  readonly ends?: string;
  readonly make: (o: Given) => NeuralAdapter;
  readonly job: NeuralJob;
  /** Replies by method and path; the last one stays. */
  readonly routes: Readonly<Record<string, readonly Reply[]>>;
}

const fast = { pollMs: 1, backoffMs: 1 };
const hosted = { ...fast, baseUrl: API };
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
const leaseOf = (credential: string) => ({
  leaseId: 'L1',
  accountId: 'a1',
  credential,
  authHeader: 'x-api-key',
  authScheme: 'raw',
  expiresAt: '2999-01-01T00:00:00Z',
});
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
/** The GLB with a skin, as a rig must have one. */
const doc = readGlb(glb);
const rigged = packGlb({ ...doc.json, skins: [{ joints: [0] }] }, doc.bin ?? new Uint8Array());
const rigging = {
  ...task('v1/rigging', { result: { rigged_character_glb_url: `${CDN}/m.glb` } }),
  ...task('v1/animations', { result: { animation_glb_url: `${CDN}/m.glb` } }),
  'GET /openapi/v1/animations/library': [
    { body: [{ action_id: 1, key: 'walk', name: 'Walk', category: 'c', sub_category: 's' }] },
  ],
  'GET /m.glb': [{ body: rigged }],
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
const comfyRoutes = {
  'POST /prompt': [{ body: { prompt_id: 'p1' } }],
  'GET /history/p1': [
    {
      body: { p1: { outputs: { '9': { images: [{ filename: 'a', subfolder: '', type: 't' }] } } } },
    },
  ],
  'GET /view': [{ body: png }],
};
const crash = ['execution_error', { node_type: 'Loader', exception_message: 'no file' }];

/** One flow per adapter and way to end, all of them sending `key` (and `routerKey`, which buys a lease
 *  of it). */
export function flowsWith(key: string, routerKey: string): readonly Flow[] {
  const headers = { 'x-api-key': key };
  const http = (o: Given): NeuralAdapter => httpAdapter({ url: API, headers, ...fast, ...o });
  const comfy = (o: Given): NeuralAdapter =>
    comfyAdapter({ url: API, headers, workflow: {}, outputs: ['9'], ...fast, ...o });
  const meshy = (o: Given): NeuralAdapter =>
    meshyAdapter({ ...hosted, ...o, apiKey: key, texture: false });
  return [
    { name: 't3d-neural/1', keys: [key], make: http, job: image, routes: neural },
    {
      name: 't3d-neural/1, a job that fails',
      keys: [key],
      ends: 'no weights',
      make: http,
      job: image,
      routes: failing(neural, 'GET /v1/jobs/j1', { status: 'failed', error: 'no weights' }),
    },
    {
      name: 't3d-neural/1, a mesh',
      keys: [key],
      make: http,
      job: mesh,
      routes: failing(neural, 'GET /v1/jobs/j1', {
        status: 'done',
        outputs: [{ mime: ref.mime, data: toBase64(glb) }],
      }),
    },
    { name: 'ComfyUI', keys: [key], make: comfy, job: image, routes: comfyRoutes },
    {
      name: 'ComfyUI, a node that fails',
      keys: [key],
      ends: 'Loader: no file',
      make: comfy,
      job: image,
      routes: failing(comfyRoutes, 'GET /history/p1', {
        p1: { status: { status_str: 'error', messages: [crash] } },
      }),
    },
    {
      name: 'OpenAI images',
      keys: [key],
      make: (o) => openaiImageAdapter({ url: API, model: 'm', headers, ...o }),
      job: image,
      routes: {
        'POST /v1/images/generations': [{ body: { data: [{ b64_json: toBase64(png) }] } }],
      },
    },
    {
      name: 'Kubeez',
      keys: [key],
      make: (o) => kubeezAdapter({ ...hosted, ...o, apiKey: key }),
      job: image,
      routes: kubeez,
    },
    {
      name: 'Kubeez, a leased key and a generation that fails',
      keys: [key, routerKey],
      ends: 'nsfw',
      make: (o) =>
        kubeezAdapter({
          ...hosted,
          ...o,
          apiKey: undefined,
          keyRouter: { url: ROUTER, key: routerKey, pool: undefined },
        }),
      job: image,
      routes: {
        ...failing(kubeez, 'GET /v1/generate/media/g1', {
          status: 'failed',
          error_message: 'nsfw',
        }),
        'POST /v1/leases': [{ status: 201, body: leaseOf(key) }],
      },
    },
    {
      name: 'Meshy, a mesh',
      keys: [key],
      make: meshy,
      job: mesh,
      routes: {
        ...task('v2/text-to-3d', { model_urls: { glb: `${CDN}/m.glb?X-Signature=s1` } }),
        'GET /m.glb': [{ body: glb }],
      },
    },
    {
      name: 'Meshy, a task that fails',
      keys: [key],
      ends: 'nsfw',
      make: meshy,
      job: mesh,
      routes: failing(task('v2/text-to-3d', {}), 'GET /openapi/v2/text-to-3d/t1', {
        status: 'FAILED',
        task_error: { message: 'nsfw' },
      }),
    },
    {
      name: 'Meshy, a rig with a clip',
      keys: [key],
      make: meshy,
      job: {
        task: 'rig',
        request: { seed: 1, mesh: ref, clips: ['walk'] },
        inputs: new Map([[ref.sha256, glb]]),
      } as NeuralJob,
      routes: rigging,
    },
  ];
}
