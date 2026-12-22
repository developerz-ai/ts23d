// comfyAdapter: runs the user's own ComfyUI workflow (API-format JSON) for an image-producing task.
// Placeholders in the workflow are filled from the request: a string exactly "{{seed}}" becomes
// the number, "{{prompt}}" inside a string is substituted (prompt, negative, seed, width, height,
// size, steps…: any request field or param); one with no value in the request is refused, never
// sent as text. POST /prompt → prompt_id; poll GET /history/<id>;
// the images of the named `outputs` nodes (in that order) are fetched from GET /view and become
// the task's outputs. The model id names the workflow; its sha256 stands in for weightsSha256, so
// editing the workflow changes every job key. Input files (control maps) are not uploaded: use the
// t3d-neural/1 http adapter for conditioned jobs.

import type { NeuralOutput, NeuralTask } from '../core/index.ts';
import {
  canonicalJson,
  fieldsOf,
  inputsOf,
  type NeuralAdapter,
  type NeuralModelInfo,
  pickModel,
  taskResult,
} from './adapter.ts';
import { sentHeaders, serverUrl } from './credential-url.ts';
import { plainId, said } from './secrets.ts';
import { sha256Hex } from './sha256.ts';
import {
  checkWire,
  DEFAULT_MAX_BYTES,
  deadlineIn,
  failed,
  pause,
  type WireFetch,
  wireBytes,
  wireJson,
} from './wire.ts';
import { wirePoll } from './wire-poll.ts';

export interface ComfyAdapterOptions {
  /** ComfyUI root, e.g. 'http://127.0.0.1:8188'. */
  readonly url: string;
  /** The workflow in ComfyUI's API format ("Save (API Format)"). */
  readonly workflow: Readonly<Record<string, unknown>>;
  /** Node ids whose images are the outputs, in order. */
  readonly outputs: readonly string[];
  /** 'image' (default) or 'texture'. */
  readonly task?: 'image' | 'texture';
  /** Model id recorded and keyed (default 'comfy-workflow'). */
  readonly model?: string;
  /** Licence of the checkpoint's outputs: recorded, never gated. */
  readonly licence?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly jobTimeoutMs?: number;
  readonly pollMs?: number;
  readonly maxBytes?: number;
  readonly fetch?: WireFetch;
}

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

/** Fill `{{field}}` placeholders from `vars`; a whole-string placeholder keeps the value's type. */
export function fillWorkflow(v: unknown, vars: Readonly<Record<string, unknown>>): unknown {
  if (typeof v === 'string') {
    const whole = /^\{\{(\w+)\}\}$/.exec(v);
    if (whole?.[1] !== undefined && Object.hasOwn(vars, whole[1])) return vars[whole[1]];
    return v.replace(PLACEHOLDER, (m, k: string) => (Object.hasOwn(vars, k) ? String(vars[k]) : m));
  }
  if (Array.isArray(v)) return v.map((x) => fillWorkflow(x, vars));
  if (v && typeof v === 'object')
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fillWorkflow(x, vars)]));
  return v;
}

/** Every string `fillWorkflow` would fill in (values, not object keys). */
function strings(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  return v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
}

/** Placeholders of the workflow that `vars` has no value for. */
function unfilled(workflow: unknown, vars: Readonly<Record<string, unknown>>): string[] {
  const names = strings(workflow).flatMap((s) => [...s.matchAll(PLACEHOLDER)].map((m) => m[1]));
  return [...new Set(names)].filter(
    (n): n is string => n !== undefined && (!Object.hasOwn(vars, n) || vars[n] === undefined),
  );
}

interface ComfyEntry {
  readonly outputs?: Readonly<Record<string, { readonly images?: readonly ComfyImage[] }>>;
  readonly status?: { readonly status_str?: string; readonly messages?: unknown };
}

/** The node and exception ComfyUI recorded for a failed prompt. */
function nodeError(entry: ComfyEntry): string {
  const list = Array.isArray(entry.status?.messages) ? (entry.status.messages as unknown[]) : [];
  const hit = list.find((m): m is [string, Record<string, unknown>] => {
    const [kind, body] = Array.isArray(m) ? (m as unknown[]) : [];
    return kind === 'execution_error' && typeof body === 'object' && body !== null;
  })?.[1];
  return hit ? `: ${said(hit['node_type'])}: ${said(hit['exception_message']).trim()}` : '';
}

interface ComfyImage {
  readonly filename?: unknown;
  readonly subfolder?: unknown;
  readonly type?: unknown;
}

export function comfyAdapter(o: ComfyAdapterOptions): NeuralAdapter {
  const headers = sentHeaders(o.headers);
  const url = serverUrl(o.url, "'http://127.0.0.1:8188'", headers);
  if (o.outputs.length === 0)
    failed('comfyAdapter has no outputs', 'name the SaveImage node ids in outputs');
  const task: NeuralTask = o.task ?? 'image';
  const pollMs = o.pollMs ?? 1000;
  const wire = {
    backoffMs: pollMs,
    timeoutMs: o.timeoutMs ?? 60_000,
    maxBytes: o.maxBytes ?? DEFAULT_MAX_BYTES,
    quoteErrors: true,
    downFix: `start ComfyUI at ${url} and check its console`,
    headers,
    ...(o.fetch ? { fetch: o.fetch } : {}),
  };
  checkWire(wire);
  const jobMs = o.jobTimeoutMs ?? 1_800_000;
  const id = `comfy:${url}`;
  const model: NeuralModelInfo = {
    id: o.model ?? 'comfy-workflow',
    task,
    licence: o.licence ?? 'per the checkpoint licence (not declared: set licence)',
    weightsSha256: sha256Hex(new TextEncoder().encode(canonicalJson(o.workflow))),
  };
  return {
    id,
    tasks: [task],
    models: () => Promise.resolve([model]),
    async run(job) {
      pickModel(id, [model], job.task, job.model);
      if (inputsOf(job.task, job.request).length > 0)
        failed(
          `${id} cannot upload input files`,
          'use the t3d-neural/1 http adapter for conditioned jobs',
        );
      const req = fieldsOf(job.request);
      const vars = { ...(req['params'] as object | undefined), ...req };
      const lacking = unfilled(o.workflow, vars);
      if (lacking.length > 0)
        failed(
          `the workflow asks for ${lacking.map((n) => `{{${n}}}`).join(', ')}, which the request does not give`,
          `add ${lacking.join(', ')} to the request (or its params), or write the value into the workflow`,
        );
      const deadline = deadlineIn(jobMs);
      const posted = (await wireJson({ ...wire, deadline }, `${url}/prompt`, 'queue prompt', {
        prompt: fillWorkflow(o.workflow, vars),
      })) as { prompt_id?: unknown } | null;
      const pid = plainId(posted?.prompt_id);
      if (pid === undefined)
        return failed(`${url}/prompt answered no prompt_id`, 'check the workflow is in API format');
      for (;;) {
        const h = (await wirePoll(
          wire,
          `${url}/history/${pid}`,
          'poll history',
          deadline,
        )) as Record<string, ComfyEntry> | null;
        const entry = h?.[pid];
        if (entry?.status?.status_str === 'error')
          failed(
            `${url} prompt ${pid} failed${nodeError(entry)}`,
            `fix that node in the workflow: open it at ${url} and run it there once`,
          );
        if (entry?.outputs) {
          const outputs: NeuralOutput[] = [];
          for (const node of o.outputs)
            for (const img of entry.outputs[node]?.images ?? []) {
              const q = new URLSearchParams({
                filename: String(img.filename ?? ''),
                subfolder: String(img.subfolder ?? ''),
                type: String(img.type ?? 'output'),
              });
              const got = await wireBytes(
                { ...wire, deadline },
                `${url}/view?${q}`,
                'fetch image',
                undefined,
                ['image/png'],
              );
              outputs.push({ bytes: got.bytes, mime: 'image/png' });
            }
          if (outputs.length === 0)
            failed(
              `${url} prompt ${pid} finished without an image from node ${o.outputs.join(', ')} (nodes with output: ${said(Object.keys(entry.outputs).join(', ')) || 'none'})`,
              'name the ids of the SaveImage nodes in outputs',
            );
          return { result: taskResult(job.task, outputs), model, server: 'comfyui' };
        }
        const left = deadline.left();
        if (left <= 0)
          failed(
            `${url} prompt ${pid} not done within ${jobMs} ms`,
            `raise jobTimeoutMs (now ${jobMs})`,
          );
        await pause(Math.min(pollMs, left));
      }
    },
  };
}
