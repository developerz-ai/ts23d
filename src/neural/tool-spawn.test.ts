import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signalZero } from './proc-owner.ts';
import { nodeExec, runTool, withWorkdir } from './tool-spawn.ts';

const sh = (script: string, timeoutMs: number, maxBytes = 1024) =>
  nodeExec('sh', ['-c', script], { timeoutMs, maxBytes });

const failing = (cwd?: string) =>
  runTool({
    tool: 'gltfpack',
    exe: 'sh',
    args: ['-c', 'echo broken >&2; exit 2'],
    exec: nodeExec,
    timeoutMs: 10_000,
    maxBytes: 1024,
    ...(cwd ? { cwd } : {}),
  }).catch((e: unknown) => e as Error & { fix: string });

describe('nodeExec: a tool that leaves a process holding its pipes', () => {
  // `setsid` moves the child out of the tool's process group: no group kill reaches it.
  test('over its deadline it still ends at the deadline', async () => {
    // The process left behind lives until this test, which waits for the tool, lets it go; or half a
    // minute, should the test never get there.
    const dir = mkdtempSync(join(tmpdir(), 't3d spawn-'));
    try {
      const holder = 'i=0; while [ -d "$1" ] && [ $i -lt 600 ]; do sleep 0.05; i=$((i+1)); done';
      const script = `setsid sh -c '${holder}' sh "$1" & ${holder}`;
      const p = await nodeExec('sh', ['-c', script, 'sh', dir], { timeoutMs: 200, maxBytes: 1024 });
      expect([p.timedOut, p.code]).toEqual([true, null]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test('finished in time it is a success, not a timeout', async () => {
    const p = await sh('sleep 8 & echo done; exit 0', 6_000);
    expect(p).toEqual({ code: 0, stdout: 'done\n', stderr: '', timedOut: false, missing: false });
  });
});

test('a helper the tool left running ends with it, though it holds no pipe', async () => {
  const p = await sh('sleep 61.125 >/dev/null 2>&1 & echo $!; exit 0', 6_000);
  expect(p.code).toBe(0);
  const pid = Number(p.stdout);
  const alive = (): boolean => {
    if (process.platform !== 'linux') return signalZero(pid); // no /proc: a zombie counts too
    try {
      return /^\d+ \(sleep\) [^Z]/.test(readFileSync(`/proc/${pid}/stat`, 'utf8'));
    } catch {
      return false;
    }
  };
  for (let i = 0; i < 100 && alive(); i++) await Bun.sleep(20);
  expect([pid > 0, alive()]).toEqual([true, false]);
});

test('a chatty tool keeps only the tail of its output', async () => {
  const p = await sh('i=0; while [ $i -lt 4000 ]; do echo "line $i"; i=$((i+1)); done', 20_000, 64);
  expect(p.stdout.endsWith('line 3999\n')).toBe(true);
  expect(p.stdout.length).toBeLessThan(70_000);
});

describe('a failed job directory', () => {
  afterEach(() => {
    delete process.env['T3D_KEEP_JOBS'];
  });

  test('is removed, and the fix names no path that is gone', async () => {
    let dir = '';
    const e = await withWorkdir(async (d) => {
      dir = d;
      const x = await failing(d);
      throw x;
    }).catch((x: unknown) => x as Error & { fix: string });
    expect(existsSync(dir)).toBe(false);
    expect(e.message).toContain('gltfpack exited 2:\nbroken');
    expect(e.fix).toContain('T3D_KEEP_JOBS=1');
    expect(e.fix).not.toContain(dir);
  });

  test('is kept with T3D_KEEP_JOBS=1, and the command in the fix runs there', async () => {
    process.env['T3D_KEEP_JOBS'] = '1';
    let dir = '';
    try {
      const e = await withWorkdir(async (d) => {
        dir = d;
        writeFileSync(join(d, 'in.glb'), 'x');
        throw await failing(d);
      }).catch((x: unknown) => x as Error & { fix: string });
      expect(existsSync(join(dir, 'in.glb'))).toBe(true);
      const again = Bun.spawnSync(['sh', '-c', e.fix.replace('rerun by hand: ', '')]);
      expect([again.exitCode, again.stderr.toString()]).toEqual([2, 'broken\n']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('a job that succeeds leaves nothing behind either way', async () => {
    process.env['T3D_KEEP_JOBS'] = '1';
    expect(existsSync(await withWorkdir(async (d) => d))).toBe(false);
  });
});
