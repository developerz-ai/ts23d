// Steps: every item once, in bands, and nobody enters a step before the last one is done.

import { describe, expect, it } from 'bun:test';
import { overRows, runAlone, runTogether, type Step, stepCounters } from './steps.ts';

/** Two steps over 70 rows that log what they did. */
function logged(): { steps: Step[]; log: string[]; seen: Uint8Array } {
  const seen = new Uint8Array(140);
  const log: string[] = [];
  const step = (k: number): Step =>
    overRows(70, (from, to) => {
      for (let y = from; y < to; y++) seen[k * 70 + y] = (seen[k * 70 + y] ?? 0) + 1;
      log.push(`${k}:${from}-${to}`);
    });
  return { steps: [step(0), step(1)], log, seen };
}

describe('steps', () => {
  it('a crew of one does every item once, clipping the last band', () => {
    const { steps, log, seen } = logged();
    runTogether(steps, stepCounters(2), 1);
    expect(seen.every((n) => n === 1)).toBe(true);
    expect(log.slice(0, 5)).toEqual(['0:0-16', '0:16-32', '0:32-48', '0:48-64', '0:64-70']);
  });

  it('claims nothing another member already claimed', () => {
    const { steps, seen } = logged();
    const counters = stepCounters(2);
    Atomics.store(counters, 0, 32);
    runTogether(steps, counters, 1);
    expect([...seen.slice(0, 70)].indexOf(1)).toBe(32);
    expect(seen.slice(70).every((n) => n === 1)).toBe(true);
  });

  it('one thread does each step whole', () => {
    const { steps, log } = logged();
    runAlone(steps);
    expect(log).toEqual(['0:0-70', '1:0-70']);
  });
});
