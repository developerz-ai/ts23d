import { expect, it } from 'bun:test';
import { t3d } from './fixture-run.ts';

it('refuses no code, an unknown code and a flag, each with the line that works', async () => {
  const none = await t3d('explain');
  expect([none.code, none.stderr]).toEqual([2, expect.stringContaining('t3d explain T3D_')]);
  const typo = await t3d('explain', 'T3D_QA_FLOATNG');
  expect(typo.code).not.toBe(0);
  expect(typo.stderr).toContain('T3D_QA_FLOATING_PARTS');
  expect(typo.stdout).toBe('');
  const flag = await t3d('explain', 'T3D_QA_GAPS', '--jsn');
  expect([flag.code, flag.stderr]).toEqual([
    2,
    expect.stringContaining('t3d explain T3D_QA_GAPS --json'),
  ]);
});

it('takes a code as it is written anywhere, and several at once', async () => {
  const r = await t3d('explain', 'qa-gaps', 'T3D_RECIPE_THREW:');
  expect(r.code).toBe(0);
  expect(r.stdout).toContain('T3D_QA_GAPS   (');
  expect(r.stdout).toContain('T3D_RECIPE_THREW   (');
  expect(r.stdout).not.toMatch(/\]\(/); // markdown links read as words
});

it('--json: the rows, one line', async () => {
  const r = await t3d('explain', 'T3D_QA_GAPS', '--json');
  const { ok, data } = JSON.parse(r.stdout);
  expect([ok, data.explained[0].code, r.stdout.trim().split('\n').length]).toEqual([
    true,
    'T3D_QA_GAPS',
    1,
  ]);
});
