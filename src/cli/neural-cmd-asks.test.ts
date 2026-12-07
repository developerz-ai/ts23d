// `t3d neural run` lists asks by compiling: a part with no CPU path (`cadPart` without a fallback)
// throws T3D_NEURAL_MISSING on its miss, after the ask is listed; the run must still fill it.

import { afterAll, describe, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { mockAdapter } from '../neural/index.ts';
import { resolveConfig } from './config.ts';
import { neuralRun } from './neural-cmd.ts';

const dir = join(import.meta.dir, '../../tmp/cli-neural-asks-test');
afterAll(() => rm(dir, { recursive: true, force: true }));
const lib = join(import.meta.dir, '../index.ts');

describe('t3d neural run: asks from a compile that throws, failures first', () => {
  it('T3D_NEURAL_MISSING with no recorded miss stays missing: --require-neural fails on it', async () => {
    const f = join(dir, 'orphan', 'orphan.ts');
    await Bun.write(
      f,
      `import { defineAsset, Ts23dError } from '${lib}';
export const orphan = defineAsset({ name: 'orphan', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: () => { throw new Ts23dError('T3D_NEURAL_MISSING', { cause: 'no ask made', fix: 'commit the entry' }); } });
`,
    );
    const config = resolveConfig({ neural: { image: mockAdapter() } });
    const r = await neuralRun(f, config, false);
    expect(r.missing.length).toBe(3);
    expect(r.missing[0]?.message).toContain('no ask made');
    expect(r.missing[0]?.fix).toBe('commit the entry');
    await expect(neuralRun(f, config, true)).rejects.toThrow('T3D_NEURAL_MISSING');
  });
});

describe('t3d neural run: asks from a compile that throws', () => {
  it('a part with no CPU path (throws T3D_NEURAL_MISSING on a miss) is still filled by a run', async () => {
    const f = join(dir, 'ingot', 'ingot.ts');
    await Bun.write(
      f,
      `import { box, defineAsset, Ts23dError } from '${lib}';
export const ingot = defineAsset({
  name: 'ingot',
  kind: 'prop',
  budget: { triangles: [12, 12, 12] },
  build: (ctx) => {
    const r = ctx.neural('image', { seed: 3, prompt: 'cast', width: 4, height: 4 });
    if (!r) throw new Ts23dError('T3D_NEURAL_MISSING', { cause: 'no image', fix: 'run it' });
    ctx.part('body', box({ size: [1, 1, 1], color: [0.5, 0.5, 0.5] }));
  },
});
`,
    );
    const r = await neuralRun(f, resolveConfig({ neural: { image: mockAdapter() } }), true);
    expect([r.filled.length, r.missing.length]).toEqual([1, 0]);
    // Any other error in the compile still stops the run.
    const g = join(dir, 'broken', 'broken.ts');
    await Bun.write(
      g,
      `import { defineAsset, Ts23dError } from '${lib}';
export const broken = defineAsset({ name: 'broken', kind: 'prop', budget: { triangles: [12, 12, 12] },
  build: () => { throw new Ts23dError('T3D_RECIPE_INVALID', { cause: 'bad', fix: 'fix it' }); } });
`,
    );
    await expect(neuralRun(g, resolveConfig({}), false)).rejects.toThrow('T3D_RECIPE_INVALID');
  });
});
