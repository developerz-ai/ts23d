import { describe, expect, it } from 'bun:test';
import { clockLimits } from './conventions-clock.ts';

const at = (text: string) => clockLimits({ file: 'a.test.ts', text });

describe('clockLimits', () => {
  it('finds an upper limit on clock time, with its line', () => {
    const found = at('const t0 = 1;\nexpect(performance.now() - t0).toBeLessThan(1000);');
    expect(found.map((v) => v.line)).toEqual([2]);
    expect(at('expect(Date.now() - start).toBeLessThanOrEqual(5)')).toHaveLength(1);
  });

  it('leaves CPU time, a lower limit and two clocks compared alone', () => {
    expect(at('expect(process.cpuUsage(t0).user).toBeLessThan(1_000_000);')).toEqual([]);
    expect(at('expect(performance.now() - t0).toBeGreaterThan(40);')).toEqual([]);
    expect(at('expect(Math.abs(Date.now() - at)).toBeLessThan(60_000);')).toEqual([]);
  });
});
