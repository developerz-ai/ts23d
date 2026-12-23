// `adapter.resume.run(job)` as anyone may call it: what it fetches meets the checks that `runJob` makes
// of a bought result. It is not settled: that is for whoever keeps the outputs.

import type { NeuralTask } from '../core/index.ts';
import { type NeuralAdapter, type NeuralJob, type NeuralRun, runJob } from './adapter.ts';

/** `fetch` gets the result that is paid for, or throws; it never buys. */
export function resumeChecked<T extends NeuralTask>(
  adapter: Pick<NeuralAdapter, 'id' | 'tasks' | 'models'>,
  fetch: NeuralAdapter['run'],
  job: NeuralJob<T>,
): Promise<NeuralRun<T>> {
  // Field by field: they may be getters of a class, which a spread does not copy. What else a job says
  // is left out: the flag of an earlier version, which `run` refuses, asks for what happens here anyway.
  const { task, request, model, inputs } = job;
  const asked: NeuralJob<T> = {
    task,
    request,
    ...(model === undefined ? {} : { model }),
    ...(inputs === undefined ? {} : { inputs }),
  };
  return runJob({ ...adapter, run: fetch }, asked, { hold: true });
}
