import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BOUND_RENDERS } from '../../../src/qa/critique.ts';
import { pngSize, read } from '../media-scan.ts';

const dir = await mkdtemp(join(tmpdir(), 'ts23d-scan-'));
afterAll(() => rm(dir, { recursive: true }));

test('a render removed since its folder was listed has no size, and does not stop the scan', () => {
  expect(pngSize(join(import.meta.dir, 'no-such.png'))).toBeNull();
});

test('a file that is no PNG has no size', () => {
  expect(pngSize(import.meta.path)).toBeNull();
});

test('a score is shown only beside the images it was given for', async () => {
  const renders: Record<string, string> = {};
  for (const f of BOUND_RENDERS) {
    await Bun.write(join(dir, f), `picture ${f}`);
    renders[f] = createHash('sha256').update(`picture ${f}`).digest('hex');
  }
  await Bun.write(join(dir, 'manifest.json'), JSON.stringify({ name: 'crate' }));
  await Bun.write(join(dir, 'critique.json'), JSON.stringify({ overall: 7.4, renders }));
  expect(read(dir, 'crate')?.entry.score).toBe(7.4);
  for (const f of BOUND_RENDERS) {
    await Bun.write(join(dir, f), 'a newer picture');
    expect(read(dir, 'crate')).toMatchObject({ entry: { score: null }, facts: { critique: null } });
    await Bun.write(join(dir, f), `picture ${f}`);
  }
});
