import { expect, it } from 'bun:test';
import { again } from './again.ts';

/** Fails `times` times, then answers; says how often it was asked. */
const shaky = (times: number) => {
  let asked = 0;
  const ask = async (): Promise<string> => {
    asked++;
    if (asked <= times) throw new TypeError(`Failed to fetch, ${asked}`);
    return 'here';
  };
  return { ask, asked: () => asked };
};

it('gives up after the last pause, with the last failure', async () => {
  const gone = shaky(9);
  await expect(again(gone.ask, [0, 0])).rejects.toThrow('Failed to fetch, 3');
  expect(gone.asked()).toBe(3);
});

it('asks once when it is answered, and again when it is not', async () => {
  for (const drops of [0, 1, 2]) {
    const one = shaky(drops);
    expect(await again(one.ask, [0, 0])).toBe('here');
    expect(one.asked()).toBe(drops + 1);
  }
});
