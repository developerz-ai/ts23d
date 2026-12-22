// Test fixture: a `t3d` line run in this process, with every byte it sends to stdout and stderr
// caught apart. A spawned `t3d` loads the library again each time (most of a second); this loads it
// once per test file, so only what is about the process itself (bin.test.ts) needs a real one.

import { run } from './run.ts';

type Write = typeof process.stdout.write;

export interface Ran {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Run `task`, catching what it prints. Bun's console writes natively, not through
 * `process.stdout.write`, so both routes are caught.
 */
export async function capture<T>(
  task: () => Promise<T>,
): Promise<{ result: T; stdout: string; stderr: string }> {
  const { log, info, debug, error, warn } = console;
  const [out, err] = [process.stdout.write, process.stderr.write];
  const text = { stdout: '', stderr: '' };
  const line =
    (to: 'stdout' | 'stderr') =>
    (...parts: unknown[]): void => {
      text[to] += `${parts.map(String).join(' ')}\n`;
    };
  const write = (to: 'stdout' | 'stderr'): Write => {
    const decoder = new TextDecoder();
    return ((chunk: string | Uint8Array) => {
      text[to] += typeof chunk === 'string' ? chunk : decoder.decode(chunk);
      return true;
    }) as Write;
  };
  process.stdout.write = write('stdout');
  process.stderr.write = write('stderr');
  const [toOut, toErr] = [line('stdout'), line('stderr')];
  Object.assign(console, { log: toOut, info: toOut, debug: toOut, error: toErr, warn: toErr });
  try {
    return { result: await task(), ...text };
  } finally {
    Object.assign(console, { log, info, debug, error, warn });
    process.stdout.write = out;
    process.stderr.write = err;
  }
}

/** `t3d <argv…>` in this process: exit code, stdout, stderr. */
export async function t3d(...argv: string[]): Promise<Ran> {
  const { result, stdout, stderr } = await capture(() => run(argv));
  return { code: result, stdout, stderr };
}
