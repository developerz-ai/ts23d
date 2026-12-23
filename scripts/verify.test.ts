// The gate's own command line: a typo, a missing install or a red step can never read as green.

import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commandOf, notesIn, STEPS, selectSteps, shardOf, wayOut } from './verify.ts';

const VERIFY = resolve(import.meta.dir, 'verify.ts');

/** Runs the real script; only the paths that exit before any step runs are spawned. */
function verify(
  args: readonly string[],
  cwd?: string,
): { code: number | null; out: string; err: string } {
  const p = Bun.spawnSync(['bun', 'run', VERIFY, ...args], cwd ? { cwd } : {});
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
}

describe('verify --only', () => {
  it('exits 2 on an unknown step and lists the valid ones', () => {
    const r = verify(['--only', 'lnt']);
    expect(r.code).toBe(2);
    expect(r.err).toContain("'lnt'");
    expect(r.err).toContain('lint,typecheck');
  });

  it('exits 2 with a JSON error, never {"ok":true,"results":[]}', () => {
    const r = verify(['--only', 'lnt', '--json']);
    expect(r.code).toBe(2);
    const body = JSON.parse(r.out) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toContain('lnt');
  });

  it('refuses no value, a flag as the value, one bad name among good ones, an empty item', () => {
    for (const argv of [
      ['--only'],
      ['--only', '--json'],
      ['--only', 'lint,tset'],
      ['--only', 'lint,'],
    ])
      expect('error' in selectSteps(argv)).toBe(true);
  });

  it('runs exactly the named steps in gate order, and every step when none is named', () => {
    const two = selectSteps(['--only', 'test,lint']);
    expect('steps' in two && two.steps.map((s) => s.name)).toEqual(['lint', 'test']);
    const all = selectSteps(['--changed']);
    expect('steps' in all && all.steps).toEqual([...STEPS]);
  });
});

it('refuses to run without an install: bunx would lint with an unrelated npm package', async () => {
  const empty = await mkdtemp(join(tmpdir(), 'ts23d-verify-'));
  try {
    const r = verify(['--only', 'lint'], empty);
    expect(r.code).toBe(2);
    expect(r.err).toContain('fix: bun run setup');
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
});

it('--changed narrows the test step and nothing else', () => {
  for (const s of STEPS)
    expect(commandOf(s, { changed: true })).toEqual(
      s.name === 'test' ? [...s.cmd, '--changed=main'] : [...s.cmd],
    );
  expect(STEPS.every((s) => !commandOf(s, { changed: false }).includes('--changed=main'))).toBe(
    true,
  );
});

it('a red gate names the way out: what repairs it by itself, and a re-run with the same flags', () => {
  expect(wayOut(['recipes'], { changed: false, fresh: true })).toBe(
    're-run just that: bun run verify --only recipes --fresh',
  );
  expect(wayOut(['lint', 'test'], { changed: true, fresh: false })).toBe(
    'most of lint: bun run lint:fix; re-run just that: bun run verify --only lint,test --changed',
  );
});

it('lint in the gate prints what fails it, not the warnings that do not', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ts23d-lint-'));
  try {
    await Bun.write(join(root, 'biome.json'), '{}');
    // A selector out of order is a warning; a missing newline and semicolon are what fails.
    await Bun.write(
      join(root, 'a.css'),
      '.a b:hover {\n\tcolor: red;\n}\n\nb {\n\tcolor: red;\n}\n',
    );
    await Bun.write(join(root, 'a.ts'), 'export const a = 1');
    await Bun.write(
      join(root, 'package.json'),
      `{ "scripts": { "lint": "${resolve('node_modules/.bin/biome')} check ." } }`,
    );
    const cmd = STEPS.find((s) => s.name === 'lint')?.cmd ?? [];
    const run = (line: readonly string[]): string => {
      const p = Bun.spawnSync([...line], { cwd: root });
      return `${p.stdout}${p.stderr}`;
    };
    expect(run(['bun', 'run', 'lint'])).toContain('a.css');
    expect(run(cmd)).toContain('a.ts');
    expect(run(cmd)).not.toContain('a.css');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('a green step’s notes are shown, its chatter is not', () => {
  expect(notesIn('$ bun x\n! 10 over budget\n  details\n✔ done\n')).toBe('! 10 over budget');
});

it('--shard runs one part of the tests, and a part that does not exist is no green run', () => {
  const test = STEPS.filter((s) => s.name === 'test');
  expect(test.map((s) => commandOf(s, { changed: false, shard: '2/2' }).at(-1))).toEqual([
    '--shard=2/2',
  ]);
  expect(shardOf(['--only', 'test'])).toEqual({});
  expect(shardOf(['--shard', '1/2'])).toEqual({ shard: '1/2' });
  for (const bad of ['0/2', '3/2', '1', '', '--json', '1/0'])
    expect(shardOf(['--shard', bad])).toHaveProperty('error');
  expect(shardOf(['--shard'])).toHaveProperty('error');
});
