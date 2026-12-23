// kubeezAdapter: the `image` task on kubeez.com, a hosted service, for users without a GPU. ts23d
// works with Kubeez as a partner (disclosed in README and docs/idea/08); any other adapter works
// the same way. This file is the options, the key and the models; one job, from upload to PNG, is
// kubeez-job.ts. HTTP 429 backs off within the job deadline. The key is the caller's (`apiKey`: pass
// process.env.KUBEEZ_API_KEY in t3d.config.ts), or, with no apiKey, leased from a multi-ai-router
// pool (`keyRouter`, key-lease.ts); either way it goes only into request headers, never into
// records, caches, logs or errors. Paid: `estimate` is the model's listed cost_per_generation, so
// `t3d neural run` prices jobs before sending them. Outputs: "you retain the rights to outputs
// generated using your prompts, subject to third-party rights" (Kubeez terms) → licence 'own' +
// terms URL.

import type { NeuralTask } from '../core/index.ts';
import {
  listedModels,
  type NeuralAdapter,
  type NeuralJob,
  type NeuralModelInfo,
  type NeuralRun,
  pickModel,
  taskResult,
} from './adapter.ts';
import { credentialUrlProblem, sentHeaders } from './credential-url.ts';
import { type KeyRouterOptions, keyLease, keyRouterReady } from './key-lease.ts';
import { generationHeld, runGeneration } from './kubeez-job.ts';
import { type LeaseScope, leasedFetch } from './leased-fetch.ts';
import { filePending, type PendingStore } from './pending-store.ts';
import { refuseResumeOnly } from './resume.ts';
import { resumeChecked } from './resume-checked.ts';
import {
  checkWire,
  DEFAULT_MAX_BYTES,
  deadlineIn,
  failed,
  type WireFetch,
  type WireOptions,
  wireJson,
} from './wire.ts';
import { outageFix } from './wire-errors.ts';

export const KUBEEZ_TERMS = 'https://kubeez.com/legal/terms';

export interface KubeezOptions {
  /** `sk_live_…`. Required unless `keyRouter` is set; read it from the environment in t3d.config.ts, not here. */
  readonly apiKey: string | undefined;
  /** With no apiKey: lease keys from a multi-ai-router pool (KEY_ROUTER_URL, KEY_ROUTER_KEY,
   *  KEY_ROUTER_POOL). The lease's baseUrl is ignored: `baseUrl` stays the Kubeez endpoint. */
  readonly keyRouter?: KeyRouterOptions;
  /** Preferred model id (listed first, so it is the default); else the API's first image model. */
  readonly model?: string;
  /** Default 'https://api.kubeez.com'. */
  readonly baseUrl?: string;
  /** '1K' | '2K' | '4K' for models that take it. */
  readonly resolution?: string;
  readonly timeoutMs?: number;
  /** Whole job incl. queue, rate-limit backoff and download, ms. Default 600 000. */
  readonly jobTimeoutMs?: number;
  readonly pollMs?: number;
  readonly backoffMs?: number;
  readonly maxBytes?: number;
  readonly fetch?: WireFetch;
  /** Where created generation ids wait to be resumed (default: files under $TS23D_HOME/kubeez). */
  readonly pending?: PendingStore;
}

export function kubeezAdapter(o: KubeezOptions): NeuralAdapter {
  const leased = !o.apiKey && keyRouterReady(o.keyRouter);
  if (!o.apiKey && !leased)
    failed(
      'kubeezAdapter has no API key',
      'set KUBEEZ_API_KEY and pass apiKey: process.env.KUBEEZ_API_KEY, or set KEY_ROUTER_URL + KEY_ROUTER_KEY and pass keyRouter: { url: process.env.KEY_ROUTER_URL, key: process.env.KEY_ROUTER_KEY }',
    );
  const base = `${(o.baseUrl ?? 'https://api.kubeez.com').replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`;
  const problem = credentialUrlProblem(base);
  if (problem !== undefined)
    failed(
      `kubeezAdapter baseUrl ${problem}`,
      'the key goes only to https://api.kubeez.com or another https endpoint',
    );
  const jobMs = o.jobTimeoutMs ?? 600_000;
  const shared = {
    timeoutMs: o.timeoutMs ?? 60_000,
    maxBytes: o.maxBytes ?? DEFAULT_MAX_BYTES,
    downFix: 'check the network and that kubeez.com is up, then run again',
    ...(o.backoffMs !== undefined ? { backoffMs: o.backoffMs } : {}),
    ...(o.fetch ? { fetch: o.fetch } : {}),
  };
  checkWire(shared);
  const api = {
    ...shared,
    headers: sentHeaders(leased ? {} : { 'x-api-key': o.apiKey ?? '' }),
    quoteErrors: true,
    statusFix: {
      ...outageFix('kubeez.com'),
      400: 'Kubeez refused the request: change the prompt, size or resolution as it says, or pick another model (t3d neural ls)',
      401: 'the API key was refused: check KUBEEZ_API_KEY (keys start with sk_live_)',
      403: 'the API key lacks the generate:media scope: create a key with generate:media at kubeez.com',
      402: 'the Kubeez account is out of credits',
    },
  };
  const lease =
    leased && o.keyRouter
      ? keyLease({ ...o.keyRouter, ...(o.fetch ? { fetch: o.fetch } : {}) })
      : undefined;
  // One scope per job: the key that created a generation also polls it.
  const apiFor = (scope: LeaseScope): WireOptions =>
    lease ? { ...api, through: (send) => leasedFetch(lease, send, scope) } : api;
  const pollMs = o.pollMs ?? 2000;
  let pending: PendingStore | undefined = o.pending;
  const store = (): PendingStore => {
    pending ??= filePending(process.env, 'kubeez');
    return pending;
  };
  let listed: Promise<readonly NeuralModelInfo[]> | undefined;
  const models = (): Promise<readonly NeuralModelInfo[]> => {
    const list = { ...apiFor({}), deadline: deadlineIn(shared.timeoutMs, 'timeoutMs') };
    listed ??= wireJson(list, `${base}/models?model_type=image`, 'list models').then((v) => {
      const list = (v as { models?: unknown } | null)?.models;
      if (!Array.isArray(list))
        failed(`${base}/models has no models[]`, 'check baseUrl points at the Kubeez API');
      const all = (list as Record<string, unknown>[])
        .filter((m) => typeof m['model_id'] === 'string')
        .filter(
          (m) =>
            !Array.isArray(m['generation_types']) ||
            (m['generation_types'] as unknown[]).some(
              (g) => g === 'text-to-image' || g === 'image-to-image',
            ),
        )
        .map((m) => ({
          id: m['model_id'] as string,
          task: 'image' as const,
          licence: 'own',
          terms: KUBEEZ_TERMS,
          ...(typeof m['cost_per_generation'] === 'number'
            ? { cost: m['cost_per_generation'] }
            : {}),
        }))
        .sort((a, b) => Number(b.id === o.model) - Number(a.id === o.model));
      return listedModels('kubeez', all);
    });
    listed.catch(() => {
      listed = undefined;
    });
    return listed;
  };
  const make = async <T extends NeuralTask>(
    job: NeuralJob<T>,
    resumeOnly: boolean,
  ): Promise<NeuralRun<T>> => {
    const model = pickModel('kubeez', await models(), job.task, job.model);
    const scope: LeaseScope = {};
    const { outputs, receipt } = await runGeneration(
      {
        base,
        api: apiFor(scope),
        download: shared,
        scope,
        store: store(),
        jobMs,
        pollMs,
        resumeOnly,
        ...(o.resolution ? { resolution: o.resolution } : {}),
      },
      model.id,
      job as NeuralJob<'image'>,
    );
    return { result: taskResult(job.task, outputs), model, server: 'kubeez', receipt };
  };
  const about = { id: 'kubeez', tasks: ['image'], models } as const;
  return {
    ...about,
    paid: true,
    // The model's listed cost_per_generation (a free call); NaN when it lists none.
    estimate: async (job) =>
      pickModel('kubeez', await models(), job.task, job.model).cost ?? Number.NaN,
    resume: {
      held: async (job) => {
        const model = pickModel('kubeez', await models(), job.task, job.model);
        const c = { base, store: store(), ...(o.resolution ? { resolution: o.resolution } : {}) };
        return generationHeld(c, model.id, job as NeuralJob<'image'>);
      },
      run: (job) => resumeChecked(about, (j) => make(j, true), job),
    },
    async run(job) {
      refuseResumeOnly('kubeez', job);
      return make(job, false);
    },
  };
}
