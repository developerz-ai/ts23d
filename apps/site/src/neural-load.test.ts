import { afterAll, afterEach, expect, it, spyOn } from 'bun:test';
import { fetched } from './neural-load.ts';

const get = spyOn(globalThis, 'fetch');
afterEach(() => get.mockReset());
afterAll(() => get.mockRestore());
const dropped = (): never => {
  throw new TypeError('Failed to fetch');
};

it('asks again when a request got no answer, and gives up after the last pause', async () => {
  get.mockImplementationOnce(dropped as never);
  get.mockResolvedValueOnce(new Response('bytes'));
  expect(await (await fetched('a.png', [0, 0])).text()).toBe('bytes');
  expect(get).toHaveBeenCalledTimes(2);
  get.mockReset();
  get.mockImplementation(dropped as never);
  await expect(fetched('a.png', [0, 0])).rejects.toThrow('Failed to fetch');
  expect(get).toHaveBeenCalledTimes(3);
});

it('takes a bad answer as it is: a missing file is not asked for twice', async () => {
  get.mockResolvedValue(new Response('', { status: 404 }));
  await expect(fetched('a.png', [0, 0])).rejects.toThrow('HTTP 404');
  expect(get).toHaveBeenCalledTimes(1);
});
