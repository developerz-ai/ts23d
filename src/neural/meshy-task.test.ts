// meshy-task.ts against the fake API: a create is never repeated blindly, a lost reply is
// resolved by listing, and a refused download says whether a rerun costs anything.

import { afterAll, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { Ts23dError } from '../core/index.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { echoIdentity, echoMismatch } from './meshy-echo.ts';
import { FAKE_API, FAKE_CDN, fakeMeshy } from './meshy-fake.ts';
import { meshyTasks } from './meshy-task.ts';
import { memoryPending, type PendingStore } from './pending-store.ts';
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

describe('meshy tasks: a create is never repeated blindly', () => {
  test('a POST whose reply is lost → no retry, a marker stays, the fix says wait and rerun', async () => {
    const pending = memoryPending();
    api.script.lists = [[{ id: 'old-9' }]];
    api.script.drop = 1;
    const e = await err(go(pending));
    expect([e.code, e.message.includes('may exist and be charged')]).toEqual([
      'T3D_NEURAL_FAILED',
      true,
    ]);
    expect(e.fix).toContain('never posted twice');
    expect(api.posts(PATH).length).toBe(1);
    expect([...pending.map.values()].join()).toMatch(/^\?old-9@\d+/);
  });

  test('the rerun lists: one newer task is adopted and polled, with no second POST', async () => {
    const pending = memoryPending();
    const T2 = 'v2/text-to-3d';
    const body = { prompt: 'a grey wolf', mode: 'preview' };
    const mine = () => tasks(pending).run(T2, body, 'text-to-3d', deadlineIn(5000));
    // Failure first: an image upload is never echoed, so the one newer task cannot be told from
    // another request's and is NOT adopted (the wrong mesh would be cached for this request).
    api.script.lists = [[{ id: 'old-9' }], [{ id: 'new-0' }, { id: 'old-9' }]];
    api.script.drop = 1;
    await err(go());
    const blind = memoryPending();
    api.script.lists = [[{ id: 'old-9' }], [{ id: 'new-0' }, { id: 'old-9' }]];
    api.script.drop = 1;
    await err(go(blind));
    expect((await err(go(blind))).message).toContain('cannot be told from another request');
    expect(echoIdentity({ id: 'new-0' }, BODY)).toBe(false);
    // A task that echoes this request's prompt is this request's.
    api.script.lists = [
      [{ id: 'old-9' }],
      [{ id: 'new-1', prompt: 'a grey wolf' }, { id: 'old-9' }],
    ];
    api.script.drop = 1;
    await err(mine());
    api.script.polls = [done];
    const got = await mine();
    expect([got.id, got.resumed, got.credits]).toEqual(['new-1', true, 20]);
    expect(api.posts(T2).length).toBe(1);
    expect(api.seen.at(-1)?.url).toBe(`${FAKE_API}/openapi/${T2}/new-1`);
  });

  test('the one newer task echoes another request → not adopted: reconcile by hand', async () => {
    const pending = memoryPending();
    const body = { prompt: 'a grey wolf', ai_model: 'latest' };
    const mine = () => tasks(pending).run('v2/text-to-3d', body, 'text-to-3d', deadlineIn(5000));
    // Our POST was dropped and never arrived; someone else's task is the only newer one.
    api.script.lists = [
      [{ id: 'old-9' }],
      [{ id: 'theirs', prompt: 'a red dragon' }, { id: 'old-9' }],
    ];
    api.script.drop = 1;
    await err(mine());
    const e = await err(mine());
    expect(e.message).toMatch(/theirs\) is another request's \(prompt is a red dragon\)/);
    expect(e.fix).toContain('entry');
    expect(api.posts('v2/text-to-3d').length).toBe(1);
    expect(api.seen.some((x) => x.url.endsWith('/theirs'))).toBe(false);
    // The same listing echoing OUR request is adopted; a data-URI upload is never compared.
    expect(
      echoMismatch({ id: 'x', prompt: 'a grey wolf', ai_model: 'latest' }, body),
    ).toBeUndefined();
    expect(echoMismatch({ id: 'x', image_url: 'https://cdn/y.png' }, BODY)).toBeUndefined();
    expect(echoMismatch({ id: 'x' }, body)).toBeUndefined();
  });

  test('the rerun lists: several newer tasks → refused, naming them; none → posted again', async () => {
    const pending = memoryPending();
    api.script.lists = [[{ id: 'old-9' }], [{ id: 'b' }, { id: 'a' }, { id: 'old-9' }]];
    api.script.drop = 1;
    await err(go(pending));
    const e = await err(go(pending));
    expect([
      e.message.includes('b, a'),
      e.fix.includes('delete that directory only if none is'),
    ]).toEqual([true, true]);
    expect(api.posts(PATH).length).toBe(1);
    // Nothing newer than the marker: the POST never arrived, so creating is safe.
    api.script.lists = [[{ id: 'old-9' }]];
    api.script.polls = [done];
    expect((await go(pending)).resumed).toBe(false);
    expect(api.posts(PATH).length).toBe(2);
  });

  test('a list that cannot be read is no proof that nothing was made: never posted again', async () => {
    const pending = memoryPending();
    api.script.drop = 1;
    await err(go(pending));
    for (const list of [{ tasks: [] }, [{ id: 'new/1' }], [null]]) {
      api.script.lists = [list as unknown[]];
      const e = await err(go(pending));
      expect(e.message).toContain('the task may exist and be charged');
      expect([api.posts(PATH).length, pending.map.size]).toEqual([1, 1]);
    }
  });

  test('a clear refusal (HTTP 400) leaves no marker: fixing the input and rerunning posts', async () => {
    const pending = memoryPending();
    api.script.create = [{ status: 400, body: { message: 'bad image' } }];
    const e = await err(go(pending));
    expect(e.message).toContain('HTTP 400');
    expect(pending.map.size).toBe(0);
  });

  test('a 5xx, a redirect or a reply without an id is not a refusal: the marker stays', async () => {
    for (const create of [{ status: 502, body: {} }, { status: 303 }, { body: { result: 7 } }]) {
      const pending = memoryPending();
      api.script.create = [create];
      expect((await err(go(pending))).message).toContain('may exist and be charged');
      expect([...pending.map.values()].join()).toMatch(/^\?@\d+/);
    }
  });
});

describe('meshy tasks: waiting', () => {
  const busy = { status: 429, body: { message: 'NoMoreConcurrentTasks' } };
  const slow = (o: { timeoutMs?: number; pollMs?: number; pending?: PendingStore } = {}) =>
    meshyTasks({
      apiKey: 'msy_fake',
      baseUrl: FAKE_API,
      fetch: api.fetch,
      pollMs: 1,
      backoffMs: 15,
      pending: memoryPending(),
      ...o,
    });

  /** `ms` left from the first look after the create on. Before it nothing is short of time, however
   *  busy the machine. */
  const afterCreate = (ms: number) => {
    let from = 0;
    return {
      left: () => {
        if (api.posts(PATH).length === 0) return 5000;
        from ||= performance.now();
        return ms - (performance.now() - from);
      },
    };
  };

  test('full task slots are waited out past the limit of one request, then one task is made', async () => {
    api.script.create = [busy, busy, busy, busy];
    api.script.polls = [done];
    // 15 + 30 + 60 + 120 ms of waiting against 50 ms per request.
    const got = await slow({ timeoutMs: 50 }).run(PATH, BODY, 'image-to-3d', deadlineIn(5000));
    expect([got.id, got.resumed]).toEqual(['i-1', false]);
  });

  test('once the caller has the error, nothing posts behind its back', async () => {
    api.script.create = Array(4).fill(busy);
    const e = await err(slow().run(PATH, BODY, 'image-to-3d', afterCreate(40)));
    expect(e.message).toContain('too many pending tasks');
    const posted = api.posts(PATH).length;
    await Bun.sleep(300);
    expect(api.posts(PATH).length).toBe(posted);
  });

  test('a wait that fits but ends after the deadline: no second create, and no marker', async () => {
    // The second create would succeed, and be charged, after the caller's time was up.
    api.script.create = [busy];
    const pending = memoryPending();
    // A clock that only a wait moves: 20 ms are left for the wait of 15, which wakes up 100 late.
    let left = 20;
    const waits: number[] = [];
    const nap = spyOn(globalThis, 'setTimeout').mockImplementation(((wake: () => void, ms = 0) => {
      waits.push(ms);
      left -= ms + 100;
      queueMicrotask(wake);
    }) as unknown as typeof setTimeout);
    const run = slow({ pending }).run(PATH, BODY, 'image-to-3d', { left: () => left });
    const e = await err(run).finally(() => nap.mockRestore());
    expect(e.message).toContain('until the job deadline');
    expect([api.posts(PATH).length, waits, pending.map.size]).toEqual([1, [15], 0]);
  });

  test('time up while the marker is claimed: the create is not sent, the marker is cleared', async () => {
    const pending = memoryPending();
    const late = { left: () => (pending.map.size > 0 ? -1 : 5000) };
    const e = await err(tasks(pending).run(PATH, BODY, 'image-to-3d', late));
    expect(e.message).toContain('not sent');
    expect([api.posts(PATH).length, pending.map.size]).toEqual([0, 0]);
  });

  test('a Retry-After far past the deadline does not hold the job past it', async () => {
    api.script.polls = [{ body: { status: 'IN_PROGRESS' }, retryAfter: '86400' }];
    const e = await err(slow().run(PATH, BODY, 'image-to-3d', afterCreate(60)));
    expect(e.message).toContain('not done within');
  });

  test('one lost poll does not give the task up', async () => {
    api.script.polls = [{ status: 502 }, { status: 503 }, done];
    expect((await slow().run(PATH, BODY, 'image-to-3d', deadlineIn(5000))).id).toBe('i-1');
    expect(api.posts(PATH).length).toBe(1);
  });

  test('an HTTP 502 whose body talks about HTTP 404 is no refusal: the marker stays', async () => {
    const pending = memoryPending();
    api.script.create = [{ status: 502, body: { message: 'upstream said: HTTP 404' } }];
    const e = await err(go(pending));
    expect(e.message).toContain('may exist and be charged');
    expect(pending.map.size).toBe(1);
  });
});

test('the API key goes to https only (or this machine), and the server is quoted without it', async () => {
  const meshy = (baseUrl: string) => meshyTasks({ apiKey: 'msy_fake_key', baseUrl });
  expect(() => meshy('http://api.meshy.test')).toThrow('not https');
  expect(() => meshy('http://127.0.0.1:9000')).not.toThrow();
  api.script.create = [{ status: 400, body: { message: 'key msy_fake says: image too small' } }];
  const e = await err(go());
  expect(e.message).toContain('(key … says: image too small)');
});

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
