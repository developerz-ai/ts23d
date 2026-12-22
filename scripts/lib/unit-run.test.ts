// Proving a unit end to end on a tiny recipe: its findings come back, and a tree edited while the
// child ran is never called proven.

import { afterEach, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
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
}, 60000);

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
}, 60000);
