// Where the CAD job scripts live and how each kernel is told to run them: `scriptsDir`, else the
// T3D_CAD_SCRIPTS environment variable, else examples/cad beside this module (a checkout); a
// missing directory says so and names the ways to point at one. Also the script files each
// backend's model id hashes (read once: `readCadScripts`, the bytes a job then runs) and the
// argument list that runs the entry (ts23d_cad_job.py). The library never imports the scripts: it
// spawns them.

import { readScripts, type ToolScripts } from './tool-scripts.ts';
import { failed } from './wire.ts';

export type CadBackend = 'build123d' | 'freecad';

/** How to point at the scripts when the default place has none. */
export const CAD_SCRIPTS_FIX =
  'set T3D_CAD_SCRIPTS to an examples/cad directory (clone https://github.com/developerz-ai/ts23d), or pass scriptsDir to cadAdapter() / freecadAdapter()';

/** Every script a backend's job runs, in hash order: the model id changes when any byte does. */
export const CAD_SCRIPT_FILES = [
  'ts23d_cad_job.py',
  'program.py',
  'cad_select.py',
  'tessellate.py',
  'glb.py',
] as const;

export const cadScriptFiles = (dir: string, backend: CadBackend): string[] => [
  ...CAD_SCRIPT_FILES.map((f) => `${dir}/${f}`),
  `${dir}/backend_${backend}.py`,
];

/** Where a job's directory holds the scripts (copied there) and the job, relative to it: the job
 *  runs with the job directory as its working directory. */
export const CAD_JOB_SCRIPTS = 'scripts';
export const CAD_JOB_ENTRY = `${CAD_JOB_SCRIPTS}/ts23d_cad_job.py`;
export const CAD_JOB_JSON = 'job.json';

/** Arguments that run the entry on `jobJson`: a Python runs the file isolated (-I, the entry puts
 *  its own directory on sys.path). `freecadcmd -c` is console mode; its one positional argument,
 *  when it is no existing file, FreeCAD runs as Python (exit 1 on an exception; a `.py` file
 *  argument instead runs as a module, then waits at the console). FreeCAD first tests the argument
 *  as a path, so a '/'-separated part of 255+ bytes makes it a "file" that is never run, with exit
 *  0: refused here. Paths relative to the job directory keep the code short. */
export function cadJobArgs(backend: CadBackend, entry: string, jobJson: string): string[] {
  if (backend === 'build123d') return ['-I', entry, jobJson];
  const q = (s: string): string => JSON.stringify(s);
  const code = `import runpy, sys; sys.argv = [${q(entry)}, ${q(jobJson)}]; runpy.run_path(${q(entry)}, run_name='__main__')`;
  const long = code.split('/').find((part) => new TextEncoder().encode(part).length > 254);
  if (long !== undefined)
    failed(
      `the freecadcmd job code has a ${long.length}-character path part, which FreeCAD would take for a file name and not run`,
      'run the job with paths relative to the job directory (CAD_JOB_ENTRY, CAD_JOB_JSON)',
    );
  return ['-c', code];
}

/** examples/cad of this package (ts23d_cad_job.py + backends); absent in an npm install. */
export async function defaultCadScripts(): Promise<string> {
  const { fileURLToPath } = await import('node:url');
  return fileURLToPath(new URL('../../examples/cad/', import.meta.url));
}

/** The scripts directory to use, absolute: `given`, else $T3D_CAD_SCRIPTS, else this checkout's
 *  examples/cad; refuses one without ts23d_cad_job.py. */
export async function cadScriptsDir(given?: string): Promise<string> {
  const { access } = await import('node:fs/promises');
  const { resolve } = await import('node:path');
  const env = globalThis.process?.env['T3D_CAD_SCRIPTS'] || undefined;
  const named = given ?? env;
  const dir = resolve(named ?? (await defaultCadScripts()));
  const found = await access(`${dir}/ts23d_cad_job.py`).then(
    () => true,
    () => false,
  );
  if (!found)
    failed(
      `the CAD job scripts are not at ${dir} (no ts23d_cad_job.py)`,
      named === undefined
        ? CAD_SCRIPTS_FIX
        : `point ${given === undefined ? 'T3D_CAD_SCRIPTS' : 'scriptsDir'} at a directory holding ts23d_cad_job.py: examples/cad of a ts23d checkout`,
    );
  return dir;
}

/** The scripts a backend runs, read once: their bytes and the sha256 of them in hash order. */
export const readCadScripts = (dir: string, backend: CadBackend): Promise<ToolScripts> =>
  readScripts(
    dir,
    cadScriptFiles(dir, backend).map((path) => path.slice(dir.length + 1)),
    'cad',
    CAD_SCRIPTS_FIX,
  );
