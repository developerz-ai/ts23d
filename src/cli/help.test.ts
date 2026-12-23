// Help is short, complete and true: one line per command, every flag named in a command's help is
// one the parser knows, every example is a line that runs, and help never suggests the unscoped
// npm package.

import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { Ts23dError } from '../core/index.ts';
import { parseArgs } from './args.ts';
import { FLAG_HELP } from './flag-help.ts';
import { SWITCHES, VALUED } from './flags.ts';
import { COMMANDS, commandHelp, helpText, metaOf } from './help.ts';

const usageOf = (f: () => unknown): Ts23dError | undefined => {
  try {
    f();
  } catch (e) {
    if (e instanceof Ts23dError) return e;
    throw e;
  }
  return undefined;
};

/** The words of an example line, as a shell splits them. */
const words = (line: string): string[] =>
  (line.match(/"[^"]*"|\S+/g) ?? []).map((w) => w.replaceAll('"', ''));

describe('metaOf', () => {
  it('refuses help on an unknown command and names the closest', () => {
    const e = usageOf(() => metaOf(['help', 'biuld']));
    expect(e?.code).toBe('T3D_CLI_USAGE');
    expect(e?.fix).toContain('t3d build --help');
  });

  it('reads --help / -h / help <cmd> and --version before anything else', () => {
    expect(metaOf(['--help'])).toEqual({ ask: 'help' });
    expect(metaOf(['build', '--help'])).toEqual({ ask: 'help', topic: 'build' });
    expect(metaOf(['help', 'icon'])).toEqual({ ask: 'help', topic: 'icon' });
    expect(metaOf(['build', 'a.ts', '-h'])).toEqual({ ask: 'help', topic: 'build' });
    expect(metaOf(['--version'])).toEqual({ ask: 'version' });
    expect(metaOf(['build', 'a.ts'])).toBeUndefined();
  });
});

describe('the overview', () => {
  const text = helpText();

  it('fits a screen, one line per command, the daily loop first', () => {
    const lines = text.split('\n');
    expect(lines.length).toBeLessThanOrEqual(48);
    expect(lines.filter((l) => l.length > 110)).toEqual([]);
    for (const c of COMMANDS)
      expect(lines.filter((l) => l.startsWith(`  ${c} `)).map((l) => l.split(' ')[2])).toEqual([c]);
    const first = lines.slice(lines.indexOf('daily loop') + 1).slice(0, 5);
    expect(first.map((l) => l.trim().split(' ')[0])).toEqual([
      ...['build', 'shot', 'hero', 'blueprint', 'review'],
    ]);
  });
});

for (const cmd of COMMANDS)
  describe(`t3d ${cmd} --help`, () => {
    const help = commandHelp(cmd);
    const text = helpText(cmd);

    it('has its usage, at least two examples, and no other command’s text', () => {
      expect(text).toStartWith(`usage: bun run t3d ${cmd}`);
      expect(help?.examples.length).toBeGreaterThanOrEqual(2);
      expect(text).not.toContain('daily loop');
      expect(text.split('\n').filter((l) => l.length > 120)).toEqual([]);
    });

    it('names flags the parser knows, and examples that parse on files that exist', () => {
      if (!help?.flags) return;
      const known = [...SWITCHES, ...VALUED];
      expect(help.flags.filter((f) => !known.includes(f))).toEqual([]);
      for (const [line] of help.examples) {
        const argv = words(line).filter((w) => w !== '--watch');
        expect(() => parseArgs([cmd, ...argv])).not.toThrow();
        for (const w of argv)
          if (w.startsWith('recipes/')) expect([w, existsSync(w)]).toEqual([w, true]);
      }
    });
  });

it('every parser flag has a meaning in some command’s help, and none is documented for nobody', () => {
  const global = ['--json', '--help', '-h', '--version', '--no-wait', '--max-wait'];
  const read = new Set(COMMANDS.flatMap((c): readonly string[] => commandHelp(c)?.flags ?? []));
  const parsed = [...SWITCHES, ...VALUED].filter((f) => !global.includes(f));
  expect(parsed.filter((f) => !read.has(f))).toEqual([]);
  expect(Object.keys(FLAG_HELP).filter((f) => !read.has(f) && !global.includes(f))).toEqual([]);
});

it('never prints the unscoped bunx form: it runs another npm package outside a project', () => {
  const all = [helpText(), ...COMMANDS.map((c) => helpText(c))].join('\n');
  expect(all).toContain('requires Bun');
  expect(all.match(/bunx (?!-p @developerz\.ai\/ts23d t3d)[^\n]*/g)).toBeNull();
});
