import { describe, expect, test } from 'bun:test';
import type { ToolProc } from '../neural/index.ts';
import { cadChecks, LIBGL_PATHS } from './doctor-cad.ts';
import { type Host, tierPaths } from './tier-probe.ts';

const HOME = '/home/u/.ts23d';
const done = (stdout: string): ToolProc => ({
  code: 0,
  stdout,
  stderr: '',
  timedOut: false,
  missing: false,
});
const MISSING: ToolProc = { code: null, stdout: '', stderr: '', timedOut: false, missing: true };

/** Commands keyed by exe + first arg; files that exist. */
const host = (
  cmds: Record<string, string>,
  files: readonly string[],
  platform: Host['platform'] = 'linux',
): Host => ({
  env: { TS23D_HOME: HOME },
  platform,
  exec: (exe, args) => {
    const out = cmds[`${exe} ${args[0] ?? ''}`];
    return Promise.resolve(out === undefined ? MISSING : done(out));
  },
  fetch: () => Promise.reject(new Error('offline')),
  exists: (p) => files.includes(p),
});
const check = async (h: Host, id: string) =>
  (await cadChecks(h, tierPaths(h.env))).find((c) => c.id === id);

describe('doctor: CAD kernels', () => {
  test('no build123d and no libGL: the fix installs libgl1 first; FreeCAD is a hint', async () => {
    const h = host({}, []);
    const b = await check(h, 'build123d');
    expect(b?.status).toBe('missing');
    expect(b?.detail).toContain('libGL.so.1 not found');
    expect(b?.fix).toContain('apt-get install libgl1');
    const f = await check(h, 'freecad');
    expect(f?.status).toBe('info');
    expect(f?.fix).toContain(`${HOME}/freecad`);
  });

  test('macOS, build123d absent: the fix is the by-hand venv, never the refused t3d setup tools', async () => {
    const b = await check(host({}, [], 'darwin'), 'build123d');
    expect(b?.status).toBe('missing');
    expect(b?.fix).not.toStartWith('t3d setup tools');
    expect(b?.fix).toContain(`uv venv --python 3.12 ${HOME}/cad`);
    expect(b?.fix).toContain('requirements.lock');
    expect(b?.fix).toContain('t3d setup runs on Linux');
  });

  test('libGL present, build123d absent: the fix is t3d setup tools', async () => {
    const b = await check(host({}, [LIBGL_PATHS[0]]), 'build123d');
    expect(b?.fix).toBe('t3d setup tools');
  });

  test('both installed: versions and where they are', async () => {
    const py = `${HOME}/cad/bin/python`;
    const fc = `${HOME}/freecad/usr/bin/freecadcmd`;
    const h = host(
      {
        [`${py} -I`]: 'build123d 0.14.0 OCP 8.0.1.1\n',
        [`${fc} --version`]: 'FreeCAD 26.3.0 Revision: 20261203\n',
      },
      [py, fc, LIBGL_PATHS[0]],
    );
    expect((await check(h, 'build123d'))?.detail).toBe(`build123d 0.14.0 OCP 8.0.1.1 (${py})`);
    expect((await check(h, 'freecad'))?.detail).toBe(`FreeCAD 26.3.0 (${fc})`);
  });
});
