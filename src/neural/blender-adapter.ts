// blenderAdapter: Blender's data-level tools as tool tasks — `cloth` (cloth sim drape), `rig`
// (Rigify meta-rig → rig on a humanoid armature), `fracture` (Voronoi cells + rigid-body settle),
// `groom` (guide curves on a scalp → child hair curves styled by an op list → lock cards),
// `blender` (an ordered step program, blender-steps.ts: clean, remesh, deform, retopo, UV, bake,
// bind, LODs → one GLB + a report). `stroke` brushes a mesh from numpy, so everything
// runs with `-b` and no viewport (modifiers, remesh, bake, bone heat). Two ways to run the same GPL
// scripts in examples/blender/:
//   mode 'blender' (default): a user's Blender app,
//     blender -b --factory-startup -noaudio -t 1 --python-exit-code 3 --python ts23d_job.py -- job.json
//   mode 'bpy': a Python that has `pip install bpy` (Blender as a module), python -I ts23d_job.py …
// The job dir holds the inputs by sha256, job.json and the report.json the script writes last
// (`{ ok, blender, outputs: [{ file, mime }], error? }`). Supported Blender lines: the LTS ones
// (4.5, 5.2) and the current stable release (5.3); version + script sha256 enter the cache key and
// the record (ADR 014), so an upgrade is a cache miss, never a silent change. The library never
// imports the scripts: it spawns them.

import type { NeuralOutput, NeuralTask } from '../core/index.ts';
import {
  fieldsOf,
  inputsOf,
  type NeuralAdapter,
  type NeuralModelInfo,
  pickModel,
  taskResult,
} from './adapter.ts';
import { blenderJobArgs, blenderScriptsDir } from './blender-scripts.ts';
import { toolExe } from './tool-home.ts';
import { readJobReport } from './tool-report.ts';
import {
  checkProc,
  filesSha256,
  nodeExec,
  probeVersion,
  readOutput,
  type ToolExec,
  toolModel,
  withWorkdir,
  writeBytes,
} from './tool-spawn.ts';
import { DEFAULT_MAX_BYTES, failed } from './wire.ts';

export { blenderJobArgs, defaultScripts } from './blender-scripts.ts';

export const BLENDER_TASKS = [
  'cloth',
  'rig',
  'fracture',
  'groom',
  'blender',
] as const satisfies readonly NeuralTask[];
/** Blender LTS lines the scripts are tested on. */
export const BLENDER_LTS = ['4.5', '5.2'] as const;
/** Every line the adapter accepts: the LTS ones + the stable release the step ops were run on. */
export const BLENDER_LINES = [...BLENDER_LTS, '5.3'] as const;
/** tasks/steps/*.py behind the `blender` task, in hash order (the test compares the directory). */
export const BLENDER_STEP_FILES = [
  '__init__',
  'state',
  'io',
  'clean',
  'unweb',
  'repose',
  'remesh',
  'shell',
  'gates',
  'retopo',
  'build',
  'deform',
  'stroke',
  'stroke_brush',
  'uv',
  'bake',
  'bake_cage',
  'bake_source',
  'fill',
  'bind',
  'rig_source',
  'rigfix',
  'script',
  'review',
  'review_sheet',
  'lods',
] as const;
/** Blender's licence; scripts calling bpy are published GPL-compatible (examples/blender). */
export const BLENDER_LICENCE = 'GPL-2.0-or-later';

/** The Python with bpy that `t3d setup tools` makes, under $TS23D_HOME. */
const BPY_PYTHON = 'venv-bpy/.venv/bin/python';

/** How to get a Blender: `t3d setup tools` installs the bpy module, not the application. */
export const BLENDER_SETUP_FIX = `install Blender ${BLENDER_LTS.at(-1)} LTS (blender.org/download/lts) so \`blender\` is on PATH, or pass exe: '/path/to/blender' to the adapter; without the application run \`t3d setup tools\` (Blender as a Python module) and use blenderAdapter({ mode: 'bpy' })`;

export interface BlenderAdapterOptions {
  /** Blender executable (mode 'blender', default `blender` on PATH) or a Python with bpy installed
   *  (mode 'bpy', default the one `t3d setup tools` made, else `python3`). */
  readonly exe?: string;
  readonly mode?: 'blender' | 'bpy';
  /** Directory holding ts23d_job.py and tasks/; default: examples/blender of a repository
   *  checkout (the npm package does not ship the GPL scripts). */
  readonly scriptsDir?: string;
  /** Accept these major.minor lines too (recorded like any other). */
  readonly allowVersions?: readonly string[];
  /** One job, ms. Default 600 000. */
  readonly timeoutMs?: number;
  /** Largest output file, bytes. Default 64 MB. */
  readonly maxBytes?: number;
  readonly exec?: ToolExec;
}

const EXT: Readonly<Record<string, string>> = {
  'model/gltf-binary': 'glb',
  'image/png': 'png',
  'application/json': 'json',
};

interface Report {
  readonly ok?: unknown;
  readonly error?: unknown;
  readonly outputs?: unknown;
}

export function blenderAdapter(o: BlenderAdapterOptions = {}): NeuralAdapter {
  const mode = o.mode ?? 'blender';
  // One answer for the probe and for every job: the version in the key is this executable's, also
  // when `t3d setup tools` puts another one in place meanwhile.
  let exe: Promise<string> | undefined;
  const exeOf = (): Promise<string> => {
    exe ??=
      mode === 'bpy' ? toolExe(o.exe, BPY_PYTHON, 'python3') : Promise.resolve(o.exe ?? 'blender');
    return exe;
  };
  const exec = o.exec ?? nodeExec;
  const timeoutMs = o.timeoutMs ?? 600_000;
  const maxBytes = o.maxBytes ?? DEFAULT_MAX_BYTES;
  const lines: readonly string[] = [...BLENDER_LINES, ...(o.allowVersions ?? [])];
  const id = `blender:${mode}`;
  const call = async (args: readonly string[], cwd?: string, ms = timeoutMs) => ({
    tool: 'blender',
    exe: await exeOf(),
    args,
    exec,
    timeoutMs: ms,
    maxBytes: 1 << 20,
    setup: BLENDER_SETUP_FIX,
    ...(cwd ? { cwd } : {}),
  });
  const scripts = (): Promise<string> => blenderScriptsDir(o.scriptsDir);
  const scriptsOf = (dir: string, task: string): string[] => [
    `${dir}/ts23d_job.py`,
    `${dir}/tasks/common.py`,
    `${dir}/tasks/${task}.py`,
    ...(task === 'blender' ? BLENDER_STEP_FILES.map((f) => `${dir}/tasks/steps/${f}.py`) : []),
  ];

  let listed: Promise<readonly NeuralModelInfo[]> | undefined;
  const models = (): Promise<readonly NeuralModelInfo[]> => {
    listed ??= (async () => {
      const dir = await scripts(); // before Blender starts: a missing directory needs no launch
      const args =
        mode === 'bpy'
          ? ['-I', '-c', "import bpy; print('Blender', bpy.app.version_string)"]
          : ['--factory-startup', '-noaudio', '--version'];
      const version = await probeVersion(
        await call(args, undefined, 120_000),
        /Blender (\d+\.\d+\.\d+[^\n]*)/,
      );
      const line = /^\d+\.\d+/.exec(version)?.[0] ?? '';
      if (!lines.includes(line))
        failed(
          `Blender ${version} is not a supported line (${lines.join(', ')})`,
          `install Blender ${BLENDER_LTS.at(-1)} LTS (or pip install bpy==${BLENDER_LTS.at(-1)}.*), or pass allowVersions: ['${line}']`,
        );
      const out: NeuralModelInfo[] = [];
      for (const task of BLENDER_TASKS)
        out.push(
          toolModel(`blender-${task}`, task, {
            name: 'blender',
            version,
            licence: BLENDER_LICENCE,
            scriptSha256: await filesSha256(scriptsOf(dir, task), 'blender'),
          }),
        );
      return out;
    })();
    listed.catch(() => {
      listed = exe = undefined;
    });
    return listed;
  };

  return {
    id,
    tasks: BLENDER_TASKS,
    models,
    async run(job) {
      const model = pickModel(id, await models(), job.task, job.model);
      const dir = await scripts();
      // The model's hash names the scripts of the probe: a run on edited ones must not be stored
      // under it (a later run with these very scripts would then reuse the wrong result).
      const sameScripts = async (): Promise<void> => {
        if ((await filesSha256(scriptsOf(dir, job.task), 'blender')) === model.tool?.scriptSha256)
          return;
        listed = undefined;
        failed(
          `the Blender scripts in ${dir} changed while the job was prepared or run`,
          'run it again',
        );
      };
      return withWorkdir(async (work) => {
        const files: Record<string, string> = {};
        for (const i of inputsOf(job.task, job.request)) {
          const bytes = job.inputs?.get(i.sha256);
          if (!bytes) continue;
          const name = `in-${i.sha256.slice(0, 16)}.${EXT[i.mime] ?? 'bin'}`;
          await writeBytes(`${work}/${name}`, bytes);
          files[i.sha256] = name;
        }
        const threads = threadsOf(job.request.params?.['threads']);
        const spec = {
          contract: 't3d-blender/1',
          task: job.task,
          request: fieldsOf(job.request),
          inputs: files,
          threads,
        };
        await writeBytes(`${work}/job.json`, JSON.stringify(spec));
        const entry = `${dir}/ts23d_job.py`;
        const args = blenderJobArgs(mode, entry, `${work}/job.json`, threads);
        const c = await call(args, work);
        await sameScripts();
        const proc = await exec(c.exe, args, c);
        await sameScripts();
        const { report, problem } = await readJobReport<Report>(work, maxBytes, 'blender');
        // A report that says why beats an exit code; no report at all is a failure too.
        checkProc(
          c,
          proc,
          report === undefined
            ? problem
              ? `blender ${job.task}: ${problem}`
              : proc.code === 0
                ? `blender ${job.task} wrote no report.json`
                : undefined
            : report.ok === true
              ? undefined
              : `blender ${job.task}: ${String(report.error ?? 'report says not ok')}`,
        );
        const outputs: NeuralOutput[] = [];
        const list = Array.isArray(report?.outputs)
          ? (report?.outputs as { file?: unknown; mime?: unknown }[])
          : [];
        for (const x of list) {
          const file = String(x?.file ?? '');
          if (!/^[\w.-]+$/.test(file))
            failed(
              `blender report names output '${file}'`,
              'write outputs into the job directory by bare name',
            );
          outputs.push({
            bytes: await readOutput(`${work}/${file}`, maxBytes, 'blender'),
            mime: String(x?.mime ?? ''),
          });
        }
        return {
          result: taskResult(job.task, outputs),
          model,
          server: `blender ${model.tool?.version ?? ''}`.trim(),
        };
      });
    },
  };
}

/** `params.threads`: Blender's thread count for this job; 1 unless asked (0 = every core). */
function threadsOf(v: unknown): number {
  if (v === undefined) return 1;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1024)
    failed(`params.threads is ${String(v)}`, 'pass a whole number of threads (0 = every core)');
  return v as number;
}
