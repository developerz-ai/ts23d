// One request into a recipe's committed cache, paid for at most once. `t3d neural run` and
// `t3d concept` both fill through here. A run lasts minutes, so the cache it read when it started
// is old by now: the disk is read again right before each job. On a paid adapter one request is
// one lock, so a second agent waits for the first and then finds the output instead of buying it
// again; and the service's task is forgotten (`receipt.settle`) only once the files are written:
// until then a rerun fetches the paid result at no charge. Saving is one at a time per recipe, so
// two outputs cannot both take the last room under the cap.

import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isTs23dError, Ts23dError } from '../core/index.ts';
import {
  jobKey,
  NEURAL_CAP_BYTES,
  type NeuralAdapter,
  type NeuralEntry,
  type NeuralReceipt,
  neuralCache,
  pickModel,
  type RecipeNeuralCache,
  requestKey,
} from '../neural/index.ts';
import { withLock } from './file-lock.ts';
import { committedBytes, loadNeuralEntry, saveNeuralEntry } from './neural-store.ts';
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

const failed = (cause: string, fix: string): Ts23dError =>
  new Ts23dError('T3D_NEURAL_FAILED', { cause, fix });

const isPaid = (a: NeuralAdapter): boolean => a.paid === true || a.estimate !== undefined;

/** Without a lock two runs may both buy it, so nothing paid is sent; free work goes on. */
const noLock =
  (f: Fill) =>
  (why: string): void => {
    if (isPaid(f.adapter))
      throw failed(
        `${f.recipe}: no lock could be made, so another run might buy the same output: ${why}`,
        'make ~/.ts23d writable, or set TS23D_HOME to a folder you can write',
      );
  };

/** The entry this very job would be stored as: the model it runs on, not any that answered it. */
export async function savedEntry(
  f: Pick<Fill, 'dir' | 'adapter' | 'job'>,
): Promise<NeuralEntry | undefined> {
  const { task, request, model } = f.job;
  const runs = pickModel(f.adapter.id, await f.adapter.models(), task, model);
  return loadNeuralEntry(f.dir, jobKey(task, request, runs));
}

/** The recipe's folder by one name, however it was spelled; `neural/` itself may not exist yet. */
const real = (dir: string): string => join(realpathSync(dirname(dir)), 'neural');

/** Save `entry` unless the folder would pass its cap, or another run saved the key meanwhile. */
const publish = (f: Fill, entry: NeuralEntry): Promise<Filled> =>
  withLock(
    real(f.dir),
    {
      giveUpMs: 300_000,
      gaveUp: () => failed(`${f.dir} has been written by another t3d for 5 minutes`, 'end it'),
      noLock: noLock(f),
    },
    async () => {
      const { key, outputs } = entry.record;
      const theirs = await loadNeuralEntry(f.dir, key);
      if (theirs) return { entry: theirs, at: join(f.dir, key), cached: true };
      const more = outputs.reduce((n, o) => n + (o.local ? 0 : o.bytes), 0);
      const after = (await committedBytes(f.dir)) + more;
      if (more > 0 && after > NEURAL_CAP_BYTES)
        throw failed(
          `${f.recipe}: neural cache would hold ${after} bytes, cap ${NEURAL_CAP_BYTES} (ADR 014)`,
          "ask for smaller outputs (size, width/height, maxTriangles), delete unused keys under neural/, or keep an output that only feeds a next request off git: ctx.neural(task, request, { keep: 'local' }); then run again",
        );
      try {
        return { entry, at: await saveNeuralEntry(f.dir, entry), cached: false };
      } catch (e) {
        throw failed(
          `${f.recipe}: the ${f.job.task} output could not be saved under ${f.dir}: ${e instanceof Error ? e.message : String(e)}`,
          'free space or make the folder writable, then run again',
        );
      }
    },
  );

async function fillNow(f: Fill): Promise<Filled> {
  const have = await savedEntry(f);
  if (have) return { entry: have, at: join(f.dir, have.record.key), cached: true };
  let receipt: NeuralReceipt | undefined;
  const adapter = holding(queuedAdapter(f.adapter), (r) => {
    receipt = r;
  });
  // An empty cache: what the folder holds, and its cap, are looked at when the output is saved.
  const { entry: made } = await neuralCache({ recipe: f.recipe }).fill(adapter, f.job);
  const entry = f.overrides?.length
    ? { ...made, record: { ...made.record, overrides: f.overrides } }
    : made;
  let filled: Filled;
  try {
    filled = await publish(f, entry);
  } catch (e) {
    if (!receipt || !isTs23dError(e)) throw e;
    throw failed(
      e.message.slice(e.code.length + 2),
      `${e.fix}: the paid result is held and is fetched again at no charge (to buy it anew, delete ${receipt.where})`,
    );
  }
  receipt?.settle();
  return filled;
}

export async function fillSaved(f: Fill): Promise<Filled> {
  // Free adapters take no lock while they run: they may wait for the Blender or GPU queue, and a
  // holder of that queue may be the one waiting here.
  if (!isPaid(f.adapter)) return fillNow(f);
  return withLock(
    join(real(f.dir), requestKey(f.job.task, f.job.request)),
    {
      giveUpMs: GIVE_UP_MS,
      gaveUp: () =>
        failed(
          `${f.recipe}: another t3d has been filling this ${f.job.task} request for ${GIVE_UP_MS / 3_600_000} hours`,
          'end that process, then run again: a task it paid for is resumed, not bought again',
        ),
      noLock: noLock(f),
      waiting: () =>
        console.error(`~ ${f.recipe} ${f.job.task}: another t3d is filling this request; waiting`),
    },
    () => fillNow(f),
  );
}
