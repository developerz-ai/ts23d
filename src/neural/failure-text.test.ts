// What a user reads when the optional tier cannot run: each failure names its cause and the next
// thing to do. Fakes only: no service is called and no tool is started.

import { describe, expect, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { type NeuralAdapter, runJob } from './adapter.ts';
import { blenderAdapter } from './blender-adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { comfyAdapter } from './comfy-adapter.ts';
import { freecadAdapter } from './freecad-adapter.ts';
import { godotAdapter } from './godot-adapter.ts';
import { httpAdapter } from './http-adapter.ts';
import { checkLicence } from './import-licence.ts';
import { kubeezAdapter } from './kubeez-adapter.ts';
import { meshyAdapter } from './meshy-adapter.ts';
import { openaiImageAdapter } from './openai-image-adapter.ts';
import { memoryPending } from './pending-store.ts';
import { neuralCache } from './recipe-cache.ts';
import { basisuAdapter, gltfpackAdapter } from './tool-adapters.ts';

const REQ = { seed: 1, prompt: 'x', width: 8, height: 8 };
const image = (a: NeuralAdapter) => runJob(a, { task: 'image', request: REQ });
const mesh = (a: NeuralAdapter) =>
  runJob(a, { task: 'mesh', request: { seed: 1, prompt: 'x', maxTriangles: 100 } });
const failure = async (f: () => unknown): Promise<Ts23dError> => {
  try {
    await f();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw new Error(`not a coded error: ${String(e)}`);
  }
  throw new Error('nothing failed');
};

/** A hosted service that answers everything with `status`. */
const answers = (status: number, message: string) => ({
  apiKey: 'sk_fake_key_0123',
  baseUrl: 'https://service.test',
  pollMs: 1,
  backoffMs: 1,
  pending: memoryPending(),
  fetch: async () => Response.json({ message }, { status }),
});
const DOWN = 'http://127.0.0.1:1';
const comfy = { url: DOWN, workflow: { '9': { class_type: 'x', inputs: {} } }, outputs: ['9'] };

const CASES: readonly (readonly [string, () => unknown, string | RegExp, string | RegExp])[] = [
  ['Meshy, no key', () => meshyAdapter({ apiKey: undefined }), 'no API key', 'set MESHY_API_KEY'],
  ['Kubeez, no key', () => kubeezAdapter({ apiKey: '' }), 'no API key', 'set KUBEEZ_API_KEY'],
  [
    'Meshy, key refused',
    () => mesh(meshyAdapter(answers(401, 'no such key'))),
    'HTTP 401 (no such key)',
    'check MESHY_API_KEY',
  ],
  [
    'Meshy, out of credits',
    () => mesh(meshyAdapter(answers(402, 'balance 0'))),
    'HTTP 402 (balance 0)',
    'out of credits',
  ],
  [
    'Kubeez, out of credits',
    () => image(kubeezAdapter(answers(402, 'balance 0'))),
    'HTTP 402',
    'out of credits',
  ],
  // A hosted service has no log the user could read.
  [
    'Meshy is down',
    () => mesh(meshyAdapter(answers(503, 'maintenance'))),
    'HTTP 503 (maintenance)',
    /^(?!.*server log).*meshy\.ai.*run again/,
  ],
  [
    'Kubeez is down',
    () => image(kubeezAdapter(answers(503, 'maintenance'))),
    'HTTP 503 (maintenance)',
    /^(?!.*server log).*kubeez\.com.*run again/,
  ],
  [
    'Kubeez refuses the request',
    () => image(kubeezAdapter(answers(400, 'prompt too long'))),
    'HTTP 400 (prompt too long)',
    /^(?!.*server log).*change the prompt/,
  ],
  [
    'model server down',
    () => image(httpAdapter({ url: DOWN })),
    `${DOWN}/v1/models`,
    't3d server start',
  ],
  ['ComfyUI down', () => image(comfyAdapter(comfy)), DOWN, `start ComfyUI at ${DOWN}`],
  [
    'a URL read from an unset variable',
    () => openaiImageAdapter({ url: undefined as unknown as string, model: 'm' }),
    'no server URL',
    'pass the server root',
  ],
  [
    'no Blender',
    () => blenderAdapter({ exe: '/no/blender' }).models(),
    "blender not found at '/no/blender'",
    't3d setup tools',
  ],
  ['no Godot', () => godotAdapter({ exe: '/no/x' }).models(), 'godot not found', 't3d setup tools'],
  ['no gltfpack', () => gltfpackAdapter({ exe: '/no/x' }).models(), 'not found', 't3d setup tools'],
  ['no basisu', () => basisuAdapter({ exe: '/no/x' }).models(), 'not found', 't3d setup tools'],
  ['no build123d', () => cadAdapter({ exe: '/no/x' }).models(), 'not found', 't3d setup tools'],
  ['no FreeCAD', () => freecadAdapter({ exe: '/no/x' }).models(), 'not found', 'install FreeCAD'],
  [
    'nothing cached, offline',
    () => neuralCache({ recipe: 'oak', offline: true, requireNeural: true }).get('image', REQ),
    'no cached image output',
    't3d neural run recipes/oak/oak.ts` on a machine with an adapter for image',
  ],
  [
    'a non-commercial import',
    () => checkLicence({ license: 'CC-BY-NC-4.0', author: 'a', url: 'u' }),
    'forbids commercial use',
    'use a CC0',
  ],
];

describe('a failure names its cause and what to do', () => {
  for (const [name, f, cause, fix] of CASES)
    test(name, async () => {
      const e = await failure(f);
      expect(e.message).toMatch(cause);
      expect(e.fix).toMatch(fix);
    });
});
