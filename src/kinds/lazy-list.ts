// Lists an asset definition can hold before their items exist. An asset's creases and baked clips
// can take seconds to derive from the sculpt, and `defineAsset` runs when a recipe is imported:
// naming recipes, picking one or running one test must not pay for all of them. Compile reads
// both, so the bytes are the same.

/** An array to everyone who reads it (`Array.isArray` included), each read answered by `read()`. */
export function liveList<T>(read: () => readonly T[]): readonly T[] {
  return new Proxy<readonly T[]>([], {
    get: (_, key) => Reflect.get(read(), key),
    has: (_, key) => Reflect.has(read(), key),
    ownKeys: () => Reflect.ownKeys(read()),
    getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(read(), key),
    // Frozen, the empty array behind it would have to answer for itself: every read would throw.
    preventExtensions: () => false,
  });
}

/**
 * The list `make` returns, made the first time anything reads it (an index, `length`, a spread)
 * and kept. `make` must be pure; if it throws, the read throws and the next one tries again.
 */
export function lazyList<T>(make: () => readonly T[]): readonly T[] {
  let made: readonly T[] | null = null;
  return liveList(() => {
    made ??= [...make()];
    return made;
  });
}
