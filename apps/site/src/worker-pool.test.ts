import { describe, expect, test } from 'bun:test';
import type { Ask, WorkerIn, WorkerOut } from './compile-protocol.ts';
import {
  CancelledError,
  labelOf,
  type PoolWorker,
  WorkerCrashError,
  WorkerPool,
} from './worker-pool.ts';

/** A worker that records what it was sent and fires events on demand. */
class FakeWorker extends EventTarget implements PoolWorker {
  readonly sent: WorkerIn[] = [];
  terminated = false;
  postMessage(msg: WorkerIn): void {
    this.sent.push(msg);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(data: WorkerOut): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  crash(type: 'error' | 'messageerror' = 'error'): void {
    this.dispatchEvent(new Event(type));
  }
}

const tiger: Ask = {
  request: { target: { kind: 'recipe', name: 'tiger_1', file: 'tiger_1/tiger_1.ts' }, lod: 0 },
};
const dragon: Ask = {
  request: { target: { kind: 'recipe', name: 'dragon', file: 'dragon/dragon.ts' }, lod: 1 },
};

/** A one-slot pool and every worker it spawned, in order. */
function onePool(): { pool: WorkerPool; workers: FakeWorker[] } {
  const workers: FakeWorker[] = [];
  const pool = new WorkerPool(1, () => {
    const w = new FakeWorker();
    workers.push(w);
    return w;
  });
  return { pool, workers };
}

const last = (workers: readonly FakeWorker[]): FakeWorker => {
  const w = workers.at(-1);
  if (!w) throw new Error('no worker spawned');
  return w;
};

describe('a module that did not arrive', () => {
  const lost = 'Failed to fetch dynamically imported module: https://x.test/oak.js';

  test('is asked for once more, in a fresh worker, with the other jobs of the old one', async () => {
    const { pool, workers } = onePool();
    const [first, second] = [pool.ask(tiger), pool.ask(dragon)];
    last(workers).reply({ id: first.id, ok: false, error: lost });
    expect(workers.map((w) => w.terminated)).toEqual([true, false]);
    expect(last(workers).sent.map((m) => m.id)).toEqual([first.id, second.id]);
    last(workers).reply({ id: first.id, ok: true, answer: [] });
    expect(await first.answer).toEqual([]);
    expect(pool.busy).toBe(1);
  });

  test('is an error for every job of the worker when no other one can be started', async () => {
    const workers: FakeWorker[] = [];
    const pool = new WorkerPool(1, () => {
      if (workers.length > 0) throw new Error('too many workers');
      workers.push(new FakeWorker());
      return last(workers);
    });
    const answers = [pool.ask(tiger).answer, pool.ask(dragon).answer];
    last(workers).reply({ id: 1, ok: false, error: lost });
    for (const answer of answers) await expect(answer).rejects.toBeInstanceOf(WorkerCrashError);
    await expect(pool.ask(tiger).answer).rejects.toThrow('no compile worker left');
  });

  test('waits for the worker there is when no second one can be started', async () => {
    const workers: FakeWorker[] = [];
    const pool = new WorkerPool(2, () => {
      if (workers.length > 0) throw new Error('too many workers');
      workers.push(new FakeWorker());
      return last(workers);
    });
    const answers = [pool.ask(tiger).answer, pool.ask(dragon).answer];
    for (const id of [1, 2]) last(workers).reply({ id, ok: true, answer: `done ${id}` as never });
    expect(await Promise.all(answers as Promise<unknown>[])).toEqual(['done 1', 'done 2']);
  });

  test('is an error when it does not arrive there either, and so is any other failure at once', async () => {
    const { pool, workers } = onePool();
    const gone = pool.ask(tiger);
    for (const _ of [1, 2]) last(workers).reply({ id: gone.id, ok: false, error: lost });
    await expect(gone.answer).rejects.toThrow('Failed to fetch dynamically imported module');
    expect(workers.length).toBe(2);
    const wrong = pool.ask(dragon);
    last(workers).reply({ id: wrong.id, ok: false, error: 'T3D_RECIPE_INVALID' });
    await expect(wrong.answer).rejects.toThrow('T3D_RECIPE_INVALID');
    expect(workers.length).toBe(2);
  });
});

describe('WorkerPool crash handling', () => {
  test('a worker error rejects the pending job with the recipe name and stops it being busy', async () => {
    const { pool, workers } = onePool();
    const { answer } = pool.ask(tiger);
    last(workers).crash();
    const error = await answer.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WorkerCrashError);
    expect(String(error)).toContain('tiger_1');
    expect(pool.busy).toBe(0);
  });

  test('every job queued on the crashed worker rejects, each with its own name', async () => {
    const { pool, workers } = onePool();
    const a = pool.ask(tiger).answer.catch((e: unknown) => String(e));
    const b = pool.ask(dragon).answer.catch((e: unknown) => String(e));
    last(workers).crash('messageerror');
    expect(await a).toContain('tiger_1');
    expect(await b).toContain('dragon');
    expect(await b).toContain('could not be read');
  });

  test('after one crash the next job runs on a respawned worker', async () => {
    const { pool, workers } = onePool();
    void pool.ask(tiger).answer.catch(() => null);
    const first = last(workers);
    first.crash();
    expect(first.terminated).toBe(true);
    expect(workers).toHaveLength(2);
    const { id, answer } = pool.ask(dragon);
    const fresh = last(workers);
    expect(fresh.sent.map((m) => m.id)).toEqual([id]);
    fresh.reply({ id, ok: true, answer: [] });
    expect(await answer).toEqual([]);
    // A late event from the terminated worker changes nothing.
    first.crash();
    expect(workers).toHaveLength(2);
  });

  test('a second crash leaves the slot dead and later jobs reject at once', async () => {
    const { pool, workers } = onePool();
    void pool.ask(tiger).answer.catch(() => null);
    last(workers).crash();
    void pool.ask(tiger).answer.catch(() => null);
    last(workers).crash();
    expect(workers).toHaveLength(2);
    const error = await pool.ask(dragon).answer.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WorkerCrashError);
    expect(String(error)).toContain('dragon');
    expect(workers).toHaveLength(2);
  });

  test('with one slot dead, jobs go to the live one', async () => {
    const workers: FakeWorker[] = [];
    const pool = new WorkerPool(2, () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    });
    void pool.ask(tiger).answer.catch(() => null);
    last(workers).crash();
    void pool.ask(tiger).answer.catch(() => null);
    last(workers).crash();
    const { id, answer } = pool.ask(dragon);
    const live = last(workers);
    expect(workers).toHaveLength(3);
    live.reply({ id, ok: true, answer: [] });
    expect(await answer).toEqual([]);
  });
});

describe('WorkerPool basics', () => {
  test('a failed compile rejects with the worker error, the worker lives on', async () => {
    const { pool, workers } = onePool();
    const { id, answer } = pool.ask(tiger);
    last(workers).reply({ id, ok: false, error: 'T3D_BUDGET: over budget' });
    expect(String(await answer.catch((e: unknown) => e))).toContain('T3D_BUDGET');
    expect(workers).toHaveLength(1);
  });

  test('cancel rejects with CancelledError and respawns', async () => {
    const { pool, workers } = onePool();
    const { id, answer } = pool.ask(tiger);
    expect(pool.cancel(id)).toBe(true);
    expect(await answer.catch((e: unknown) => e)).toBeInstanceOf(CancelledError);
    expect(workers).toHaveLength(2);
    expect(pool.cancel(id)).toBe(false);
  });

  test('labelOf names the recipe, the manifest or the shared job', () => {
    expect(labelOf(tiger)).toBe('tiger_1');
    expect(labelOf({ manifest: 'dragon', file: 'dragon/dragon.ts' })).toBe('dragon');
    expect(labelOf({ list: ['a/a.ts'] })).toBe('the recipe catalog');
    expect(labelOf({ sheet: true })).toBe('the trim sheet');
  });
});
