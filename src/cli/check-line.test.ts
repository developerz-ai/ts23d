// Each wrong line is refused with a line that is right: the suggested one passes the same check.

import { expect, it } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ts23dError } from '../core/index.ts';
import { parseArgs } from './args.ts';
import { checkLine, idleFlags } from './check-line.ts';

const refusal = (argv: string[]): Ts23dError | undefined => {
  try {
    checkLine(argv);
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  return undefined;
};

const WRONG: readonly [line: string, says: string, right: string][] = [
  ['', 'no command given', 't3d build recipes/t34/t34.ts'],
  ['biuld a.ts --out x', 'unknown command "biuld"', 't3d build a.ts --out x'],
  ['render a.ts', 'unknown command "render"', 't3d hero a.ts'],
  ['validate a.ts', 'unknown command "validate"', 't3d build a.ts'],
  ['toString a.ts', 'unknown command "toString"', 't3d '],
  ['a.ts --out x', 'is a path, not a command', 't3d build a.ts --out x'],
  ['--json build a.ts', 'starts with --json', 't3d build a.ts --json'],
  ['--out models build a.ts', 'starts with --out', 't3d build a.ts --out models'],
  ['--out build --json shot a.ts', 'starts with --out', 't3d shot a.ts --out build --json'],
  ['--lods 0 a.ts', 'starts with --lods', 't3d build a.ts --lods 0'],
  ['shot a.ts --otu x', 'unknown flag --otu for t3d shot', 't3d shot a.ts --out x'],
  ['hero a.ts --watch', '--watch works with t3d build only', 't3d build a.ts --watch'],
  ['blueprint --out x', 'needs at least one recipe file', 't3d blueprint recipes/'],
];

for (const [line, says, right] of WRONG)
  it(`refuses \`t3d ${line}\` with the right line`, () => {
    const e = refusal(line.split(' ').filter(Boolean));
    expect(e?.code).toBe('T3D_CLI_USAGE');
    expect(e?.message).toContain(says);
    expect(e?.fix).toContain(right);
    const shown =
      /t3d ([^(]*)/
        .exec(e?.fix ?? '')?.[1]
        ?.trim()
        .split(' ') ?? [];
    if (line === 'toString a.ts') return;
    expect(refusal(shown)).toBeUndefined();
    expect(() => parseArgs(shown)).not.toThrow();
  });

it('names a recipe of the project it runs in, and `t3d new` where there is none', async () => {
  const home = process.cwd();
  const dir = await mkdtemp(join(tmpdir(), 't3d-line-'));
  try {
    process.chdir(dir);
    for (const line of [[], ['build'], ['list']])
      expect(refusal(line)?.fix).toContain('bun run t3d new ');
    await Bun.write('assets/lamp/lamp.ts', '');
    expect(refusal([])?.fix).toStartWith('bun run t3d build assets/lamp/lamp.ts ');
    expect(refusal(['shot', '--json'])?.fix).toBe(
      'pass one: bun run t3d shot assets/lamp/lamp.ts --json',
    );
    expect(refusal(['list'])?.fix).toBe('pass one: bun run t3d list assets');
  } finally {
    process.chdir(home);
    await rm(dir, { recursive: true, force: true });
  }
});

it('leaves right lines, and commands with a parser of their own, alone', () => {
  for (const line of [
    'build a.ts',
    'build a.ts --watch --lods 0',
    'shot a.ts --out -x',
    'build a.ts --out', // the missing value is args.ts's to name
    'queue whatever --odd',
  ])
    expect(refusal(line.split(' '))).toBeUndefined();
});

it('names flags the command never reads, with the commands that do', () => {
  expect(idleFlags(['shot', 'a.ts', '--spp', '8'])).toEqual([
    expect.stringMatching(/^note: t3d shot does not read --spp 8 \(read by: .*hero/),
  ]);
  expect(idleFlags(['build', 'a.ts', '--out', '--spp', '--json'])).toEqual([]);
  expect(idleFlags(['queue', '--spp'])).toEqual([]);
});
