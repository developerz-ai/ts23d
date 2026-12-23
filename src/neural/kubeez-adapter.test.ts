// kubeezAdapter against an in-process fake of the Kubeez API (Bun.serve, port 0): no network.

import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { encodePng, Ts23dError } from '../core/index.ts';
import { runJob } from './adapter.ts';
import { roomFor, startClock, stopClock, timed } from './clock-fake.ts';
import { KUBEEZ_TERMS, kubeezAdapter } from './kubeez-adapter.ts';
import { fakeKubeez, finished, KEY } from './kubeez-fake.ts';
import { aspectOf } from './kubeez-job.ts';
import { readPng } from './png-read.ts';
import { neuralCache } from './recipe-cache.ts';
import { recordJson } from './record.ts';
import { sha256Hex } from './sha256.ts';
import { defaultFetch } from './wire.ts';

const kz = fakeKubeez();
const REQ = { seed: 9, prompt: 'cobblestone', width: 4, height: 4 };
afterAll(() => kz.stop());
beforeEach(() => kz.reset());
afterEach(startClock);
const err = async (p: Promise<unknown>): Promise<Ts23dError> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  if (!(e instanceof Ts23dError)) throw new Error(`expected a Ts23dError, got ${String(e)}`);
  return e;
};

describe('kubeezAdapter: failures first', () => {
  test('no API key → T3D_NEURAL_FAILED naming KUBEEZ_API_KEY', () => {
    const e = (() => {
      try {
        kubeezAdapter({ apiKey: undefined });
      } catch (x) {
        return x;
      }
    })();
    expect(e instanceof Ts23dError && e.code).toBe('T3D_NEURAL_FAILED');
    expect(e instanceof Ts23dError && e.fix).toContain('KUBEEZ_API_KEY');
  });
  test('403 missing scope → T3D_NEURAL_FAILED, fix names generate:media, key never shown', async () => {
    kz.script.generate = [403];
    const e = await err(runJob(kubeezAdapter(kz.options()), { task: 'image', request: REQ }));
    expect(e.code).toBe('T3D_NEURAL_FAILED');
    expect(e.fix).toContain('generate:media');
    expect(`${e.message}${e.fix}`).not.toContain(KEY);
  });
  test('a failed generation → T3D_NEURAL_FAILED with its reason', async () => {
    kz.script.polls = [
      { status: 'processing' },
      { status: 'failed', error_message: 'NSFW filter' },
    ];
    const e = await err(runJob(kubeezAdapter(kz.options()), { task: 'image', request: REQ }));
    expect([e.code, e.message.includes('NSFW filter')]).toEqual(['T3D_NEURAL_FAILED', true]);
  });
  test('429 past the job deadline → T3D_NEURAL_FAILED', async () => {
    kz.script.generate = Array(50).fill(429);
    stopClock();
    const a = kubeezAdapter({
      ...kz.options(),
      fetch: timed(defaultFetch),
      jobTimeoutMs: roomFor(8),
    });
    const e = await err(runJob(a, { task: 'image', request: REQ }));
    expect([e.code, e.message.includes('429')]).toEqual(['T3D_NEURAL_FAILED', true]);
  });
});

describe('kubeezAdapter: the API', () => {
  test('429 backoff, pending → null url → url, PNG fitted, cached with licence own + terms', async () => {
    kz.script.generate = [429, 429, 200];
    kz.script.polls = [{ status: 'pending' }, finished(null), finished(`${kz.origin}/cdn/out.png`)];
    const a = kubeezAdapter(kz.options());
    expect((await a.models()).map((m) => [m.id, m.cost])).toEqual([
      ['nano', 2],
      ['flux', undefined],
    ]);
    const cache = neuralCache({ recipe: 'street' });
    const { entry } = await cache.fill(a, { task: 'image', request: REQ });
    const png = readPng(entry.outputs[0]?.bytes ?? new Uint8Array(), 'out');
    expect([png.width, png.height]).toEqual([4, 4]);
    const gen = kz.seen.filter((s) => s.path === '/v1/generate/media');
    expect(gen.length).toBe(3);
    expect(JSON.parse(gen[2]?.body ?? '{}')).toMatchObject({
      prompt: 'cobblestone',
      model: 'nano',
      generation_type: 'text-to-image',
      aspect_ratio: '1:1',
      seed: 9,
      output_format: 'png',
    });
    expect(kz.seen.filter((s) => s.path.startsWith('/v1/')).every((s) => s.key === KEY)).toBe(true);
    expect(kz.seen.find((s) => s.path === '/cdn/out.png')?.key).toBeNull();
    const rec = entry.record;
    expect([rec.adapter, rec.model.id, rec.model.licence, rec.model.terms]).toEqual([
      'kubeez',
      'nano',
      'own',
      KUBEEZ_TERMS,
    ]);
    expect(recordJson(rec)).not.toContain(KEY);
    expect(recordJson(rec)).not.toContain('cost');
  });

  test('control images are uploaded (multipart) and sent as image-to-image sources', async () => {
    kz.script.polls = [finished(`${kz.origin}/cdn/out.png`)];
    const src = encodePng(2, 2, new Uint8Array(16).fill(9));
    const sha = sha256Hex(src);
    await runJob(kubeezAdapter(kz.options()), {
      task: 'image',
      request: { ...REQ, width: 16, height: 9, control: [{ sha256: sha, mime: 'image/png' }] },
      inputs: new Map([[sha, src]]),
    });
    const up = kz.seen.find((s) => s.path === '/v1/upload/media');
    expect(up?.body).toContain('name="file"');
    const gen = JSON.parse(kz.seen.find((s) => s.path === '/v1/generate/media')?.body ?? '{}');
    expect(gen).toMatchObject({
      generation_type: 'image-to-image',
      aspect_ratio: '16:9',
      source_media_urls: [`${kz.origin}/cdn/src.png`],
    });
  });

  test('paid: estimate is the listed cost_per_generation, NaN when the model lists none', async () => {
    const a = kubeezAdapter(kz.options());
    expect(a.paid).toBe(true);
    const job = { task: 'image' as const, request: REQ };
    expect(await a.estimate?.(job)).toBe(2);
    expect(await a.estimate?.({ ...job, model: 'flux' })).toBeNaN();
    expect(kz.seen.some((s) => s.path === '/v1/generate/media')).toBe(false);
  });

  test('aspectOf picks the closest listed ratio', () => {
    expect([
      aspectOf(1024, 1024),
      aspectOf(1920, 1080),
      aspectOf(900, 1200),
      aspectOf(2100, 900),
    ]).toEqual(['1:1', '16:9', '3:4', '21:9']);
  });
});
