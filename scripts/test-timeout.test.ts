// One time limit for a test, however it is started. Failure first (D1430): `bun test <file>` ran at Bun's own
// 5 s and the gate at 120 s, so the dragon's horn failed by hand and passed in the gate.
import { expect, it } from 'bun:test';
import pkg from '../package.json' with { type: 'json' };

it('gives a test run by hand the limit the gate gives it', async () => {
  const gate = Number(/--timeout (\d+)/.exec(pkg.scripts.test)?.[1]);
  const setup = await Bun.file(new URL('./test-setup.ts', import.meta.url)).text();
  const hand = Number(/setDefaultTimeout\(([\d_]+)\)/.exec(setup)?.[1]?.replaceAll('_', ''));
  expect(gate).toBeGreaterThan(5000);
  expect(hand).toBe(gate);
});
