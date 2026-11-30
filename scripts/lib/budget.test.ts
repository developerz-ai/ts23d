import { describe, expect, it } from 'bun:test';
import { GATE_BYTES, inGithubActions, plan } from './budget.ts';
import { pool } from './pool.ts';

const GiB = 2 ** 30;

describe('plan', () => {
  it('caps a big box at GATE_BYTES outside CI', () => {
    const p = plan(1.5 * GiB, 64, 256 * GiB);
    expect(p.bytes).toBe(GATE_BYTES);
    expect(p.n).toBe(4);
  });
  it('follows a small cgroup limit, never below one worker', () => {
    expect(plan(1.5 * GiB, 12, 8 * GiB).n).toBe(3);
    expect(plan(1.5 * GiB, 12, 1 * GiB).n).toBe(1);
  });
  it('uses the whole runner on GitHub Actions, still bounded by cores and RAM', () => {
    const p = plan(1.5 * GiB, 4, 16 * GiB, true);
    expect(p.n).toBe(4);
    expect(plan(1.5 * GiB, 64, 16 * GiB, true).n).toBe(9);
    expect(p.mode).toContain('ci');
  });
  it('treats only GITHUB_ACTIONS=true as CI', () => {
    expect(inGithubActions({ CI: 'true' })).toBe(false);
    expect(inGithubActions({ GITHUB_ACTIONS: 'true' })).toBe(true);
  });
});

describe('pool', () => {
  it('never exceeds n in flight and keeps input order', async () => {
    let live = 0;
    let peak = 0;
    const out = await pool([1, 2, 3, 4, 5, 6], 2, async (x) => {
      peak = Math.max(peak, ++live);
      await Bun.sleep(5);
      live--;
      return x * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12]);
    expect(peak).toBe(2);
  });
  it('rejects when a job throws', async () => {
    await expect(
      pool([1, 2, 3], 2, async (x) => {
        if (x === 2) throw new Error('boom');
        return x;
      }),
    ).rejects.toThrow('boom');
  });
});
