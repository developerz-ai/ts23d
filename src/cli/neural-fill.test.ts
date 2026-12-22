// Paid for once: an output another t3d filled meanwhile is not bought again, two runs at the same
// time buy it once, and the paid task is forgotten only when its files are on disk. Seen from
// `t3d neural run`; `t3d concept` goes through the same fillSaved (concept-spend.test.ts).

import { afterAll, describe, expect, it } from 'bun:test';
import { chmod, cp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { isTs23dError } from '../core/index.ts';
import { mockAdapter, type NeuralAdapter, requestKey } from '../neural/index.ts';
import { resolveConfig } from './config.ts';
import { coin as coinIn, paid } from './fixture-paid.ts';
import { neuralRun } from './neural-cmd.ts';
import { isScratch } from './scratch.ts';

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

  it('a disk that fills up: the paid task is kept, and the error says the rerun is free', async () => {
    if (process.getuid?.() === 0) return; // root writes anywhere
    const c = await coin('full', 'mark');
    const p = paid(5, c.neural, () => chmod(c.neural, 0o500));
    const e = await neuralRun(c.file, p.config, false).catch((x: unknown) => x);
    await chmod(c.neural, 0o700);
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

  for (const [what, listed] of [
    ['other weights than were priced', {}],
    ['weights that models() does not list', { weightsSha256: undefined }],
  ] as const)
    it(`an output of ${what} is not saved under their name`, async () => {
      const c = await coin(`swapped-${Object.keys(listed).length}`, 'obol');
      const p = paid(5, c.neural);
      const { image } = Object.fromEntries(p.config.neural);
      if (!image) throw new Error('the config binds image');
      const adapter: NeuralAdapter = {
        ...image.adapter,
        models: async () =>
          (await image.adapter.models()).map(({ weightsSha256, ...m }) =>
            'weightsSha256' in listed || !weightsSha256 ? m : { ...m, weightsSha256 },
          ),
        run: async (job) => {
          const run = await image.adapter.run(job);
          return { ...run, model: { ...run.model, weightsSha256: 'f'.repeat(64) } };
        },
      };
      const run = neuralRun(c.file, resolveConfig({ neural: { image: adapter } }), false);
      await expect(run).rejects.toThrow(
        /T3D_NEURAL_FAILED: 'mock-image'.*not the model that ran.*ffff/,
      );
      expect([p.bought, p.settled]).toEqual([['heads'], []]);
      // Nothing but the note of who paid: a rerun with this home fetches it at no charge.
      expect((await readdir(c.neural)).filter((f) => !isScratch(f))).toEqual([]);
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
