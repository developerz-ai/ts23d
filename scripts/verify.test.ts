// The gate's own command line: a typo, a missing install or a red step can never read as green.

import { describe, expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { commandOf, notesIn, rerun, STEPS, selectSteps } from './verify.ts';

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
    expect(commandOf(s, true)).toEqual(
      s.name === 'test' ? [...s.cmd, '--changed=main'] : [...s.cmd],
    );
  expect(STEPS.every((s) => !commandOf(s, false).includes('--changed=main'))).toBe(true);
});

it('the re-run hint keeps the flags that found the failure', () => {
  expect(rerun(['recipes'], { changed: false, fresh: true })).toBe(
    'bun run verify --only recipes --fresh',
  );
  expect(rerun(['lint', 'test'], { changed: true, fresh: false })).toBe(
    'bun run verify --only lint,test --changed',
  );
});

it('a green step’s notes are shown, its chatter is not', () => {
  expect(notesIn('$ bun x\n! 10 over budget\n  details\n✔ done\n')).toBe('! 10 over budget');
});
