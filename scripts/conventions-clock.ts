// Conventions rule: no test asks the clock for an upper limit. `performance.now() - t0` measures the
// machine as well as the code, so such a test fails on a busy one and says nothing about the code.
// Work is measured by counting its steps, or in CPU time with room to spare where nothing can be
// counted; a wait is proven by a clock the test moves, or by its own time limit.
// Read from the text, not from types: a local that holds a time or a time that passed is followed by
// its name. `Math.abs(Date.now() - at)` is left alone: it compares two clocks, not a duration.

import type { Source } from './conventions.ts';
import { tsFiles, type Violation } from './lib/files.ts';

const CLOCK = String.raw`(?:performance|Date)\.now\(\)|Bun\.nanoseconds\(\)|process\.hrtime(?:\.bigint)?\([^()]*\)`;
/** Comments, strings and regular expressions: nothing in them runs as this test's code. */
const NO_CODE =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`|(?<=[=(,:!&|?{};[]\s*)\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//g;
const blank = (s: string): string => s.replace(/[^\n]/g, ' ');
/** `text` with blanks for what does not run; an expression in a template does. */
const running = (text: string): string =>
  text.replace(NO_CODE, (s) =>
    s.startsWith('`')
      ? s.replace(/\\[\s\S]|\$\{([^{}]*)\}|[^\n]/g, (c, inner?: string) =>
          inner === undefined ? blank(c) : `  ${running(inner)} `,
        )
      : blank(s),
  );

/** What a local holds: a point in time, or a time that passed. */
type Holds = 'time' | 'elapsed';

/** What an expression is, by the clocks and the locals in it. */
function holds(expression: string, locals: ReadonlyMap<string, Holds>): Holds | undefined {
  const text = expression.replace(/Math\.abs\([^;]*/g, '');
  const names = (kind: Holds): string[] => [...locals].flatMap(([n, k]) => (k === kind ? [n] : []));
  const any = (list: readonly string[]): string =>
    String.raw`(?<![\w$.])(?:${list.join('|')})(?![\w$])`;
  const passed = names('elapsed');
  if (passed.length > 0 && new RegExp(any(passed)).test(text)) return 'elapsed';
  const time = `(?:${[CLOCK, ...(names('time').length > 0 ? [any(names('time'))] : [])].join('|')})`;
  if (new RegExp(String.raw`${time}\s*\)*\s*-(?!-)|-\s*\(*\s*${time}`).test(text)) return 'elapsed';
  // A time alone, or with a number added: what another call makes of it is not known.
  const rest = text.replace(new RegExp(time, 'g'), '0');
  return rest !== text && !/[\w)]\s*\(|[{[]/.test(rest) ? 'time' : undefined;
}

/** The text between the bracket at `open` and the one that closes it. */
function inside(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}

const STEP =
  /\b(?:const|let|var)\s+(\w+)(?:\s*:[^=;]+)?\s*=\s*([^;]*);|(?<![\w$.])expect(?=\()|\bfunction\b[^(]*\(([^()]*)\)|(?:\(([^()]*)\)(?:\s*:[^=(){};]+)?|(?<![\w$.])(\w+))\s*=>/g;
const LIMIT = /^\s*\.\s*(?:toBeLess\w*|not\s*\.\s*toBeGreater\w*)/;

export function clockLimits(s: Source): Violation[] {
  const code = running(s.text);
  const locals = new Map<string, Holds>();
  const found: Violation[] = [];
  STEP.lastIndex = 0;
  for (let m = STEP.exec(code); m; m = STEP.exec(code)) {
    const [, name, value = '', ...taken] = m;
    if (name !== undefined) {
      const what = value.includes('{') ? undefined : holds(value, locals);
      locals.delete(name); // the same name in another test is another local
      if (what) locals.set(name, what);
      // A function's body holds locals and assertions of its own.
      STEP.lastIndex = m.index + m[0].length - value.length - 1;
      continue;
    }
    const parameters = taken.find((p) => p !== undefined);
    if (parameters !== undefined) {
      // Like a new local: from here on the name is another one, though it may come back later.
      for (const p of parameters.match(/\w+/g) ?? []) locals.delete(p);
      continue;
    }
    const open = m.index + m[0].length;
    const asked = inside(code, open);
    if (!LIMIT.test(code.slice(open + asked.length + 2)) || holds(asked, locals) !== 'elapsed')
      continue;
    found.push({
      file: s.file,
      line: code.slice(0, m.index).split('\n').length,
      message: 'a limit on clock time fails when the machine is busy',
      fix: 'work: count its steps (calls, pairs, queued points) and limit the count; where nothing can be counted, CPU time: process.cpuUsage(t0).user with a limit many times the usual · a timeout that must fire: hand the code a clock the test moves, or drop the limit (a run that hangs hits the test’s own)',
    });
  }
  return found;
}

/** Every test of the library and the scripts, but the rule's own. */
export async function clockSources(): Promise<Source[]> {
  const files = [...(await tsFiles('src')), ...(await tsFiles('scripts'))];
  return Promise.all(
    files
      .filter((f) => f.endsWith('.test.ts') && !f.includes('conventions-clock'))
      .map(async (file) => ({ file, text: await Bun.file(file).text() })),
  );
}
