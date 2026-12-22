import { expect, test } from 'bun:test';
import { addHeld, grantedCpu, type MutableEnv, parseHeld } from './held.ts';

test('a malformed variable grants nothing', () => {
  expect(grantedCpu({})).toBeUndefined();
  for (const T3D_QUEUE_TOKEN of ['', 'cpu', 'disk:1:1:a', 'cpu:x:1:a', 'cpu:1:1:'])
    expect(parseHeld({ T3D_QUEUE_TOKEN })).toEqual([]);
});

test('the grant this process took counts, not one inherited from a parent that has died', () => {
  const env: MutableEnv = { T3D_QUEUE_TOKEN: 'cpu:12:4:dead' };
  addHeld(env, { cls: 'gpu', weight: 1, seq: 2, token: 'gpu' });
  addHeld(env, { cls: 'cpu', weight: 1, seq: 9, token: 'mine' });
  expect(grantedCpu(env)).toBe(1);
});
