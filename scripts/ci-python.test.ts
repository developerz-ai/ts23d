// The one CI job without a step in `bun run verify`: the model server's own Python tests. They need uv,
// so CI runs them, on every run.

import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { UV_VERSION } from '../src/cli/setup-cmd.ts';

interface Step {
  readonly if?: string;
  readonly 'continue-on-error'?: boolean;
  readonly run?: string;
  readonly uses?: string;
  readonly with?: Readonly<Record<string, unknown>>;
  readonly 'working-directory'?: string;
}
interface Job {
  readonly if?: string;
  readonly needs?: string | readonly string[];
  readonly steps?: readonly Step[];
}
const { jobs } = Bun.YAML.parse(readFileSync('.github/workflows/ci.yml', 'utf8')) as {
  jobs: Readonly<Record<string, Job>>;
};

const python = jobs['python']?.steps ?? [];
const stepAt = (what: string): number =>
  python.findIndex((s) => `${s.run ?? ''} ${s.uses ?? ''}`.includes(what));

it('the model server’s tests run as a contributor runs them, with the uv that `t3d setup` installs', () => {
  const run = python[stepAt('pytest')];
  expect([run?.run, run?.['working-directory']]).toEqual([
    'uv run --locked pytest -q',
    'examples/neural-server',
  ]);
  const uv = python[stepAt('astral-sh/setup-uv@')]?.with;
  expect([uv?.['version'], uv?.['require-checksums']]).toEqual([UV_VERSION, true]);
});

it('they run on every run of ci: no condition, no stored pass that a later failure could not revoke', () => {
  expect(python.length).toBeGreaterThan(0);
  expect([jobs['python']?.if, jobs['python']?.needs]).toEqual([undefined, undefined]);
  for (const s of python) {
    expect([s.if, s['continue-on-error']]).toEqual([undefined, undefined]);
    expect(s.uses ?? '').not.toContain('actions/cache');
  }
  expect(jobs['verify']?.needs).toContain('python');
});
