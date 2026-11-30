// How many child processes a heavy gate step may run at once, from the cores AND the memory it
// is allowed to use (cgroup-aware). The gate stays inside GATE_BYTES (the owner's 8-10 GB target
// for a run) even on a bigger box, and inside the box's own limit on a smaller one.

import { availableParallelism, totalmem } from 'node:os';

/** The most memory one gate step's children may add up to, whatever the machine could give. */
export const GATE_BYTES = 6 * 2 ** 30;

export interface Workers {
  /** Children to run at once, at least 1. */
  readonly n: number;
  readonly cpus: number;
  /** Bytes the children may use together. */
  readonly bytes: number;
  /** Printed with the plan so a log says which budget applied. */
  readonly mode: string;
}

/** The memory this process may use: the cgroup limit when one is set, else the machine's. */
export function memoryLimit(): number {
  const cgroup = process.constrainedMemory?.() ?? 0;
  const total = totalmem();
  return cgroup > 0 ? Math.min(cgroup, total) : total;
}

/** GitHub Actions (not plain CI=true): the runner is ours alone and billed by the minute. */
export function inGithubActions(env: Record<string, string | undefined> = process.env): boolean {
  return env['GITHUB_ACTIONS'] === 'true';
}

/**
 * Pure: n = min(cores, budget / perWorker), at least 1. Always detected, never a constant. On a
 * GitHub runner the budget is 85% of the limit (use the whole runner: it is cheap); anywhere else
 * it is GATE_BYTES, or 60% of the limit when that is smaller (the rest is the parent, the page
 * cache and the other steps).
 */
export function plan(
  perWorkerBytes: number,
  cpus: number,
  limitBytes: number,
  ci = false,
): Workers {
  const bytes = ci
    ? Math.floor(limitBytes * 0.85)
    : Math.min(GATE_BYTES, Math.floor(limitBytes * 0.6));
  return {
    n: Math.max(1, Math.min(cpus, Math.floor(bytes / perWorkerBytes))),
    cpus,
    bytes,
    mode: ci ? 'ci (whole runner)' : 'local (capped)',
  };
}

/** `plan` for this machine. */
export function workers(perWorkerBytes: number): Workers {
  return plan(perWorkerBytes, availableParallelism(), memoryLimit(), inGithubActions());
}
