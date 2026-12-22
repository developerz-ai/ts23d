// Seals Math.random while a build runs. The one file in core that names the function as a value:
// it has to keep the original to put it back.

/** Runs `run` with Math.random replaced by `refuse`, and puts it back whatever happens. */
export function withoutRandom<T>(refuse: () => never, run: () => T): T {
  const random = Math.random;
  Math.random = refuse;
  try {
    return run();
  } finally {
    Math.random = random;
  }
}
