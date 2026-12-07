import { afterEach, describe, expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runJob } from './adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { FLANGE_STEPS } from './cad-flange.ts';
import { cadRequest } from './cad-steps.ts';
import { type FakeTool, fakeTool } from './fake-tool.ts';
import { cube } from './fixtures.ts';
import { freecadAdapter } from './freecad-adapter.ts';
import { writeMeshGlb } from './glb-write.ts';

const { request, program } = cadRequest({
  seed: 0,
  steps: FLANGE_STEPS,
  output: 'flange',
  maxTriangles: 20_000,
});
const job = { task: 'cad' as const, request, inputs: new Map([[request.program.sha256, program]]) };
const LOD = { triangles: 12, deviation: 0, chord: 0.0005, angle: 0.5 };
const VERSION = 'case "$*" in *FreeCAD.Version*) echo "FreeCAD 26.3.0 OCCT 8.0.2"; exit 0;; esac';

let fakes: FakeTool[] = [];
const fake = (report: string): FakeTool => {
  const f = fakeTool('freecadcmd', '');
  writeFileSync(
    join(f.dir, 'out.glb'),
    writeMeshGlb(['lod0', 'lod1', 'lod2'].map((name) => ({ name, mesh: cube() }))),
  );
  writeFileSync(join(f.dir, 'report.json'), report);
  f.rewrite(
    `${VERSION}\ncp "$(dirname "$0")/out.glb" "$PWD/out.glb"\ncp "$(dirname "$0")/report.json" "$PWD/report.json"`,
  );
  fakes.push(f);
  return f;
};
afterEach(() => {
  for (const f of fakes) f.dispose();
  fakes = [];
});

describe('freecadAdapter', () => {
  test('a failing step is T3D_CAD_KERNEL naming FreeCAD; no freecadcmd names the AppImage', async () => {
    const f = fake(
      JSON.stringify({
        ok: false,
        error: { step: 4, op: 'fillet', message: 'BRep_API: not done' },
      }),
    );
    const e = await runJob(freecadAdapter({ exe: f.exe }), job).catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_CAD_KERNEL');
    expect(String(e)).toContain('cad step 4 (fillet) on freecad: BRep_API: not done');
    const m = await freecadAdapter({ exe: '/nonexistent/freecadcmd' })
      .models()
      .catch((x: unknown) => x);
    expect(String(m)).toContain('T3D_NEURAL_FAILED');
    expect((m as { fix?: string }).fix).toContain('AppImage');
  });

  test('runs the job as -c code with the entry and job.json; its own model id', async () => {
    const report = JSON.stringify({
      ok: true,
      kernel: 'FreeCAD 26.3.0',
      lods: { lod0: LOD, lod1: LOD, lod2: LOD },
    });
    const f = fake(report);
    const run = await runJob(freecadAdapter({ exe: f.exe }), job);
    expect(run.model.id).toMatch(/^cad:freecad@26\.3\.0\+[0-9a-f]{12}$/);
    const last = f.calls().at(-1) ?? '';
    expect(last).toBe(
      `-c import runpy, sys; sys.argv = ["scripts/ts23d_cad_job.py", "job.json"]; runpy.run_path("scripts/ts23d_cad_job.py", run_name='__main__')`,
    );
    const b = fakeTool(
      'python',
      'case "$*" in *build123d.__version__*) echo "build123d 0.14.0 OCP 8"; exit 0;; esac',
    );
    fakes.push(b);
    const other = (await cadAdapter({ exe: b.exe }).models())[0];
    expect(other?.weightsSha256).not.toBe(run.model.weightsSha256);
  });

  test('default executable: $TS23D_HOME/freecad/usr/bin/freecadcmd when it exists', async () => {
    const home = mkdtempSync(join(tmpdir(), 't3d-home-'));
    const bin = join(home, 'freecad', 'usr', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'freecadcmd'), `#!/bin/sh\n${VERSION}\nexit 1\n`);
    chmodSync(join(bin, 'freecadcmd'), 0o755);
    const was = process.env['TS23D_HOME'];
    process.env['TS23D_HOME'] = home;
    try {
      const m = await freecadAdapter().models();
      expect(m[0]?.tool?.version).toBe('26.3.0 OCCT 8.0.2');
    } finally {
      if (was === undefined) delete process.env['TS23D_HOME'];
      else process.env['TS23D_HOME'] = was;
      rmSync(home, { recursive: true, force: true });
    }
  });
});
