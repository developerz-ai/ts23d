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
// The job dir holds the inputs by sha256, a copy of the scripts (the bytes the cache key names,
// tool-scripts.ts), job.json and the report.json the script writes last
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
import { BLENDER_SCRIPTS_FIX, blenderJobArgs, blenderScriptsDir } from './blender-scripts.ts';
import { probedTool, toolExe } from './tool-home.ts';
import { readJobReport } from './tool-report.ts';
import { readScripts, type ToolScripts, writeScripts } from './tool-scripts.ts';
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
  /** The version that ran. */
  readonly blender?: unknown;
  readonly error?: unknown;
  readonly outputs?: unknown;
}

/** A task's scripts in hash order, relative to the scripts directory. */
const scriptsOf = (task: string): string[] => [
  'ts23d_job.py',
  'tasks/common.py',
  `tasks/${task}.py`,
  ...(task === 'blender' ? BLENDER_STEP_FILES.map((f) => `tasks/steps/${f}.py`) : []),
];
/** Makes `tasks` a package of the job's own; no code in it, so not part of the hash. */
const PACKAGE = ['tasks/__init__.py', new Uint8Array()] as const;

export function blenderAdapter(o: BlenderAdapterOptions = {}): NeuralAdapter {
  const mode = o.mode ?? 'blender';
  const exec = o.exec ?? nodeExec;
  const timeoutMs = o.timeoutMs ?? 600_000;
  const maxBytes = o.maxBytes ?? DEFAULT_MAX_BYTES;
  const lines: readonly string[] = [...BLENDER_LINES, ...(o.allowVersions ?? [])];
  const id = `blender:${mode}`;
  const call = (exe: string, args: readonly string[], cwd?: string, ms = timeoutMs) => ({
    tool: 'blender',
    exe,
    args,
    exec,
    timeoutMs: ms,
    maxBytes: 1 << 20,
    setup: BLENDER_SETUP_FIX,
    ...(cwd ? { cwd } : {}),
  });
  // The probe: one model per task (Blender's version + the task's scripts' sha256) and the very
  // script bytes it hashed.
  const program = probedTool(
    'blender',
    async () => (mode === 'bpy' ? toolExe(o.exe, BPY_PYTHON, 'python3') : (o.exe ?? 'blender')),
    async (exe) => {
      const dir = await blenderScriptsDir(o.scriptsDir); // a missing directory needs no launch
      const args =
        mode === 'bpy'
          ? ['-I', '-c', "import bpy; print('Blender', bpy.app.version_string)"]
          : ['--factory-startup', '-noaudio', '--version'];
      const version = await probeVersion(
        call(exe, args, undefined, 120_000),
        /Blender (\d+\.\d+\.\d+[^\n]*)/,
      );
      const line = /^\d+\.\d+/.exec(version)?.[0] ?? '';
      if (!lines.includes(line))
        failed(
          `Blender ${version} is not a supported line (${lines.join(', ')})`,
          `install Blender ${BLENDER_LTS.at(-1)} LTS (or pip install bpy==${BLENDER_LTS.at(-1)}.*), or pass allowVersions: ['${line}']`,
        );
      const models: NeuralModelInfo[] = [];
      const scripts = new Map<NeuralTask, ToolScripts>();
      for (const task of BLENDER_TASKS) {
        const read = await readScripts(dir, scriptsOf(task), 'blender', BLENDER_SCRIPTS_FIX);
        const scriptSha256 = read.sha256;
        const tool = { name: 'blender', version, licence: BLENDER_LICENCE, scriptSha256 };
        models.push(toolModel(`blender-${task}`, task, tool));
        scripts.set(task, read);
      }
      return { models, scripts };
    },
  );

  return {
    id,
    tasks: BLENDER_TASKS,
    models: async () => (await program.fresh()).value.models,
    async run(job) {
      const { exe, value, unchanged } = await program.last();
      const model = pickModel(id, value.models, job.task, job.model);
      return withWorkdir(async (work) => {
        const inputs: Record<string, string> = {};
        for (const i of inputsOf(job.task, job.request)) {
          const bytes = job.inputs?.get(i.sha256);
          if (!bytes) continue;
          const name = `in-${i.sha256.slice(0, 16)}.${EXT[i.mime] ?? 'bin'}`;
          await writeBytes(`${work}/${name}`, bytes);
          inputs[i.sha256] = name;
        }
        const threads = threadsOf(job.request.params?.['threads']);
        const spec = {
          contract: 't3d-blender/1',
          task: job.task,
          request: fieldsOf(job.request),
          inputs,
          threads,
        };
        await writeBytes(`${work}/job.json`, JSON.stringify(spec));
        const files = value.scripts.get(job.task)?.files ?? [];
        await writeScripts(`${work}/scripts`, [PACKAGE, ...files]);
        const entry = `${work}/scripts/ts23d_job.py`;
        const args = blenderJobArgs(mode, entry, `${work}/job.json`, threads);
        const c = call(exe, args, work);
        const proc = await exec(exe, args, c);
        await unchanged();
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
        const version = model.tool?.version ?? '';
        const ran = String(report?.blender ?? version);
        // A bpy upgraded inside the same Python: that program's file did not change.
        if (ran.split(' ')[0] !== version.split(' ')[0])
          failed(
            `blender ${job.task} ran on Blender ${ran}, not on the ${version} its cache key names`,
            'start t3d again: it reads the version once per run',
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
          server: `blender ${version}`.trim(),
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
