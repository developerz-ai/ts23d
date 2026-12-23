// Which tier a compile gets when a visitor switches while the model outputs are still on their way.

import { afterAll, expect, it, spyOn } from 'bun:test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { compile, triangleCount } from '@developerz.ai/ts23d';
import { ranger } from '../../../recipes/ranger/ranger.ts';
import { fetchFor, setTier } from './neural-load.ts';

const NEURAL = join(import.meta.dir, '../../../recipes/ranger/neural');
const dirs = readdirSync(NEURAL)
  .filter((name) => /^[0-9a-f]{64}$/.test(name))
  .map((key) => `${join(NEURAL, key)}/`);
const read = async (url: string) => new Response(await Bun.file(url).bytes());
const get = spyOn(globalThis, 'fetch').mockImplementation(read as never);
afterAll(() => get.mockRestore());

const triangles = (): number =>
  compile(ranger, { lod: 2 }).parts.reduce((n, p) => n + (p.mesh ? triangleCount(p.mesh) : 0), 0);

it('uses what was fetched only in a compile that asks for it', async () => {
  const plain = triangles();
  // Failure first: outputs that arrived after the switch to the CPU tier were put into its compile.
  const onItsWay = fetchFor('ranger', { recipe: 'ranger', dirs });
  setTier('ranger', false);
  await onItsWay;
  expect(triangles()).toBe(plain);
  setTier('ranger', true);
  const model = triangles();
  expect(model).not.toBe(plain);
  setTier('ranger', false);
  expect(triangles()).toBe(plain);
  // Back again without another download.
  const asked = get.mock.calls.length;
  await fetchFor('ranger', { recipe: 'ranger', dirs });
  setTier('ranger', true);
  expect([triangles(), get.mock.calls.length]).toEqual([model, asked]);
}, 120_000);
