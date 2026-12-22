import { afterEach, describe, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runJob } from './adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { FLANGE_STEPS } from './cad-flange.ts';
import { cadRequest } from './cad-steps.ts';
import { type FakeTool, fakeTool } from './fake-tool.ts';
import { cube } from './fixtures.ts';
import { writeMeshGlb } from './glb-write.ts';
import { makeRecord } from './record.ts';
import { tierFile } from './tool-home.ts';

const { request, program } = cadRequest({
  seed: 0,
  steps: FLANGE_STEPS,
  output: 'flange',
  maxTriangles: 20_000,
});
const job = {
  task: 'cad' as const,
  request,
  inputs: new Map([[request.program.sha256, program]]),
};
const lods = (names: readonly string[]): Uint8Array =>
  writeMeshGlb(names.map((name) => ({ name, mesh: cube() })));
const LOD = { triangles: 12, deviation: 0.0001, chord: 0.0005, angle: 0.5 };
const REPORT_OK = JSON.stringify({
  contract: 't3d-cad-report/1',
  ok: true,
  kernel: 'build123d 0.14.0',
  outputs: ['out.glb'],
  lods: { lod0: LOD, lod1: LOD, lod2: LOD },
});
const VERSION =
  'case "$*" in *build123d.__version__*) echo "build123d 0.14.0 OCP 8.0.1.1"; exit 0;; esac';

let fakes: FakeTool[] = [];
/** A python whose job copies job.json out, writes `glb` as out.glb and `report` as report.json. */
const fake = (report: string, glb = lods(['lod0', 'lod1', 'lod2']), extra = ''): FakeTool => {
  const f = fakeTool('python', '');
  writeFileSync(join(f.dir, 'out.glb'), glb);
  writeFileSync(join(f.dir, 'report.json'), report);
  f.rewrite(
    `${VERSION}\ncp "$PWD/job.json" "$(dirname "$0")/job-seen.json"\ncp "$(dirname "$0")/out.glb" "$PWD/out.glb"\ncp "$(dirname "$0")/report.json" "$PWD/report.json"\n${extra}`,
  );
  fakes.push(f);
  return f;
};

let dirs: string[] = [];
/** A copy of examples/cad, removed after the test whatever happens. */
const scriptsCopy = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 't3d-cad-scripts-'));
  dirs.push(dir);
  cpSync(fileURLToPath(new URL('../../examples/cad/', import.meta.url)), dir, { recursive: true });
  return dir;
};

afterEach(() => {
  for (const f of fakes) f.dispose();
  fakes = [];
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

describe('cadAdapter: failures first', () => {
  test('a report naming step 3 → T3D_CAD_KERNEL naming step 3 and its op', async () => {
    const f = fake(
      JSON.stringify({
        ok: false,
        error: { step: 3, op: 'subtract', message: 'StdFail_NotDone: boolean failed' },
      }),
      lods([]),
      'exit 3',
    );
    const e = await runJob(cadAdapter({ exe: f.exe }), job).catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_CAD_KERNEL');
    expect(String(e)).toContain('cad step 3 (subtract) on build123d: StdFail_NotDone');
    expect((e as { fix?: string }).fix).toContain('step 3');
  });

  test('no Python at the given path → T3D_NEURAL_FAILED naming t3d setup tools', async () => {
    const e = await cadAdapter({ exe: '/nonexistent/python' })
      .models()
      .catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_NEURAL_FAILED');
    expect((e as { fix?: string }).fix).toContain('t3d setup tools');
    expect((e as { fix?: string }).fix).toContain('~/.ts23d/cad');
  });

  test('a GLB without lod2 → T3D_NEURAL_OUTPUT_INVALID', async () => {
    const f = fake(REPORT_OK, lods(['lod0', 'lod1']));
    const e = await runJob(cadAdapter({ exe: f.exe }), job).catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_NEURAL_OUTPUT_INVALID');
    expect(String(e)).toContain("no mesh node named 'lod2'");
  });

  test('a failure outside the steps, and no report at all, are T3D_NEURAL_FAILED', async () => {
    const f = fake(
      JSON.stringify({ ok: false, error: { step: null, message: 'ImportError: libGL.so.1' } }),
      lods([]),
      'exit 3',
    );
    const e = await runJob(cadAdapter({ exe: f.exe }), job).catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_NEURAL_FAILED');
    expect(String(e)).toContain('ImportError: libGL.so.1');
    f.rewrite(VERSION);
    const e2 = await runJob(cadAdapter({ exe: f.exe }), job).catch((x: unknown) => x);
    expect(String(e2)).toContain('wrote no report.json');
  });

  test('an import file of an unknown type is refused before the kernel runs', async () => {
    const f = fake(REPORT_OK);
    const file = new TextEncoder().encode('solid');
    const { request: r, program: p } = cadRequest({
      seed: 0,
      steps: [{ op: 'import', id: 'part', file: '0'.repeat(64) }],
      output: 'part',
      maxTriangles: 100,
      files: [{ sha256: '0'.repeat(64), mime: 'model/stl' }],
    });
    const inputs = new Map([
      [r.program.sha256, p],
      ['0'.repeat(64), file],
    ]);
    const e = await cadAdapter({ exe: f.exe })
      .run({ task: 'cad', request: r, inputs })
      .catch((x: unknown) => x);
    expect(String(e)).toContain('is model/stl');
  });

  test('a job runs the script bytes its model id hashed, not an edit made after the probe', async () => {
    const f = fake(
      REPORT_OK,
      undefined,
      'cp "$PWD/scripts/tessellate.py" "$(dirname "$0")/tess-run.py"',
    );
    const dir = scriptsCopy();
    const hashed = readFileSync(join(dir, 'tessellate.py'), 'utf8');
    const adapter = cadAdapter({ exe: f.exe, scriptsDir: dir });
    const id = (await adapter.models())[0]?.id;
    writeFileSync(join(dir, 'tessellate.py'), `${hashed}# edited after the probe\n`);
    const run = await runJob(adapter, job);
    expect(run.model.id).toBe(id ?? '');
    expect(readFileSync(join(f.dir, 'tess-run.py'), 'utf8')).toBe(hashed);
  });

  test('a report.json over maxBytes is refused before it is read, on a failed job too', async () => {
    const huge = JSON.stringify({ ok: false, error: { message: 'x'.repeat(4096) } });
    const f = fake(huge, lods([]), 'exit 3');
    const e = await runJob(cadAdapter({ exe: f.exe, maxBytes: 1024 }), job).catch(
      (x: unknown) => x,
    );
    expect(String(e)).toContain('T3D_NEURAL_FAILED');
    expect(String(e)).toMatch(/report\.json is \d+ bytes, cap 1024/);
  });

  test('a report that is JSON null is a refusal with a reason, not a TypeError', async () => {
    const f = fake('null', lods([]), 'exit 3');
    const e = await runJob(cadAdapter({ exe: f.exe }), job).catch((x: unknown) => x);
    expect(String(e)).toContain('T3D_NEURAL_FAILED');
    expect(String(e)).toContain('not a JSON object');
  });

  test('TS23D_HOME=~/tools resolves under the home directory, as t3d doctor reads it', async () => {
    const was = process.env['TS23D_HOME'];
    process.env['TS23D_HOME'] = '~/tools';
    try {
      expect(await tierFile('cad/bin/python')).toBe(
        join(homedir(), 'tools', 'cad', 'bin', 'python'),
      );
    } finally {
      if (was === undefined) delete process.env['TS23D_HOME'];
      else process.env['TS23D_HOME'] = was;
    }
  });
});

describe('cadAdapter: a job', () => {
  test('job.json carries the program by file, the output, the tolerances; two outputs', async () => {
    const f = fake(REPORT_OK);
    const run = await runJob(cadAdapter({ exe: f.exe }), job);
    expect(run.result.outputs.map((o) => o.mime)).toEqual([
      'model/gltf-binary',
      'application/json',
    ]);
    expect(run.model.id).toMatch(/^cad:build123d@0\.14\.0\+[0-9a-f]{12}$/);
    expect(run.model.tool?.version).toBe('0.14.0 OCP 8.0.1.1');
    const seen = JSON.parse(readFileSync(join(f.dir, 'job-seen.json'), 'utf8'));
    expect(seen).toMatchObject({
      contract: 't3d-cad/1',
      backend: 'build123d',
      output: 'flange',
      program: `in-${request.program.sha256.slice(0, 16)}.json`,
      tolerance: request.tolerance,
      files: {},
    });
    expect(f.calls().at(-1)).toBe('-I scripts/ts23d_cad_job.py job.json');
    const record = makeRecord({
      key: 'a'.repeat(64),
      requestKey: 'b'.repeat(64),
      task: 'cad',
      adapter: 'cad:build123d',
      request,
      run,
    });
    expect(record.cad).toEqual({
      kernel: 'build123d 0.14.0',
      lods: { lod0: LOD, lod1: LOD, lod2: LOD },
    });
  });

  test('the model id changes when any script byte changes', async () => {
    const f = fake(REPORT_OK);
    const dir = scriptsCopy();
    const id = async (): Promise<string> =>
      ((await cadAdapter({ exe: f.exe, scriptsDir: dir }).models())[0]?.id ?? '') +
      ((await cadAdapter({ exe: f.exe, scriptsDir: dir }).models())[0]?.weightsSha256 ?? '');
    const before = await id();
    expect(await id()).toBe(before);
    writeFileSync(join(dir, 'tessellate.py'), `${readFileSync(join(dir, 'tessellate.py'))} `);
    expect(await id()).not.toBe(before);
  });
});
