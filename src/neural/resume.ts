// Fetching a result that is paid for already, without ever buying one: the part of the adapter contract
// that says so, and the refusal of the flag that said it before.

import type { NeuralTask } from '../core/index.ts';
import type { NeuralJob, NeuralRun } from './adapter.ts';
import { failed } from './wire-errors.ts';

/** The way to a result that was paid for and not kept. A job costs nothing only when `held` says so,
 *  and then goes to this `run`, never to the adapter's own, which may buy. */
export interface NeuralResume {
  /** True when `run` would only fetch what an earlier run paid for. Anything less certain is false;
   *  a job without the bytes of its inputs may be refused. */
  held(job: NeuralJob): boolean | Promise<boolean>;
  /** Fetch that result, or throw: another run may have taken it since. Never buy anything. */
  run<T extends NeuralTask>(job: NeuralJob<T>): Promise<NeuralRun<T>>;
}

/**
 * `resumeOnly: true` on a job was the earlier way to say "never buy". Nothing reads it now, so a
 * caller that types do not reach (JavaScript, a cast) would be charged for what it asked not to buy:
 * whoever may buy refuses it before anything is sent.
 */
export function refuseResumeOnly(adapterId: string, job: object): void {
  if (!('resumeOnly' in job) || !job.resumeOnly) return;
  failed(
    `${adapterId}: the job says resumeOnly, which 'run' does not read any more: it might buy; nothing was sent`,
    'call adapter.resume.run(job): it fetches the result that is waiting, or throws, and never buys (as runJob: runJob({ ...adapter, run: adapter.resume.run }, job), without the flag)',
  );
}
