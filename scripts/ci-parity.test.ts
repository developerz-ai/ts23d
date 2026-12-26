// Green locally ≡ green in CI: ci.yml runs the steps of `bun run verify`.
// One job has no local step, the model server's own Python tests: they need uv.

import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { planJobs } from './ci-plan.ts';
import { recipeFolders } from './lib/files.ts';
import { allUnits, KINDS } from './lib/units.ts';
import { STEPS } from './verify.ts';

type Job = {
  needs?: string | string[];
  if?: string;
  outputs?: Record<string, string>;
  steps?: { run?: string; if?: string; env?: Record<string, string> }[];
};
const ciJobs = async (): Promise<Record<string, Job>> =>
  (
    Bun.YAML.parse(await Bun.file('.github/workflows/ci.yml').text()) as {
      jobs: Record<string, Job>;
    }
  ).jobs;
/** The actions a workflow or an action file uses without a commit, or without a version beside it. */
function loose(text: string): string[] {
  const used: string[] = [];
  const walk = (v: unknown): void => {
    if (typeof v !== 'object' || v === null) return;
    for (const [key, x] of Object.entries(v))
      if (key === 'uses' && typeof x === 'string') used.push(x);
      else walk(x);
  };
  walk(Bun.YAML.parse(text));
  return used.filter(
    (u) =>
      !u.startsWith('./') &&
      !(/@[0-9a-f]{40}$/.test(u) && new RegExp(`uses: ${u} # v\\d`).test(text)),
  );
}
const runsOf = (job: Job | undefined): string =>
  (job?.steps ?? []).map((s) => s.run ?? '').join('\n');

it('every gate step runs in exactly one ci job, and ci runs no step the local gate lacks', async () => {
  const jobs = await ciJobs();
  const named = Object.values(jobs).flatMap((j) =>
    [...runsOf(j).matchAll(/bun run verify --only (\S+)/g)].flatMap((m) => (m[1] ?? '').split(',')),
  );
  // The recipe folders' two kinds of work go through the plan instead of `verify --only`.
  expect(runsOf(jobs['recipes'])).toMatch(/bun run scripts\/units\.ts "\$\{units\[@\]\}"/);
  expect([...named, 'recipes', 'renders'].sort()).toEqual(STEPS.map((s) => s.name).sort());
  const others = Object.keys(jobs).filter((j) => !/bun run (verify|scripts)/.test(runsOf(jobs[j])));
  expect(others.sort()).toEqual(['python', 'remember', 'verify']);
});

it('every action is pinned to a commit, with its version beside it for Dependabot and a reader', async () => {
  const files = [
    ...new Bun.Glob('.github/{workflows,actions}/**/*.{yml,yaml}').scanSync({ dot: true }),
  ];
  expect(files.length).toBeGreaterThan(3);
  expect(files.flatMap((f) => loose(readFileSync(f, 'utf8')).map((l) => `${f}: ${l}`))).toEqual([]);
});

it('an action without a commit is found however its line is written', () => {
  const sha = 'a'.repeat(40);
  const steps = (...uses: string[]): string =>
    `jobs:\n  a:\n    steps:\n${uses.map((u) => `      - ${u}\n`).join('')}`;
  expect(loose(steps(`uses: a/b@${sha} # v1.2.3`, 'uses: ./.github/actions/setup'))).toEqual([]);
  expect(loose(steps("uses: 'a/b@v1'", 'uses:   a/c@v1 # v1', '{ uses: a/d@main }'))).toEqual([
    'a/b@v1',
    'a/c@v1',
    'a/d@main',
  ]);
  expect(loose(steps(`uses: a/b@${sha}`))).toEqual([`a/b@${sha}`]); // no version to read
});

/** Runs the `verify` job's script on the given job results. */
async function runVerdict(needs: Record<string, unknown>) {
  const script = runsOf((await ciJobs())['verify']);
  return Bun.spawnSync(['bash', '-c', script], {
    env: { ...process.env, RESULTS: JSON.stringify(needs) },
  });
}

async function verdict(needs: Record<string, unknown>): Promise<number | null> {
  return (await runVerdict(needs)).exitCode;
}

it('the required check names every cancelled dependency when an overlapping run cancels CI', async () => {
  // The sampled runs predate the Python dependency; current CI requires it too.
  const jobs = ['plan', 'checks', 'test', 'recipes', 'python'];
  const cancelled = { result: 'cancelled', outputs: {} };
  const result = await runVerdict(Object.fromEntries(jobs.map((job) => [job, cancelled])));
  expect(result.exitCode).toBe(1);
  const diagnostic = result.stdout.toString().match(/^::error::.*$/m)?.[0];
  for (const job of jobs) expect(diagnostic).toContain(`${job}: cancelled`);
});

it('the required check is red when any job is not green, and when recipes were skipped for any other reason than nothing to prove', async () => {
  const ok = { result: 'success', outputs: {} };
  const plan = (jobs: string, result = 'success') => ({ result, outputs: { jobs } });
  const green = { plan: plan('[{}]'), checks: ok, test: ok, recipes: ok, python: ok };
  const skipped = { result: 'skipped', outputs: {} };
  expect(await verdict(green)).toBe(0);
  expect(await verdict({ ...green, plan: plan('[]'), recipes: skipped })).toBe(0);
  expect(await verdict({ ...green, plan: plan('[]'), python: skipped })).toBe(1);
  for (const job of ['checks', 'test', 'recipes', 'python'])
    for (const result of ['failure', 'cancelled'])
      expect(await verdict({ ...green, [job]: { result, outputs: {} } })).toBe(1);
  expect(await verdict({ ...green, test: skipped })).toBe(1);
  expect(await verdict({ ...green, recipes: skipped })).toBe(1);
  expect(await verdict({ ...green, plan: plan('', 'failure'), recipes: skipped })).toBe(1);
  const verify = (await ciJobs())['verify'];
  expect(verify?.if).toBe('always()');
  expect([...(verify?.needs ?? [])].sort()).toEqual([
    'checks',
    'plan',
    'python',
    'recipes',
    'test',
  ]);
});

it('each step runs what its name says', async () => {
  const pkg = (await Bun.file('package.json').json()) as { scripts: Record<string, string> };
  for (const s of STEPS)
    if (s.cmd[2] && !s.cmd[2].endsWith('.ts')) expect(pkg.scripts[s.cmd[2]]).toBeDefined();
  expect(pkg.scripts['recipes']).toBe('bun run scripts/units.ts gate');
  expect(pkg.scripts['renders']).toBe('bun run scripts/units.ts renders');
});

it('with nothing proven, the plan gives every folder’s gate and renders to exactly one job', async () => {
  const units = await allUnits();
  const jobs = planJobs(units.map((u) => ({ id: u.id, cpu: undefined })));
  expect(jobs.flatMap((j) => j.units.split(' ')).sort()).toEqual(units.map((u) => u.id).sort());
  for (const kind of KINDS)
    expect(units.filter((u) => u.kind === kind).length).toBe(
      (await recipeFolders()).folders.length,
    );
});

it('no step that pipes its output can hide a crash', async () => {
  for (const f of ['ci', 'pages', 'release', 'release-tag']) {
    const text = await Bun.file(`.github/workflows/${f}.yml`).text();
    const { jobs } = Bun.YAML.parse(text) as { jobs: Record<string, Job> };
    // GitHub's default shell has no pipefail: `crash | tee` is green.
    const pipes = Object.values(jobs)
      .flatMap((j) => j.steps ?? [])
      .filter((s) => /[^|]\|[^|]/.test(s.run ?? '') && !s.run?.includes('set -euo pipefail'));
    expect(pipes.map((s) => s.run)).toEqual([]);
  }
});
