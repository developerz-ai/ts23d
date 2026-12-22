// What a page fetches while it runs (recipe modules, model outputs) may get no answer at all: a
// visitor's connection drops a request now and then. That is asked for again; an answer is final.

/** Pauses before each further attempt, in milliseconds. */
const PAUSES_MS = [300, 1500];

/** `ask()`, and again after each pause while it throws; the last failure is the caller's. */
export async function again<T>(
  ask: () => Promise<T>,
  pauses: readonly number[] = PAUSES_MS,
): Promise<T> {
  for (const pause of pauses)
    try {
      return await ask();
    } catch {
      await new Promise((go) => setTimeout(go, pause));
    }
  return ask();
}
