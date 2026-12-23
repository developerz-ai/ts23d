// The spend guard of `t3d neural run` (neural-spend.ts): priced adapters are estimated before
// anything is sent, the limit holds for the whole command, and --yes-spend lifts it.

import { afterAll, describe, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { mockAdapter, type NeuralAdapter } from '../neural/index.ts';
import { resolveConfig } from './config.ts';
import { neuralMain, neuralRun } from './neural-cmd.ts';

const dir = join(import.meta.dir, '../../tmp/cli-neural-spend-test');
afterAll(() => rm(dir, { recursive: true, force: true }));
const lib = join(import.meta.dir, '../index.ts');
const quiet = { json: true } as const;

describe('t3d neural run: the spend guard', () => {
  /** One image request; any adapter. */
  const ONE = (name: string) => `import { box, defineAsset } from '${lib}';
export const ${name} = defineAsset({
  name: '${name}',
  kind: 'prop',
  budget: { triangles: [12, 12, 12] },
  build: (ctx) => {
    const a = ctx.neural('image', { seed: 3, prompt: '${name}', width: 4, height: 4 });
    ctx.part('body', box({ size: [1, 1, a ? 1 : 0.5], color: [0.5, 0.5, 0.5] }));
  },
});
`;

  it('a paid adapter that cannot price a job (no estimate, NaN, Infinity) sends nothing without --yes-spend', async () => {
    const cases = [
      ['nopr', { paid: true }],
      ['nanp', { paid: true, estimate: () => Number.NaN }],
      ['infp', { paid: true, estimate: () => Number.POSITIVE_INFINITY }],
      // Written before the flag: that it prices jobs is what says they cost something.
      ['oldp', { estimate: () => Number.NaN, resume: undefined }],
    ] as const;
    for (const [name, extra] of cases) {
      const f = join(dir, name, `${name}.ts`);
      await Bun.write(f, ONE(name));
      const mock = mockAdapter();
      const config = resolveConfig({ neural: { image: { ...mock, ...extra } } });
      const lines: string[] = [];
      await expect(neuralRun(f, config, false, { log: (l) => void lines.push(l) })).rejects.toThrow(
        /T3D_CLI_USAGE: .*cannot be priced.*image on mock/,
      );
      expect([mock.calls(), lines]).toEqual([0, [`~ ${name} image on mock: about ? credits`]]);
      const r = await neuralRun(f, config, false, { yesSpend: true });
      expect([r.filled.length, r.estimatedCredits, mock.calls()]).toEqual([1, 0, 1]);
    }
  });

  it('a free adapter (no paid flag, no estimate) is never priced', async () => {
    const f = join(dir, 'free', 'free.ts');
    await Bun.write(f, ONE('free'));
    const lines: string[] = [];
    const config = resolveConfig({ neural: { image: mockAdapter() } });
    const r = await neuralRun(f, config, false, { log: (l) => void lines.push(l) });
    expect([r.filled.length, r.estimatedCredits, lines]).toEqual([1, 0, []]);
  });

  /** Two image requests on a paid adapter (30 credits each): 60 > the 50-credit limit. */
  const PAID = `import { box, defineAsset } from '${lib}';
export const coin = defineAsset({
  name: 'coin',
  kind: 'prop',
  budget: { triangles: [12, 12, 12] },
  build: (ctx) => {
    const a = ctx.neural('image', { seed: 1, prompt: 'heads', width: 4, height: 4 });
    const b = ctx.neural('image', { seed: 2, prompt: 'tails', width: 4, height: 4 });
    ctx.part('body', box({ size: [1, 1, a && b ? 1 : 0.5], color: [0.5, 0.5, 0.5] }));
  },
});
`;
  const paid = () => {
    const mock = mockAdapter();
    return {
      mock,
      config: resolveConfig({
        neural: {
          image: { ...mock, estimate: () => 30, balance: () => Promise.resolve({ balance: 44 }) },
        },
      }),
    };
  };

  it('a run estimated above 50 credits sends nothing without --yes-spend (exit 2)', async () => {
    const f = join(dir, 'coin', 'coin.ts');
    await Bun.write(f, PAID);
    const { mock, config } = paid();
    const lines: string[] = [];
    await expect(neuralRun(f, config, false, { log: (l) => void lines.push(l) })).rejects.toThrow(
      /T3D_CLI_USAGE: coin: this run is estimated at 60 credits, above 50/,
    );
    expect(mock.calls()).toBe(0);
    expect(lines).toEqual([
      '~ mock balance: 44 credits',
      '~ coin image on mock: about 30 credits',
      '~ coin image on mock: about 30 credits',
    ]);
    expect(await neuralMain(['run', f], { ...quiet, requireNeural: false, config })).toBe(2);
    expect(mock.calls()).toBe(0);
  });

  it('two recipes in one command share ONE limit: 30 + 30 credits stop at the second file', async () => {
    const one = (name: string) =>
      PAID.replaceAll('coin', name).replace(/\n {4}const b = [^\n]*\n/, '\n    const b = a;\n');
    const [a, b] = [join(dir, 'ace', 'ace.ts'), join(dir, 'bet', 'bet.ts')];
    await Bun.write(a, one('ace'));
    await Bun.write(b, one('bet'));
    const { mock, config } = paid();
    // Each alone is under the limit; together they are not: the first is sent, the second never.
    expect(await neuralMain(['run', a, b], { ...quiet, requireNeural: false, config })).toBe(2);
    expect(mock.calls()).toBe(1);
  });

  it('an adapter that says a job is paid for, but has no way to fetch it that never buys, is priced in full', async () => {
    const f = join(dir, 'legacy', 'coin', 'coin.ts');
    await Bun.write(f, PAID);
    const { mock, config } = paid();
    const image = config.neural.get('image');
    if (!image) throw new Error('an image adapter was expected');
    // The contract of an earlier version: `held` beside a `run` that buys when nothing is waiting.
    const legacy: NeuralAdapter = {
      ...image.adapter,
      // @ts-expect-error it does not type-check either
      held: () => true,
    };
    const old = resolveConfig({ neural: { image: legacy } });
    await expect(neuralRun(f, old, false)).rejects.toThrow('estimated at 60 credits, above 50');
    expect(mock.calls()).toBe(0);
  });

  it('a job already paid for costs nothing: only what would be bought counts', async () => {
    const f = join(dir, 'resumed', 'coin', 'coin.ts');
    await Bun.write(f, PAID);
    const { mock, config } = paid();
    const image = config.neural.get('image');
    if (!image) throw new Error('an image adapter was expected');
    // The first request was created by a run that lost its result; the second never was.
    const held = (job: { request: unknown }): boolean =>
      (job.request as { seed: number }).seed === 1;
    const lines: string[] = [];
    // What was counted as nothing may only be fetched: by now another run may have taken it.
    const ways: string[] = [];
    const via =
      (way: string): NeuralAdapter['run'] =>
      (job) => {
        ways.push(way);
        return image.adapter.run(job);
      };
    const resume = { held, run: via('fetched') };
    const r = await neuralRun(
      f,
      resolveConfig({ neural: { image: { ...image.adapter, resume, run: via('bought') } } }),
      false,
      { log: (l) => void lines.push(l) },
    );
    expect([r.estimatedCredits, r.filled.length, mock.calls()]).toEqual([30, 2, 2]);
    expect(ways).toEqual(['fetched', 'bought']);
    expect(lines.slice(1)).toEqual([
      '~ coin image on mock: paid for already, fetched again at no charge',
      '~ coin image on mock: about 30 credits',
    ]);
  });

  it('--yes-spend runs it and reports the estimate; the cached rerun estimates 0', async () => {
    // Its own copy: the refusal test above must find the cache empty, whichever runs first.
    const f = join(dir, 'spent', 'coin', 'coin.ts');
    await Bun.write(f, PAID);
    const { mock, config } = paid();
    const r = await neuralRun(f, config, false, { yesSpend: true });
    expect([r.estimatedCredits, r.filled.length, mock.calls()]).toEqual([60, 2, 2]);
    const again = await neuralRun(f, config, false);
    expect([again.estimatedCredits, again.filled.every((x) => x.cached)]).toEqual([0, true]);
  });
});
