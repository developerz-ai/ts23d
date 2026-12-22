// Work in steps, by one thread or by a crew in step: every member claims bands of a step's items
// (tiles, rows of an image) from a shared counter, and nobody starts a step before the one before
// is done. A step reads only what earlier steps finished and each item is one member's, so the
// result is the same bytes whatever the crew's size.

export interface Step {
  /** How many items there are, and how many a member claims at a time. */
  readonly items: number;
  readonly band: number;
  /** Do items from…to (to excluded). */
  readonly run: (from: number, to: number) => void;
}

/** A step over the rows of an image `height` tall. */
export const overRows = (height: number, run: Step['run']): Step => ({
  items: height,
  band: 16,
  run,
});

/** The shared counters one run of `steps` steps needs: per step, [next item, members done]. */
export const stepCounters = (steps: number): Int32Array =>
  new Int32Array(new SharedArrayBuffer(steps * 2 * Int32Array.BYTES_PER_ELEMENT));

/** Do all steps as one of `crew` members sharing `counters`. */
export function runTogether(steps: readonly Step[], counters: Int32Array, crew: number): void {
  steps.forEach(({ items, band, run }, i) => {
    const next = i * 2;
    for (;;) {
      const from = Atomics.add(counters, next, band);
      if (from >= items) break;
      run(from, Math.min(items, from + band));
    }
    meet(counters, next + 1, crew);
  });
}

/** Wait until all `crew` members have called this for `slot`. */
function meet(counters: Int32Array, slot: number, crew: number): void {
  let here = Atomics.add(counters, slot, 1) + 1;
  if (here === crew) Atomics.notify(counters, slot);
  while (here < crew) {
    Atomics.wait(counters, slot, here);
    here = Atomics.load(counters, slot);
  }
}

/** Do all steps on this thread. */
export const runAlone = (steps: readonly Step[]): void => {
  for (const { items, run } of steps) run(0, items);
};
