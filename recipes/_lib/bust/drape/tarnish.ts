// Metal that has been worn for years. A brooch in one flat gold beside bleached and muddy cloth looks
// like new plastic (D1421). Three things tell its age, all in the vertex colours: dirt sits where no finger
// reaches (the groove round a boss, the foot against the cloth), the tarnish is blotched, and what stands
// out stays bright from cloth and hands.

import { dmath, type Mesh, type StripId, valueNoise } from '@developerz.ai/ts23d';
import { lerp, mul, type V } from '../kit.ts';
import { ramp, type Tailor } from './tailor.ts';

/** The strip old metal is cut from, whatever metal it is: neutral, half as smooth again as the library's
 *  brass, and spangled finer than a brooch (brass has its tarnish in patches a hand wide). */
export const OLD_METAL: StripId = 'steel_galvanised';

/** `own`: the metal's colour on that strip. What it turns into is × that: in the hollows, and in blotches
 *  on the open face. */
const TURNS = {
  /** Brown, near black in a groove. */
  brass: { own: [1.378, 1.126, 0.591], hollow: [0.13, 0.11, 0.1], blotch: [0.36, 0.35, 0.4] },
  /** Black sulphide, warm where it is thin. */
  silver: { own: [0.98, 0.99, 1], hollow: [0.13, 0.125, 0.13], blotch: [0.4, 0.37, 0.34] },
  /** Rust: far redder than the iron, and paler in red. */
  iron: { own: [1.18, 1.14, 1.13], hollow: [1.5, 0.62, 0.3], blotch: [1.9, 0.9, 0.48] },
} as const satisfies Record<string, { own: V; hollow: V; blotch: V }>;

/** How hollow a mesh is at each vertex: the mean rise of its neighbours over its own tangent plane, as a
 *  sine. Above 0 in a groove, below on an edge. Vertices in one place count as one. */
export function hollows(m: Mesh): Float32Array {
  const [P, N, T] = [m.positions, m.normals, m.indices];
  const n = P.length / 3;
  const place = new Map<string, number>();
  const one = Int32Array.from({ length: n }, (_, v) => {
    const key = [0, 1, 2].map((c) => Math.round((P[v * 3 + c] ?? 0) * 1e6)).join();
    const first = place.get(key) ?? v;
    place.set(key, first);
    return first;
  });
  const normal = new Float64Array(n * 3);
  for (let v = 0; v < n; v++)
    for (let c = 0; c < 3; c++) {
      const i = (one[v] ?? 0) * 3 + c;
      normal[i] = (normal[i] ?? 0) + (N[v * 3 + c] ?? 0);
    }
  const [rise, count] = [new Float64Array(n), new Float64Array(n)];
  for (let t = 0; t < T.length; t += 3)
    for (let k = 0; k < 3; k++)
      for (const [from, to] of [
        [T[t + k], T[t + ((k + 1) % 3)]],
        [T[t + ((k + 1) % 3)], T[t + k]],
      ] as const) {
        const [a, b] = [one[from ?? 0] ?? 0, one[to ?? 0] ?? 0];
        const d = [0, 1, 2].map((c) => (P[b * 3 + c] ?? 0) - (P[a * 3 + c] ?? 0));
        const up = [0, 1, 2].map((c) => normal[a * 3 + c] ?? 0);
        const size =
          dmath.hypot(d[0] ?? 0, d[1] ?? 0, d[2] ?? 0) *
          dmath.hypot(up[0] ?? 0, up[1] ?? 0, up[2] ?? 0);
        if (size === 0) continue;
        const dot = d.reduce((s, x, c) => s + x * (up[c] ?? 0), 0);
        rise[a] = (rise[a] ?? 0) + dot / size;
        count[a] = (count[a] ?? 0) + 1;
      }
  return Float32Array.from(one, (v) => (rise[v] ?? 0) / Math.max(1, count[v] ?? 0));
}

/** `m`, for the strip `OLD_METAL`, with the tarnish of its years, `age` 0 … 1. At LOD2 the whole takes the mean of it: a blotch is
 *  smaller than a facet there. */
export function tarnished(
  t: Tailor,
  name: string,
  metal: keyof typeof TURNS,
  m: Mesh,
  age = 0.7,
): Mesh {
  const blot = valueNoise(t.rng.fork(`${name}/tarnish`), { scale: 0.009 * t.s, octaves: 3 });
  const { own, hollow, blotch } = TURNS[metal];
  const deep = t.lod < 2 ? hollows(m) : undefined;
  const turn = t.lod === 0 ? 1 : 2.2;
  const colors = Float32Array.from(m.colors);
  for (let v = 0; v < colors.length; v += 3) {
    const c = times([colors[v] ?? 0, colors[v + 1] ?? 0, colors[v + 2] ?? 0], own);
    const p: V = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    const h = deep?.[v / 3] ?? 0;
    // (An edge is rubbed bare: no blotch holds there. LOD1 has half the sides, so all that is round
    // turns twice as sharply from one to the next, and is no edge for that.)
    const spot = deep ? ramp(blot(p), -0.3, 0.25) * (1 - ramp(-h, 0.12 * turn, 0.4 * turn)) : 0.45;
    const dirt = deep ? ramp(h, -0.02, 0.16) : 0.15;
    const dull = lerp(c, times(c, blotch), age * spot);
    const worn = lerp(dull, times(c, hollow), age * dirt);
    // (Bright gold on this strip can ask for more than white gives: darker then, in the same hue.)
    colors.set(mul(worn, 1 / Math.max(1, ...worn)), v);
  }
  return { ...m, colors };
}

const times = (a: V, b: V): V => mul([a[0] * b[0], a[1] * b[1], a[2] * b[2]], 1);
