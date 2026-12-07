// `t3d doctor`'s CAD lines: build123d in the setup venv ($TS23D_HOME/cad, `t3d setup tools`) and the
// libGL.so.1 its OCP wheel loads even in the novtk build (ADR 018), and FreeCAD's `freecadcmd`
// (the extracted AppImage under $TS23D_HOME/freecad, else PATH; a hint, setup does not install it).
// Both are optional: they only feed `t3d neural run` for `cad` jobs.

import { join } from 'node:path';
import { BUILD123D_VERSION, FREECAD_VERSION } from '../neural/index.ts';
import { type Check, firstTool, type Host, refusal, type TierPaths } from './tier-probe.ts';

/** Where distributions put libGL.so.1. */
export const LIBGL_PATHS = [
  '/usr/lib/x86_64-linux-gnu/libGL.so.1',
  '/usr/lib/aarch64-linux-gnu/libGL.so.1',
  '/usr/lib64/libGL.so.1',
  '/usr/lib/libGL.so.1',
] as const;

export const BUILD123D_PROBE = [
  '-I',
  '-c',
  "import build123d, OCP; print('build123d', build123d.__version__, 'OCP', OCP.__version__)",
] as const;

export async function cadChecks(host: Host, p: TierPaths): Promise<Check[]> {
  const python = join(p.home, 'cad', 'bin', 'python');
  const [b123d, freecad] = await Promise.all([
    firstTool(host, [python], BUILD123D_PROBE, /build123d (\S+ OCP \S+)/),
    firstTool(
      host,
      [join(p.home, 'freecad', 'usr', 'bin', 'freecadcmd'), 'freecadcmd'],
      ['--version'],
      /FreeCAD (\d+\.\d+(?:\.\d+)?)/,
    ),
  ]);
  const libgl = host.platform !== 'linux' || LIBGL_PATHS.some((f) => host.exists(f));
  // Where `t3d setup tools` refuses (not Linux), the fix is the by-hand venv, not setup.
  const noSetup = refusal('tools', host.platform);
  const setup = noSetup
    ? `make the venv by hand (examples/cad/README.md): uv venv --python 3.12 ${join(p.home, 'cad')}, then uv pip install --python ${python} -r examples/cad/requirements.lock (${noSetup})`
    : 't3d setup tools';
  const base = { group: 'tools' } as const;
  const build123d: Check = b123d
    ? {
        ...base,
        id: 'build123d',
        status: 'ok',
        detail: `build123d ${b123d.version} (${b123d.exe})`,
      }
    : {
        ...base,
        id: 'build123d',
        status: 'missing',
        detail: `no build123d ${BUILD123D_VERSION} at ${python}${libgl ? '' : '; libGL.so.1 not found'} (cad task)`,
        fix: libgl
          ? setup
          : 'sudo apt-get install libgl1 (the OCP wheel loads libGL.so.1), then t3d setup tools',
      };
  const fc: Check = freecad
    ? {
        ...base,
        id: 'freecad',
        status: 'ok',
        detail: `FreeCAD ${freecad.version} (${freecad.exe})`,
      }
    : {
        ...base,
        id: 'freecad',
        status: 'info',
        detail: `freecadcmd not found (${join(p.home, 'freecad')} or PATH); optional second cad adapter`,
        fix: `extract the FreeCAD ${FREECAD_VERSION} AppImage into ${join(p.home, 'freecad')} (examples/cad/README.md)`,
      };
  return [build123d, fc];
}
