// Eyebrows as hairs: tapered blades lying on the skin along the brow, rising at its head and
// sweeping out to its tail, dense enough to read as one shape with a hair's edge. As cutout cards a
// brow is a few alpha texels wide and breaks into pepper; as paint alone it is a smear.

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
      // (Evenly along it, a little thinner at the head, where single hairs show.)
      const t = dmath.pow((i + o.rng.next()) / o.count, 0.92) * 0.97;
      const c = o.rng.next() * 2 - 1;
      const half =
        o.thick * (0.75 + 0.45 * dmath.sin(Math.PI * Math.min(1, t * 1.6))) * (1 - 0.62 * t);
      const at = add(along(t), [0, 0, c * half]);
      const out = norm(sub(along(t + 0.06), along(t - 0.02)));
      // Up at the head, then along; hairs from above and below lean in to the middle.
      const rise =
        0.95 * dmath.pow(1 - t, 2.2) - 0.5 * c * (0.35 + 0.65 * t) + 0.16 * (o.rng.next() - 0.5);
      const dir = norm(add(out, [0, 0, rise]));
      const l = o.long * (0.72 + 0.5 * o.rng.next()) * (1 - 0.3 * t);
      const tone = 0.75 + 0.5 * o.rng.next();
      const row = [0, 0.5, 1].map((u) => {
        const p = o.skin.on(add(at, mul(dir, l * u)));
        const n = o.skin.normal(p);
        return { p: add(p, mul(n, 0.0003 + 0.0009 * u * (1.3 - u))), n };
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
      const w = o.wide / 2;
      const [r0, r1] = [vertex(r, -w, 0.9), vertex(r, w, 0.9)];
      const [m0, m1] = [vertex(m, -w * 0.85, 1), vertex(m, w * 0.85, 1)];
      const tip = vertex(e, 0, 1.15);
      mb.quad(r0, m0, m1, r1);
      mb.tri(m0, tip, m1);
    }
  }
  return mb.build();
}
