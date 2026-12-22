// Stored passes: a failure is never kept, a damaged or foreign record is never trusted.

import { afterAll, beforeAll, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportUnits, importUnits, readUnit, saveUnit, type UnitRecord } from './unit-store.ts';
import type { Unit } from './units.ts';

let dir = '';
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ts23d-units-'));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

const unit = (id: string): Unit => ({ id, kind: 'gate', dir: '', file: '', tests: [] });
const pass: UnitRecord = {
  key: 'k',
  cpu: 2,
  rss: 3,
  result: { violations: [], warnings: [], rows: [] },
};
const broken = { file: 'x.ts', line: 1, message: 'bad', fix: 'fix it' };

it('a failure revokes the pass of the same key and keeps only its cost', async () => {
  await saveUnit('gate:bad', pass, dir);
  const red = { ...pass, cpu: 9, result: { ...pass.result, violations: [broken] } };
  await saveUnit('gate:bad', red, dir);
  const now = await readUnit('gate:bad', dir);
  expect(now?.key).toBe('');
  expect(now?.cpu).toBe(9);
  expect(now?.result.violations).toEqual([]);
  expect(await exportUnits([unit('gate:bad')], dir)).toEqual({});
});

it('reads back a pass, and treats a damaged file as no pass', async () => {
  await saveUnit('gate:t34', pass, dir);
  expect(await readUnit('gate:t34', dir)).toEqual(pass);
  await Bun.write(join(dir, 'gate/torn.json'), '{"key":"k"');
  await Bun.write(join(dir, 'gate/odd.json'), '{"key":"k","cpu":1,"rss":1}');
  expect(await readUnit('gate:torn', dir)).toBeUndefined();
  expect(await readUnit('gate:odd', dir)).toBeUndefined();
});

it('imports published passes only for real units, never over a local one, never a failure', async () => {
  const own = { ...pass, key: 'mine' };
  await saveUnit('gate:own', own, dir);
  const published = {
    'gate:own': pass,
    'gate:new': pass,
    'gate:red': { ...pass, result: { ...pass.result, violations: [broken] } },
    'gate:odd2': { key: 1 },
    'gate:revoked': { ...pass, key: '' },
    'gate:../../escape': pass,
  };
  const units = ['gate:own', 'gate:new', 'gate:red', 'gate:odd2', 'gate:revoked'].map(unit);
  expect(await importUnits(published, units, dir)).toBe(1);
  expect(Object.keys(await exportUnits(units, dir))).toEqual(['gate:own', 'gate:new']);
  expect(await readUnit('gate:own', dir)).toEqual(own);
  expect((await readdir(dir)).sort()).toEqual(['gate']);
  expect(await importUnits(null, units, dir)).toBe(0);
});
