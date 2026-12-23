// `t3d concept` spends like `t3d neural run`: priced before anything is sent, one limit a command, and
// what was counted as saved is never bought, whatever the service or the disk says a moment later.

import { afterAll, describe, expect, it } from 'bun:test';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { mockAdapter, type NeuralAdapter, type NeuralModelInfo } from '../neural/index.ts';
import { concept, conceptMain, conceptSource } from './concept-cmd.ts';
import { resolveConfig } from './config.ts';
import { paid } from './fixture-paid.ts';

const dir = join(import.meta.dir, '../../tmp/cli-concept-spend-test');
afterAll(() => rm(dir, { recursive: true, force: true }));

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

  /** A brief whose images are saved already, and a service that asks 30 credits for each. */
  const filled = async (folder: string) => {
    const file = await brief(folder);
    // No model named: the images are of the one the service lists first.
    const source = join(dir, folder, 'crate/concept.ts');
    const text = await Bun.file(source).text();
    await Bun.write(source, text.replace('export const CONCEPT_MODEL', 'const MODEL'));
    expect(await conceptMain([file], { json: true, config: free })).toBe(0);
    const neural = join(dir, folder, 'crate/neural');
    const p = paid(30, neural);
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    return { file, neural, p, adapter: image.adapter };
  };
  const free = resolveConfig({ neural: { image: mockAdapter() } });
  const runs = (file: string, adapter: NeuralAdapter) =>
    concept(file, resolveConfig({ neural: { image: adapter } }));

  for (const [what, next] of [
    ['has new weights', (m: NeuralModelInfo[]) => m.map((x) => ({ ...x, weightsSha256: 'a1' }))],
    ['is not listed', () => []],
    [
      'is second to a dear one',
      (m: NeuralModelInfo[]) => m.map((x) => ({ ...x, id: 'dear' })).concat(m),
    ],
    [
      'cannot be asked for',
      () => {
        throw new Error('the service is down');
      },
    ],
  ] as const)
    it(`a cached image is not bought when its model ${what} a moment later; one question a run`, async () => {
      const { file, p, adapter } = await filled(`later-${what.replaceAll(' ', '-')}`);
      let asked = 0;
      const models = async () => {
        const list = await adapter.models();
        return asked++ === 0 ? list : next([...list]);
      };
      const r = await runs(file, { ...adapter, models });
      expect(r.images.map((i) => i.cached)).toEqual([true, true]);
      expect([p.bought, asked]).toEqual([[], 1]);
    });

  it('an image that goes after it was counted as saved: not bought unpriced, not reported as there', async () => {
    const { file, neural, p, adapter } = await filled('gone');
    // One is missing and is priced; while that happens a branch switch removes the other.
    const [first = ''] = await readdir(neural);
    await rm(join(neural, first), { recursive: true });
    const estimate = async () => {
      await rm(neural, { recursive: true });
      return 30;
    };
    await expect(runs(file, { ...adapter, estimate })).rejects.toThrow(
      /T3D_NEURAL_FAILED: crate: the saved image .* was removed.*not bought again/,
    );
    expect(p.bought).toHaveLength(1);
    // The rerun prices it, and what the first run bought is there.
    const r = await runs(file, adapter);
    expect(r.images.map((i) => i.cached).toSorted()).toEqual([false, true]);
  });

  it('an image counted as paid for may only be resumed, never bought', async () => {
    const file = await brief('held');
    const p = paid(30, join(dir, 'held/crate/neural'));
    const { image } = Object.fromEntries(p.config.neural);
    if (!image) throw new Error('the config binds image');
    let fetched = 0;
    const adapter: NeuralAdapter = {
      ...image.adapter,
      resume: {
        held: () => true,
        run: (job) => {
          fetched++;
          return image.adapter.run(job);
        },
      },
      run: () => Promise.reject(new Error('bought')),
    };
    await concept(file, resolveConfig({ neural: { image: adapter } }));
    expect(fetched).toBe(2); // 60 credits, were they bought
  });

  it('two briefs in one command share one limit', async () => {
    const files = [await brief('one'), await brief('two')];
    const p = paid(15, join(dir, 'one/crate/neural'));
    expect(await conceptMain(files, { json: true, config: p.config })).toBe(2);
    expect(p.bought.length).toBe(2); // 30 credits for the first; 60 would be over
  });
});
