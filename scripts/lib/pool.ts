// Run async jobs with at most `n` in flight, results in input order. A job that throws rejects
// the whole run after the in-flight ones settle (a gate must not go green past a crash).

export async function pool<T, R>(
  items: readonly T[],
  n: number,
  run: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let failed: unknown;
  let hasFailed = false;
  const lane = async (): Promise<void> => {
    while (!hasFailed && next < items.length) {
      const i = next++;
      try {
        out[i] = await run(items[i] as T, i);
      } catch (e) {
        if (!hasFailed) failed = e;
        hasFailed = true;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, lane));
  if (hasFailed) throw failed;
  return out;
}
