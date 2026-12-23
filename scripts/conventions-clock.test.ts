import { describe, expect, it } from 'bun:test';
import { clockLimits, GATE_LIMIT, shortLimits } from './conventions-clock.ts';

const lines = (text: string) => clockLimits({ file: 'a.test.ts', text }).map((v) => v.line);

describe('clockLimits', () => {
  it('finds an upper limit on clock time, with its line', () => {
    expect(lines('const t0 = 1;\nexpect(performance.now() - t0).toBeLessThan(1000);')).toEqual([2]);
    expect(lines('expect(Date.now() - start).toBeLessThanOrEqual(5)')).toEqual([1]);
    expect(lines('expect(Date.now() - start).not.toBeGreaterThan(5)')).toEqual([1]);
  });

  it('finds it over several rows, and behind the names of locals', () => {
    for (const text of [
      'expect(\n  performance.now() - t0,\n)\n  .toBeLessThan(5);',
      'const elapsed = Date.now() - start; expect(elapsed).toBeLessThan(5)',
      'const took: number = Math.round(performance.now() - t0) / 1000;expect(took).toBeLessThan(5);',
      'const t0 = Bun.nanoseconds();const t1 = Bun.nanoseconds();expect((t1 - t0) / 1e6).toBeLessThan(5);',
      'const a = process.hrtime.bigint();const b = Number(process.hrtime.bigint() - a);const ms = b / 1e6;expect(ms).toBeLessThan(5);',
      'const ms = () => performance.now() - t0; expect(ms()).toBeLessThan(5);',
      `const s = \`took \${expect(Date.now() - start).toBeLessThan(5)}\`;`,
      "it('x', async () => { const t = performance.now(); await run(); const took = performance.now() - t; expect(took).toBeLessThan(5); });",
    ])
      expect(lines(text), text).toHaveLength(1);
  });

  it('reads code alone: a comment, a string and a script in a string assert nothing', () => {
    for (const text of [
      '// const elapsed = Date.now() - start; expect(elapsed).toBeLessThan(5)',
      '/* expect(Date.now() - start)\n .toBeLessThan(5) */',
      "const s = 'expect(Date.now() - start).toBeLessThan(5)';",
      'const s = `\nexpect(Date.now() - start).toBeLessThan(5)`;',
      `const s = \`\\\${expect(Date.now() - start).toBeLessThan(5)}\`;`,
      `const s = \`\${'expect(Date.now() - start).toBeLessThan(5)'}\`;`,
    ])
      expect(lines(text), text).toEqual([]);
    // A quote in a comment or a regular expression opens no string.
    const after = "// it's\nconst r = /['`]/;\nexpect(Date.now() - start).toBeLessThan(5);";
    expect(lines(after)).toEqual([3]);
  });

  it('leaves CPU time, a lower limit, two clocks compared and another test’s local alone', () => {
    for (const text of [
      'expect(process.cpuUsage(t0).user).toBeLessThan(1_000_000);',
      'expect(performance.now() - t0).toBeGreaterThan(40);',
      'expect(performance.now() - t0).not.toBeLessThan(40);',
      'expect(Math.abs(Date.now() - at)).toBeLessThan(60_000);',
      'const took = Date.now() - t0;const other = () => { const took = 3;expect(took).toBeLessThan(5); };',
      'const took = Date.now() - t0;[1].forEach((took) => expect(took).toBeLessThan(5));',
      'const took = Date.now() - t0;[1].forEach(took => expect(took).toBeLessThan(5));',
      'const took = Date.now() - t0;function f(a: number, took = 1) { expect(took).toBeLessThan(5); }',
      'const took = Date.now() - t0;expect(row.took).toBeLessThan(5);',
      'const now = Date.now();expect(note.at).toBeLessThan(now);',
      'const n = count(Date.now());expect(n - 1).toBeLessThan(5);',
    ])
      expect(lines(text), text).toEqual([]);
  });
});

describe('shortLimits', () => {
  const short = (text: string) => shortLimits({ file: 'a.test.ts', text }).map((v) => v.line);

  it('finds a test or hook that stops before the gate would, with its line', () => {
    expect(short("it('a', () => {\n  f();\n}, 60_000);")).toEqual([1]);
    expect(short("\ntest(\n  'a',\n  () => f(1, 2),\n  30000,\n);")).toEqual([2]);
    expect(short("it('a', () => f(), 20_000); // the first render is slow")).toEqual([1]);
    expect(short("it.each([1, 2])('a %i', (n) => f(n), 60_000);")).toEqual([1]);
    expect(short('beforeAll(() => f(), 5_000);')).toEqual([1]);
  });

  it('leaves the gate’s limit and longer ones, a named one, none at all, and other calls alone', () => {
    expect(short("it('a', () => f(), 120_000);\nit('b', () => f(), 600_000);")).toEqual([]);
    expect(short("it('a', () => f(), SLOW);\nit('b', () => f(1, 60));")).toEqual([]);
    expect(short("setTimeout(() => f(), 60_000);\nsuite.it('a', () => f(), 10);")).toEqual([]);
    expect(short("// it('a', () => f(), 60_000);\nconst s = \"it('a', f, 10)\";")).toEqual([]);
  });

  it('knows the limit that the gate gives', async () => {
    const [all, one] = await Promise.all(
      ['package.json', 'scripts/lib/recipe-gate.ts'].map((f) => Bun.file(f).text()),
    );
    expect(all).toContain(`--timeout ${GATE_LIMIT} `);
    expect(one).toContain(`'--timeout', '${GATE_LIMIT}'`);
  });
});
