// Test preload: seal ambient entropy. A recipe or module that reaches for Math.random fails its
// test here instead of shipping non-deterministic bytes. Use ctx.rng / createRng(seed).

import { afterAll } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

Math.random = () => {
  throw new Error(
    'T3D_AMBIENT_RANDOM: Math.random is sealed in tests — use ctx.rng or createRng(seed)',
  );
};

// Tests never wait in the machine's resource queue (src/cli/queue): a test that calls the CLI
// in-process must not block behind another agent's render, whatever the shell exports. Queue
// tests set their own mode.
process.env['T3D_QUEUE'] = 'off';

// What tests leave in the system's temp folder goes with the run: most never removed theirs, and a day's
// work left 9,500 folders in /tmp.
const outer = process.env['TMPDIR'];
// (A short name: the path of a socket in it has room for 107 bytes.)
const room = mkdtempSync(join(tmpdir(), 't3-'));
process.env['TMPDIR'] = room;
afterAll(() => {
  rmSync(room, { recursive: true, force: true });
  if (outer === undefined) delete process.env['TMPDIR'];
  else process.env['TMPDIR'] = outer;
});
