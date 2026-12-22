// Test fixture: writes that end in the middle. A real process killed at a rename, so its locks and
// drafts are what a kill leaves; a fresh process that goes on from there; a file another program
// holds open; and a task that has really met a lock somebody else holds.

import { expect, mock, spyOn } from 'bun:test';
import * as fsp from 'node:fs/promises';

const real = { ...fsp };

/** `code` in a process of its own; `load('build-one.ts')` imports from this folder. */
const child = (code: string) =>
  Bun.spawn(
    [
      process.execPath,
      '-e',
      `const load = (file) => import(${JSON.stringify(`${import.meta.dir}/`)} + file);\n${code}`,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );

/** Run `code` in a process that is killed right after its first rename onto a path ending in `name`. */
export async function killedAfter(name: string, code: string): Promise<void> {
  const p = child(`const fsp = { ...(await import('node:fs/promises')) };
const rename = async (from, to) => {
  await fsp.rename(from, to);
  if (!String(to).endsWith(${JSON.stringify(name)})) return;
  console.log('AT THE RENAME');
  await new Promise(() => setInterval(() => {}, 1000));
};
const { mock } = await import('bun:test');
await mock.module('node:fs/promises', () => ({ ...fsp, rename }));
${code}`);
  let said = '';
  for await (const part of p.stdout.pipeThrough(new TextDecoderStream())) {
    said += part;
    if (said.includes('AT THE RENAME')) p.kill('SIGKILL');
  }
  await p.exited;
  expect(p.signalCode, `killed at a rename onto ${name}: ${said}`).toBe('SIGKILL');
}

/** Run `code` in a fresh process, to its end. */
export async function inFresh(code: string): Promise<void> {
  expect(await child(code).exited).toBe(0);
}

/** Run `task` while every rename onto a path that ends in `name` fails with `error`. */
export async function refusing<T>(name: string, error: Error, task: () => Promise<T>): Promise<T> {
  const rename: typeof real.rename = async (from, to) => {
    if (String(to).endsWith(name)) throw error;
    await real.rename(from, to);
  };
  await mock.module('node:fs/promises', () => ({ ...real, rename }));
  try {
    return await task();
  } finally {
    await mock.module('node:fs/promises', () => real);
  }
}

/** Start `task` and return when it waits for a lock (its retry sleeps); fails when it never does. */
export async function waiting<T>(task: () => Promise<T>): Promise<{ readonly end: Promise<T> }> {
  const { promise, resolve } = Promise.withResolvers<'waits'>();
  const { sleep } = Bun;
  const spy = spyOn(Bun, 'sleep').mockImplementation((ms) => {
    resolve('waits');
    return sleep(ms);
  });
  try {
    const end = task();
    const first = await Promise.race([promise, end.then(() => 'ended without waiting')]);
    expect(first).toBe('waits');
    return { end };
  } finally {
    spy.mockRestore();
  }
}
