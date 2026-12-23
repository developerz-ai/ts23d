// Real processes on one --out: every asset ends up in index.json, whoever writes last, and a holder
// that is killed holds nothing.

import { afterAll, expect, it } from 'bun:test';
import { chmod, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capture } from './fixture-run.ts';
import { waiting } from './fixture-stopped.ts';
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
}, 120_000);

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
  ['a holder with a TS23D_HOME of its own', { TS23D_HOME: join(out, 'home') }],
  ['a holder whose TS23D_HOME cannot be written', { TS23D_HOME: '/dev/null/home' }],
] as const)
  it(`waits for ${what}; a killed one frees the folder at once`, async () => {
    const p = await holder(env);
    let entered = false;
    try {
      const mine = await waiting(() =>
        withOutLock(out, async () => {
          entered = true;
        }),
      );
      expect(entered).toBe(false);
      p.kill('SIGKILL');
      await mine.end;
      expect(entered).toBe(true);
    } finally {
      p.kill('SIGKILL');
      await p.exited;
    }
  }, 120_000);

it('is one file in the folder while it is held, and none afterwards', async () => {
  const at = join(out, 'made/here');
  expect(await withOutLock(at, () => readdir(at))).toEqual(['.t3d.lock']);
  expect(await readdir(at)).toEqual([]);
  // One that a killed run left behind is used, and goes too.
  await Bun.write(join(at, '.t3d.lock'), '');
  await withOutLock(at, async () => {});
  expect(await readdir(at)).toEqual([]);
});

it('never lets two in, though every holder removes the file the others wait on', async () => {
  const at = join(out, 'busy');
  const log = join(out, 'busy.log');
  // Eight processes, two tasks each: whoever finds the mark of another in the room says so.
  const code = `import { appendFileSync, closeSync, mkdirSync, openSync, rmSync } from 'node:fs';
import { withOutLock } from ${from('out-lock.ts')};
const turn = async () => {
  for (let i = 0; i < 60; i++)
    await withOutLock(${JSON.stringify(at)}, async () => {
      const mark = ${JSON.stringify(join(out, 'busy.mark'))};
      try { closeSync(openSync(mark, 'wx')); } catch { appendFileSync(${JSON.stringify(log)}, 'two\\n'); }
      if (i % 3 === 0) await Bun.sleep(1);
      rmSync(mark, { force: true });
      appendFileSync(${JSON.stringify(log)}, 'one\\n');
    });
};
await Promise.all([turn(), turn()]);`;
  const procs = Array.from({ length: 8 }, () => child(code));
  expect(await Promise.all(procs.map((p) => p.exited))).toEqual(procs.map(() => 0));
  const lines = (await Bun.file(log).text()).trim().split('\n');
  expect(lines.filter((l) => l === 'two')).toEqual([]);
  expect(lines).toHaveLength(8 * 2 * 60);
  expect(await readdir(at)).toEqual([]);
}, 120_000);

it('a folder that cannot be written is refused before the task runs', async () => {
  if (process.getuid?.() === 0) return; // root writes anywhere
  const at = join(out, 'shut');
  await mkdir(at);
  await chmod(at, 0o500);
  let ran = false;
  try {
    const run = withOutLock(at, async () => {
      ran = true;
    });
    await expect(run).rejects.toThrow(/T3D_CLI_USAGE: cannot write into .*shut/);
  } finally {
    await chmod(at, 0o700);
  }
  expect(ran).toBe(false);
});

it('a folder that can hold no lock: one build goes on, and is told once', async () => {
  const at = join(out, 'odd');
  await mkdir(join(at, '.t3d.lock'), { recursive: true }); // stands for a drive without file locks
  const { result, stderr } = await capture(async () => [
    await withOutLock(at, async () => 1),
    await withOutLock(at, async () => 2),
  ]);
  expect(result).toEqual([1, 2]);
  expect(stderr.match(/can hold no lock/g)).toHaveLength(1);
});

it('a folder that cannot be made is refused by its path, and the task does not run', async () => {
  await Bun.write(join(out, 'file'), '');
  let ran = false;
  const run = withOutLock(join(out, 'file/x'), async () => {
    ran = true;
  });
  await expect(run).rejects.toThrow(/T3D_CLI_USAGE: cannot write .*file\/x/);
  expect(ran).toBe(false);
});

it('a throwing task lets go of the folder', async () => {
  await expect(
    withOutLock(out, async () => {
      throw new RangeError('disk');
    }),
  ).rejects.toThrow('disk');
  expect(await withOutLock(out, async () => 'free')).toBe('free');
});
