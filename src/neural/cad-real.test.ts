// The CAD job for real: the gated DN100 flange through build123d and through FreeCAD, when they are
// installed under $TS23D_HOME (`t3d setup tools`, examples/cad/README.md); skipped otherwise (CI
// has neither). Checks the triangles per LOD the research measured, a closed and consistently
// wound shell per LOD (welded at 10 µm), deviation within the chord × 1.05 the `cad` QA gate
// allows, an ok report.json the job wrote, and two runs giving the same bytes. `freecadcmd -c`
// evaluates its argument as Python (proved here by a file the code writes), which is how the
// adapter runs the job.

import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Mesh } from '../core/index.ts';
import { type NeuralAdapter, runJob } from './adapter.ts';
import { cadAdapter } from './cad-adapter.ts';
import { FLANGE_STEPS } from './cad-flange.ts';
import { cadRequest } from './cad-steps.ts';
import { freecadAdapter } from './freecad-adapter.ts';
import { readGlb } from './glb-read.ts';
import { scenePrimitives } from './glb-scene.ts';
import { cadOfReport } from './record.ts';
import { sha256Hex } from './sha256.ts';

const home = process.env['TS23D_HOME'] || join(homedir(), '.ts23d');
const python = join(home, 'cad', 'bin', 'python');
const freecadcmd = join(home, 'freecad', 'usr', 'bin', 'freecadcmd');
const imports = (exe: string, args: string[]): boolean =>
  existsSync(exe) && Bun.spawnSync([exe, ...args]).exitCode === 0;
const HAS_BUILD123D = imports(python, ['-I', '-c', 'import build123d']);
const HAS_FREECAD = imports(freecadcmd, ['-c', 'import Part, MeshPart']);
/** qa/cad.ts DEVIATION_SLACK (a tier above /neural, so restated): what a build accepts. */
const DEVIATION_SLACK = 1.05;

const { request, program } = cadRequest({
  seed: 0,
  steps: FLANGE_STEPS,
  output: 'flange',
  maxTriangles: 20_000,
});
const job = { task: 'cad' as const, request, inputs: new Map([[request.program.sha256, program]]) };

/** Directed-edge census welded at 10 µm: open (a→b without b→a) and repeated directed edges. */
function census(m: Mesh): { open: number; repeated: number } {
  const key = (i: number): string =>
    [0, 1, 2].map((k) => Math.round((m.positions[i * 3 + k] ?? 0) * 1e5)).join(',');
  const use = new Map<string, number>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const e = `${key(m.indices[t + j] ?? 0)}>${key(m.indices[t + ((j + 1) % 3)] ?? 0)}`;
      use.set(e, (use.get(e) ?? 0) + 1);
    }
  let open = 0;
  let repeated = 0;
  for (const [e, n] of use) {
    const [a, b] = e.split('>');
    if (!use.has(`${b}>${a}`)) open++;
    if (n > 1) repeated++;
  }
  return { open, repeated };
}

async function check(adapter: NeuralAdapter, tris: readonly number[]): Promise<void> {
  const a = await runJob(adapter, job);
  const b = await runJob(adapter, job);
  expect(sha256Hex(b.result.outputs[0]?.bytes ?? new Uint8Array())).toBe(
    sha256Hex(a.result.outputs[0]?.bytes ?? new Uint8Array()),
  );
  const text = new TextDecoder().decode(a.result.outputs[1]?.bytes);
  expect(JSON.parse(text)).toMatchObject({ contract: 't3d-cad-report/1', ok: true });
  const report = cadOfReport(a.result.outputs[1]?.bytes);
  const prims = scenePrimitives(readGlb(a.result.outputs[0]?.bytes ?? new Uint8Array()));
  (['lod0', 'lod1', 'lod2'] as const).forEach((lod, n) => {
    const parts = prims.filter((p) => p.name === lod || p.name.startsWith(`${lod}_`));
    const count = parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
    const want = tris[n] ?? 0;
    expect([lod, count, report.lods[lod].triangles]).toEqual([lod, want, want]);
    for (const p of parts) expect(census(p.mesh)).toEqual({ open: 0, repeated: 0 });
    // The chord the request asked for, not the report's echo of it: the build checks that one.
    const chord = request.tolerance[lod].chord;
    expect(report.lods[lod].chord).toBe(chord);
    expect(report.lods[lod].deviation).toBeLessThanOrEqual(chord * DEVIATION_SLACK);
  });
}

describe('the CAD job, real kernels', () => {
  test.skipIf(!HAS_BUILD123D)(
    'build123d: the gated flange, 2076 / 804 / 156',
    async () => {
      await check(cadAdapter(), [2076, 804, 156]);
    },
    120_000,
  );

  test.skipIf(!HAS_FREECAD)('freecadcmd -c evaluates its argument as Python', () => {
    const dir = mkdtempSync(join(tmpdir(), 't3d-fc-'));
    try {
      const out = join(dir, 'ran.txt');
      const p = Bun.spawnSync([freecadcmd, '-c', `open(${JSON.stringify(out)}, 'w').write('ran')`]);
      expect(p.exitCode).toBe(0);
      expect(existsSync(out) ? readFileSync(out, 'utf8') : 'not run').toBe('ran');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test.skipIf(!HAS_FREECAD)(
    'FreeCAD: an FCStd whose solid sits in a plain group imports; feature operands stay out',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 't3d-fcstd-'));
      try {
        const file = join(dir, 'grouped.FCStd');
        // Folder ⊃ {Cut(20 mm box − 10 mm box at the corner), the 10 mm tool box}: the cut alone,
        // 8000 − 1000 = 7000 mm³. Taking the folder's own Shape (both) would fill the notch.
        const make = [
          'import FreeCAD',
          "d = FreeCAD.newDocument('g')",
          "big = d.addObject('Part::Box', 'Big'); big.Length = big.Width = big.Height = 20",
          "small = d.addObject('Part::Box', 'Small'); small.Length = small.Width = small.Height = 10",
          "cut = d.addObject('Part::Cut', 'Cut'); cut.Base = big; cut.Tool = small",
          "g = d.addObject('App::DocumentObjectGroup', 'Folder'); g.addObject(cut); g.addObject(small)",
          'd.recompute()',
          `d.saveAs(${JSON.stringify(file)})`,
        ].join('\n');
        // As code, not a file argument; short, since FreeCAD takes a long argument for a file name.
        writeFileSync(join(dir, 'make.py'), make);
        const code = "exec(open('make.py').read())";
        expect(Bun.spawnSync([freecadcmd, '-c', code], { cwd: dir }).exitCode).toBe(0);
        const bytes = new Uint8Array(readFileSync(file));
        const sha = sha256Hex(bytes);
        const { request: r, program: p } = cadRequest({
          seed: 0,
          steps: [{ op: 'import', id: 'part', file: sha }],
          output: 'part',
          maxTriangles: 1000,
          files: [{ sha256: sha, mime: 'application/x-fcstd' }],
        });
        const inputs = new Map([
          [r.program.sha256, p],
          [sha, bytes],
        ]);
        const run = await runJob(freecadAdapter(), { task: 'cad', request: r, inputs });
        const report = JSON.parse(new TextDecoder().decode(run.result.outputs[1]?.bytes)) as {
          lods: { lod0: { solid: { volume: number; solids: number } } };
        };
        expect(report.lods.lod0.solid.solids).toBe(1);
        expect(report.lods.lod0.solid.volume).toBeCloseTo(7e-6, 9);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    120_000,
  );

  test.skipIf(!HAS_FREECAD)(
    'FreeCAD: the same program, 2162 / 804 / 156',
    async () => {
      await check(freecadAdapter(), [2162, 804, 156]);
    },
    120_000,
  );
});
