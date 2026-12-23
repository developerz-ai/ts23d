import { expect, it } from 'bun:test';
import { closest, shellLine, unknownWord } from './suggest.ts';

it('picks what was meant: a typo, a cut-off word, a short flag', () => {
  const codes = ['T3D_QA_CLOSED', 'T3D_QA_FLOATING_PARTS', 'T3D_QA_GAPS'];
  expect(closest('T3D_QA_FLOATNG', codes)).toBe('T3D_QA_FLOATING_PARTS');
  expect(closest('biuld', ['shot', 'build', 'blueprint'])).toBe('build');
  expect(closest('-o', ['-h', '--out', '--json'])).toBe('--out');
  expect(closest('x', [])).toBe('');
});

it('quotes what a shell would split or expand', () => {
  expect(shellLine(['build', 'my crate/a.ts', "it's.ts", '$HOME/a.ts', 'recipes/t34/t34.ts'])).toBe(
    "bun run t3d build 'my crate/a.ts' 'it'\\''s.ts' '$HOME/a.ts' recipes/t34/t34.ts",
  );
  // A folder named `~` stays that folder when the line is pasted back.
  expect(shellLine(['init', '--dir', '~/models'])).toBe("bun run t3d init --dir '~/models'");
});

it('shows the whole line put right, and lists the known words when they are few', () => {
  const e = unknownWord('flag', '--otu', ['--out', '--json'], ['shot', 'a.ts', '--otu', 'dir']);
  expect(e.code).toBe('T3D_CLI_USAGE');
  expect(e.message).toContain('unknown flag --otu for t3d shot');
  expect(e.fix).toBe('did you mean --out? bun run t3d shot a.ts --out dir   (known: --out --json)');
});
