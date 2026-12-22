// Paid for once: an output another t3d filled meanwhile is not bought again, two runs at the same
// time buy it once, and the paid task is forgotten only when its files are on disk. Seen from
// `t3d neural run` and `t3d concept`, which both spend through fillSaved.

import { afterAll, describe, expect, it } from 'bun:test';
import { cp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { isTs23dError } from '../core/index.ts';
import { mockAdapter, type NeuralAdapter, requestKey } from '../neural/index.ts';
import { concept, conceptMain, conceptSource } from './concept-cmd.ts';
import { resolveConfig } from './config.ts';
import { coin as coinIn, paid } from './fixture-paid.ts';
import { neuralRun } from './neural-cmd.ts';

const dir = join(import.meta.dir, '../../tmp/cli-neural-fill-test');
afterAll(() => rm(dir, { recursive: true, force: true }));
const lib = join(import.meta.dir, '../index.ts');

const coin = (folder: string, name: string) => coinIn(dir, folder, name);

describe('t3d neural run pays once', () => {
  it('does not buy what another run filled after this one read the cache', async () => {
    const other = await coin('other', 'coin');
    await neuralRun(other.file, resolveConfig({ neural: { image: mockAdapter() } }), false);
    const mine = await coin('mine', 'coin');
    // While `heads` is made here, another agent finishes and saves `tails`.
    const p = paid(5, mine.neural, async (job) => {
      const done = requestKey(job.task, job.request);
      for (const key of await readdir(other.neural)) {
        const record = await Bun.file(join(other.neural, key, 'record.json')).json();
        if (record.requestKey !== done)
          await cp(join(other.neural, key), join(mine.neural, key), { recursive: true });
      }
    });
    const r = await neuralRun(mine.file, p.config, false);
    expect(p.bought).toEqual(['heads']);
    expect(r.filled.map((f) => f.cached)).toEqual([false, true]);
    expect(r.estimatedCredits).toBe(5);
  });

  it('two runs at the same time buy each output once', async () => {
    const c = await coin('twice', 'dime');
    const p = paid(5, c.neural, () => Bun.sleep(60));
    const runs = await Promise.all([1, 2].map(() => neuralRun(c.file, p.config, false)));
    expect(p.bought.toSorted()).toEqual(['heads', 'tails']);
    expect(runs.map((r) => r.filled.length)).toEqual([2, 2]);
    expect(runs.reduce((n, r) => n + r.estimatedCredits, 0)).toBe(10);
  });

  it('forgets the paid task after its files are saved, not before', async () => {
    const c = await coin('order', 'cent');
    const p = paid(5, c.neural);
    await neuralRun(c.file, p.config, false);
    expect(p.settled).toEqual([1, 2]);
  });

  it('a full disk: the paid task is kept, and the error says the rerun is free', async () => {
    const c = await coin('full', 'mark');
    const p = paid(5, c.neural);
    await Bun.write(c.neural, 'a file where the folder should go: nothing can be saved');
    const e = await neuralRun(c.file, p.config, false).catch((x: unknown) => x);
    expect(p.settled).toEqual([]);
    expect(isTs23dError(e) ? [e.code, e.fix] : e).toEqual([
      'T3D_NEURAL_FAILED',
      expect.stringMatching(/at no charge.*~\/\.ts23d\/mock\/pending\/abc/),
    ]);
  });
});

describe('t3d neural run prices the model it runs', () => {
  it('a model listed first after the estimate is not the one that is bought', async () => {
    const c = await coin('listed', 'taler');
    const p = paid(5, c.neural);
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    let dear = false;
    const ran: (string | undefined)[] = [];
    const adapter: NeuralAdapter = {
      ...image.adapter,
      models: async () => {
        const [old] = await image.adapter.models();
        if (!old) throw new Error('the mock lists an image model');
        return dear ? [{ ...old, id: 'dear-image' }, old] : [old];
      },
      estimate: () => {
        dear = true; // the service's list moves right after the price was asked
        return 5;
      },
      run: (job) => {
        ran.push(job.model);
        return image.adapter.run(job);
      },
    };
    await neuralRun(c.file, resolveConfig({ neural: { image: adapter } }), false);
    expect(ran).toEqual(['mock-image', 'mock-image']);
  });
});

describe('t3d neural run follows a chain another run filled', () => {
  it('finds the request behind an output saved while it was about to send', async () => {
    const recipe = async (folder: string) => {
      const file = join(dir, folder, 'chain', 'chain.ts');
      await Bun.write(
        file,
        `import { box, defineAsset } from '${lib}';
export const chain = defineAsset({
  name: 'chain',
  kind: 'prop',
  budget: { triangles: [12, 12, 12] },
  build: (ctx) => {
    const a = ctx.neural('image', { seed: 1, prompt: 'first', width: 4, height: 4 });
    if (a) ctx.neural('image', { seed: 2, prompt: 'second', width: 4, height: 4 });
    ctx.part('body', box({ size: [1, 1, 1], color: [0.5, 0.5, 0.5] }));
  },
});
`,
      );
      return { file, neural: join(dir, folder, 'chain/neural') };
    };
    const [other, mine] = [await recipe('chain-other'), await recipe('chain-mine')];
    const mock = resolveConfig({ neural: { image: mockAdapter() } });
    await neuralRun(other.file, mock, false);
    const first = async (): Promise<string> => {
      for (const key of await readdir(other.neural))
        if ((await Bun.file(join(other.neural, key, 'record.json')).text()).includes('first'))
          return key;
      throw new Error('the first output is there');
    };
    const key = await first();
    const p = paid(5, mine.neural);
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    // The other run saves `first` between this one's look at the disk and its fill.
    const adapter: NeuralAdapter = {
      ...image.adapter,
      async estimate() {
        await cp(join(other.neural, key), join(mine.neural, key), { recursive: true });
        return 5;
      },
    };
    const r = await neuralRun(mine.file, resolveConfig({ neural: { image: adapter } }), false);
    expect(p.bought).toEqual(['second']);
    expect(r.filled.map((f) => f.cached)).toEqual([true, false]);
  });
});

describe('t3d concept spends like t3d neural run', () => {
  const write = (folder: string): Promise<number> =>
    Bun.write(
      join(dir, folder, 'crate', 'concept.ts'),
      conceptSource('crate', 'a crate')
        .replace("'z-image'", "'mock-image'")
        .replaceAll(/(width|height): \d+/g, '$1: 64'),
    );
  const brief = async (folder: string): Promise<string> => {
    const file = join(dir, folder, 'crate', 'brief.md');
    await Bun.write(file, '# Crate\n\nA wooden crate.\n');
    await write(folder);
    return file;
  };

  it('prints the estimate, and above the limit sends nothing without --yes-spend (exit 2)', async () => {
    const file = await brief('dear');
    const p = paid(30, join(dir, 'dear/crate/neural'));
    const lines: string[] = [];
    await expect(concept(file, p.config, { log: (l) => void lines.push(l) })).rejects.toThrow(
      /T3D_CLI_USAGE: crate: this run is estimated at 60 credits, above 50/,
    );
    expect(lines).toEqual([
      '~ crate image on mock: about 30 credits',
      '~ crate image on mock: about 30 credits',
    ]);
    expect(await conceptMain([file], { json: true, config: p.config })).toBe(2);
    expect(p.bought).toEqual([]);
    const yes = await conceptMain([file], { json: true, config: p.config, yesSpend: true });
    expect([yes, p.bought.length]).toEqual([0, 2]);
    // Everything is cached now: nothing to price, nothing to allow.
    expect(await conceptMain([file], { json: true, config: p.config })).toBe(0);
    expect(p.bought.length).toBe(2);
  });

  it('an output of another model is not an answer: the one it would buy is priced', async () => {
    const file = await brief('models');
    const source = join(dir, 'models/crate/concept.ts');
    const text = await Bun.file(source).text();
    await Bun.write(source, text.replace('export const CONCEPT_MODEL', 'const MODEL'));
    // Filled on the first model; then t3d.config.ts moves to another one, and it is dear.
    const free = resolveConfig({ neural: { image: mockAdapter() } });
    expect(await conceptMain([file], { json: true, config: free })).toBe(0);
    const p = paid(30, join(dir, 'models/crate/neural'));
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    const other: NeuralAdapter = {
      ...image.adapter,
      models: async () => (await image.adapter.models()).map((m) => ({ ...m, id: `new-${m.id}` })),
    };
    const config = resolveConfig({ neural: { image: other } });
    await expect(concept(file, config)).rejects.toThrow('estimated at 60 credits, above 50');
    expect(p.bought).toEqual([]);
  });

  it('the model that was priced is the one that runs, whatever the service lists next', async () => {
    const file = await brief('moving');
    const source = join(dir, 'moving/crate/concept.ts');
    const text = await Bun.file(source).text();
    await Bun.write(source, text.replace('export const CONCEPT_MODEL', 'const MODEL'));
    const free = resolveConfig({ neural: { image: mockAdapter() } });
    expect(await conceptMain([file], { json: true, config: free })).toBe(0);
    // The same service: its default model is the one just used, then a dear one is listed first.
    const p = paid(30, join(dir, 'moving/crate/neural'));
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    let asked = 0;
    const models = async () => {
      const [old] = await image.adapter.models();
      if (!old) throw new Error('the mock lists an image model');
      return asked++ === 0 ? [old] : [{ ...old, id: 'dear-image' }, old];
    };
    const config = resolveConfig({ neural: { image: { ...image.adapter, models } } });
    const r = await concept(file, config);
    expect(r.images.map((i) => i.cached)).toEqual([true, true]);
    expect(p.bought).toEqual([]);
  });

  it('two briefs in one command share one limit', async () => {
    const files = [await brief('one'), await brief('two')];
    const p = paid(15, join(dir, 'one/crate/neural'));
    expect(await conceptMain(files, { json: true, config: p.config })).toBe(2);
    expect(p.bought.length).toBe(2); // 30 credits for the first; 60 would be over
  });
});
