// Both parts of the tests, one after the other on one checkout, run every file. Failure first: part 1
// rewrote the list part 2 was split by, 61 of 80 files ran, and both parts were green.

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keepingTimings } from './shard-timings.ts';

const dir = await mkdtemp(join(tmpdir(), 'ts23d-shards-'));
afterAll(() => rm(dir, { recursive: true, force: true }));
const FILES = 12;

/** Runs part `shard` of the test files in `dir`. */
async function part(shard: string): Promise<void> {
  const list = ['--timings=test-timings.json', '--update-timings'];
  const p = Bun.spawn([process.execPath, 'test', '--parallel', ...list, 't', `--shard=${shard}`], {
    cwd: dir,
    stdout: 'ignore',
    stderr: 'ignore',
  });
  expect(await p.exited).toBe(0);
}

for (const start of ['without a list', 'with a list'])
  it(`${start}: two shards together run every file once`, async () => {
    for (let i = 0; i < FILES; i++)
      await Bun.write(
        join(dir, 't', `f${i}.test.ts`),
        `import { it } from 'bun:test'; it('waits', () => Bun.sleep(${(i * 7) % 40}));`,
      );
    const list = join(dir, 'test-timings.json');
    if (start === 'with a list') await part('1/1');
    else await rm(list, { force: true });
    const before = (await Bun.file(list).exists()) ? await Bun.file(list).text() : undefined;
    const ran: string[] = [];
    for (const k of [1, 2]) {
      await keepingTimings(`${k}/2`, () => part(`${k}/2`), dir);
      // Its own times lie beside the list: CI stores them for the next run.
      ran.push(...Object.keys((await Bun.file(join(dir, `timings-${k}.json`)).json()).files));
    }
    const all = Array.from({ length: FILES }, (_, i) => `t/f${i}.test.ts`);
    expect(ran.toSorted()).toEqual(all.toSorted());
    expect((await Bun.file(list).exists()) ? await Bun.file(list).text() : undefined).toBe(before);
  });
