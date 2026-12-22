// Downloading a finished Meshy task against the fake API: a refused download says whether a rerun
// costs anything, and keeps the paid id.

import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { FAKE_API, FAKE_CDN, fakeMeshy } from './meshy-fake.ts';
import { meshyTasks } from './meshy-task.ts';
import { memoryPending } from './pending-store.ts';
import { deadlineIn } from './wire.ts';

const api = fakeMeshy();
const GLB = writeMeshGlb([{ name: 'm', mesh: cube() }]);
const PATH = 'v1/image-to-3d';
const BODY = { image_url: 'data:image/png;base64,AA' };
const done = { body: { status: 'SUCCEEDED', consumed_credits: 20, model_urls: { glb: 'x' } } };
const tasks = (pending = memoryPending(), jobTimeoutMs = 5000) =>
  meshyTasks({
    apiKey: 'msy_fake',
    baseUrl: FAKE_API,
    fetch: api.fetch,
    pollMs: 1,
    backoffMs: 1,
    pending,
    jobTimeoutMs,
  });
const go = (pending = memoryPending()) =>
  tasks(pending).run(PATH, BODY, 'image-to-3d', deadlineIn(5000));
const err = async (p: Promise<unknown>): Promise<Ts23dError> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  if (!(e instanceof Ts23dError)) throw new Error(`expected a Ts23dError, got ${String(e)}`);
  return e;
};

afterAll(() => expect(api.stray).toEqual([]));
beforeEach(() => api.reset(GLB));

describe('meshy tasks: downloads', () => {
  const url = `${FAKE_CDN}/out/model.glb?Signature=secret`;
  test('an expired signed URL on a fresh task → pending kept, rerun resumes at no charge', async () => {
    const pending = memoryPending();
    const t = tasks(pending);
    api.script.polls = [done];
    const step = await t.run(PATH, BODY, 'image-to-3d', deadlineIn(5000));
    api.script.fileStatus = 403;
    const e = await err(t.download(url, 'model_urls.glb', [step], deadlineIn(5000)));
    expect([e.fix.includes('no new charge'), e.message.includes('secret')]).toEqual([true, false]);
    expect([...pending.map.values()]).toEqual(['i-1']);
  });

  test('the same on a resumed task → the id is KEPT (expiry is a guess); recreating is an explicit delete', async () => {
    const pending = memoryPending();
    api.script.polls = [done, done];
    await go(pending);
    const t = tasks(pending);
    const step = await t.run(PATH, BODY, 'image-to-3d', deadlineIn(5000));
    expect(step.resumed).toBe(true);
    api.script.fileStatus = 404;
    const e = await err(t.download(url, 'model_urls.glb', [step], deadlineIn(5000)));
    // No silent repeat charge: the rerun resumes; only deleting the entry by hand creates anew.
    expect([e.fix.includes('no new charge'), e.fix.includes('delete entry')]).toEqual([true, true]);
    expect(e.fix).toContain('charged');
    expect(pending.map.size).toBe(1);
  });

  test('one that the job’s time does not reach is not started, and costs nothing to resume', async () => {
    const e = await err(tasks().download(url, 'model_urls.glb', [], { left: () => -1 }));
    expect(e.message).toContain('not sent');
    expect(e.fix).toContain('raise jobTimeoutMs');
    expect(api.seen).toEqual([]);
  });

  test('downloads carry no API key', async () => {
    const t = tasks();
    expect((await t.download(url, 'model_urls.glb', [], deadlineIn(5000))).length).toBe(GLB.length);
    expect(api.seen.at(-1)?.auth).toBeUndefined();
  });
});
