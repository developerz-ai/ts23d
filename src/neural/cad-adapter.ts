// cadAdapter: the `cad` task (a `t3d-cad-steps/1` program → one exact solid, tessellated once per
// LOD) on build123d, a Python with build123d installed (default ~/.ts23d/cad/bin/python from
// `t3d setup tools`, else `python3`). `cadToolAdapter` is the shared body: freecad-adapter.ts runs
// the same examples/cad scripts in `freecadcmd`. Contract `t3d-cad/1`: the job dir holds the
// program and import files by sha256 and job.json; the job writes out.glb (nodes lod0..2) and,
// last, report.json (`t3d-cad-report/1`). A report naming a step that failed is T3D_CAD_KERNEL;
// anything else that goes wrong is T3D_NEURAL_FAILED with a fix. The model id carries the kernel
// version (OCCT included) and the scripts' sha256, so an upgrade or a script edit is a cache miss;
// the bytes hashed are the bytes run (copied into each job's directory), so an edit after the
// probe cannot run under the old hash. report.json is read only under the output cap.
// One process per job for now (ADR 018 asks for one per `neural run`: build123d's import costs
// about 1.5 s a job).

import { type NeuralOutput, Ts23dError } from '../core/index.ts';
import {
  inputsOf,
  type NeuralAdapter,
  type NeuralModelInfo,
  pickModel,
  taskResult,
} from './adapter.ts';
import {
  CAD_JOB_ENTRY,
  CAD_JOB_JSON,
  CAD_JOB_SCRIPTS,
  type CadBackend,
  type CadScripts,
  cadJobArgs,
  cadScriptsDir,
  readCadScripts,
} from './cad-scripts.ts';
import { CAD_STEPS_CONTRACT } from './cad-steps.ts';
import {
  checkProc,
  nodeExec,
  probeVersion,
  readOutput,
  type ToolExec,
  toolModel,
  withWorkdir,
  writeBytes,
} from './tool-spawn.ts';
import { DEFAULT_MAX_BYTES, failed } from './wire.ts';

export const CAD_JOB_CONTRACT = 't3d-cad/1';
/** The build123d release the scripts are tested on (examples/cad/requirements.lock). */
export const BUILD123D_VERSION = '0.14.0';

export interface CadAdapterOptions {
  /** A Python with build123d (cadAdapter) or `freecadcmd` (freecadAdapter). */
  readonly exe?: string;
  /** Directory holding ts23d_cad_job.py; default $T3D_CAD_SCRIPTS, else examples/cad of a checkout. */
  readonly scriptsDir?: string;
  /** One job, ms. Default 300 000. */
  readonly timeoutMs?: number;
  /** Largest output file, bytes. Default 64 MB. */
  readonly maxBytes?: number;
  readonly exec?: ToolExec;
}

export interface CadToolSpec {
  readonly backend: CadBackend;
  /** Executables to try when none is given: the first that exists, else the last (a PATH name).
   *  Resolved on first use, so the library imports where there is no file system. */
  readonly exes: () => Promise<readonly string[]>;
  readonly versionArgs: readonly string[];
  /** Captures the version, OCCT included. */
  readonly versionRe: RegExp;
  readonly licence: string;
  /** What `t3d setup tools` (or a hint) does about a missing tool. */
  readonly setup: string;
}

const EXT: Readonly<Record<string, string>> = {
  'application/json': 'json',
  'model/step': 'step',
  'application/step': 'step',
  'model/iges': 'iges',
  'application/iges': 'iges',
  'application/x-fcstd': 'fcstd',
  'application/vnd.freecad.fcstd': 'fcstd',
};

interface Report {
  readonly ok?: unknown;
  readonly error?: { readonly step?: unknown; readonly op?: unknown; readonly message?: unknown };
}

/** $TS23D_HOME (default ~/.ts23d; a leading `~/` is the home directory, as `t3d doctor` reads it)
 *  joined with `rel`, absolute. */
export async function tierFile(rel: string): Promise<string> {
  const { homedir } = await import('node:os');
  const { join, resolve } = await import('node:path');
  const env = globalThis.process?.env['TS23D_HOME'] || join(homedir(), '.ts23d');
  const home = env === '~' ? homedir() : env.startsWith('~/') ? join(homedir(), env.slice(2)) : env;
  return join(resolve(home), rel);
}

async function firstExe(list: readonly string[]): Promise<string> {
  const { access } = await import('node:fs/promises');
  for (const exe of list.slice(0, -1))
    if (
      await access(exe).then(
        () => true,
        () => false,
      )
    )
      return exe;
  return list.at(-1) ?? '';
}

export function cadToolAdapter(spec: CadToolSpec, o: CadAdapterOptions = {}): NeuralAdapter {
  const exec = o.exec ?? nodeExec;
  const timeoutMs = o.timeoutMs ?? 300_000;
  const maxBytes = o.maxBytes ?? DEFAULT_MAX_BYTES;
  const id = `cad:${spec.backend}`;
  let exe: Promise<string> | undefined;
  const exeOf = (): Promise<string> => {
    exe ??= o.exe === undefined ? spec.exes().then(firstExe) : Promise.resolve(o.exe);
    return exe;
  };
  const call = async (args: readonly string[], cwd?: string, ms = timeoutMs) => ({
    tool: spec.backend,
    exe: await exeOf(),
    args,
    exec,
    timeoutMs: ms,
    maxBytes: 1 << 20,
    ...(cwd ? { cwd } : {}),
  });
  const missing = (where: string): never =>
    failed(
      `${spec.backend} not found at '${where}'`,
      `${spec.setup}, or pass exe: '/path/to/${spec.backend === 'freecad' ? 'freecadcmd' : 'python'}' to the adapter`,
    );

  // The probe: the model (kernel version + scripts' sha256) and the very script bytes it hashed.
  type Probe = { readonly models: readonly NeuralModelInfo[]; readonly scripts: CadScripts };
  let probed: Promise<Probe> | undefined;
  const probe = (): Promise<Probe> => {
    probed ??= (async () => {
      const scripts = await readCadScripts(await cadScriptsDir(o.scriptsDir), spec.backend);
      const c = await call(spec.versionArgs, undefined, 120_000);
      const proc = await exec(c.exe, c.args, c);
      if (proc.missing) missing(c.exe);
      const version = await probeVersion({ ...c, exec: async () => proc }, spec.versionRe);
      const scriptSha256 = scripts.sha256;
      const tool = { name: spec.backend, version, licence: spec.licence, scriptSha256 };
      const short = version.split(/\s+/)[0] ?? version;
      const id = `cad:${spec.backend}@${short}+${scriptSha256.slice(0, 12)}`;
      return { models: [toolModel(id, 'cad', tool)], scripts };
    })();
    probed.catch(() => {
      probed = undefined;
    });
    return probed;
  };
  const models = async (): Promise<readonly NeuralModelInfo[]> => (await probe()).models;

  return {
    id,
    tasks: ['cad'],
    models,
    async run(job) {
      const { models: list, scripts } = await probe();
      const model = pickModel(id, list, job.task, job.model);
      const r = job.request as unknown as Readonly<Record<string, unknown>>;
      return withWorkdir(async (work) => {
        const { mkdir } = await import('node:fs/promises');
        const dir = `${work}/${CAD_JOB_SCRIPTS}`;
        await mkdir(dir);
        for (const [name, bytes] of scripts.files) await writeBytes(`${dir}/${name}`, bytes);
        const names: Record<string, string> = {};
        for (const i of inputsOf(job.task, job.request)) {
          const bytes = job.inputs?.get(i.sha256);
          if (!bytes) continue;
          const ext = EXT[i.mime];
          if (!ext)
            failed(
              `cad input ${i.sha256.slice(0, 12)}… is ${i.mime}`,
              'give import files as model/step, model/iges or application/x-fcstd',
            );
          names[i.sha256] = `in-${i.sha256.slice(0, 16)}.${ext}`;
          await writeBytes(`${work}/${names[i.sha256]}`, bytes);
        }
        const program = (r['program'] as { sha256: string }).sha256;
        const files = ((r['files'] ?? []) as { sha256: string }[]).map((f) => f.sha256);
        const spec2 = {
          contract: CAD_JOB_CONTRACT,
          steps: CAD_STEPS_CONTRACT,
          backend: spec.backend,
          program: names[program],
          files: Object.fromEntries(files.map((s) => [s, names[s]])),
          output: r['output'],
          tolerance: r['tolerance'],
        };
        await writeBytes(`${work}/${CAD_JOB_JSON}`, JSON.stringify(spec2));
        const args = cadJobArgs(spec.backend, CAD_JOB_ENTRY, CAD_JOB_JSON);
        const c = await call(args, work);
        const proc = await exec(c.exe, args, c);
        if (proc.missing) missing(c.exe);
        const { bytes: reportBytes, report } = await readReport(work, maxBytes);
        const err = report?.error;
        if (report && report.ok !== true && typeof err?.step === 'number')
          throw new Ts23dError('T3D_CAD_KERNEL', {
            cause: `cad step ${err.step} (${String(err.op)}) on ${spec.backend}: ${String(err.message)}`,
            fix: `fix step ${err.step}: a fillet or chamfer below the adjacent edge length, a boolean split in two, a selector that matches; or gate it with upTo`,
          });
        checkProc(
          c,
          proc,
          report === undefined
            ? `cad job wrote no report.json`
            : report.ok === true
              ? undefined
              : `cad job: ${String(err?.message ?? 'report says not ok')}`,
        );
        const outputs: NeuralOutput[] = [
          {
            bytes: await readOutput(`${work}/out.glb`, maxBytes, 'cad'),
            mime: 'model/gltf-binary',
          },
          { bytes: reportBytes, mime: 'application/json' },
        ];
        return {
          result: taskResult(job.task, outputs),
          model,
          server: `${spec.backend} ${model.tool?.version ?? ''}`.trim(),
        };
      });
    },
  };
}

/** build123d (OpenCascade through the OCP wheels): the primary `cad` adapter (ADR 018). */
export function cadAdapter(o: CadAdapterOptions = {}): NeuralAdapter {
  return cadToolAdapter(
    {
      backend: 'build123d',
      exes: async () => [await tierFile('cad/bin/python'), 'python3'],
      versionArgs: [
        '-I',
        '-c',
        "import build123d, OCP; print('build123d', build123d.__version__, 'OCP', OCP.__version__)",
      ],
      versionRe: /build123d (\S+ OCP \S+)/,
      licence: 'Apache-2.0 (build123d); LGPL-2.1-only WITH OCCT-exception-1.0 (OCCT)',
      setup: 'run `t3d setup tools` (installs build123d into ~/.ts23d/cad)',
    },
    o,
  );
}

/** report.json, its size checked against the cap before a byte is read; none when absent. */
async function readReport(
  work: string,
  maxBytes: number,
): Promise<{ readonly bytes: Uint8Array; readonly report?: Report }> {
  const { stat } = await import('node:fs/promises');
  const path = `${work}/report.json`;
  if (!(await stat(path).catch(() => undefined))?.isFile()) return { bytes: new Uint8Array() };
  const bytes = await readOutput(path, maxBytes, 'cad');
  const notObject = { ok: false, error: { message: 'report.json is not a JSON object' } };
  try {
    const r: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return { bytes, report: typeof r === 'object' && r !== null ? (r as Report) : notObject };
  } catch {
    return { bytes, report: notObject };
  }
}
