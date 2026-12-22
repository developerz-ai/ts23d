// One Meshy task from create to SUCCEEDED, under the rules of docs/research/meshy.md §1. Meshy has
// no idempotency key, so a create is never repeated blindly (pending-create.ts): before the POST the
// endpoint's newest task id is noted; the task id replaces the note the moment the POST answers. A
// POST that ends without a clear refusal (timeout, dropped connection, 5xx) leaves the note, and
// the next run LISTS the endpoint's tasks instead of posting (`adoptTask`). A stored id is polled,
// never re-created (resume). Poll at Retry-After or `pollMs` to SUCCEEDED; FAILED / CANCELED are
// refunded by Meshy and never retried here. Result files are downloaded WITHOUT the API key
// (another host) and at once: signed URLs expire and files are deleted after 3 days. The id is
// forgotten only when the result is kept (`forget`), so a refused or lost result is fetched again
// for free. The store also remembers which task made a downloaded GLB ('glb:<sha256>'), so a later
// rig can name it (`input_task_id`) instead of uploading it again.

import { canonicalJson } from './adapter.ts';
import { credentialUrlProblem, sentHeaders } from './credential-url.ts';
import { adoptTask, type MeshyTask, taskId } from './meshy-echo.ts';
import { meshyNet } from './meshy-net.ts';
import type { MeshyOptions } from './meshy-params.ts';
import { createOnce, dropEntry, heldId, pendingFile } from './pending-create.ts';
import { filePending, type PendingStore } from './pending-store.ts';
import { cleanDeep, said } from './secrets.ts';
import { sha256Hex } from './sha256.ts';
import {
  checkWire,
  DEFAULT_MAX_BYTES,
  type Deadline,
  deadlineIn,
  failed,
  httpStatus,
  pause,
  type WireOptions,
  wireJson,
} from './wire.ts';
import { wireDownload } from './wire-download.ts';
import { causeOf, outageFix, refused } from './wire-errors.ts';
import { wirePoll } from './wire-poll.ts';

export type { MeshyTask } from './meshy-echo.ts';

export interface MeshyDone {
  /** The pending-store key, dropped once the result is kept. */
  readonly key: string;
  readonly id: string;
  readonly resumed: boolean;
  /** The SUCCEEDED task object. */
  readonly task: MeshyTask;
  readonly credits: number;
}

export interface MeshyTasks {
  readonly base: string;
  readonly jobMs: number;
  readonly store: () => PendingStore;
  /** Create (or resume) one task and poll it to SUCCEEDED, within `deadline`. */
  run(
    path: string,
    body: object,
    what: string,
    deadline: Deadline,
    /** Only resume a task that is there already: creating one throws. */
    resumeOnly?: boolean,
  ): Promise<MeshyDone>;
  /** The task `run` would resume for this body: already created, nothing more to pay. */
  held(path: string, body: object): string | undefined;
  /** Authenticated GET of an API path (library, balance): costs no credits. */
  get(path: string, what: string): Promise<unknown>;
  /** Download one result file of `steps` (keyless). */
  download(
    url: unknown,
    what: string,
    steps: readonly MeshyDone[],
    deadline: Deadline,
    png?: boolean,
  ): Promise<Uint8Array>;
  /** Every result is kept: drop the steps' pending entries. */
  forget(steps: readonly MeshyDone[]): void;
}

const STATUS_FIX: Readonly<Record<number, string>> = {
  ...outageFix('meshy.ai'),
  400: 'Meshy refused the request: check the input (image PNG/JPEG/WebP ≥ 32 px ≤ 20 MB; GLB ≤ 380 000 triangles), prompt (≤ 800 chars) and options',
  401: 'the API key was refused: check MESHY_API_KEY (keys start with msy_)',
  402: 'the Meshy account is out of credits (API keys need a paid plan)',
  403: 'Meshy blocked the input (moderation) or the endpoint is not on your plan',
  422: 'Meshy could not find a humanoid pose (not charged): rig a textured biped that faces +Z (glTF front), in A- or T-pose, on the default skeleton',
};
/** Endpoints documented as "newest first" with no sort parameter; the rest take sort_by. */
const UNSORTED = ['v1/rigging', 'v1/animations'];
/** Shortest wait between two polls when Retry-After asks for none, ms. */
const POLL_FLOOR_MS = 250;

export function meshyTasks(o: MeshyOptions): MeshyTasks {
  if (!o.apiKey)
    failed(
      'meshyAdapter has no API key',
      'set MESHY_API_KEY (meshy.ai → API settings) and pass apiKey: process.env.MESHY_API_KEY',
    );
  const base = `${(o.baseUrl ?? 'https://api.meshy.ai').replace(/\/+$/, '').replace(/\/openapi$/, '')}/openapi`;
  const problem = credentialUrlProblem(base);
  if (problem !== undefined)
    failed(`meshyAdapter baseUrl ${problem}`, 'pass baseUrl like https://api.meshy.ai');
  const jobMs = o.jobTimeoutMs ?? 3_600_000;
  const pollMs = o.pollMs ?? 5000;
  const shared = {
    timeoutMs: o.timeoutMs ?? 60_000,
    maxBytes: o.maxBytes ?? DEFAULT_MAX_BYTES,
    backoffMs: o.backoffMs ?? 5000,
    downFix: 'check the network and that meshy.ai is up, then run again',
    ...(o.fetch ? { fetch: o.fetch } : {}),
  };
  checkWire(shared);
  let pending: PendingStore | undefined = o.pending;
  const store = (): PendingStore => {
    pending ??= filePending(process.env);
    return pending;
  };
  const headers = sentHeaders({ authorization: `Bearer ${o.apiKey ?? ''}` });
  /** Authenticated calls, none of them sent after `deadline`. */
  const wire = (deadline: Deadline) => {
    const net = meshyNet(o.fetch);
    const api: WireOptions = {
      ...shared,
      fetch: net.fetch,
      headers,
      statusFix: STATUS_FIX,
      quoteErrors: true,
      deadline,
    };
    return { net, api };
  };

  const keyOf = (path: string, body: object): string =>
    sha256Hex(new TextEncoder().encode(canonicalJson({ base, path, body })));

  async function run(
    path: string,
    body: object,
    what: string,
    deadline: Deadline,
    resumeOnly?: boolean,
  ): Promise<MeshyDone> {
    const { net, api } = wire(deadline);
    const busy = (e: unknown): never => {
      if (httpStatus(e) !== 429) throw e;
      const slots = net.last429() === 'slots';
      return failed(
        `meshy ${what}: ${slots ? 'too many pending tasks (NoMorePendingTasks / NoMoreConcurrentTasks)' : 'rate limited'} until the job deadline`,
        slots
          ? `wait for your running Meshy tasks to finish (concurrent tasks: Pro 10, Premium 30, Studio 60, Ultra 100), or raise jobTimeoutMs (now ${jobMs})`
          : `wait and run again, or raise jobTimeoutMs (now ${jobMs})`,
      );
    };
    const unknown = (why: string): never =>
      failed(
        `meshy create ${what} ended without a clear answer (${why}): the task may exist and be charged`,
        'run again in a few minutes: the newest tasks are listed, and this one is adopted where it can be told to be yours; otherwise the error says how to settle it (never posted twice)',
      );
    /** The endpoint's newest tasks, newest first; undefined when the list cannot be read. */
    const newestTasks = async (): Promise<MeshyTask[] | undefined> => {
      const q = UNSORTED.includes(path) ? 'page_size=10' : 'page_size=10&sort_by=-created_at';
      const got = await wireJson(api, `${base}/${path}?${q}`, `list ${what}`).catch(busy);
      const named = (t: unknown): boolean => taskId((t as MeshyTask | null)?.['id']) !== undefined;
      return Array.isArray(got) && got.every(named) ? (got as MeshyTask[]) : undefined;
    };
    const post = async (): Promise<string> => {
      const posted = (await wireJson(api, `${base}/${path}`, `create ${what}`, body).catch(
        (e: unknown) => {
          if (refused(e)) throw e;
          return unknown(causeOf(e));
        },
      )) as { result?: unknown } | null;
      return taskId(posted?.result) ?? unknown('it named no usable task id');
    };
    const key = keyOf(path, body);
    const { id, resumed } = await createOnce({
      store: store(),
      key,
      what: `meshy ${what}`,
      note: async () => taskId((await newestTasks())?.[0]?.['id']) ?? '',
      recover: async (mark, ageMs) => {
        const tasks = await newestTasks();
        if (!tasks) return unknown('its reply was lost, and the list of tasks is unreadable');
        return adoptTask({ tasks, mark, ageMs, body, what, file: pendingFile(store(), key) });
      },
      post,
      refused,
      resumeOnly,
    }).catch(busy);
    for (;;) {
      const s = (await wirePoll(api, `${base}/${path}/${id}`, `poll ${what}`, deadline).catch(
        (e: unknown) => {
          // Gone, or another account's: which one cannot be told, so what was paid is not dropped.
          if (resumed && httpStatus(e) === 404)
            failed(
              `meshy ${what} ${id} of an earlier run is not found: HTTP 404`,
              `run with the API key that made it (no new charge), or delete ${pendingFile(store(), key)} and run again (a new task is created, and charged)`,
            );
          return busy(e);
        },
      )) as MeshyTask | null;
      const status = s?.['status'];
      if (status === 'FAILED' || status === 'CANCELED') {
        dropEntry(store(), key, id);
        const reason = (s?.['task_error'] as { message?: unknown } | null)?.message;
        failed(
          `meshy ${what} ${id} ${status.toLowerCase()} (credits refunded): ${said(reason ?? 'no reason given')}`,
          'change the input or its options (or the model), then run t3d neural run again; the same request is not retried',
        );
      }
      if (s && status === 'SUCCEEDED') {
        const credits = Number(s['consumed_credits']);
        return {
          key,
          id,
          resumed,
          task: s,
          credits: Number.isFinite(credits) ? credits : Number.NaN,
        };
      }
      const left = deadline.left();
      if (left <= 0)
        failed(
          `meshy ${what} ${id} not done within ${jobMs} ms (status ${said(status)})`,
          `run again to resume polling task ${id} (no new charge), or raise jobTimeoutMs (now ${jobMs})`,
        );
      const asked = net.retryAfterMs();
      const wait = asked === undefined ? pollMs : Math.max(asked, Math.min(pollMs, POLL_FLOOR_MS));
      await pause(Math.min(wait, left));
    }
  }

  async function download(
    url: unknown,
    what: string,
    steps: readonly MeshyDone[],
    deadline: Deadline,
    png = false,
  ): Promise<Uint8Array> {
    const last = steps[steps.length - 1];
    // A signed URL is a credential too: https, or a loopback test server.
    if (typeof url !== 'string' || credentialUrlProblem(url) !== undefined)
      failed(
        `meshy task ${last?.id ?? '?'} succeeded without an https ${what} URL`,
        'report it to Meshy support',
      );
    const types = [png ? 'image/png' : 'model/gltf-binary', 'application/octet-stream', 'binary/'];
    const cdn = { ...shared, deadline };
    const got = await wireDownload(cdn, url as string, `download ${what}`, types).catch(
      (e: unknown) => {
        const status = httpStatus(e) ?? 0;
        if (status < 400 || status >= 500 || status === 408 || status === 429) throw e;
        // A refused download = an expired signed URL, or files past retention (3 days). Which
        // one cannot be told from here, so no task id is ever dropped on a guess: a rerun resumes
        // the task and reads a fresh URL (free); creating a new, charged task is the user's
        // explicit act of deleting the entry.
        return failed(
          `meshy ${what} of task ${last?.id ?? '?'} cannot be downloaded: ${causeOf(e)}`,
          `the signed URL expired: run again, the task is resumed and its fresh URL used (no new charge). If it fails again and the task is over 3 days old its files are gone: delete ${last ? pendingFile(store(), last.key) : 'its pending entry'} and run again to create a new task (charged)`,
        );
      },
    );
    return got.bytes;
  }

  return {
    base,
    jobMs,
    store,
    run,
    held: (path, body) => heldId(store(), keyOf(path, body)),
    get: async (path, what) => {
      const { api } = wire(deadlineIn(shared.timeoutMs, 'timeoutMs'));
      return cleanDeep(await wireJson(api, `${base}/${path}`, what));
    },
    download,
    forget: (steps) => {
      for (const s of steps) dropEntry(store(), s.key, s.id);
    },
  };
}
