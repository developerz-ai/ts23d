// The Python of the examples has its own tests, which need uv and models and are not in the gate. What
// is: check_sources.py, on any machine with a python3. It compiles every file, finds names that are
// never defined, and constructs every plug-in, so that none is broken before it starts.

import { afterAll, expect, test } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PYTHON = Bun.which('python3');
const recent =
  PYTHON !== null &&
  Bun.spawnSync([PYTHON, '-I', '-c', 'import tomllib, sys; sys.exit(sys.version_info < (3, 11))'])
    .exitCode === 0;
if (!recent) console.warn('skipped: the check of the Python examples needs python3, 3.11 or newer');

const check = (server: string, folder: string) => {
  const p = Bun.spawnSync([
    PYTHON ?? 'python3',
    '-I',
    '-B',
    join(server, 'check_sources.py'),
    folder,
  ]);
  return { code: p.exitCode, said: `${p.stdout}${p.stderr}` };
};

test.skipIf(!recent)(
  'every Python file defines what it uses, and every plug-in constructs',
  () => {
    const got = check(import.meta.dir, join(import.meta.dir, '..'));
    expect(got).toEqual({ code: 0, said: expect.stringMatching(/^\d+ files\n$/) });
  },
  120_000,
);

const copy = mkdtempSync(join(tmpdir(), 't3d-sources-'));
afterAll(() => rmSync(copy, { recursive: true, force: true }));

test.skipIf(!recent)(
  'a name without its import, a syntax error and a constructor that fails are found',
  () => {
    cpSync(import.meta.dir, copy, {
      recursive: true,
      filter: (from) => !/\.venv|__pycache__/.test(from),
    });
    const godot = join(copy, 'plugins/tool_godot.py');
    const text = readFileSync(godot, 'utf8');
    writeFileSync(godot, text.replace('from plugins._program import Program\n', ''));
    writeFileSync(join(copy, 'broken.py'), 'def f() -> Missing:\n    return None\n');
    writeFileSync(join(copy, 'worse.py'), 'def f(:\n');
    const { code, said } = check(copy, copy);
    expect(code).toBe(1);
    expect(said).toMatch(/tool_godot\.py:\d+: 'Program' is not defined/);
    expect(said).toContain("plug-in 'godot' cannot be constructed: NameError");
    expect(said).toContain("broken.py:1: 'Missing' is not defined");
    expect(said).toContain('worse.py:1:');
  },
  120_000,
);
