// The far rock's planes told apart by colour and value. In flat light a mesh of one brown is a smooth lump,
// however it is cut: near by, blocks, scars and dust each have their own shade, and far off a plane stands for
// them. It takes the rock's colour where it lies: blended from corner to corner, a metre and a half apart, red
// and black blocks came out one brown.
// In a crater the shade is the crater's: dust and shadow in the bowl, the scoured rim round it. The youngest one
// is pale from its floor to past its rim: nothing has settled in it yet.

import type { Mesh, Rng, Vec3 } from '@developerz.ai/ts23d';
import type { Crater } from './body.ts';
import { along, dot, len, type V } from './vec.ts';

/** Spread of the far planes' values about the rock's own. */
const PLANE_TONE = 0.5;
/** Values of a bowl's planes and of those that fall away from its rim, against the rock's own. */
const BOWL = 0.55;
const RIM = 1.3;
/** How far out, in radii, a plane still belongs to the rim. */
const FLANK = 1.45;

/** The value a crater gives a plane with its middle at `p`, or nothing outside all of them. */
function cratered(p: V, craters: readonly Crater[]): number | undefined {
  let tone: number | undefined;
  for (const c of craters) {
    const q = along(p, c.at, -1);
    const up = dot(q, c.n);
    const rho = len(...along(q, c.n, -up)) / c.r;
    if (Math.abs(up) > c.r || rho > FLANK) continue;
    if (rho < 0.95) return BOWL;
    tone = RIM;
  }
  return tone;
}

/** Each plane of `m`, whose corners its hard edges have split from its neighbours', in the `colour` of the
 * rock there and a tone of its own, lighter the more it looks up. */
export function planeTones(
  m: Mesh,
  rng: Rng,
  craters: readonly Crater[],
  colour: (p: Vec3, n: Vec3) => Vec3,
  young?: { readonly crater: Crater; readonly color: Vec3 },
): Mesh {
  const plane = Int32Array.from({ length: m.positions.length / 3 }, (_, v) => v);
  const find = (v: number): number => {
    let r = v;
    while (plane[r] !== r) r = plane[r] ?? r;
    return r;
  };
  for (let t = 0; t < m.indices.length; t += 3)
    for (const k of [1, 2]) plane[find(m.indices[t + k] ?? 0)] = find(m.indices[t] ?? 0);
  /** Of each plane: the sum of its faces' middles, of the way they look and of their colours. */
  const planes = new Map<number, { at: V; n: V; color: V; faces: number }>();
  const read = (a: Float32Array, v: number): V => [
    a[v * 3] ?? 0,
    a[v * 3 + 1] ?? 0,
    a[v * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const mean = (of: Float32Array): V =>
      along([0, 0, 0], along(along(read(of, a), read(of, b), 1), read(of, c), 1), 1 / 3);
    const [at, n] = [mean(m.positions), mean(m.normals)];
    const id = find(a);
    const p = planes.get(id) ?? { at: [0, 0, 0], n: [0, 0, 0], color: [0, 0, 0], faces: 0 };
    planes.set(id, {
      at: along(p.at, at, 1),
      n: along(p.n, n, 1),
      color: along(p.color, colour(at, n), 1),
      faces: p.faces + 1,
    });
  }
  const painted = new Map<number, V>();
  for (const [id, p] of planes) {
    const own = PLANE_TONE * rng.range(-0.6, 0.6);
    const mid = along([0, 0, 0], p.at, 1 / p.faces);
    if (young && len(...along(mid, young.crater.at, -1)) < FLANK * young.crater.r) {
      painted.set(id, along([0, 0, 0], young.color, 0.85 + 0.15 * own));
      continue;
    }
    const crater = cratered(mid, craters);
    const tone =
      (crater ? crater * (1 + 0.3 * own) : 1 + own) + (0.4 * PLANE_TONE * p.n[2]) / p.faces;
    painted.set(id, along([0, 0, 0], p.color, tone / p.faces));
  }
  const colors = m.colors.map((c, i) => painted.get(find(Math.floor(i / 3)))?.[i % 3] ?? c);
  return { ...m, colors };
}
