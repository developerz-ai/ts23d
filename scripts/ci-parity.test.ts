// Green locally ≡ green in CI: ci.yml runs the steps of `bun run verify`, and the bin/ wrappers run them
// with the pinned Bun. One job has no local step, the model server's own Python tests: they need uv.

import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { planJobs } from './ci-plan.ts';
import { recipeFolders } from './lib/files.ts';
import { allUnits, KINDS } from './lib/units.ts';
import { alive, eventually, finished, fixture, ready } from './lib/wrapper-fixture.ts';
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
async function verdict(needs: Record<string, unknown>): Promise<number | null> {
  const script = runsOf((await ciJobs())['verify']);
  return Bun.spawnSync(['bash', '-c', script], {
    env: { ...process.env, RESULTS: JSON.stringify(needs) },
  }).exitCode;
}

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

it('setup and check forward the Bun pin and propagate failures without running real gates', async () => {
  const f = await fixture();
  try {
    expect(await finished(f.run('setup'))).toBe(0);
    expect(await finished(f.run('check', { RUN_EXIT: '17' }))).toBe(17);
    expect(await finished(f.run('setup', { RUN_EXIT: '19' }))).toBe(19);
    expect(await finished(f.run('setup', { INSTALL_EXIT: '21' }))).toBe(21);
    const calls = (await readFile(join(f.root, 'calls'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as string[]);
    expect(calls).toEqual([
      ['install', 'bun@9.8.7'],
      ['exec', 'bun@9.8.7', '--', 'bun', 'run', 'setup'],
      ['exec', 'bun@9.8.7', '--', 'bun', 'run', 'verify'],
      ['install', 'bun@9.8.7'],
      ['exec', 'bun@9.8.7', '--', 'bun', 'run', 'setup'],
      ['install', 'bun@9.8.7'],
    ]);
  } finally {
    await f.dispose();
  }
});

it('dev rejects duplicates; stop removes the server and TERM-resistant descendant idempotently', async () => {
  const f = await fixture();
  try {
    const dev = f.run('dev');
    const pids = await ready(f);
    expect(await finished(f.run('dev'))).toBe(1);
    expect(await finished(f.run('stop'))).toBe(0);
    expect(await finished(dev)).toBe(143);
    await eventually(async () => (await Promise.all(pids.map(alive))).every((x) => !x));
    expect(await finished(f.run('stop'))).toBe(0);
    expect(await Bun.file(join(f.root, 'tmp/dev-session/owner')).exists()).toBe(false);
    const calls = await readFile(join(f.root, 'calls'), 'utf8');
    expect(JSON.parse(calls.trim())).toEqual(['exec', 'bun@9.8.7', '--', 'bun', 'run', 'site:dev']);
  } finally {
    await f.dispose();
  }
});

it('startup failure propagates and releases the managed session', async () => {
  const f = await fixture();
  try {
    expect(await finished(f.run('dev', { FAIL_START: '1' }))).toBe(23);
    expect(await Bun.file(join(f.root, 'tmp/dev-session/owner')).exists()).toBe(false);
    const dev = f.run('dev');
    const pids = await ready(f);
    dev.kill('SIGTERM');
    expect(await finished(dev)).toBe(143);
    await eventually(async () => (await Promise.all(pids.map(alive))).every((x) => !x));
  } finally {
    await f.dispose();
  }
});

it('signals clean up descendants and state', async () => {
  const f = await fixture();
  try {
    const dev = f.run('dev');
    const pids = await ready(f);
    dev.kill('SIGINT');
    expect(await finished(dev)).toBe(130);
    await eventually(async () => (await Promise.all(pids.map(alive))).every((x) => !x));
    expect(await Bun.file(join(f.root, 'tmp/dev-session/owner')).exists()).toBe(false);
  } finally {
    await f.dispose();
  }
});

it('concurrent stale starts publish exactly one owner and launch one server', async () => {
  const f = await fixture();
  try {
    const boot = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim();
    await mkdir(join(f.root, 'tmp/dev-session'), { recursive: true });
    await writeFile(join(f.root, 'tmp/dev-session/owner'), `999999 0 0 0 ${boot}\n`);
    // Delay each reclaimer differently after validation, exposing the old unlink race.
    await writeFile(
      join(f.root, 'tools/rm'),
      '#!/usr/bin/env bash\nif mkdir reclaim-first 2>/dev/null; then sleep 0.1; else sleep 0.3; fi\nexec /bin/rm "$@"\n',
      { mode: 0o755 },
    );
    const starts = [f.run('dev'), f.run('dev')];
    await ready(f);
    await eventually(async () => starts.some((child) => child.exitCode !== null));
    expect(starts.filter((child) => child.exitCode === 1)).toHaveLength(1);
    expect((await readFile(join(f.root, 'calls'), 'utf8')).trim().split('\n')).toHaveLength(1);
    const owner = (await readFile(join(f.root, 'tmp/dev-session/owner'), 'utf8')).split(' ')[0];
    expect(starts.find((child) => child.exitCode === null)?.pid).toBe(Number(owner));
  } finally {
    await f.dispose();
  }
});

it('status publication stays atomic even when printf is delayed after opening its file', async () => {
  const f = await fixture();
  try {
    const env = join(f.root, 'slow-printf');
    await writeFile(
      env,
      'printf() { case "$(readlink /proc/$$/fd/1)" in *dev-session/result*) sleep 0.2 ;; esac; builtin printf "$@"; }\n',
    );
    expect(await finished(f.run('dev', { FAIL_START: '1', BASH_ENV: env }))).toBe(23);
  } finally {
    await f.dispose();
  }
});

it('forced disposal kills the group even when stop hangs', async () => {
  const f = await fixture();
  const dev = f.run('dev');
  const pids = await ready(f);
  await writeFile(join(f.root, 'bin/stop'), 'while :; do :; done\n');
  await expect(f.dispose()).rejects.toThrow('wrapper did not exit');
  expect(await finished(dev)).not.toBeNull();
  await eventually(async () => (await Promise.all(pids.map(alive))).every((x) => !x));
});

it('stale identities never signal unrelated live PIDs, and allow a new start', async () => {
  const f = await fixture();
  try {
    const boot = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim();
    await mkdir(join(f.root, 'tmp/dev-session'), { recursive: true });
    // An existing PID with a different birth time is not our process.
    await writeFile(
      join(f.root, 'tmp/dev-session/owner'),
      `${process.pid} 0 ${process.pid} 0 ${boot}\n`,
    );
    expect(await finished(f.run('stop'))).toBe(0);
    expect(await alive(process.pid)).toBe(true);
    await mkdir(join(f.root, 'tmp/dev-session'), { recursive: true });
    await writeFile(
      join(f.root, 'tmp/dev-session/owner'),
      `${process.pid} 0 ${process.pid} 0 ${boot}\n`,
    );
    const dev = f.run('dev');
    const pids = await ready(f);
    expect(await finished(f.run('stop'))).toBe(0);
    await finished(dev);
    await eventually(async () => (await Promise.all(pids.map(alive))).every((x) => !x));
  } finally {
    await f.dispose();
  }
});
