// One Kubeez generation is paid once: resumed after a timeout, a refused result or a lost reply,
// settled by its own receipt. The scripted fake on 127.0.0.1: no network, no credits.

import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { encodePng, Ts23dError } from '../core/index.ts';
import { runJob } from './adapter.ts';
import { kubeezAdapter } from './kubeez-adapter.ts';
import { fakeKubeez, KEY } from './kubeez-fake.ts';
import { memoryPending } from './pending-store.ts';
import { neuralCache } from './recipe-cache.ts';
import type { NeuralResume } from './resume.ts';
import { sha256Hex } from './sha256.ts';

const kz = fakeKubeez();
const REQ = { seed: 9, prompt: 'cobblestone', width: 4, height: 4 };
afterAll(() => kz.stop());
beforeEach(() => kz.reset());
const err = async (p: Promise<unknown>): Promise<Ts23dError> => {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x,
  );
  if (!(e instanceof Ts23dError)) throw new Error(`expected a Ts23dError, got ${String(e)}`);
  return e;
};

describe('a Kubeez generation is paid once', () => {
  const generated = (): number => kz.seen.filter((s) => s.path === '/v1/generate/media').length;
  /** Lets `run` out of time after it has bought its generation. How long buying takes is up to the
   *  machine: a busy one needed more than the 400 ms, and the test then went on from nothing bought. */
  const bought = async (
    pending: ReturnType<typeof memoryPending>,
    run: (ms: number) => Promise<unknown>,
  ): Promise<Ts23dError> => {
    for (let ms = 400; ; ms *= 3) {
      const e = await err(run(ms));
      if (generated() > 0 || ms > 20_000) return e;
      kz.reset();
      pending.map.clear();
    }
  };

  test('a job past its deadline is resumed by the next run, then forgotten once kept', async () => {
    const pending = memoryPending();
    // Only the run that is to give up is short of time: a busy machine must not end the others.
    const a = (ms = 40_000) => kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: ms });
    const job = { task: 'image' as const, request: REQ };
    const other = { ...job, request: { ...REQ, seed: 10 } };
    const held = async () => [await a().resume?.held(job), await a().resume?.held(other)];
    expect(await held()).toEqual([false, false]);
    const e = await bought(pending, (ms) => runJob(a(ms), job));
    expect(e.fix).toContain('run again to resume polling it (no new charge)');
    expect([...pending.map.values()]).toEqual(['g1']);
    // Paid for: the spend guard counts nothing for this very request.
    expect(await held()).toEqual([true, false]);
    kz.script.polls = [kz.ready()];
    await runJob(a(), job);
    expect([generated(), pending.map.size]).toEqual([1, 0]);
    expect(await held()).toEqual([false, false]);
    // Settled: the same request asked on purpose (its output was deleted) is a new generation.
    kz.script.polls = [kz.ready()];
    await runJob(a(), job);
    expect(generated()).toBe(2);
  });

  test('a job that may only be resumed is never generated: not when another run took it, nor after a lost answer', async () => {
    const pending = memoryPending();
    const a = (ms = 40_000) => kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: ms });
    const fetching = () => ({ ...a(), run: (a().resume as NeuralResume).run });
    const job = { task: 'image' as const, request: REQ };
    await bought(pending, (ms) => runJob(a(ms), job));
    expect(await a().resume?.held(job)).toBe(true);
    // Priced at nothing; then another recipe with the same request fetches and keeps the image.
    kz.script.polls = [kz.ready()];
    await runJob(a(), job);
    const gone = await err(runJob(fetching(), job));
    expect(gone.message).toContain('nothing was sent');
    expect(gone.fix).toContain('priced like a new one');
    expect([generated(), pending.map.size]).toEqual([1, 0]);
    kz.script.generate = [502];
    await err(runJob(a(), job));
    expect((await err(runJob(fetching(), job))).message).toContain('was sent');
    expect([generated(), pending.map.size]).toEqual([2, 1]);
  });

  test('the flag of an earlier version, which asked never to buy, is refused before anything is sent', async () => {
    const adapter = kubeezAdapter({ ...kz.options(), pending: memoryPending() });
    const old = { task: 'image' as const, request: REQ, resumeOnly: true };
    const before = kz.seen.length;
    for (const run of [() => runJob(adapter, old), () => adapter.run(old)]) {
      const e = await err(Promise.resolve().then(run));
      expect([e.code, e.fix.includes('adapter.resume.run(job)')]).toEqual([
        'T3D_NEURAL_FAILED',
        true,
      ]);
    }
    expect(kz.seen.length).toBe(before); // not even a look at the price list
  });

  test('an image over the recipe cap is fetched again, not generated again', async () => {
    const pending = memoryPending();
    const a = kubeezAdapter({ ...kz.options(), pending });
    const job = { task: 'image' as const, request: REQ };
    kz.script.polls = [kz.ready(), kz.ready()];
    const e = await err(neuralCache({ recipe: 'street', capBytes: 1 }).fill(a, job));
    expect(e.fix).toContain('at no charge');
    await neuralCache({ recipe: 'street' }).fill(a, job);
    expect([generated(), pending.map.size]).toEqual([1, 0]);
  });

  test('a request with a source image never fetches the result of the same one without', async () => {
    const pending = memoryPending();
    const adapter = (ms = 40_000) => kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: ms });
    await bought(pending, (ms) => runJob(adapter(ms), { task: 'image', request: REQ }));
    kz.script.polls = [kz.ready()];
    const src = encodePng(2, 2, new Uint8Array(16).fill(9));
    const request = { ...REQ, control: [{ sha256: sha256Hex(src), mime: 'image/png' as const }] };
    const other = new Map([[sha256Hex(src), encodePng(2, 2, new Uint8Array(16).fill(8))]]);
    for (const inputs of [undefined, other]) {
      const job = { task: 'image' as const, request, ...(inputs ? { inputs } : {}) };
      for (const ask of ['run', 'held'] as const) {
        const e = await err(Promise.resolve().then(async () => adapter().resume?.[ask](job)));
        const said = [e.code, e.message];
        expect(said).toEqual(['T3D_RECIPE_INVALID', expect.stringContaining('bytes')]);
      }
    }
    expect([generated(), pending.map.size]).toEqual([1, 1]);
    // Without the source it is that very request.
    await adapter().resume?.run({ task: 'image', request: REQ });
    expect(generated()).toBe(1);
  });

  test('a source image is named by its bytes: its new upload URL is not a new generation', async () => {
    const pending = memoryPending();
    const src = encodePng(2, 2, new Uint8Array(16).fill(9));
    const sha = sha256Hex(src);
    const run = (ms = 40_000) =>
      runJob(kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: ms }), {
        task: 'image',
        request: { ...REQ, control: [{ sha256: sha, mime: 'image/png' }] },
        inputs: new Map([[sha, src]]),
      });
    await bought(pending, run);
    kz.script.polls = [kz.ready()];
    await run();
    expect([generated(), kz.seen.filter((s) => s.path === '/v1/upload/media').length]).toEqual([
      1, 1,
    ]);
  });

  test('a create without an answer is not repeated until a person settles its entry', async () => {
    const pending = memoryPending();
    const run = () =>
      runJob(kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: 40000 }), {
        task: 'image',
        request: REQ,
      });
    kz.script.generate = [502];
    const e = await err(run());
    expect(e.message).toContain('may be made and charged');
    const again = await err(run());
    expect([again.message.includes('ended without an answer'), generated()]).toEqual([true, 1]);
    // Whether it was charged is not known, so it is not called free.
    const asking = kubeezAdapter({ ...kz.options(), pending });
    expect(await asking.resume?.held({ task: 'image', request: REQ })).toBe(false);
    const [key = ''] = [...pending.map.keys()];
    for (const x of [e, again]) expect(x.fix).toContain(`entry ${key} of the pending store`);
    // It was made: its id, written in by hand, is fetched.
    pending.set(key, 'g1');
    kz.script.polls = [kz.ready()];
    await run();
    expect(generated()).toBe(1);
    // It was not: the entry deleted, a new one is made.
    kz.script.generate = [502];
    await err(run());
    pending.delete(key);
    kz.script.polls = [kz.ready()];
    await run();
    expect(generated()).toBe(3);
  });

  test('a redirect, or a reply without an id, may be a paid image too: it is not made again', async () => {
    for (const answer of [303, { status: 'pending' }, { generation_id: '../g1' }]) {
      kz.reset();
      const o = { ...kz.options(), jobTimeoutMs: 40_000 };
      kz.script.generate = [answer];
      for (let n = 0; n < 2; n++)
        await err(runJob(kubeezAdapter(o), { task: 'image', request: REQ }));
      expect([generated(), o.pending.map.size]).toEqual([1, 1]);
    }
  });

  test('an image that does not come ends with the job, and is fetched by the next run', async () => {
    const pending = memoryPending();
    const o = { ...kz.options(), pending, jobTimeoutMs: 3000 };
    const job = { task: 'image' as const, request: REQ };
    kz.script.polls = [kz.ready(), kz.ready()];
    kz.script.stuck = true;
    const e = await err(runJob(kubeezAdapter(o), job));
    expect(e.message).toMatch(/download image .*no reply within \d+ ms/);
    expect(e.fix).toContain('raise jobTimeoutMs');
    kz.script.stuck = false;
    await runJob(kubeezAdapter({ ...o, jobTimeoutMs: 40_000 }), job);
    expect([generated(), pending.map.size]).toEqual([1, 0]);
  });

  test('a rate-limited model list is asked again: pricing a job does not fail on one 429', async () => {
    kz.script.models = [429, 429];
    expect((await kubeezAdapter(kz.options()).models()).length).toBe(2);
  });

  test('two equal requests at once send one: the other is told to wait', async () => {
    const pending = memoryPending();
    const a = kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: 5000 });
    const job = { task: 'image' as const, request: REQ };
    await a.models();
    kz.script.polls = [kz.ready()];
    // The create stays open until one of them has lost: a create that was answered in between would
    // be resumed by the second, which is right too but another case.
    let answer = (): void => {};
    kz.script.hold = new Promise((resolve) => {
      answer = resolve;
    });
    const both = [runJob(a, job), runJob(a, job)].map((p) => p.catch(String));
    expect(await Promise.race(both)).toContain('is being created now');
    answer();
    expect((await Promise.all(both)).filter((r) => typeof r !== 'string')).toHaveLength(1);
    expect([generated(), pending.map.size]).toEqual([1, 0]);
  });

  test('a source image that cannot be uploaded leaves nothing to settle: nothing was asked', async () => {
    const pending = memoryPending();
    const src = encodePng(2, 2, new Uint8Array(16).fill(7));
    const sha = sha256Hex(src);
    kz.script.upload = 502;
    await err(
      runJob(kubeezAdapter({ ...kz.options(), pending }), {
        task: 'image',
        request: { ...REQ, control: [{ sha256: sha, mime: 'image/png' }] },
        inputs: new Map([[sha, src]]),
      }),
    );
    expect([generated(), pending.map.size]).toEqual([0, 0]);
  });

  test('a receipt settles its own generation, not one claimed later for the same request', async () => {
    const pending = memoryPending();
    const a = kubeezAdapter({ ...kz.options(), pending, jobTimeoutMs: 40000 });
    const job = { task: 'image' as const, request: REQ };
    kz.script.polls = [kz.ready(), kz.ready()];
    const first = await a.run(job);
    const second = await a.run(job);
    expect(generated()).toBe(1);
    const [key = ''] = [...pending.map.keys()];
    first.receipt?.settle();
    expect(pending.map.size).toBe(0);
    pending.set(key, 'g2');
    second.receipt?.settle();
    expect(pending.map.get(key)).toBe('g2');
  });

  test('a generation this key cannot see is kept: another account may have paid for it', async () => {
    const pending = memoryPending();
    const job = { task: 'image' as const, request: REQ };
    const run = (apiKey: string, ms = 40_000) =>
      runJob(kubeezAdapter({ ...kz.options(), apiKey, pending, jobTimeoutMs: ms }), job);
    await bought(pending, (ms) => run(KEY, ms));
    kz.script.owner = KEY;
    const e = await err(run('sk_live_other'));
    expect(e.message).toContain('HTTP 404');
    expect(e.fix).toContain('the API key that made it');
    expect([generated(), [...pending.map.values()]]).toEqual([1, ['g1']]);
    kz.script.polls = [kz.ready()];
    await run(KEY);
    expect([generated(), pending.map.size]).toEqual([1, 0]);
  });
});
