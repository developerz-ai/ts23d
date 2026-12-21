// Run async jobs side by side, results in input order. A job that throws rejects the whole run
// after the in-flight ones settle (a gate must not go green past a crash).
// `pool` bounds the count; `packPool` also bounds the memory the jobs are known to need.

export function pool<T, R>(
  items: readonly T[],
  n: number,
  run: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  return packPool(items, { slots: n, bytes: Number.POSITIVE_INFINITY, bytesOf: () => 0 }, run);
}

export interface Room<T> {
  /** Jobs at once. */
  readonly slots: number;
  /** Bytes the running jobs may add up to. */
  readonly bytes: number;
  readonly bytesOf: (item: T) => number;
}

/**
 * Starts jobs in order while slots and memory last; a job that does not fit is passed over for a
 * later one that does, and a job too big for the whole budget runs alone.
 */
export async function packPool<T, R>(
  items: readonly T[],
  room: Room<T>,
  run: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  const waiting = items.map((_, i) => i);
  const running = new Set<Promise<void>>();
  let used = 0;
  let failed: { readonly error: unknown } | undefined;
  const start = (i: number): void => {
    const item = items[i] as T;
    const bytes = room.bytesOf(item);
    used += bytes;
    const job = run(item, i)
      .then(
        (r) => {
          out[i] = r;
        },
        (error: unknown) => {
          failed ??= { error };
        },
      )
      .finally(() => {
        used -= bytes;
        running.delete(job);
      });
    running.add(job);
  };
  while (waiting.length > 0 && !failed) {
    if (running.size < Math.max(1, room.slots)) {
      const at = waiting.findIndex(
        (i) => running.size === 0 || used + room.bytesOf(items[i] as T) <= room.bytes,
      );
      const next = at === -1 ? undefined : waiting.splice(at, 1)[0];
      if (next !== undefined) {
        start(next);
        continue;
      }
    }
    await Promise.race(running);
  }
  await Promise.all(running);
  if (failed) throw failed.error;
  return out;
}
