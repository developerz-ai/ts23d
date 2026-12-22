// One paid Kubeez generation, from the request to PNGs of the asked size. Text-to-image, or
// image-to-image when the request carries `control` images (each uploaded first through POST
// /v1/upload/media). POST /v1/generate/media → generation_id, stored before the first poll
// (pending-create.ts), so a run that times out, loses the network or gets a result it cannot use is
// resumed by the next one instead of paid again; poll GET /v1/generate/media/{id} until `completed`
// with every outputs[].url set (the CDN may lag) or `failed`; download each PNG WITHOUT the API key
// (the CDN is another host) and fit it to the asked width × height. Kubeez has no call that lists
// generations: a create that ends without an answer is not repeated, by this run or a later one,
// until a person has looked it up and settled the entry.

import { dmath, type NeuralOutput } from '../core/index.ts';
import {
  canonicalJson,
  fieldsOf,
  inputsOf,
  type NeuralJob,
  type NeuralReceipt,
} from './adapter.ts';
import { credentialUrlProblem } from './credential-url.ts';
import type { LeaseScope } from './leased-fetch.ts';
import { createOnce, dropEntry, pendingFile } from './pending-create.ts';
import type { PendingStore } from './pending-store.ts';
import { fitPng } from './png-fit.ts';
import { sha256Hex } from './sha256.ts';
import {
  deadlineIn,
  failed,
  httpStatus,
  pause,
  type WireOptions,
  wireBytes,
  wireJson,
} from './wire.ts';
import { timeToBuy, wirePoll } from './wire-poll.ts';

export interface KubeezCall {
  readonly base: string;
  /** With the key; HTTP 429 waited out. */
  readonly api: WireOptions;
  /** Without the key: for the CDN. */
  readonly download: WireOptions;
  readonly scope: LeaseScope;
  readonly store: PendingStore;
  readonly jobMs: number;
  readonly pollMs: number;
  readonly resolution?: string;
}

const RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16', '21:9'];

/** The listed aspect ratio closest to width / height. */
export function aspectOf(width: number, height: number): string {
  const r = dmath.log(width / height);
  const d = (s: string): number => {
    const [a, b] = s.split(':').map(Number);
    return Math.abs(dmath.log((a ?? 1) / (b ?? 1)) - r);
  };
  return RATIOS.reduce((best, s) => (d(s) < d(best) ? s : best));
}

type Status = { status?: unknown; error_message?: unknown; outputs?: { url?: unknown }[] } | null;

function multipart(bytes: Uint8Array, mime: string): { raw: Uint8Array; type: string } {
  const b = `t3d${sha256Hex(bytes).slice(0, 24)}`;
  const enc = new TextEncoder();
  const head = enc.encode(
    `--${b}\r\nContent-Disposition: form-data; name="file"; filename="input.${mime.split('/')[1] ?? 'bin'}"\r\nContent-Type: ${mime}\r\n\r\n`,
  );
  const tail = enc.encode(`\r\n--${b}--\r\n`);
  const raw = new Uint8Array(head.length + bytes.length + tail.length);
  raw.set(head);
  raw.set(bytes, head.length);
  raw.set(tail, head.length + bytes.length);
  return { raw, type: `multipart/form-data; boundary=${b}` };
}

async function upload(
  base: string,
  api: WireOptions,
  bytes: Uint8Array,
  mime: string,
): Promise<string> {
  const up = (await wireJson(
    api,
    `${base}/upload/media`,
    'upload source image',
    multipart(bytes, mime),
  )) as { urls?: unknown } | null;
  const url = Array.isArray(up?.urls) ? up.urls[0] : undefined;
  return typeof url === 'string'
    ? url
    : failed(
        `${base}/upload/media answered no urls[]`,
        'retry the upload; check the file is a PNG/JPEG',
      );
}

/** The server answered and refused: nothing was generated. */
const refused = (e: unknown): boolean => {
  const status = httpStatus(e);
  return status !== undefined && status < 500 && status !== 408;
};

export async function runGeneration(
  c: KubeezCall,
  model: string,
  job: NeuralJob<'image'>,
): Promise<{ readonly outputs: readonly NeuralOutput[]; readonly receipt: NeuralReceipt }> {
  const r = fieldsOf(job.request);
  const width = Number(r['width']);
  const height = Number(r['height']);
  const sources = inputsOf(job.task, job.request).flatMap((i) => {
    const bytes = job.inputs?.get(i.sha256);
    return bytes ? [{ ...i, bytes }] : [];
  });
  const ask = {
    prompt: r['prompt'],
    model,
    generation_type: sources.length ? 'image-to-image' : 'text-to-image',
    aspect_ratio: aspectOf(width, height),
    seed: r['seed'],
    output_format: 'png',
    ...(typeof r['negative'] === 'string' ? { negative_prompt: r['negative'] } : {}),
    ...(c.resolution ? { resolution: c.resolution } : {}),
  };
  // Named by what is sent, the sources by their bytes: an upload's URL is new every time.
  const named = { base: c.base, ask, sources: sources.map((s) => s.sha256) };
  const key = sha256Hex(new TextEncoder().encode(canonicalJson(named)));
  const file = pendingFile(c.store, key);
  const lookUp = `look at your generations on kubeez.com: if this image is there, write its generation id into ${file}; if not, delete ${file} and run again (a new image is made, and charged)`;
  const deadline = deadlineIn(c.jobMs);
  const api = (): WireOptions => ({ ...c.api, retryForMs: Math.max(0, deadline.left()) });
  let sent = false;
  const post = async (): Promise<string> => {
    const urls: string[] = [];
    for (const s of sources) urls.push(await upload(c.base, api(), s.bytes, s.mime));
    timeToBuy(deadline, 'kubeez image', c.jobMs);
    sent = true;
    const posted = (await wireJson(api(), `${c.base}/generate/media`, 'generate image', {
      ...ask,
      ...(urls.length ? { source_media_urls: urls } : {}),
    }).catch((e: unknown) => {
      if (refused(e)) throw e;
      return failed(
        `kubeez generate image ended without a reply (${e instanceof Error ? e.message : String(e)}): the image may be made and charged`,
        lookUp,
      );
    })) as { generation_id?: unknown } | null;
    const gid = posted?.generation_id;
    if (typeof gid !== 'string' || !/^[\w-]+$/.test(gid))
      return failed(
        `${c.base}/generate/media answered no generation_id: the image may be made and charged`,
        lookUp,
      );
    // A leased key: only the account that made the generation may poll it.
    return c.scope.used ? `${gid}@${encodeURIComponent(c.scope.used)}` : gid;
  };
  const { id, resumed } = await createOnce({
    store: c.store,
    key,
    what: 'kubeez image',
    note: async () => '',
    recover: async () =>
      failed('kubeez image: an earlier create of it ended without an answer', lookUp),
    post,
    // Before it is sent (an upload failed, the time is up) nothing was asked for.
    refused: (e) => !sent || refused(e),
  });
  const [gid = '', account] = id.split('@');
  if (account) c.scope.pin = decodeURIComponent(account);
  for (;;) {
    const s = (await wirePoll(
      c.api,
      `${c.base}/generate/media/${gid}`,
      'poll generation',
      deadline,
    ).catch((e: unknown) => {
      if (!resumed || httpStatus(e) !== 404) throw e;
      // Gone, or another account's: which one cannot be told, so what was paid is not dropped.
      return failed(
        `kubeez generation ${gid} of an earlier run is not found: HTTP 404`,
        `run with the API key that made it (no new charge), or delete ${file} and run again (a new image is made, and charged)`,
      );
    })) as Status;
    if (s?.status === 'failed') {
      dropEntry(c.store, key, id);
      failed(
        `kubeez generation ${gid} (${model}) failed: ${String(s.error_message ?? 'no reason given')}`,
        'change the prompt or model, then run t3d neural run again',
      );
    }
    const urls = (s?.outputs ?? []).map((x) => x?.url);
    if (s?.status === 'completed' && urls.length > 0 && urls.every((u) => typeof u === 'string')) {
      const outputs: NeuralOutput[] = [];
      for (const [i, u] of (urls as string[]).entries()) {
        if (credentialUrlProblem(u) !== undefined)
          failed(`kubeez output ${i} url is not https`, 'report it to Kubeez support');
        const types = ['image/', 'application/octet-stream'];
        const got = await wireBytes(c.download, u, 'download image', undefined, types);
        outputs.push({
          bytes: fitPng(got.bytes, width, height, `kubeez output ${i}`),
          mime: 'image/png',
        });
      }
      return { outputs, receipt: { settle: () => dropEntry(c.store, key, id), where: file } };
    }
    const left = deadline.left();
    if (left <= 0)
      failed(
        `kubeez generation ${gid} not done within ${c.jobMs} ms (status ${String(s?.status)})`,
        `run again to resume polling it (no new charge), or raise jobTimeoutMs (now ${c.jobMs})`,
      );
    await pause(Math.min(c.pollMs, left));
  }
}
