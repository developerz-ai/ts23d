// CI's planner: which recipe units must run (their code or files changed since they last passed on
// this branch or on main), spread over as few jobs as keep each one short. Prints
// `jobs=[{"name":"1/2","units":"gate:t34 renders:wolf"},…]` for $GITHUB_OUTPUT; `jobs=[]` starts no
// job at all: once main has stored passes, that is every change outside a recipe's inputs (docs, site,
// tests, CI, dependencies).
// Costs are what each unit used the last time it ran on a runner (scripts/lib/unit-store.ts), so the
// split follows the code without anyone calibrating it.
//   bun run scripts/ci-plan.ts              plan from .ts23d/units (T3D_FRESH=1: every unit)
//   bun run scripts/ci-plan.ts --publish f  write every stored pass to f (the gallery serves it)

import { exportUnits, fresh, readUnit } from './lib/unit-store.ts';
import { allUnits, unitKeys } from './lib/units.ts';

/** vCPUs of a free GitHub runner; a job runs its units side by side on them. */
export const RUNNER_CORES = 4;
/** Seconds of unit work a job should take: with checkout and install, about two minutes. */
export const JOB_SECONDS = 90;
/** A free account runs 20 jobs at once; the other jobs of the run need four. */
export const MAX_JOBS = 16;
/** CPU seconds assumed for a unit that has never run on a runner. */
const UNKNOWN_CPU = 40;

export interface Todo {
  readonly id: string;
  /** CPU seconds, when known. */
  readonly cpu: number | undefined;
  /** Seconds it took on a runner; most units keep one core busy, so the CPU time stands in. */
  readonly wall?: number | undefined;
}

export interface Job {
  readonly name: string;
  /** Space-separated unit ids: the arguments of scripts/units.ts. */
  readonly units: string;
}

const wallOf = (u: Todo): number => u.wall ?? u.cpu ?? UNKNOWN_CPU;

/** Seconds a job needs: its units in order, each on the first core that frees up; a unit that keeps
 * several cores busy cannot make the job shorter than its CPU time over the cores. */
export function jobSeconds(units: readonly Todo[]): number {
  const cores = new Array<number>(RUNNER_CORES).fill(0);
  for (const u of units) {
    const at = cores.indexOf(Math.min(...cores));
    cores[at] = (cores[at] ?? 0) + wallOf(u);
  }
  const cpu = units.reduce((sum, u) => sum + (u.cpu ?? UNKNOWN_CPU), 0);
  return Math.max(...cores, cpu / RUNNER_CORES);
}

/** Longest first onto the core of `n` jobs that frees up first (ties: the next job), reproducibly. */
function split(todo: readonly Todo[], n: number): Todo[][] {
  const jobs: Todo[][] = Array.from({ length: n }, () => []);
  const cores = new Array<number>(n * RUNNER_CORES).fill(0);
  for (const u of [...todo].sort((a, b) => wallOf(b) - wallOf(a) || (a.id < b.id ? -1 : 1))) {
    const at = cores.indexOf(Math.min(...cores));
    jobs[at % n]?.push(u);
    cores[at] = (cores[at] ?? 0) + wallOf(u);
  }
  return jobs;
}

/**
 * The fewest jobs that each fit `seconds`, or MAX_JOBS of them when none do. A unit longer than
 * that sets the pace instead: more jobs would not finish sooner.
 */
export function planJobs(todo: readonly Todo[], seconds = JOB_SECONDS, max = MAX_JOBS): Job[] {
  if (todo.length === 0) return [];
  const pace = Math.max(seconds, ...todo.map((u) => jobSeconds([u])));
  let jobs: Todo[][] = [];
  for (let n = 1; n <= Math.min(max, todo.length); n++) {
    jobs = split(todo, n);
    if (jobs.every((j) => jobSeconds(j) <= pace)) break;
  }
  return jobs.map((j, i) => ({
    name: `${i + 1}/${jobs.length}`,
    units: j.map((u) => u.id).join(' '),
  }));
}

async function main(argv: readonly string[]): Promise<void> {
  const units = await allUnits();
  const publish = argv.indexOf('--publish');
  if (publish !== -1) {
    const file = argv[publish + 1];
    if (!file) throw new Error('--publish needs a file. fix: --publish units.json');
    await Bun.write(file, JSON.stringify(await exportUnits(units)));
    return;
  }
  const keyOf = unitKeys();
  const known = await Promise.all(
    units.map(async (u) => ({ u, last: await readUnit(u.id), key: (await keyOf(u)).key })),
  );
  const todo = known
    .filter((k) => fresh() || k.last?.key !== k.key)
    .map((k) => ({ id: k.u.id, cpu: k.last?.cpu, wall: k.last?.wall }));
  const jobs = planJobs(todo);
  console.error(`${units.length - todo.length} of ${units.length} recipe units unchanged`);
  for (const j of jobs) console.error(`  job ${j.name}: ${j.units}`);
  console.log(`jobs=${JSON.stringify(jobs)}`);
}

if (import.meta.main) await main(process.argv.slice(2));
