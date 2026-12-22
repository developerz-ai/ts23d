// Eyebrows as hairs: fine blades lying on the skin along the brow (brow-line.ts), upright at its
// head and sweeping out to its tail, closest over the inner third and thinning to both ends, with
// skin between them and no outline. As cutout cards a brow is a few alpha texels wide and breaks
// into pepper; as paint alone it is a smear; as wide blades side by side it was a sticker.

import { dmath, type Mesh, MeshBuilder, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { add, cross, lerp, mul, norm, type Surface, sub } from '../bust/kit.ts';

export interface Brows {
  /** The left brow's centre line, head to tail; the right is its mirror image. */
  readonly path: readonly Vec3[];
  readonly skin: Pick<Surface, 'on' | 'normal'>;
  /** Half the brow's height at its head, metres (it tapers to the tail). */
  readonly thick: number;
  readonly color: Vec3;
  /** Hairs a side, their length and width in metres. */
  readonly count: number;
  readonly long: number;
  readonly wide: number;
  readonly rng: Rng;
  /** The line mapped to the other side (default: mirrored across y = 0). */
  readonly other?: (p: Vec3) => Vec3;
}

const ease = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/** How many hairs grow at `t` along the brow, against its fullest place. */
const growth = (t: number): number =>
  (0.14 + 0.86 * ease(t / 0.24)) * (1 - 0.7 * ease((t - 0.36) / 0.64));

/** `u` in 0 … 1 spread along the brow as the hairs grow. */
const place = ((): ((u: number) => number) => {
  const N = 64;
  const sum = [0];
  for (let i = 0; i < N; i++) sum.push((sum[i] ?? 0) + growth((i + 0.5) / N));
  const all = sum[N] ?? 1;
  return (u) => {
    let i = 0;
    while (i < N - 1 && (sum[i + 1] ?? 0) < u * all) i++;
    const [a, b] = [sum[i] ?? 0, sum[i + 1] ?? 1];
    return (i + (u * all - a) / (b - a)) / N;
  };
})();

export function browHairs(o: Brows): Mesh {
  const mb = new MeshBuilder();
  const flip = o.other ?? ((p: Vec3): Vec3 => [p[0], -p[1], p[2]]);
  for (const side of [1, -1] as const) {
    const path = side > 0 ? o.path : o.path.map(flip);
    const last = path.length - 1;
    const along = (t: number): Vec3 => {
      const x = Math.min(0.9999, Math.max(0, t)) * last;
      const i = Math.floor(x);
      return lerp(path[i] ?? [0, 0, 0], path[i + 1] ?? [0, 0, 0], x - i);
    };
    for (let i = 0; i < o.count; i++) {
      const t = place((i + o.rng.next()) / o.count);
      // (Most of them near the middle line, a few at the edge: the brow has no outline.)
      const c = o.rng.next() + o.rng.next() - 1;
      const half = o.thick * (0.62 + 0.38 * ease(t / 0.3)) * (1 - 0.68 * ease((t - 0.35) / 0.65));
      const at = add(along(t), [0, 0, c * half * 1.25]);
      const out = norm(sub(along(t + 0.06), along(t - 0.02)));
      // Upright at the head, then along the ridge; hairs from above and below lean to the middle.
      const rise =
        1.9 * dmath.pow(1 - Math.min(1, t / 0.42), 1.4) -
        (c < 0 ? 0.62 : 0.4) * c * ease(t / 0.35) +
        0.34 * (o.rng.next() - 0.5);
      const dir = norm(add(out, [0, 0, rise]));
      const l =
        o.long * (0.62 + 0.5 * o.rng.next()) * (0.72 + 0.28 * ease(t / 0.3)) * (1 - 0.25 * t);
      const tone = 0.72 + 0.6 * o.rng.next();
      const row = [0, 0.36, 1].map((u) => {
        const p = o.skin.on(add(at, mul(dir, l * u)));
        const n = o.skin.normal(p);
        return { p: add(p, mul(n, 0.0002 + 0.0009 * u * (1.3 - u))), n };
      });
      const [r, m, e] = row;
      if (!r || !m || !e) continue;
      const vertex = (q: { p: Vec3; n: Vec3 }, w: number, k: number): number =>
        mb.vertex({
          p: add(q.p, mul(norm(cross(q.n, dir)), w)),
          n: q.n,
          uv: [0, 0],
          color: mul(o.color, tone * k),
        });
      // (Pointed at both ends, thickest a third of the way out, and split across there: split along
      // its length a hair that bends with the skin turned one half over.)
      const w = o.wide / 2;
      const root = vertex(r, 0, 0.95);
      mb.quad(vertex(m, -w, 1), vertex(e, 0, 1.2), vertex(m, w, 1), root);
    }
  }
  return mb.build();
}
