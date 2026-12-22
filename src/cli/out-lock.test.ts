// Real processes on one --out: every asset ends up in index.json, whoever writes last, and a holder
// that is killed holds nothing.

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withOutLock } from './out-lock.ts';

const out = await mkdtemp(join(tmpdir(), 't3d-out-lock-'));
afterAll(() => rm(out, { recursive: true, force: true }));

const child = (code: string) =>
  Bun.spawn(['bun', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
const from = (file: string): string => JSON.stringify(join(import.meta.dir, file));

it('runs that finish together all end up in index.json', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f'];
  const procs = names.map((name) =>
    child(`import { writeIndex } from ${from('index-json.ts')};
const m = { name: '${name}', triangles: [12], qa: { pass: true, findings: [] } };
for (let i = 0; i < 5; i++) await writeIndex(${JSON.stringify(out)}, [{ ...m, name: m.name + i }]);`),
  );
  expect(await Promise.all(procs.map((p) => p.exited))).toEqual(names.map(() => 0));
  const index = await Bun.file(join(out, 'index.json')).json();
  expect(index.assets.map((a: { name: string }) => a.name)).toEqual(
    names.flatMap((n) => [0, 1, 2, 3, 4].map((i) => n + i)),
  );
}, 60_000);

it('waits for a living holder; a killed one frees the folder at once', async () => {
  const holder = child(`import { withOutLock } from ${from('out-lock.ts')};
await withOutLock(${JSON.stringify(out)}, async () => { console.log('held'); await Bun.sleep(60_000); });`);
  await holder.stdout.getReader().read();
  let entered = false;
  const mine = withOutLock(out, async () => {
    entered = true;
  });
  await Bun.sleep(150);
  expect(entered).toBe(false);
  holder.kill('SIGKILL');
  await mine;
  expect(entered).toBe(true);
}, 60_000);

it('a throwing task lets go of the folder', async () => {
  await expect(
    withOutLock(out, async () => {
      throw new RangeError('disk');
    }),
  ).rejects.toThrow('disk');
  expect(await withOutLock(out, async () => 'free')).toBe('free');
});
