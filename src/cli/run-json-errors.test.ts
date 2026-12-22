// `t3d <command> <bad argument> --json`: every command, including the ones that parse their own
// flags (concept, doctor, setup, server, plan, blender, init, queue), leaves exactly one envelope on
// stdout with ok:false and an error carrying code and fix; nothing else goes to stdout, by any
// route (console.log / info / debug with any number of arguments, or `process.stdout.write`).

import { expect, it } from 'bun:test';
import { capture, t3d } from './fixture-run.ts';

const stdoutOf = async (argv: readonly string[]): Promise<{ code: number; stdout: string }> => {
  // Before a `--`: what follows one belongs to the command `t3d queue run` starts.
  const at = argv.includes('--') ? argv.indexOf('--') : argv.length;
  const line = [...argv.slice(0, at), '--json', ...argv.slice(at)];
  return t3d(...line);
};

it('the harness sees stdout by every route, so a stray line cannot hide', async () => {
  const { stdout } = await capture(async () => {
    console.log('{"ok":false}');
    console.log('two', 'arguments');
    console.info('info');
    console.debug('debug');
    process.stdout.write('write\n');
    process.stdout.write(new TextEncoder().encode('bytes\n'));
    console.error('stderr is not stdout');
  });
  expect(stdout.split('\n')).toEqual([
    '{"ok":false}',
    'two arguments',
    'info',
    'debug',
    'write',
    'bytes',
    '',
  ]);
});

const CASES: readonly (readonly string[])[] = [
  ['concept', 'a.ts', '--variants', '0'],
  ['concept', 'a.ts', '--nope'],
  ['doctor', 'extra'],
  ['setup', 'no-such-profile'],
  ['server', 'nope'],
  ['server', 'status', '--port', 'x'],
  ['plan', 'nope'],
  ['plan', 'check', '--nope'],
  ['blender', 'nope'],
  ['blender', 'review', '--views', 'nope'],
  ['blender', 'session', 'nope'],
  ['init', '--engine', 'nope'],
  ['neural', '--nope'],
  ['tune', '--nope'],
  ['finish', '--nope'],
  ['icon', '--nope'],
  ['build', '--nope'],
  ['queue'],
  ['queue', 'nope'],
  ['queue', 'clear', '--pid', 'x'],
  ['queue', 'run', '--cpu', '0', '--', 'true'],
  ['build', 'a.ts', '--max-wait', 'soon'],
  ['nope'],
  ['--json', 'build', 'a.ts'],
  ['explain'],
  ['explain', 'T3D_NO_SUCH_CODE'],
  ['new'],
  ['new', 'Not Snake'],
  ['mcp', '--nope'],
  ['build', 'a.ts', '--out='],
];

for (const argv of CASES)
  it(`t3d ${argv.join(' ')} --json: one ok:false envelope with error.code and error.fix`, async () => {
    const { code, stdout } = await stdoutOf(argv);
    // One line, newline-terminated, and nothing before or after it.
    expect(stdout.endsWith('\n')).toBe(true);
    const lines = stdout.slice(0, -1).split('\n');
    expect(lines).toHaveLength(1);
    const env = JSON.parse(lines[0] ?? '') as {
      ok: boolean;
      error?: { code?: string; message?: string; fix?: string };
    };
    expect(env.ok).toBe(false);
    expect(env.error?.code).toBe('T3D_CLI_USAGE');
    expect(env.error?.message).toBeTruthy();
    expect(env.error?.fix).toBeTruthy();
    expect(code).toBe(2);
  });
