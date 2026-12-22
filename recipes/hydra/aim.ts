// Turning a limb's skin so its dark side faces where the animal's back would: small vector tools, a
// chain aimed at a reference direction, and a path rounded where it bends.

import { bodyPlan, type ChainSpec, dmath, type Vec3 } from '@developerz.ai/ts23d';

export const unit = (v: Vec3): Vec3 => {
  const l = dmath.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const along = (o: Vec3, d: Vec3, k: number): Vec3 => [
  o[0] + d[0] * k,
  o[1] + d[1] * k,
  o[2] + d[2] * k,
];

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The section angle that faces `ref` along a chain. A chain's own frame is carried from its root and
 * ends up anywhere round a curved neck, so spine rows and belly colour are aimed from this instead.
 */
export function facing(c: ChainSpec, ref: Vec3): (u: number) => number {
  const { parent: _parent, repeat: _repeat, relief: _r, tint: _t, ...free } = c;
  const rough = c.path.reduce((sum, q, i) => {
    const a = c.path[i - 1] ?? q;
    return sum + dmath.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]);
  }, 0);
  const links = bodyPlan({ name: 'probe', length: rough, chains: [free] }).chains[0]?.links ?? [];
  const angles: number[] = [];
  for (const l of links) {
    const along = dot(ref, l.twist);
    const d: Vec3 = [
      ref[0] - l.twist[0] * along,
      ref[1] - l.twist[1] * along,
      ref[2] - l.twist[2] * along,
    ];
    let a = dmath.atan2(dot(d, l.pitch), dot(d, l.bend));
    const before = angles.at(-1);
    if (before !== undefined) a += Math.round((before - a) / (Math.PI * 2)) * Math.PI * 2;
    angles.push(a);
  }
  return (u) => {
    const x = Math.max(0, Math.min(angles.length - 1, u * angles.length - 0.5));
    const i = Math.min(angles.length - 2, Math.floor(x));
    if (i < 0) return angles[0] ?? 0;
    return (angles[i] ?? 0) + ((angles[i + 1] ?? 0) - (angles[i] ?? 0)) * (x - i);
  };
}

const TAU = Math.PI * 2;
const wrap = (a: number): number => a - Math.floor(a / TAU) * TAU;

/** The chain with its skin functions turned so their angle 0 faces `ref`. */
export function aimed(c: ChainSpec, ref: Vec3): { chain: ChainSpec; top: (u: number) => number } {
  const top = facing(c, ref);
  const { relief, tint } = c;
  return {
    top,
    chain: {
      ...c,
      ...(relief ? { relief: (q) => relief({ ...q, angle: wrap(q.angle - top(q.u)) }) } : {}),
      ...(tint ? { tint: (q, b) => tint({ ...q, angle: wrap(q.angle - top(q.u)) }, b) } : {}),
    },
  };
}

/**
 * Corners cut twice (Chaikin), ends kept: a limb authored by its joints bends through a curve the
 * thick section can follow instead of folding on the inside of the knee.
 */
export function rounded(path: readonly Vec3[], radius: readonly number[]) {
  let [p, r] = [[...path], [...radius]];
  for (let pass = 0; pass < 2; pass++) {
    const [q, s]: [Vec3[], number[]] = [[p[0] as Vec3], [r[0] as number]];
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i] as Vec3, p[i + 1] as Vec3];
      const [ra, rb] = [r[i] as number, r[i + 1] as number];
      const at = (t: number): Vec3 => along(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t);
      if (i > 0) {
        q.push(at(0.25));
        s.push(ra + (rb - ra) * 0.25);
      }
      if (i + 2 < p.length) {
        q.push(at(0.75));
        s.push(ra + (rb - ra) * 0.75);
      }
    }
    q.push(p.at(-1) as Vec3);
    s.push(r.at(-1) as number);
    [p, r] = [q, s];
  }
  return { path: p, radius: r };
}
