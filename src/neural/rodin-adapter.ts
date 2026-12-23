// One concept PNG to a GLB. A paid adapter without an estimate makes the CLI require
// --yes-spend even for evaluation. Neither listing nor a cache hit opens a connection.
import { isTs23dError, type NeuralRequests } from '../core/index.ts';
import {
  jobKey,
  type NeuralAdapter,
  type NeuralModelInfo,
  pickModel,
  taskResult,
} from './adapter.ts';
import { sentHeaders } from './credential-url.ts';
import { reportWait } from './http-adapter.ts';
import { createOnce, dropEntry, pendingFile } from './pending-create.ts';
import { filePending, type PendingStore } from './pending-store.ts';
import { readPng } from './png-read.ts';
import { collect, submit, upload } from './rodin-job.ts';
import { deadlineIn, failed, type WireFetch } from './wire.ts';
import { causeOf, didNothing, fault, refused } from './wire-errors.ts';

const TRIAL = 'vibecoding';
const model: NeuralModelInfo = {
  task: 'mesh',
  id: 'rodin-Gen-2.5-Low',
  licence: 'Hyper3D terms (check usage rights)',
};

export interface RodinOptions {
  /** Authorise sending each requested concept image to Hyper3D. A personal key can incur charges. */
  readonly confirmUpload: boolean;
  /** Pass process.env['HYPER3D_API_KEY'] in the config. Absent or blank uses the public trial. */
  readonly apiKey?: string | undefined;
  readonly pending?: PendingStore;
  readonly fetch?: WireFetch;
  readonly pause?: (ms: number) => Promise<void>;
  readonly onWait?: (message: string) => void;
}

export function rodinAdapter(o: RodinOptions): NeuralAdapter {
  const models = async () => [model];
  return {
    id: 'rodin',
    tasks: ['mesh'],
    paid: true,
    models,
    async run(job) {
      pickModel('rodin', await models(), job.task, job.model);
      if (o.confirmUpload !== true)
        failed(
          'Rodin requires confirmUpload to send the PNG to Hyper3D',
          'review the image and possible charges before setting confirmUpload: true',
        );
      const r = job.request as NeuralRequests['mesh'];
      const png = r.image && job.inputs?.get(r.image.sha256);
      if (
        !png ||
        r.image?.mime !== 'image/png' ||
        r.images?.length ||
        r.pose ||
        r.prompt ||
        Object.keys(r.params ?? {}).length
      )
        return failed(
          'Rodin needs one PNG, without extra views, pose, prompt or params',
          'supply one image, seed and optional maxTriangles',
        );
      // Match the cache's identity, including the exact validation cap even if the tier clamps it.
      const key = jobKey('mesh', r, model);
      const store = o.pending ?? filePending(process.env, 'rodin');
      const where = pendingFile(store, key);
      const token = o.apiKey?.trim() || TRIAL;
      const trial = token === TRIAL;
      const headers = sentHeaders({ authorization: `Bearer ${token}` });
      const wire = {
        ...(o.fetch ? { fetch: o.fetch } : {}),
        ...(o.pause ? { pause: o.pause } : {}),
        maxBytes: 1024 * 1024,
        timeoutMs: 60000,
        downFix: 'check the connection to Hyper3D',
      };
      const api = { ...wire, headers };
      const unknown = (): never =>
        failed(
          'Rodin submission outcome unknown',
          `check the task before deleting ${where} to submit again (may charge again)`,
        );
      const mode = trial
        ? 'public trial (usage and rate limits apply)'
        : 'personal key (may spend credits)';
      reportWait(`Rodin: using a ${mode} for one PNG on Hyper3D`, o.onWait);
      try {
        const { id } = await createOnce({
          store,
          key,
          what: 'Rodin mesh',
          note: async () => '',
          recover: async () => unknown(),
          refused,
          post: async () => {
            let body: ReturnType<typeof upload>;
            try {
              readPng(png, 'Rodin input');
              body = upload(png, r);
            } catch (e) {
              throw didNothing(e);
            }
            try {
              return await submit(api, body, token);
            } catch (e) {
              if (refused(e)) throw e;
              return unknown();
            }
          },
        });
        const release = () => dropEntry(store, key, id);
        const bytes = await collect(
          { ...wire, deadline: deadlineIn(20 * 60000) },
          headers,
          token,
          id,
          release,
        );
        return {
          model,
          result: taskResult(job.task, [{ bytes, mime: 'model/gltf-binary' }]),
          receipt: { where, settle: release },
        };
      } catch (e) {
        const hint = trial
          ? 'Public trial: after resolving any pending job, set HYPER3D_API_KEY to retry with personal credits.'
          : 'Check your personal key and credits.';
        if (!isTs23dError(e))
          return failed('Rodin task could not be saved or read', `check ${where}. ${hint}`);
        throw fault(e.code, { cause: causeOf(e), fix: `${e.fix}. ${hint}` });
      }
    },
  };
}
