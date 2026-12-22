// Saving a model output when it is not easy: several runs at once, a full cap, a folder that cannot
// be written or locked, runs with a home each. Nothing is lost, bought twice or half there.

import { afterAll, describe, expect, it } from 'bun:test';
import { chmod, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { encodePng, isTs23dError, type NeuralTask } from '../core/index.ts';
import {
  mockAdapter,
  type NeuralAdapter,
  type NeuralJob,
  type NeuralRun,
  neuralCache,
  requestKey,
} from '../neural/index.ts';
import { resolveConfig } from './config.ts';
import { coin as coinIn, paid } from './fixture-paid.ts';
import { neuralRun } from './neural-cmd.ts';
import { fillSaved } from './neural-fill.ts';
import { loadNeuralEntry, saveNeuralEntry } from './neural-store.ts';

const dir = join(import.meta.dir, '../../tmp/cli-neural-save-test');
afterAll(() => rm(dir, { recursive: true, force: true }));
const coin = (folder: string, name: string) => coinIn(dir, folder, name);

describe('saving a model output', () => {
  it('files that cannot be put in place: one purchase, and the rerun saves it', async () => {
    if (process.getuid?.() === 0) return; // root writes anywhere
    const c = await coin('retry', 'peso');
    let full = true; // from the first purchase on, until the folder is opened again
    const p = paid(5, c.neural, async () => {
      if (full) await chmod(c.neural, 0o500);
    });
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    // What the service holds for a task that was paid and never fetched to the end.
    const held = new Map<string, unknown>();
    const adapter: NeuralAdapter = {
      ...image.adapter,
      async run<T extends NeuralTask>(job: NeuralJob<T>): Promise<NeuralRun<T>> {
        const key = requestKey(job.task, job.request);
        const kept = held.get(key) as NeuralRun<T> | undefined;
        const run = kept ?? (await image.adapter.run(job));
        held.set(key, run);
        const settle = (): void => {
          run.receipt?.settle();
          held.delete(key);
        };
        return { ...run, receipt: { settle, where: 'pending/abc' } };
      },
    };
    const config = resolveConfig({ neural: { image: adapter } });
    try {
      await expect(neuralRun(c.file, config, false)).rejects.toThrow('cannot be locked');
      expect([p.bought, p.settled, held.size]).toEqual([['heads'], [], 1]);
    } finally {
      await chmod(c.neural, 0o700);
      full = false;
    }
    const again = await neuralRun(c.file, config, false);
    expect(p.bought).toEqual(['heads', 'tails']);
    expect(p.settled).toEqual([1, 2]);
    expect(held.size).toBe(0);
    expect(again.missing).toEqual([]);
    expect((await readdir(c.neural)).filter((f) => f.startsWith('.'))).toEqual([]);
  });

  it('a folder that cannot be locked: nothing paid is sent, another run could buy the same', async () => {
    const c = await coin('nolock', 'yen');
    const p = paid(5, c.neural);
    await Bun.write(c.neural, 'a file where the folder should go');
    await expect(neuralRun(c.file, p.config, false)).rejects.toThrow(/neural cannot be locked/);
    expect(p.bought).toEqual([]);
  });

  /** Another t3d, with a home of its own, inside `body` with `neural/` of the recipe at `dir`. */
  const other = async (neural: string, body: string) => {
    const lib = (f: string) => JSON.stringify(join(import.meta.dir, f));
    const p = Bun.spawn(
      [
        process.execPath,
        '-e',
        `import { withCacheLock } from ${lib('neural-lock.ts')};
import { neuralRun } from ${lib('neural-cmd.ts')};
import { paid } from ${lib('fixture-paid.ts')};
const dir = ${JSON.stringify(neural)};
const held = async () => { console.log('held'); for await (const _ of Bun.stdin.stream()) break; };
${body}`,
      ],
      {
        stdio: ['pipe', 'pipe', 'inherit'],
        env: { ...process.env, TS23D_HOME: join(dir, 'other-home') },
      },
    );
    const { value } = await p.stdout.getReader().read();
    expect(new TextDecoder().decode(value)).toContain('held');
    return {
      go: () => {
        p.stdin.write('go');
        p.stdin.end();
        return p.exited;
      },
      [Symbol.asyncDispose]: async () => {
        p.kill('SIGKILL');
        await p.exited;
      },
    };
  };

  it('saving waits for a writer with another TS23D_HOME: the cap and a recovery are one step', async () => {
    const c = await coin('other-home', 'lira');
    const { entry } = await neuralCache({ recipe: 'lira' }).fill(mockAdapter(), {
      task: 'image',
      request: { seed: 1, prompt: 'x', width: 4, height: 4 },
    });
    await using o = await other(c.neural, 'await withCacheLock(dir, held);');
    let done = false;
    const mine = saveNeuralEntry(c.neural, entry).then(() => {
      done = true;
    });
    await Bun.sleep(150);
    expect(done).toBe(false);
    expect(await o.go()).toBe(0);
    await mine;
    expect(await readdir(c.neural)).toEqual([entry.record.key]);
  });

  it('two runs with a TS23D_HOME each buy an output once', async () => {
    const c = await coin('two-homes', 'rial');
    await using o = await other(
      c.neural,
      `const p = paid(5, dir, held);
await neuralRun(${JSON.stringify(c.file)}, p.config, false);`,
    );
    const p = paid(5, c.neural);
    const mine = neuralRun(c.file, p.config, false);
    await Bun.sleep(150);
    expect(p.bought).toEqual([]); // the other one is buying `heads`
    expect(await o.go()).toBe(0);
    const r = await mine;
    expect(p.bought).not.toContain('heads');
    expect(r.missing).toEqual([]);
    expect(await readdir(c.neural)).toHaveLength(2);
  });

  it('two writers that recover one unfinished key: what the first one saved stays', async () => {
    const c = await coin('recover', 'baht');
    const { entry } = await neuralCache({ recipe: 'baht' }).fill(mockAdapter(), {
      task: 'image',
      request: { seed: 3, prompt: 'z', width: 4, height: 4 },
    });
    const { key } = entry.record;
    for (let round = 0; round < 25; round++) {
      await rm(c.neural, { recursive: true, force: true });
      await Bun.write(join(c.neural, key, 'output-0.png'), 'half');
      const writers = ['a', 'b', 'c'].map((server) =>
        saveNeuralEntry(c.neural, { ...entry, record: { ...entry.record, server } }).then(
          async () => (await loadNeuralEntry(c.neural, key))?.record.server,
        ),
      );
      const seen = await Promise.all(writers);
      expect(new Set(seen).size).toBe(1);
      expect(seen[0]).toBeDefined();
    }
  });

  it('runs of a free adapter at once all end well, with one whole entry per request', async () => {
    const c = await coin('free', 'real');
    const mock = mockAdapter();
    const image: NeuralAdapter = {
      ...mock,
      run: async (job) => {
        await Bun.sleep(30); // all are past the look at the disk
        return mock.run(job);
      },
    };
    const config = resolveConfig({ neural: { image } });
    const runs = await Promise.all(
      Array.from({ length: 8 }, () => neuralRun(c.file, config, true)),
    );
    expect(runs.flatMap((r) => r.missing)).toEqual([]);
    // Each did run the adapter; every one of them reports what is on disk.
    expect(new Set(runs.flatMap((r) => r.filled.map((f) => f.key))).size).toBe(2);
    expect(await readdir(c.neural)).toHaveLength(2);
  });

  it('two outputs saved at once cannot both take the last room under the cap', async () => {
    const c = await coin('cap', 'euro');
    // Noise does not compress: 7 MB of the 12 a recipe may commit.
    const [w, h] = [1320, 1320];
    const px = new Uint8Array(w * h * 4);
    for (let i = 0, x = 1; i < px.length; i++) {
      x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + i;
      px[i] = x >>> 13;
    }
    const bytes = encodePng(w, h, px);
    expect(bytes.length).toBeGreaterThan(6.5 * 1024 * 1024);
    const mock = mockAdapter();
    const mockModel = (await mock.models()).find((m) => m.task === 'image');
    if (!mockModel) throw new Error('the mock lists an image model');
    const adapter: NeuralAdapter = {
      ...mock,
      run: async (job) => ({
        ...(await mock.run(job)),
        result: { outputs: [{ bytes, mime: 'image/png' }] } as never,
      }),
    };
    const fill = (seed: number) =>
      fillSaved({
        recipe: 'euro',
        dir: c.neural,
        adapter,
        job: { task: 'image', request: { seed, prompt: 'noise', width: w, height: h } },
        model: mockModel,
      }).then(
        () => 'saved',
        (e: unknown) => (isTs23dError(e) ? e.message : e),
      );
    const done = await Promise.all([fill(1), fill(2)]);
    expect(done.toSorted()).toEqual([expect.stringContaining('cap 12582912'), 'saved']);
    expect(await readdir(c.neural)).toHaveLength(1);
  }, 60_000);

  it('a finished key is never replaced, by a writer that holds another lock either', async () => {
    const c = await coin('homes', 'krone');
    const job = {
      task: 'image' as const,
      request: { seed: 1, prompt: 'x', width: 4, height: 4 },
    };
    const { entry } = await neuralCache({ recipe: 'krone' }).fill(mockAdapter(), job);
    const at = await saveNeuralEntry(c.neural, entry);
    const [file = ''] = entry.record.outputs.map((o) => o.file);
    const inode = (await stat(join(at, file))).ino;
    // The second of two runs with a TS23D_HOME each: it looked before the first one was done.
    const late = { ...entry, record: { ...entry.record, server: 'the second run' } };
    expect(await saveNeuralEntry(c.neural, late)).toBe(at);
    expect((await stat(join(at, file))).ino).toBe(inode);
    expect((await loadNeuralEntry(c.neural, entry.record.key))?.record).toEqual(entry.record);
    expect(await readdir(c.neural)).toEqual([entry.record.key]);
  });

  it('an unfinished key, left without a record, is finished', async () => {
    const c = await coin('half', 'ore');
    const job = {
      task: 'image' as const,
      request: { seed: 2, prompt: 'y', width: 4, height: 4 },
    };
    const { entry } = await neuralCache({ recipe: 'ore' }).fill(mockAdapter(), job);
    await Bun.write(join(c.neural, entry.record.key, 'output-0.png'), 'half');
    await saveNeuralEntry(c.neural, entry);
    expect(await loadNeuralEntry(c.neural, entry.record.key)).toEqual(entry);
  });
});
