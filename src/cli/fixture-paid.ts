// Test fixture: a recipe with two image requests, and a paid image adapter that notes what was
// bought and when each paid task was forgotten.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mockAdapter, type NeuralAdapter, type NeuralJob } from '../neural/index.ts';
import { type LoadedConfig, resolveConfig } from './config.ts';

const lib = join(import.meta.dir, '../index.ts');

/** A recipe with two image requests; the same `name` in another folder makes the same requests. */
export async function coin(
  dir: string,
  folder: string,
  name: string,
): Promise<{ file: string; neural: string }> {
  const at = join(dir, folder, name);
  await Bun.write(
    join(at, `${name}.ts`),
    `import { box, defineAsset } from '${lib}';
export const ${name} = defineAsset({
  name: '${name}',
  kind: 'prop',
  budget: { triangles: [12, 12, 12] },
  build: (ctx) => {
    const a = ctx.neural('image', { seed: 1, prompt: 'heads', width: 4, height: 4 });
    const b = ctx.neural('image', { seed: 2, prompt: 'tails', width: 4, height: 4 });
    ctx.part('body', box({ size: [1, 1, a && b ? 1 : 0.5], color: [0.5, 0.5, 0.5] }));
  },
});
`,
  );
  return { file: join(at, `${name}.ts`), neural: join(at, 'neural') };
}

export interface Paid {
  readonly config: LoadedConfig;
  /** Prompts bought, in order. */
  readonly bought: string[];
  /** Records on disk when each paid task was forgotten. */
  readonly settled: number[];
}

/** A paid adapter at `credits` a job; `before` runs inside each job, before its result is there. */
export function paid(
  credits: number,
  neural: string,
  before?: (job: NeuralJob) => Promise<void>,
): Paid {
  const mock = mockAdapter();
  const bought: string[] = [];
  const settled: number[] = [];
  const image: NeuralAdapter = {
    ...mock,
    paid: true,
    estimate: () => credits,
    async run(job) {
      bought.push(String((job.request as { prompt?: string }).prompt));
      await before?.(job);
      const run = await mock.run(job);
      const settle = (): void => {
        const keys = existsSync(neural) ? readdirSync(neural) : [];
        settled.push(keys.filter((k) => existsSync(join(neural, k, 'record.json'))).length);
      };
      return { ...run, receipt: { settle, where: '~/.ts23d/mock/pending/abc' } };
    },
  };
  return { config: resolveConfig({ neural: { image } }), bought, settled };
}
