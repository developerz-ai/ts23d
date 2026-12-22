// The smallest-key-first queue behind the terrain tiles' two searches: the cheapest path along a
// valley floor (river.ts) and the filling of hollows from their rim inward (fluvial.ts).

export class MinHeap {
  readonly #keys: number[] = [];
  readonly #items: number[] = [];

  get size(): number {
    return this.#items.length;
  }

  push(key: number, item: number): void {
    const [K, V] = [this.#keys, this.#items];
    let c = V.length;
    K.push(key);
    V.push(item);
    while (c > 0) {
      const up = (c - 1) >> 1;
      if ((K[up] ?? 0) <= key) break;
      K[c] = K[up] ?? 0;
      V[c] = V[up] ?? 0;
      c = up;
    }
    K[c] = key;
    V[c] = item;
  }

  /** The item with the smallest key and that key; undefined when empty. */
  pop(): readonly [number, number] | undefined {
    const [K, V] = [this.#keys, this.#items];
    const [topKey, top] = [K[0], V[0]];
    const [key, item] = [K.pop(), V.pop()];
    if (topKey === undefined || top === undefined || key === undefined || item === undefined)
      return undefined;
    const n = V.length;
    if (n === 0) return [topKey, top];
    let c = 0;
    for (;;) {
      let m = 2 * c + 1;
      if (m >= n) break;
      if (m + 1 < n && (K[m + 1] ?? 0) < (K[m] ?? 0)) m++;
      if ((K[m] ?? 0) >= key) break;
      K[c] = K[m] ?? 0;
      V[c] = V[m] ?? 0;
      c = m;
    }
    K[c] = key;
    V[c] = item;
    return [topKey, top];
  }
}
