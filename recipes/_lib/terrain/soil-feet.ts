// Where the soil on a cut side ends below, at as few columns as draw it right. The border above has
// every point of the surface, the wall below one column in several; the soil between them is a fan of
// triangles over each column. Next to a crest such a fan crossed over the border's own line: a triangle
// facing into the block, in front of the sky.

/** A wall column under border point `i`. */
export interface Foot {
  readonly i: number;
  /** Bottom of the soil, m. */
  readonly soil: number;
  /** The border point where this column's fan of soil hands over to the next column's. */
  readonly over: number;
}

/**
 * Bottom of the soil under a border of heights `top`, whose soil ends at `floor` below each point: at
 * every `stride`-th of them, and never under `base`. Straight between those columns, it is let down
 * wherever it would come out above the soil's floor at a border point in between. Where the soil over
 * two columns still cannot be drawn between them, a third goes halfway.
 */
export function soilFeet(
  top: readonly number[],
  floor: readonly number[],
  base: number,
  stride: number,
): Foot[] {
  let at = top.flatMap((_, i) => (i % stride === 0 ? [i] : []));
  for (;;) {
    const out = at.map((i) => floor[i] ?? 0);
    for (let c = 0; c + 1 < out.length; c++) {
      const [a, b] = [at[c] ?? 0, at[c + 1] ?? 0];
      let above = 0;
      for (let i = a + 1; i < b; i++) {
        const line = (out[c] ?? 0) + (((out[c + 1] ?? 0) - (out[c] ?? 0)) * (i - a)) / (b - a);
        above = Math.max(above, line - (floor[i] ?? line));
      }
      out[c] = (out[c] ?? 0) - above;
      out[c + 1] = (out[c + 1] ?? 0) - above;
    }
    const more: number[] = [];
    const feet = at.map((i, c): Foot => {
      const [soil, next] = [Math.max(base, out[c] ?? 0), at[c + 1] ?? i];
      const over = handover(top, [i, soil], [next, Math.max(base, out[c + 1] ?? 0)]);
      if (over === undefined && next - i > 1) more.push(Math.floor((i + next) / 2));
      return { i, soil, over: over ?? i };
    });
    if (more.length === 0) return feet;
    at = [...at, ...more].sort((a, b) => a - b);
  }
}

/** The border point, as near the middle as can be, where the fan over column `a` can hand over to
 * column `b`'s ([border point, height]) with no triangle crossing over the border. */
function handover(
  top: readonly number[],
  a: readonly [number, number],
  b: readonly [number, number],
): number | undefined {
  const z = (i: number): number => top[i] ?? 0;
  const half = a[0] + Math.floor((b[0] - a[0]) / 2);
  const fits = (s: number): boolean => {
    for (let i = a[0]; i < b[0]; i++) {
      // Seen from its column, the border must run clockwise.
      const [foot, soil] = i < s ? a : b;
      if ((i + 1 - foot) * (z(i) - soil) < (i - foot) * (z(i + 1) - soil)) return false;
    }
    return (z(s) - a[1]) * (b[0] - a[0]) >= (b[1] - a[1]) * (s - a[0]);
  };
  for (let d = 0; d <= b[0] - a[0]; d++)
    for (const s of [half - d, half + d]) if (s >= a[0] && s <= b[0] && fits(s)) return s;
  return undefined;
}
