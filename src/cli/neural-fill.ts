// One request into a recipe's committed cache, paid for at most once. `t3d neural run` and
// `t3d concept` both fill through here. A run lasts minutes, so the cache it read when it started
// is old by now: the disk is read again right before each job. On a paid adapter one request is
// one lock, so a second agent waits for the first and then finds the output instead of buying it
// again; and the service's task is forgotten (`receipt.settle`) only once the files are written:
// until then a rerun fetches the paid result at no charge.

import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Ts23dError } from '../core/index.ts';
import {
  type NeuralAdapter,
  type NeuralEntry,
  type NeuralReceipt,
  neuralCache,
  type RecipeNeuralCache,
  requestKey,
} from '../neural/index.ts';
import { withLock } from './file-lock.ts';
import { loadNeuralEntries, saveNeuralEntry } from './neural-store.ts';
import { queuedAdapter } from './queue/index.ts';

/** Longer than any adapter's own job timeout. */
const GIVE_UP_MS = 2 * 3_600_000;

export interface Fill {
  readonly recipe: string;
  /** The recipe's `neural/` folder. */
  readonly dir: string;
  readonly adapter: NeuralAdapter;
  readonly job: Parameters<RecipeNeuralCache['fill']>[1];
  /** Input-image findings sent anyway: part of the output's history, so record.json has them. */
  readonly overrides?: readonly string[];
}

export interface Filled {
  readonly entry: NeuralEntry;
  /** Its folder. */
  readonly at: string;
  /** It was on disk already: nothing ran. */
  readonly cached: boolean;
}

/** `adapter`, its receipts handed to `hold` when the cache would settle them. */
const holding = (adapter: NeuralAdapter, hold: (r: NeuralReceipt) => void): NeuralAdapter => ({
  ...adapter,
  async run(job) {
    const run = await adapter.run(job);
    const { receipt } = run;
    return receipt
      ? { ...run, receipt: { where: receipt.where, settle: () => hold(receipt) } }
      : run;
  },
});

const notSaved = (e: unknown, f: Fill, receipt: NeuralReceipt | undefined): Ts23dError =>
  new Ts23dError('T3D_NEURAL_FAILED', {
    cause: `${f.recipe}: the ${f.job.task} output could not be saved under ${f.dir}: ${e instanceof Error ? e.message : String(e)}`,
    fix: `free space or make the folder writable, then run again${receipt ? `: the paid result is held and is fetched again at no charge (to buy it anew, delete ${receipt.where})` : ''}`,
  });

async function fillNow(f: Fill): Promise<Filled> {
  const cache = neuralCache({ recipe: f.recipe, entries: await loadNeuralEntries(f.dir) });
  let receipt: NeuralReceipt | undefined;
  const adapter = holding(queuedAdapter(f.adapter), (r) => {
    receipt = r;
  });
  const { entry: made, cached } = await cache.fill(adapter, f.job);
  if (cached) return { entry: made, at: join(f.dir, made.record.key), cached };
  const entry = f.overrides?.length
    ? { ...made, record: { ...made.record, overrides: f.overrides } }
    : made;
  let at: string;
  try {
    at = await saveNeuralEntry(f.dir, entry);
  } catch (e) {
    throw notSaved(e, f, receipt);
  }
  receipt?.settle();
  return { entry, at, cached };
}

export async function fillSaved(f: Fill): Promise<Filled> {
  // Free adapters take no lock: they may wait for the Blender or GPU queue while they run, and a
  // holder of that queue may be the one waiting here.
  if (f.adapter.paid !== true && !f.adapter.estimate) return fillNow(f);
  const request = requestKey(f.job.task, f.job.request);
  return withLock(
    join(realpathSync(dirname(f.dir)), 'neural', request),
    {
      giveUpMs: GIVE_UP_MS,
      gaveUp: () =>
        new Ts23dError('T3D_NEURAL_FAILED', {
          cause: `${f.recipe}: another t3d has been filling this ${f.job.task} request for ${GIVE_UP_MS / 3_600_000} hours`,
          fix: 'end that process, then run again: a task it paid for is resumed, not bought again',
        }),
      waiting: () =>
        console.error(`~ ${f.recipe} ${f.job.task}: another t3d is filling this request; waiting`),
    },
    () => fillNow(f),
  );
}
