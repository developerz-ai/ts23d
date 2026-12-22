// Extra CPU tokens are taken only when nobody can miss them: never on a full or busy machine, never
// past a waiting ticket, never with the queue off; and they go back.

import { describe, expect, test } from 'bun:test';
import type { QueueOptions } from './acquire.ts';
import { acquire } from './acquire.ts';
import { fakeWorld, MACHINE, until } from './fake-world.ts';
import { spareCpu } from './spare.ts';

/** An idle 16-core machine with memory, seen by process `p` of the fake world. */
const idle = (p: QueueOptions) => ({
  ...(p.env ? { env: p.env } : {}),
  ...(p.alive ? { alive: p.alive } : {}),
  ...(p.self ? { self: p.self } : {}),
  cores: 16,
  load: 0,
  memGb: 64,
  machine: MACHINE,
});

describe('spareCpu', () => {
  test('nothing when the queue is off, the cores are busy or memory is short', async () => {
    const w = await fakeWorld();
    const o = idle(w.proc(100));
    expect(await spareCpu(2, { ...o, env: { ...o.env, T3D_QUEUE: 'off' } })).toBeUndefined();
    expect(await spareCpu(2, { ...o, load: 15.5 })).toBeUndefined();
    expect(await spareCpu(2, { ...o, memGb: 5 })).toBeUndefined();
    expect((await w.lineup('cpu', 12)).live).toHaveLength(0);
  });

  test('nothing when every token is held, or someone already waits for some', async () => {
    const w = await fakeWorld();
    const all = await acquire('cpu', 11, w.proc(100));
    const waits = acquire('cpu', 4, w.proc(200));
    await until(() => w.sleeping() === 1, 'the heavy job waits');
    expect(await spareCpu(2, idle(w.proc(300)))).toBeUndefined(); // one is free, but promised
    expect((await w.lineup('cpu', 12)).live).toHaveLength(2);
    await all.release();
    w.wake();
    await (await waits).release();
    const full = await acquire('cpu', 12, w.proc(400));
    expect(await spareCpu(2, idle(w.proc(300)))).toBeUndefined();
    await full.release();
  });

  test('takes what is free up to what was asked, on a ticket others see, and gives it back', async () => {
    const w = await fakeWorld();
    await acquire('cpu', 9, w.proc(100));
    const spare = await spareCpu(8, idle(w.proc(200)));
    expect(spare?.weight).toBe(3);
    expect((await w.lineup('cpu', 12)).inUse).toBe(12);
    await spare?.release();
    expect((await w.lineup('cpu', 12)).inUse).toBe(9);
    const two = await spareCpu(2, idle(w.proc(200)));
    expect(two?.weight).toBe(2);
    await two?.release();
  });

  test('nothing for a worker of a pool, whose cores the pool already fills', async () => {
    const w = await fakeWorld();
    const p = w.proc(100);
    await acquire('cpu', 4, p); // `bun run shots` holds 4 and starts 4 workers that inherit this
    expect(await spareCpu(8, idle(p))).toBeUndefined();
    expect((await w.lineup('cpu', 12)).inUse).toBe(4);
  });
});
