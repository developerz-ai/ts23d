// `held` must never call a job free that would be charged: it is true only when running the job
// posts nothing, and asking it posts nothing either.

import { afterAll, beforeEach, expect, test } from 'bun:test';
import { type NeuralJob, runJob } from './adapter.ts';
import { roomFor, startClock, stopClock, timed } from './clock-fake.ts';
import { cube } from './fixtures.ts';
import { readGlb } from './glb-read.ts';
import { packGlb, writeMeshGlb } from './glb-write.ts';
import { type MeshyAdapter, meshyAdapter } from './meshy-adapter.ts';
import { FAKE_API, FAKE_CDN, type FakeReply, fakeMeshy } from './meshy-fake.ts';
import { memoryPending } from './pending-store.ts';
import { sha256Hex } from './sha256.ts';

const api = fakeMeshy();
const MESH = writeMeshGlb([{ name: 'body', mesh: cube() }]);
const SKINNED = (() => {
  const doc = readGlb(MESH);
  return packGlb({ ...doc.json, skins: [{ joints: [0] }] }, doc.bin ?? new Uint8Array());
})();
const SHA = sha256Hex(MESH);
const mesh = { sha256: SHA, mime: 'model/gltf-binary' };
const inputs = new Map([[SHA, MESH]]);
const rig = (more: object = {}): NeuralJob =>
  ({ task: 'rig', request: { seed: 1, mesh, height: 1.8, ...more }, inputs }) as NeuralJob;
const text = (prompt: string): NeuralJob =>
  ({ task: 'mesh', request: { seed: 1, prompt, params: { texture: true } } }) as NeuralJob;

const pending = memoryPending();
const adapter = (): MeshyAdapter =>
  meshyAdapter({
    ...{ apiKey: 'msy_fake', baseUrl: FAKE_API, fetch: timed(api.fetch) },
    ...{ pollMs: 1, backoffMs: 1, jobTimeoutMs: roomFor(30), pending },
  });
const posts = (): number => api.seen.filter((s) => s.method === 'POST').length;
const held = async (job: NeuralJob): Promise<unknown> => {
  const before = posts();
  const answer = await adapter().resume?.held(job);
  expect(posts()).toBe(before);
  return answer;
};
/** Run a job that does not get to its result. */
const lost = (job: NeuralJob): Promise<unknown> =>
  expect(runJob(adapter(), job)).rejects.toThrow('T3D_NEURAL_FAILED');
const ok = (result: object): FakeReply => ({
  body: { status: 'SUCCEEDED', consumed_credits: 5, result },
});
const rigged = ok({ rigged_character_glb_url: `${FAKE_CDN}/rig.glb` });

afterAll(() => {
  startClock();
  expect(api.stray).toEqual([]);
});
beforeEach(() => {
  stopClock();
  api.reset(SKINNED);
  pending.map.clear();
  api.script.library = [
    { action_id: 30, name: 'Walk', key: 'Walk', category: 'WalkAndRun', sub_category: 'W' },
  ];
});

test('a job never sent, refused, or without its input is not held', async () => {
  expect(await held(rig())).toBe(false);
  expect(await held(rig({ clips: ['No_Such_Clip'] }))).toBe(false);
  expect(await held({ ...rig(), inputs: new Map() })).toBe(false);
  api.script.create = [{ status: 400, body: { message: 'bad input' } }];
  await lost(rig());
  expect(await held(rig())).toBe(false);
});

test('a create that got no answer is not held: whether it was charged is not known', async () => {
  api.script.drop = 1;
  await lost(rig());
  expect(pending.map.size).toBe(1);
  expect(await held(rig())).toBe(false);
});

test('a task past its deadline is held for this very request, until its result is kept', async () => {
  await lost(rig());
  expect([await held(rig()), await held(rig({ height: 1.7 }))]).toEqual([true, false]);
  const before = posts();
  api.script.polls = [rigged];
  await runJob(adapter(), rig());
  expect(posts()).toBe(before); // as promised
  expect(await held(rig())).toBe(false);
});

test('a chain is held only when every task of it is', async () => {
  const walk = rig({ clips: ['Walk'] });
  await lost(walk); // the rigging task, still running
  expect(await held(walk)).toBe(false); // the animation is still to pay
  api.script.polls = [rigged];
  await lost(walk); // the animation task, still running
  expect(await held(walk)).toBe(true);
  const before = posts();
  api.script.polls = [rigged, ok({ animation_glb_url: `${FAKE_CDN}/anim.glb` })];
  await runJob(adapter(), walk);
  expect(posts()).toBe(before);
});

test('a job that may only be resumed creates nothing when a task of it is gone by then', async () => {
  const walk = rig({ clips: ['Walk'] });
  await lost(walk);
  api.script.polls = [rigged];
  await lost(walk);
  expect(await held(walk)).toBe(true);
  // Another run fetched the animation and kept it.
  const [, anim = ''] = [...pending.map.keys()].filter((k) => !k.startsWith('glb:'));
  pending.delete(anim);
  const before = posts();
  api.script.polls = [rigged];
  const { resume, ...rest } = adapter();
  if (!resume) throw new Error('meshy resumes');
  const only = runJob({ ...rest, run: resume.run }, walk);
  await expect(only).rejects.toThrow(/meshy animation: .*nothing was sent/);
  expect(posts()).toBe(before);
});

test('the flag of an earlier version, which asked never to buy, is refused before anything is sent', async () => {
  const old = { ...rig(), resumeOnly: true };
  const before = posts();
  for (const run of [() => runJob(adapter(), old), () => adapter().run(old)])
    await expect(Promise.resolve().then(run)).rejects.toThrow(/T3D_NEURAL_FAILED.*resumeOnly/);
  expect(posts()).toBe(before);
  // On the way that never buys it asks for what happens anyway.
  await expect(adapter().resume?.run(old)).rejects.toThrow('nothing was sent');
});

test('a result fetched by resume.run alone passes the checks a bought one passes, and stays held', async () => {
  const small = {
    task: 'mesh',
    request: { seed: 1, prompt: 'a cup', maxTriangles: 4 },
  } as NeuralJob;
  await lost(small);
  const before = posts();
  const succeeded = { model_urls: { glb: `${FAKE_CDN}/model.glb` } };
  for (const fetched of [
    (a: MeshyAdapter) => a.resume?.run(small),
    (a: MeshyAdapter) => runJob(a, small),
  ]) {
    api.script.polls = [{ body: { status: 'SUCCEEDED', consumed_credits: 5, ...succeeded } }];
    const e = await Promise.resolve(fetched(adapter())).then(
      () => undefined,
      (x: unknown) => x as Error & { fix: string },
    );
    expect(e?.message).toMatch(/T3D_NEURAL_OUTPUT_INVALID.*12 triangles, cap 4/);
    expect(e?.fix).toContain('The paid result is held');
    expect(await held(small)).toBe(true);
  }
  expect(posts()).toBe(before);
});

test('resume.run reads a job that is no plain object: its fields may be getters of a class', async () => {
  class Job {
    get task(): 'rig' {
      return 'rig';
    }
    get request(): NeuralJob<'rig'>['request'] {
      return rig().request as NeuralJob<'rig'>['request'];
    }
    get inputs(): ReadonlyMap<string, Uint8Array> {
      return inputs;
    }
  }
  await lost(rig());
  const before = posts();
  api.script.polls = [rigged];
  const run = await adapter().resume?.run(new Job());
  expect(run?.result.outputs).toHaveLength(1);
  expect(posts()).toBe(before);
});

test('text to 3D: a held preview does not make the texture pass free', async () => {
  const cup = text('a cup');
  await lost(cup);
  expect([pending.map.size, await held(cup)]).toEqual([1, false]);
  api.script.polls = [{ body: { status: 'SUCCEEDED', consumed_credits: 5 } }];
  await lost(cup);
  expect([pending.map.size, await held(cup)]).toEqual([2, true]);
});
