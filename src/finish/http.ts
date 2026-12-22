// httpFinish: the seam to a real image model on the user's machine (a small ComfyUI / diffusers
// wrapper with ControlNet depth + normal) or a hosted provider. One POST of JSON:
//   { model?, prompt, negative, seed, palette, views: [{ name, width, height, camera,
//     maps: { depth, normal, normal_world, part, uv, albedo, beauty? } }], legend }
// maps are base64 PNGs exactly as `exportControlMaps` writes them. Expected reply:
//   { images: [<base64 PNG per view, same order and size>], licence?: string }
// Keys are the caller's (`headers`), never read from the environment. Never runs in the gate:
// results go through the cache (cache.ts) and replay offline.
// `neuralFinish` runs the same request through any NeuralAdapter (ADR 015) instead: one `image`
// job per view, conditioned on that view's control maps (inputs by sha256), output validated at
// the view's size. It is the image task, not `texture`, because a finish paints views, not a mesh.

import { type NeuralInput, Ts23dError } from '../core/index.ts';
import { credentialUrlProblem, type NeuralAdapter, runJob, sha256Hex } from '../neural/index.ts';
import { exportControlMaps } from './control-maps.ts';
import type { FinishModel, FinishRequest } from './types.ts';

export interface HttpFinishOptions {
  /** A plain URL: it is written into the cache key and the asset's provenance. */
  readonly endpoint: string;
  /** Model name sent to the server and recorded in the cache key + provenance. */
  readonly model?: string;
  /** Sent to `endpoint` only, over https or to this machine; never along a redirect. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Licence / terms of the server's outputs, recorded in the provenance. */
  readonly licence?: string;
  /** Give up after this many ms (request + reply body). Default 300 000 (5 min). */
  readonly timeoutMs?: number;
  /** Injected fetch (tests, proxies). Default: global fetch (aborted on timeout). */
  readonly fetch?: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string; redirect: 'manual' },
  ) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}

const TIMEOUT_MS = 300_000;

const b64 = (b: Uint8Array): string => Buffer.from(b).toString('base64');

function fail(cause: string, endpoint: string, fix = FIX): never {
  throw new Ts23dError('T3D_FINISH_MODEL', { cause: `${endpoint}: ${cause}`, fix });
}

const FIX =
  'start the finish server and check it answers {"images": [base64 PNG per view]} (docs/idea/22-ai-finish.md), or use --model mock';

export function requestBody(req: FinishRequest, model: string | undefined): string {
  const maps = exportControlMaps(req.views).files;
  const json = (path: string): unknown => JSON.parse(new TextDecoder().decode(maps.get(path)));
  return JSON.stringify({
    ...(model ? { model } : {}),
    prompt: req.prompt,
    negative: req.negative ?? '',
    seed: req.seed,
    palette: req.palette ?? [],
    legend: json('legend.json'),
    views: req.views.views.map((v) => ({
      name: v.name,
      width: v.width,
      height: v.height,
      camera: v.camera,
      maps: Object.fromEntries(
        ['depth', 'normal', 'normal_world', 'part', 'uv', 'albedo', 'beauty'].flatMap((m) => {
          const f = maps.get(`${v.name}/${m}.png`);
          return f ? [[m, b64(f)]] : [];
        }),
      ),
    })),
  });
}

const isLong = (s: string): boolean => s.length >= 8;

const decoded = (s: string): string => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Whether the endpoint repeats a header's value, the key behind its scheme (`Bearer …`), or a long
 *  part of it (a cookie's session), as it stands or decoded. A short value counts where it stands
 *  alone. */
function repeats(endpoint: string, headers: Readonly<Record<string, string>>): boolean {
  const urls = [endpoint, decoded(endpoint)];
  const words = new Set(urls.flatMap((u) => u.split(/[^\w.~%-]+/)));
  return Object.values(headers)
    .map((v) => v.trim())
    .flatMap((v) => [v, v.split(/\s+/).at(-1) ?? '', ...v.split(/[\s;,=]+/).filter(isLong)])
    .some((v) => v !== '' && (isLong(v) ? urls.some((u) => u.includes(v)) : words.has(v)));
}

/** Refuses an endpoint that is no plain URL, without quoting it: it may hold a password. */
function checkEndpoint(endpoint: string, headers: Readonly<Record<string, string>>): void {
  const refuse = (cause: string, fix: string): never => {
    throw new Ts23dError('T3D_FINISH_INVALID', { cause, fix });
  };
  const u = URL.canParse(endpoint) ? new URL(endpoint) : undefined;
  if (!u || !/^https?:$/.test(u.protocol))
    refuse(
      'endpoint is not an http(s) URL',
      'pass e.g. --endpoint http://127.0.0.1:8188/ts23d-finish',
    );
  const kept = 'and it is written into the cache and the provenance';
  const fix = 'pass the plain address, and the secret in `headers` alone';
  if (u?.username || u?.password || /[?#]/.test(endpoint))
    refuse(`endpoint carries a user name, a password or a query, ${kept}`, fix);
  if (repeats(endpoint, headers)) refuse(`endpoint repeats the value of a header, ${kept}`, fix);
  const problem = Object.keys(headers).length > 0 && credentialUrlProblem(endpoint);
  if (problem)
    refuse(`endpoint ${problem}, and \`headers\` would go there`, 'use an https endpoint');
}

const CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'ETIMEDOUT',
  // as Bun names them
  'ConnectionRefused',
  'ConnectionClosed',
  'FailedToOpenSocket',
]);

/** What went wrong, by a code that is one: a transport's own words may quote what was sent. */
function reason(e: unknown): string {
  const code = e instanceof Error && 'code' in e ? e.code : undefined;
  return typeof code === 'string' && CODES.has(code) ? code : 'no reason given';
}

export function httpFinish(o: HttpFinishOptions): FinishModel {
  // Checked and sent as one: what the caller changes later goes nowhere.
  const { endpoint, headers } = { endpoint: o.endpoint, headers: { ...o.headers } };
  checkEndpoint(endpoint, headers);
  const ms = o.timeoutMs ?? TIMEOUT_MS;
  if (!(Number.isFinite(ms) && ms > 0))
    throw new Ts23dError('T3D_FINISH_INVALID', {
      cause: `timeoutMs is ${ms}`,
      fix: 'pass timeoutMs as a positive number of milliseconds (default 300000)',
    });
  return {
    id: `http:${o.model ?? 'default'}@${endpoint}`,
    licence: o.licence ?? 'per the model / provider terms (not declared: set licence)',
    async run(req) {
      const body = requestBody(req, o.model);
      const signal = AbortSignal.timeout(ms);
      const go = o.fetch ?? ((url, init) => fetch(url, { ...init, signal }));
      const timedOut = new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      );
      const late = (): never =>
        fail(
          `no reply within ${ms} ms`,
          endpoint,
          `check the finish server at ${endpoint} is up, or raise timeoutMs (now ${ms})`,
        );
      const res = await Promise.race([
        go(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body,
          redirect: 'manual',
        }),
        timedOut,
      ]).catch((e: unknown) =>
        signal.aborted ? late() : fail(`request failed (${reason(e)})`, endpoint),
      );
      if (res.status >= 300 && res.status < 400)
        fail(
          `HTTP ${res.status}, a redirect`,
          endpoint,
          'set the endpoint to the final address: the images and `headers` are not sent on',
        );
      if (!res.ok) fail(`HTTP ${res.status}`, endpoint);
      const reply = (await Promise.race([res.json(), timedOut]).catch(() =>
        signal.aborted ? late() : fail('reply is not JSON', endpoint),
      )) as { images?: unknown } | null;
      const images = reply?.images;
      if (!Array.isArray(images) || !images.every((s) => typeof s === 'string'))
        fail('reply has no "images" array of base64 strings', endpoint);
      if (images.length !== req.views.views.length)
        fail(`reply has ${images.length} images for ${req.views.views.length} views`, endpoint);
      return (images as string[]).map((s) => new Uint8Array(Buffer.from(s, 'base64')));
    },
  };
}

/** A finish model over any neural adapter's `image` task: one job per view. */
export function neuralFinish(adapter: NeuralAdapter, model?: string): FinishModel {
  return {
    id: `neural:${adapter.id}:${model ?? 'default'}`,
    licence: 'per the model: see `t3d neural ls` (recorded, never gated)',
    async run(req) {
      const maps = exportControlMaps(req.views).files;
      const out: Uint8Array[] = [];
      for (const v of req.views.views) {
        const inputs = new Map<string, Uint8Array>();
        const control: NeuralInput[] = [];
        for (const m of ['depth', 'normal', 'part', 'albedo']) {
          const bytes = maps.get(`${v.name}/${m}.png`);
          if (!bytes) continue;
          const sha256 = sha256Hex(bytes);
          inputs.set(sha256, bytes);
          control.push({ sha256, mime: 'image/png' });
        }
        const run = await runJob(adapter, {
          task: 'image',
          ...(model ? { model } : {}),
          inputs,
          request: {
            seed: req.seed,
            prompt: req.prompt,
            ...(req.negative ? { negative: req.negative } : {}),
            width: v.width,
            height: v.height,
            control,
            params: { view: v.name, palette: (req.palette ?? []).join(' ') },
          },
        });
        out.push(run.result.outputs[0]?.bytes ?? new Uint8Array());
      }
      return out;
    },
  };
}
