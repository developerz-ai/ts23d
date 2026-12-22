// Real processes on one --out: every asset ends up in index.json, whoever writes last, and a holder
// that is killed holds nothing.

import { afterAll, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capture } from './fixture-run.ts';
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

/** A process holding `out`, with `env` of its own. */
async function holder(env: Record<string, string> = {}) {
  const p = Bun.spawn(
    [
      'bun',
      '-e',
      `import { withOutLock } from ${from('out-lock.ts')};
await withOutLock(${JSON.stringify(out)}, async () => { console.log('held'); await Bun.sleep(60_000); });`,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } },
  );
  const { value } = await p.stdout.getReader().read();
  expect(new TextDecoder().decode(value)).toContain('held');
  return p;
}

for (const [what, env] of [
  ['a living holder', {}],
  ['a holder with a TMPDIR of its own', { TMPDIR: out }],
] as const)
  it(`waits for ${what}; a killed one frees the folder at once`, async () => {
    const p = await holder(env);
    let entered = false;
    try {
      const mine = withOutLock(out, async () => {
        entered = true;
      });
      await Bun.sleep(150);
      expect(entered).toBe(false);
      p.kill('SIGKILL');
      await mine;
      expect(entered).toBe(true);
    } finally {
      p.kill('SIGKILL');
      await p.exited;
    }
  }, 60_000);

it('a home that cannot hold a lock: one build goes on, and is told once', async () => {
  const before = process.env['TS23D_HOME'];
  await Bun.write(join(out, 'file'), '');
  process.env['TS23D_HOME'] = join(out, 'file/home');
  try {
    const { result, stderr } = await capture(async () => [
      await withOutLock(join(out, 'x'), async () => 1),
      await withOutLock(join(out, 'x'), async () => 2),
    ]);
    expect(result).toEqual([1, 2]);
    expect(stderr.match(/note: no lock on/g)).toHaveLength(1);
  } finally {
    if (before === undefined) delete process.env['TS23D_HOME'];
    else process.env['TS23D_HOME'] = before;
  }
});

it('a throwing task lets go of the folder', async () => {
  await expect(
    withOutLock(out, async () => {
      throw new RangeError('disk');
    }),
  ).rejects.toThrow('disk');
  expect(await withOutLock(out, async () => 'free')).toBe('free');
});
