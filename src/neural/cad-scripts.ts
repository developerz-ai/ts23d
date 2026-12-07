// Where the CAD job scripts live and how each kernel is told to run them: `scriptsDir`, else the
// T3D_CAD_SCRIPTS environment variable, else examples/cad beside this module (a checkout); a
// missing directory says so and names the ways to point at one. Also the script files each
// backend's model id hashes and the argument list that runs the entry (ts23d_cad_job.py). The
// library never imports the scripts: it spawns them.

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

/** Arguments that run the entry on `jobJson`: a Python runs the file isolated (-I, the entry puts
 *  its own directory on sys.path); `freecadcmd` takes code with -c (a file argument it would open
 *  as a document), which runs the entry as __main__ with the job as its argument. */
export function cadJobArgs(backend: CadBackend, entry: string, jobJson: string): string[] {
  if (backend === 'build123d') return ['-I', entry, jobJson];
  const q = (s: string): string => JSON.stringify(s);
  return [
    '-c',
    `import runpy, sys; sys.argv = [${q(entry)}, ${q(jobJson)}]; runpy.run_path(${q(entry)}, run_name='__main__')`,
  ];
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
