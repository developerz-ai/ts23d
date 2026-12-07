import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CAD_SCRIPT_FILES,
  CAD_SCRIPTS_FIX,
  cadJobArgs,
  cadScriptFiles,
  cadScriptsDir,
  defaultCadScripts,
} from './cad-scripts.ts';

describe('where the CAD scripts are', () => {
  test('a given directory without the entry is refused; so is a T3D_CAD_SCRIPTS one', async () => {
    const e = await cadScriptsDir('/nonexistent/cad').catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_NEURAL_FAILED');
    expect((e as { fix: string }).fix).toContain('scriptsDir');
    const was = process.env['T3D_CAD_SCRIPTS'];
    process.env['T3D_CAD_SCRIPTS'] = '/nonexistent/env-cad';
    try {
      const e2 = await cadScriptsDir().catch((x: unknown) => x);
      expect(String(e2)).toContain('/nonexistent/env-cad');
      expect((e2 as { fix: string }).fix).toContain('T3D_CAD_SCRIPTS');
    } finally {
      if (was === undefined) delete process.env['T3D_CAD_SCRIPTS'];
      else process.env['T3D_CAD_SCRIPTS'] = was;
    }
    expect(CAD_SCRIPTS_FIX).toContain('T3D_CAD_SCRIPTS');
  });

  test('a directory with the entry is used; this checkout has them at the default place', async () => {
    const dir = mkdtempSync(join(tmpdir(), 't3d-cad-'));
    writeFileSync(join(dir, 'ts23d_cad_job.py'), '# job\n');
    expect(await cadScriptsDir(`${dir}/`)).toBe(dir);
    rmSync(dir, { recursive: true, force: true });
    expect(await cadScriptsDir()).toBe((await defaultCadScripts()).replace(/\/+$/, ''));
  });

  test('every .py in examples/cad is hashed into both model ids', async () => {
    const dir = await defaultCadScripts();
    const py = readdirSync(dir).filter((f) => f.endsWith('.py'));
    const hashed = new Set([
      ...cadScriptFiles(dir, 'build123d'),
      ...cadScriptFiles(dir, 'freecad'),
    ]);
    expect(py.map((f) => `${dir.replace(/\/+$/, '')}/${f}`).sort()).toEqual(
      [...hashed].map((f) => f.replace('//', '/')).sort(),
    );
    expect(cadScriptFiles('/s', 'freecad')).toEqual([
      ...CAD_SCRIPT_FILES.map((f) => `/s/${f}`),
      '/s/backend_freecad.py',
    ]);
  });

  test('a Python runs the entry isolated; freecadcmd runs it as code', () => {
    expect(cadJobArgs('build123d', '/s/ts23d_cad_job.py', '/w/job.json')).toEqual([
      '-I',
      '/s/ts23d_cad_job.py',
      '/w/job.json',
    ]);
    const [flag, code] = cadJobArgs('freecad', '/s/ts23d_cad_job.py', '/w/job.json');
    expect(flag).toBe('-c');
    expect(code).toContain(`sys.argv = ["/s/ts23d_cad_job.py", "/w/job.json"]`);
    expect(code).toContain(`runpy.run_path("/s/ts23d_cad_job.py", run_name='__main__')`);
  });
});
