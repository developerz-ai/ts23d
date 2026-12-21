// The job pools: a crash is never swallowed, limits hold, and one oversized job cannot deadlock.

import { expect, it } from 'bun:test';
import { packPool, pool } from './pool.ts';

const tick = (ms = 1): Promise<void> => new Promise((r) => setTimeout(r, ms));

it('rejects with the first error after the running jobs settle, and starts no more', async () => {
  const seen: number[] = [];
  const run = pool([0, 1, 2, 3, 4], 2, async (i) => {
    seen.push(i);
    await tick(i === 0 ? 5 : 1);
    if (i === 1) throw new Error('boom');
    return i;
  });
  await expect(run).rejects.toThrow('boom');
  expect(seen).toEqual([0, 1]);
});

it('keeps input order and never exceeds the slots', async () => {
  let now = 0;
  let most = 0;
  const out = await pool([5, 1, 3, 2, 4], 2, async (ms) => {
    most = Math.max(most, ++now);
    await tick(ms);
    now--;
    return ms * 10;
  });
  expect(out).toEqual([50, 10, 30, 20, 40]);
  expect(most).toBe(2);
});

it('stays inside the memory budget, lets a small job pass a big one, runs an oversized job alone', async () => {
  let used = 0;
  let most = 0;
  let alone = false;
  const order: number[] = [];
  const room = { slots: 4, bytes: 10, bytesOf: (b: number) => b };
  await packPool([6, 7, 3, 50], room, async (b) => {
    order.push(b);
    used += b;
    if (b === 50) alone = used === 50;
    else most = Math.max(most, used);
    await tick(3);
    used -= b;
  });
  expect(order).toEqual([6, 3, 7, 50]);
  expect(most).toBeLessThanOrEqual(10);
  expect(alone).toBe(true);
});
