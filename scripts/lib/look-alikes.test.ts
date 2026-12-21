// The guard against running an unrelated npm package in place of an installed tool.

import { expect, it } from 'bun:test';
import { lookAlikes } from './look-alikes.ts';

const at = (text: string): number[] => lookAlikes({ file: 'x', text }).map((v) => v.line);

it.each([
  'bunx biome check .',
  "['bunx', 'tsc', '-p', 'x']",
  'bun x --no-install lefthook install',
])('refuses %s', (line) => {
  expect(at(`ok\n${line}`)).toEqual([2]);
});

it('allows the installed binary, a script, and a scoped or pinned package', () => {
  for (const line of [
    'node_modules/.bin/biome check',
    'bun run lint',
    'bunx -p @developerz.ai/ts23d t3d build',
    'bunx @biomejs/biome check',
    'bunx tsc@7.0.2',
  ])
    expect(at(line)).toEqual([]);
});
