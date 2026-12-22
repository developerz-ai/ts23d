// record.json beside every cached model output (ADR 014): which model (id, licence, weights hash,
// server), the request, and each output's file, mime and sha256. Written once with the outputs,
// re-checked on every read. The licence is reported (credits), never gated for users' builds; this
// repository refuses committed outputs whose licence does not allow publishing (`publishable`).
// No timestamps: the record is a function of the job, so re-running it changes no bytes.
// A **local** output (`"local": true`, file `local-<i>.*`) stays on the machine that made it: too
// big to commit, git-ignored by name, its sha256 still here so the next request can name it.

import { isNeuralTask, NEURAL_MIMES, type NeuralRequest, type NeuralTask } from '../core/index.ts';
import {
  canonicalJson,
  NEURAL_CONTRACT,
  type NeuralModelInfo,
  type NeuralRun,
  requestKey,
} from './adapter.ts';
import { sha256Hex } from './sha256.ts';
import { fault } from './wire-errors.ts';

export interface NeuralRecordOutput {
  /** File name inside the key directory: `output-<i>.<png|glb|json|ktx2>`, or `local-<i>.*`. */
  readonly file: string;
  readonly mime: string;
  readonly sha256: string;
  readonly bytes: number;
  /** Kept on the machine that made it, never committed (`keep: 'local'`); outside the cap. */
  readonly local?: true;
}

export interface NeuralRecord {
  readonly contract: string;
  readonly key: string;
  /** The request alone (no model): how an offline build finds this entry. */
  readonly requestKey: string;
  readonly task: NeuralTask;
  readonly adapter: string;
  readonly model: NeuralModelInfo;
  readonly server?: string;
  readonly request: NeuralRequest;
  readonly outputs: readonly NeuralRecordOutput[];
  readonly score?: number;
  /** Checks overridden to make this output (`--allow-bad-input`: the input-image findings). */
  readonly overrides?: readonly string[];
  /** A `cad` output's per-LOD numbers from its report, so the `cad` gate reads them offline. */
  readonly cad?: NeuralRecordCad;
}

export interface NeuralRecordCadLod {
  readonly triangles: number;
  /** Largest measured distance from the tessellation to the exact surface, metres. */
  readonly deviation: number;
  /** The declared tolerance it was tessellated at. */
  readonly chord: number;
  readonly angle: number;
}

export interface NeuralRecordCad {
  readonly kernel: string;
  readonly lods: Readonly<Record<'lod0' | 'lod1' | 'lod2', NeuralRecordCadLod>>;
}

const CAD_LODS = ['lod0', 'lod1', 'lod2'] as const;

/** The record's `cad` field from a `cad` run's report (output 1), refused when malformed. */
export function cadOfReport(bytes: Uint8Array | undefined): NeuralRecordCad {
  const bad = (cause: string): never => {
    throw fault('T3D_NEURAL_OUTPUT_INVALID', {
      cause: `cad report ${cause}`,
      fix: 'return the t3d-cad-report/1 JSON with lods.lod0..lod2 { triangles, deviation, chord, angle }',
    });
  };
  let r: { kernel?: unknown; lods?: Record<string, Record<string, unknown> | undefined> };
  try {
    r = JSON.parse(new TextDecoder().decode(bytes ?? new Uint8Array())) as typeof r;
  } catch (e) {
    return bad(`is not JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  if (typeof r !== 'object' || r === null || Array.isArray(r))
    return bad(
      `is ${r === null ? 'null' : Array.isArray(r) ? 'an array' : typeof r}, not an object`,
    );
  const lods = {} as Record<(typeof CAD_LODS)[number], NeuralRecordCadLod>;
  for (const lod of CAD_LODS) {
    const l = r.lods?.[lod];
    const n = (k: string): number => {
      const v = l?.[k];
      return typeof v === 'number' && Number.isFinite(v) && v >= 0
        ? v
        : bad(`${lod}.${k} is ${String(v)}`);
    };
    lods[lod] = {
      triangles: n('triangles'),
      deviation: n('deviation'),
      chord: n('chord'),
      angle: n('angle'),
    };
  }
  return { kernel: typeof r.kernel === 'string' ? r.kernel : bad('has no kernel'), lods };
}

const EXT: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'model/gltf-binary': 'glb',
  'application/json': 'json',
  'image/ktx2': 'ktx2',
};

/** Prices change; a record is a function of the job, so the cost stays out of it. */
const withoutCost = ({ cost: _cost, ...m }: NeuralModelInfo): NeuralModelInfo => m;

export const outputFile = (i: number, mime: string, local = false): string =>
  `${local ? 'local' : 'output'}-${i}.${EXT[mime] ?? 'bin'}`;

export function makeRecord<T extends NeuralTask>(o: {
  readonly key: string;
  readonly requestKey: string;
  readonly task: T;
  readonly adapter: string;
  readonly request: NeuralRequest<T>;
  readonly run: NeuralRun<T>;
  /** Every output is a local one (`keep: 'local'`). */
  readonly local?: boolean;
}): NeuralRecord {
  const r = o.run.result;
  return {
    contract: NEURAL_CONTRACT,
    key: o.key,
    requestKey: o.requestKey,
    task: o.task,
    adapter: o.adapter,
    model: withoutCost(o.run.model),
    ...(o.run.server !== undefined ? { server: o.run.server } : {}),
    request: o.request,
    outputs: r.outputs.map((x, i) => ({
      file: outputFile(i, x.mime, o.local),
      mime: x.mime,
      sha256: sha256Hex(x.bytes),
      bytes: x.bytes.length,
      ...(o.local ? { local: true as const } : {}),
    })),
    ...('score' in r ? { score: r.score } : {}),
    ...(o.task === 'cad' ? { cad: cadOfReport(r.outputs[1]?.bytes) } : {}),
  };
}

/** Stable bytes: canonical key order, one trailing newline. */
export const recordJson = (r: NeuralRecord): string =>
  `${JSON.stringify(JSON.parse(canonicalJson(r)), null, 2)}\n`;

const SHA = /^[0-9a-f]{64}$/;
const FILE = /^output-\d+\.(png|glb|json|ktx2)$/;
const LOCAL_FILE = /^local-\d+\.(png|glb|json|ktx2)$/;

/** Parse and check a record.json; `where` names the file in the error. */
export function parseRecord(text: string, where: string): NeuralRecord {
  const bad = (cause: string): never => {
    throw fault('T3D_NEURAL_OUTPUT_INVALID', {
      cause: `${where}: ${cause}`,
      fix: 'delete that key directory and run `t3d neural run <recipe>` again',
    });
  };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch (e) {
    return bad(`not JSON (${e instanceof Error ? e.message : String(e)})`);
  }
  const r = (v ?? {}) as Partial<Record<keyof NeuralRecord, unknown>>;
  if (r.contract !== NEURAL_CONTRACT)
    bad(`contract is ${String(r.contract)}, want ${NEURAL_CONTRACT}`);
  if (typeof r.key !== 'string' || !SHA.test(r.key)) bad('key is not a sha256');
  if (typeof r.requestKey !== 'string' || !SHA.test(r.requestKey))
    bad('requestKey is not a sha256');
  if (!isNeuralTask(r.task)) bad(`task '${String(r.task)}' is unknown`);
  const m = r.model as Partial<NeuralModelInfo> | undefined;
  if (typeof m?.id !== 'string' || typeof m.licence !== 'string') bad('model needs id and licence');
  if (!Array.isArray(r.outputs) || r.outputs.length === 0) bad('outputs is empty');
  const task = r.task as NeuralTask;
  if (typeof r.request !== 'object' || r.request === null || Array.isArray(r.request))
    bad('request is not an object');
  // Builds find the entry by requestKey: a record whose request was edited by hand (or by a merge)
  // would serve one request's output for another.
  if (requestKey(task, r.request as NeuralRequest) !== r.requestKey)
    bad('its request does not hash to its requestKey: the record was edited');
  if (r.cad !== undefined)
    try {
      cadOfReport(new TextEncoder().encode(JSON.stringify(r.cad)));
    } catch (e) {
      bad(`cad ${e instanceof Error ? e.message : String(e)}`);
    }
  for (const o of r.outputs as (Partial<Record<keyof NeuralRecordOutput, unknown>> | null)[])
    if (
      typeof o?.file !== 'string' ||
      !(o.local === undefined ? FILE : LOCAL_FILE).test(o.file) ||
      (o.local !== undefined && o.local !== true) ||
      typeof o.sha256 !== 'string' ||
      !SHA.test(o.sha256) ||
      !NEURAL_MIMES[task].includes(String(o.mime))
    )
      bad(`output ${JSON.stringify(o)} is malformed`);
  return v as NeuralRecord;
}

/** Output licences this repository may commit (ADR 015 §3); users' own builds are never gated. */
const PUBLISHABLE =
  /^(CC0-1\.0|MIT-0|MIT|Apache-2\.0|BSD-[23]-Clause|CC-BY-(3|4)\.0|CC-BY-SA-4\.0|own)\b/;

/** Whether this repository may commit outputs made under `licence` (SPDX-style id). */
export const publishableLicence = (licence: string): boolean => PUBLISHABLE.test(licence.trim());

export const publishable = (r: NeuralRecord): boolean => publishableLicence(r.model.licence);
