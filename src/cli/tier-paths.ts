// Where the optional tier lives: $TS23D_HOME (default ~/.ts23d; uninstall = delete the folder) and
// the paths inside it. Its own file, without the library, because the machine queue reads it too
// and `t3d queue status` must answer at once.

import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export interface TierPaths {
  readonly home: string;
  /** uv installed by setup when none is on PATH. */
  readonly bin: string;
  readonly toolsBin: string;
  readonly bpyPython: string;
  readonly materialMaker: string;
  /** The model venv: $TS23D_NEURAL_VENV (an existing one) or <home>/neural/.venv. */
  readonly venv: string;
  readonly python: string;
  /** Local CUDA toolkit and gcc shim sit beside the venv (setup's layout and SETUP.md's). */
  readonly cudaHome: string;
  readonly toolchain: string;
  readonly serverToml: string;
  readonly pidFile: string;
  readonly serverLog: string;
  readonly hfHome: string;
}

/** `~` or `~/x` as a full path (the same rule as neural/tool-home.ts). */
export const expandHome = (p: string): string =>
  p === '~' ? homedir() : p.startsWith('~/') ? join(homedir(), p.slice(2)) : p;

export function tierPaths(env: Readonly<Record<string, string | undefined>>): TierPaths {
  const home = resolve(expandHome(env['TS23D_HOME'] || join(homedir(), '.ts23d')));
  const venv = resolve(expandHome(env['TS23D_NEURAL_VENV'] || join(home, 'neural', '.venv')));
  const neural = join(home, 'neural');
  return {
    home,
    bin: join(home, 'bin'),
    toolsBin: join(home, 'tools', 'bin'),
    bpyPython: join(home, 'venv-bpy', '.venv', 'bin', 'python'),
    materialMaker: join(home, 'tools', 'material-maker'),
    venv,
    python: join(venv, 'bin', 'python'),
    cudaHome: join(dirname(venv), 'cuda-12.4'),
    toolchain: join(dirname(venv), 'toolchain-bin'),
    serverToml: join(neural, 'server.toml'),
    pidFile: join(neural, 'server.pid'),
    serverLog: join(neural, 'server.log'),
    hfHome: resolve(expandHome(env['HF_HOME'] || join(home, 'hf'))),
  };
}
