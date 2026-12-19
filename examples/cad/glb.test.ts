// examples/cad/glb.py under the system Python (pure Python, no kernel): skipped where there is none.

import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HERE = import.meta.dir;
const PYTHON = Bun.which('python3');

/** Writes a 1 mm × 0.1 m × 0.1 m box centred at x = `at` metres with glb.py; its stderr. */
function box(at: number): { code: number | null; stderr: string; wrote: boolean } {
  const dir = mkdtempSync(join(tmpdir(), 't3d-glb-'));
  try {
    const script = join(dir, 'box.py');
    writeFileSync(
      script,
      [
        'import sys',
        `sys.path.insert(0, ${JSON.stringify(HERE)})`,
        'from glb import write_glb',
        `x0, x1 = ${at} - 0.0005, ${at} + 0.0005`,
        'P = [(x, y, z) for x in (x0, x1) for y in (0, 0.1) for z in (0, 0.1)]',
        'T = [(0,1,3),(0,3,2),(4,6,7),(4,7,5),(0,4,5),(0,5,1),(2,3,7),(2,7,6),(0,2,6),(0,6,4),(1,5,7),(1,7,3)]',
        'N = [(0, 0, 1)] * 8',
        `write_glb(${JSON.stringify(join(dir, 'out.glb'))}, [("lod0", [(None, P, N, T)])])`,
      ].join('\n'),
    );
    const p = Bun.spawnSync([PYTHON ?? 'python3', '-I', script]);
    return {
      code: p.exitCode,
      stderr: p.stderr.toString(),
      wrote: existsSync(join(dir, 'out.glb')),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('glb.py', () => {
  test.skipIf(!PYTHON)('a 1 mm box at x = 100 km loses its sides as float32: refused', () => {
    const r = box(100_000);
    // A refusal is an exit code; null means a signal ended it, not that it refused.
    expect(r.code).not.toBeNull();
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('triangles lose all area as float32');
    expect(r.wrote).toBe(false);
  });

  test.skipIf(!PYTHON)('the same box near the origin is written', () => {
    const r = box(0.5);
    expect([r.code, r.stderr]).toEqual([0, '']);
    expect(r.wrote).toBe(true);
  });
});
