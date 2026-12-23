// One request into a recipe's committed cache, paid for at most once. `t3d neural run` and
// `t3d concept` both fill through here. A run lasts minutes, so the cache it read when it started
// is old by now: the disk is read again right before each job. On a paid adapter one request is
// one lock, so a second agent waits for the first and then finds the output instead of buying it
// again; and the service's task is forgotten (`receipt.settle`) only once the files are written:
// until then a rerun fetches the paid result at no charge. The model a job runs on is looked up
// once (`withModels`) and carried on: what was priced is what is looked for, run and recorded.

import { join } from 'node:path';
import { isTs23dError } from '../core/index.ts';
import {
  jobKey,
  type NeuralAdapter,
  type NeuralEntry,
  type NeuralModelInfo,
  type NeuralReceipt,
  type NeuralResume,
  neuralCache,
  pickModel,
  type RecipeNeuralCache,
  requestKey,
} from '../neural/index.ts';
import { claimHome, freeHome } from './neural-home.ts';
import { failed, withPurchaseLock } from './neural-lock.ts';
import { loadNeuralEntry, saveNeuralEntry } from './neural-store.ts';
import { queuedAdapter } from './queue/index.ts';

type Job = Parameters<RecipeNeuralCache['fill']>[1];

/** A job, who runs it, and on which model as the adapter listed it when the job was priced. */
export interface Send {
  readonly job: Job;
  readonly adapter: NeuralAdapter;
  readonly model: NeuralModelInfo;
}

export interface Fill extends Send {
  readonly recipe: string;
  /** The recipe's `neural/` folder. */
  readonly dir: string;
  /** Input-image findings sent anyway: part of the output's history, so record.json has them. */
  readonly overrides?: readonly string[];
  /** The job was counted as paid for already (`SpendGuard.resumes`): never buy it. */
  readonly resumeOnly?: boolean;
}

export interface Filled {
  readonly entry: NeuralEntry;
  /** Its folder. */
  readonly at: string;
  /** It was on disk already: nothing ran. */
  readonly cached: boolean;
}

const isPaid = (a: NeuralAdapter): boolean => a.paid === true || a.estimate !== undefined;

/**
 * `sends` with the model each job runs on, the adapter's default where it asks for none. Each
 * adapter is asked once, here: a service may list other models, other weights or nothing a moment
 * later.
 */
export async function withModels(sends: readonly Omit<Send, 'model'>[]): Promise<Send[]> {
  const listed = new Map<NeuralAdapter, readonly NeuralModelInfo[]>();
  const out: Send[] = [];
  for (const { job, adapter } of sends) {
    const models = listed.get(adapter) ?? (await adapter.models());
    listed.set(adapter, models);
    const model = pickModel(adapter.id, models, job.task, job.model);
    out.push({ job: { ...job, model: model.id }, adapter, model });
  }
  return out;
}

/** The entry this very job would be stored as: of the model it runs on, not any that answered it. */
export const savedEntry = (dir: string, { job, model }: Send): Promise<NeuralEntry | undefined> =>
  loadNeuralEntry(dir, jobKey(job.task, job.request, model));

const saved = async (f: Fill): Promise<Filled | undefined> => {
  const entry = await savedEntry(f.dir, f);
  return entry && { entry, at: join(f.dir, entry.record.key), cached: true };
};

/** The run names another model than the job was priced and keyed for, or weights the list does not:
 *  under a key without them, the output of later weights would pass for this one. */
const swapped = (listed: NeuralModelInfo, ran: NeuralModelInfo): boolean =>
  listed.id !== ran.id || (!!ran.weightsSha256 && ran.weightsSha256 !== listed.weightsSha256);

/** The way of `adapter` that never buys: what a job counted as nothing is sent to. */
function fetchOnly(adapter: NeuralAdapter): NeuralResume {
  if (adapter.resume) return adapter.resume;
  throw failed(
    `${adapter.id} has no way to fetch what is paid for already; nothing was sent`,
    'run again: the job is priced like a new one',
  );
}

/** The adapter as the cache sees it: it lists the model of `f` alone, and hands its receipt to
 *  `hold` instead of having it settled. */
const pinned = (f: Fill, hold: (r: NeuralReceipt) => void): NeuralAdapter => ({
  ...queuedAdapter(f.adapter),
  models: async () => [f.model],
  async run(job) {
    const run = await (f.resumeOnly ? fetchOnly(f.adapter) : queuedAdapter(f.adapter)).run(job);
    const { receipt } = run;
    if (swapped(f.model, run.model))
      throw failed(
        `'${f.model.id}' on ${f.adapter.id} is not the model that ran: listed with weights ${f.model.weightsSha256 ?? 'unknown'}, ran ${run.model.id} with ${run.model.weightsSha256 ?? 'unknown'}; the output was not saved`,
        `run again: the model is looked up and priced anew. If it stays, models() of the adapter must list the weightsSha256 that run() returns${receipt ? ` (the result is held at ${receipt.where})` : ''}`,
      );
    if (!receipt) return run;
    return { ...run, receipt: { where: receipt.where, settle: () => hold(receipt) } };
  },
});

async function save(f: Fill, entry: NeuralEntry): Promise<Filled> {
  try {
    const at = await saveNeuralEntry(f.dir, entry);
    // What is there now: another run may have been first. This one ran too, so it is not `cached`.
    const now = await loadNeuralEntry(f.dir, entry.record.key);
    return { entry: now ?? entry, at, cached: false };
  } catch (e) {
    if (isTs23dError(e)) throw e;
    throw failed(
      `${f.recipe}: the ${f.job.task} output could not be saved under ${f.dir}: ${e instanceof Error ? e.message : String(e)}`,
      'free space or make the folder writable, then run again',
    );
  }
}

async function make(f: Fill): Promise<Filled> {
  let receipt: NeuralReceipt | undefined;
  const adapter = pinned(f, (r) => {
    receipt = r;
  });
  // An empty cache: what the folder holds, and its cap, are looked at when the output is saved.
  const { entry: made } = await neuralCache({ recipe: f.recipe }).fill(adapter, f.job);
  const entry = f.overrides?.length
    ? { ...made, record: { ...made.record, overrides: f.overrides } }
    : made;
  let filled: Filled;
  try {
    filled = await save(f, entry);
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
  // What is there needs no lock, and so no folder that can be written.
  const have = await saved(f);
  if (have) return have;
  // Free adapters take no lock while they run: they may wait for the Blender or GPU queue, and a
  // holder of that queue may be the one waiting here.
  if (!isPaid(f.adapter)) return make(f);
  const key = requestKey(f.job.task, f.job.request);
  const what = `${f.recipe} ${f.job.task}`;
  return withPurchaseLock(f.dir, key, what, async () => {
    let filled = await saved(f);
    if (!filled) {
      await claimHome(f.dir, key, what);
      filled = await make(f);
    }
    await freeHome(f.dir, key);
    return filled;
  });
}
