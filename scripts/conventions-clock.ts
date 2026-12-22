// Conventions rule: no test asks the clock for an upper limit. `performance.now() - t0` measures the
// machine as well as the code, so such a test fails on a busy one and says nothing about the code.
// Work is measured in CPU time; a wait is proven by the test's own time limit.

import type { Source } from './conventions.ts';
import { tsFiles, type Violation } from './lib/files.ts';

const PATTERN = /expect\(\s*(?:performance|Date)\.now\(\)\s*-\s*\w+\s*\)\s*\.toBeLess/;

export function clockLimits(s: Source): Violation[] {
  return s.text.split('\n').flatMap((text, i) =>
    PATTERN.test(text)
      ? [
          {
            file: s.file,
            line: i + 1,
            message: 'a limit on clock time fails when the machine is busy',
            fix: 'work: const t0 = process.cpuUsage(), then expect(process.cpuUsage(t0).user).toBeLessThan(<microseconds>) · a timeout that must fire: drop the limit, a run that hangs hits the test’s own',
          },
        ]
      : [],
  );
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
