// A command the CLI names must start when it is pasted into a shell: a project has no `t3d` on its
// PATH, only `bun run t3d`. Words about t3d, which are not commands, stay as they are.

import { expect, it } from 'bun:test';
import { t3d } from './fixture-run.ts';
import { runnable } from './runnable.ts';

it('every command in a fix is one that runs in a project', () => {
  for (const [said, runs] of [
    ['t3d setup tools', 'bun run t3d setup tools'],
    [
      'run `t3d doctor`, then t3d build a.ts',
      'run `bun run t3d doctor`, then bun run t3d build a.ts',
    ],
    ['(t3d queue status shows who runs)', '(bun run t3d queue status shows who runs)'],
    ['t3d --help lists them', 'bun run t3d --help lists them'],
  ] as const)
    expect(runnable(said)).toBe(runs);
});

it('leaves what runs already, and what is no command', () => {
  for (const same of [
    'bun run t3d build a.ts',
    'claude mcp add ts23d -- bunx -p @developerz.ai/ts23d t3d mcp',
    'the files t3d reads and writes',
    'another t3d build-like run', // a longer word
    't3d queue: waiting',
    'node_modules/.bin/t3d build a.ts',
  ])
    expect(runnable(same)).toBe(same);
});

it('a mistyped flag, a missing recipe and the help name lines that can be pasted', async () => {
  const typo = await t3d('build', 'recipes/crate/crate.ts', '--no-shoot');
  expect(typo.stderr).toContain('did you mean --no-shot? bun run t3d build recipes/crate/crate.ts');
  const json = await t3d('build', 'recipes/crate/crate.ts', '--no-shoot', '--json');
  expect((JSON.parse(json.stdout) as { error: { fix: string } }).error.fix).toContain(
    '(bun run t3d build --help lists them)',
  );
  const lost = await t3d('build', 'nowhere/crate.ts', '--no-shot', '--sheet', 'none');
  expect(lost.stderr).not.toMatch(/(?<!bun run )t3d (build|list)/);
  expect((await t3d('new', '--help')).stdout).toMatch(/^usage: bun run t3d new <name>/);
});
