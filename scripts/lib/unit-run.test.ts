// Proving a unit end to end on a tiny recipe: its findings come back, those of a browser too, and a
// tree edited while the child ran is never called proven.

import { afterAll, afterEach, beforeAll, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
import { CRITERIA } from '../../src/qa/critique.ts';
import { nodePath } from './unit-browser.ts';
import { movedSince, prove } from './unit-run.ts';
import { readUnit } from './unit-store.ts';
import { type Unit, unitKeys } from './units.ts';

const dir = 'tmp/unit-run-test/crate';
const unit: Unit = {
  id: 'gate:unit_run_test',
  kind: 'gate',
  dir,
  file: `${dir}/crate.ts`,
  tests: [],
};
const recipe = (size: number): string => `import { box, defineAsset } from '../../../src/index.ts';
export const crate = defineAsset({
  name: 'crate',
  kind: 'prop',
  budget: { triangles: [24, 24, 24] },
  build: (ctx) => ctx.part('box', box({ size: [${size}, 1, 1], color: [1, 1, 1] })),
});
`;

// Switches of the run around this test change what a gate says: `verify --fresh` reuses no pass, and
// in CI a missing Node is a finding. The gates here are asked without either.
const switches = ['T3D_FRESH', 'CI'].map((name) => [name, process.env[name]] as const);
beforeAll(() => {
  for (const [name] of switches) delete process.env[name];
});
afterAll(() => {
  for (const [name, value] of switches) if (value !== undefined) process.env[name] = value;
});

afterEach(async () => {
  await rm('tmp/unit-run-test', { recursive: true, force: true });
  await rm('.ts23d/units/gate/unit_run_test.json', { force: true });
});

it('returns the folder’s findings and stores no pass for it', async () => {
  await Bun.write(unit.file, recipe(1));
  const [p] = await prove([unit]);
  const said = p?.result.violations.map((v) => v.message).join('\n') ?? '';
  expect(said).toContain('has no README.md dossier');
  expect(said).not.toContain('nothing is proven');
  expect((await readUnit(unit.id))?.key).toBe('');
}, 300_000);

it('a folder whose gate passes is compiled as in a browser, and what fails there is its finding', async () => {
  const out = `${dir}/out/crate`;
  await Bun.write(`${dir}/README.md`, '# Crate');
  await Bun.write(`${out}/manifest.json`, JSON.stringify({ triangles: [12, 12, 12] }));
  for (const image of ['hero', 'sheet']) await Bun.write(`${out}/${image}.png`, '');
  const one = { score: 9, reason: 'r', fixes: ['f'] };
  const scores = Object.fromEntries(CRITERIA.map((c) => [c, one]));
  const critique = { asset: 'crate', reviewer: 'agent', overall: 9, scores, renders: {} };
  await Bun.write(`${out}/critique.json`, JSON.stringify(critique));
  await Bun.write(
    unit.file,
    recipe(1).replace('build: (ctx) =>', 'build: (ctx) => Buffer.from([ctx.lod]) &&'),
  );
  const said = async (node?: null) => {
    const [p] = await prove([unit], node === null ? { node } : {});
    return { found: p?.result.violations.map((v) => v.message) ?? [], reused: p?.reused };
  };
  // Without Node there is nothing to say it, and the pass counts only as long as there is none.
  expect(await said(null)).toEqual({ found: [], reused: false });
  expect(await said(null)).toEqual({ found: [], reused: true });
  // In CI such a pass counts for nothing: there it is a finding that Node is missing.
  const ci = process.env['CI'];
  try {
    process.env['CI'] = 'true';
    expect(await said(null)).toEqual({
      found: [expect.stringContaining('CI found no Node')],
      reused: false,
    });
  } finally {
    if (ci === undefined) delete process.env['CI'];
    else process.env['CI'] = ci;
  }
  if (nodePath() === null) return; // (unit-browser.test.ts fails on that in CI)
  const { found, reused } = await said();
  expect(reused).toBe(false);
  expect(found.map((m) => m.split('\n')[0])).toEqual([
    'crate LOD0, LOD1, LOD2 does not compile in a browser: ReferenceError: Buffer is not defined',
  ]);
}, 300_000);

it('a folder that passed but was edited while its child ran proves nothing, and says so', async () => {
  await Bun.write(unit.file, recipe(1));
  const key = (await unitKeys()(unit)).key;
  // The child passed: what movedSince sees is all that is left to decide.
  expect(await movedSince(unit, key)).toBeUndefined();
  await Bun.write(unit.file, recipe(2));
  expect(await movedSince(unit, key)).toContain('edited while it ran');
  await Bun.write(unit.file, recipe(1));
  await Bun.write(`${dir}/new.test.ts`, '');
  const grown = async (): Promise<Unit[]> => [{ ...unit, tests: [`${dir}/new.test.ts`] }];
  expect(await movedSince(unit, key, grown)).toContain('edited while it ran');
  await rm(unit.file);
  expect(await movedSince(unit, key)).toContain('could not be read again');
});

it('an edit made after the key was taken turns the verdict into a finding', async () => {
  await Bun.write(unit.file, recipe(1));
  let edit: Promise<number> | undefined;
  // `onPlan` comes after the keys and before the first child.
  const [p] = await prove([unit], {
    onPlan: () => {
      edit = Bun.write(unit.file, recipe(2));
    },
  });
  await edit;
  expect(p?.result.violations.at(-1)?.message).toContain('nothing is proven');
  expect((await readUnit(unit.id))?.key).toBe('');
}, 300_000);
