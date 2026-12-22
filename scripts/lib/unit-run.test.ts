// Proving a unit end to end on a tiny recipe: its findings come back, and a tree edited while the
// child ran is never called proven.

import { afterEach, expect, it } from 'bun:test';
import { rm } from 'node:fs/promises';
import { prove } from './unit-run.ts';
import { readUnit } from './unit-store.ts';
import type { Unit } from './units.ts';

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
  expect(said).not.toContain('edited while it ran');
  expect((await readUnit(unit.id))?.key).toBe('');
}, 60000);

it('a folder edited while its child ran proves nothing, and says so', async () => {
  await Bun.write(unit.file, recipe(1));
  let edit: Promise<number> | undefined;
  const [p] = await prove([unit], {
    onPlan: () => {
      edit = Bun.write(unit.file, recipe(2));
    },
  });
  await edit;
  expect(p?.result.violations.at(-1)?.message).toContain('edited while it ran');
}, 60000);
