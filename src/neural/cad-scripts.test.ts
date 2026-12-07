import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CAD_JOB_ENTRY,
  CAD_JOB_JSON,
  CAD_SCRIPT_FILES,
  CAD_SCRIPTS_FIX,
  cadJobArgs,
  cadScriptFiles,
  cadScriptsDir,
  defaultCadScripts,
  readCadScripts,
} from './cad-scripts.ts';
import { sha256Hex } from './sha256.ts';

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
    try {
      writeFileSync(join(dir, 'ts23d_cad_job.py'), '# job\n');
      expect(await cadScriptsDir(`${dir}/`)).toBe(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(await cadScriptsDir()).toBe((await defaultCadScripts()).replace(/\/+$/, ''));
  });

  test('each backend hashes every shared script plus its own backend, and only that', async () => {
    const dir = (await defaultCadScripts()).replace(/\/+$/, '');
    const py = readdirSync(dir).filter((f) => f.endsWith('.py'));
    const shared = py.filter((f) => !f.startsWith('backend_')).sort();
    expect([...CAD_SCRIPT_FILES].sort()).toEqual(shared as (typeof CAD_SCRIPT_FILES)[number][]);
    for (const backend of ['build123d', 'freecad'] as const)
      expect([
        backend,
        cadScriptFiles(dir, backend)
          .map((f) => f.slice(dir.length + 1))
          .sort(),
      ]).toEqual([backend, [...shared, `backend_${backend}.py`].sort()]);
    expect(py.filter((f) => f.startsWith('backend_')).sort()).toEqual([
      'backend_build123d.py',
      'backend_freecad.py',
    ]);
  });

  test('a missing script is refused naming it and where to point; the bytes read are hashed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 't3d-cad-'));
    try {
      for (const f of CAD_SCRIPT_FILES) writeFileSync(join(dir, f), `# ${f}\n`);
      const e = await readCadScripts(dir, 'freecad').catch((x: unknown) => x);
      expect(String(e)).toContain('T3D_NEURAL_FAILED');
      expect(String(e)).toContain('backend_freecad.py is missing');
      expect((e as { fix: string }).fix).toBe(CAD_SCRIPTS_FIX);
      writeFileSync(join(dir, 'backend_freecad.py'), '# fc\n');
      const s = await readCadScripts(dir, 'freecad');
      expect(s.files.map(([n]) => n)).toEqual([...CAD_SCRIPT_FILES, 'backend_freecad.py']);
      const all = s.files.map(([, b]) => new TextDecoder().decode(b)).join('');
      expect(s.sha256).toBe(sha256Hex(new TextEncoder().encode(all)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('freecadcmd code with a path part FreeCAD would take for a file name is refused', () => {
    const e = ((): unknown => {
      try {
        return cadJobArgs('freecad', `${'d'.repeat(240)}/ts23d_cad_job.py`, 'job.json');
      } catch (x) {
        return x;
      }
    })();
    expect(String(e)).toContain('T3D_NEURAL_FAILED');
    expect(String(e)).toContain('path part');
  });

  test('a Python runs the entry isolated; freecadcmd runs it as code, paths relative to the job', () => {
    expect(cadJobArgs('build123d', CAD_JOB_ENTRY, CAD_JOB_JSON)).toEqual([
      '-I',
      'scripts/ts23d_cad_job.py',
      'job.json',
    ]);
    const [flag, code = ''] = cadJobArgs('freecad', CAD_JOB_ENTRY, CAD_JOB_JSON);
    expect(flag).toBe('-c');
    expect(code).toBe(
      `import runpy, sys; sys.argv = ["scripts/ts23d_cad_job.py", "job.json"]; runpy.run_path("scripts/ts23d_cad_job.py", run_name='__main__')`,
    );
    // Short enough that FreeCAD never mistakes it for a file name, wherever the job directory is.
    expect(Math.max(...code.split('/').map((p) => p.length))).toBeLessThan(255);
  });
});
