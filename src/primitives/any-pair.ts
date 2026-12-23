// Do two of many things meet? Only those that overlap on one axis are compared, on the axis where
// fewer do: a plate with a thousand holes, or a comb with ten thousand teeth, has half a billion
// pairs of edges.

export type Span = readonly [from: number, to: number];

/** How many pairs of `spans` overlap: for each end, the spans begun by then, less itself and the ones
 *  counted before. */
function overlaps(spans: readonly Span[]): number {
  const from = Float64Array.from(spans, (s) => s[0]).sort();
  const to = Float64Array.from(spans, (s) => s[1]).sort();
  let [begun, pairs] = [0, 0];
  for (const [ended, end] of to.entries()) {
    while (begun < from.length && (from[begun] ?? end) <= end) begun++;
    pairs += begun - ended - 1;
  }
  return pairs;
}

/** `meet` holds for two of `things`; it is asked only about those whose `extent`s overlap or touch. */
export function anyPair<T>(
  things: readonly T[],
  extent: (thing: T, axis: 0 | 1) => Span,
  meet: (a: T, b: T) => boolean,
): boolean {
  const [x, y] = [things.map((t) => extent(t, 0)), things.map((t) => extent(t, 1))];
  const spans = overlaps(x) <= overlaps(y) ? x : y;
  const order = things
    .map((thing, i) => ({ thing, from: spans[i]?.[0] ?? 0, to: spans[i]?.[1] ?? 0 }))
    .sort((a, b) => a.from - b.from);
  for (const [i, a] of order.entries())
    for (let k = i + 1; k < order.length; k++) {
      const b = order[k];
      if (!b || b.from > a.to) break;
      if (meet(a.thing, b.thing)) return true;
    }
  return false;
}
