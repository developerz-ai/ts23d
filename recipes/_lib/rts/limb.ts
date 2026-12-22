// Limbs, torsos and boots as cross-sections: a `Station` is one ring's centre with its own reach to
// the front, back, outside and inside, so a calf bulges behind and a deltoid outside where a tapered
// tube is round. `limb` lofts the stations along their centre line (the frame turns with the bends,
// so an arm that leaves the chest sideways and drops makes its own shoulder). Gear is laid on the same
// stations (panel.ts). A station names the coarsest LOD it survives to, so one table serves all three.

import {
  add,
  cross,
  dmath,
  dot,
  type Lod,
  loft,
  type Mesh,
  normalize,
  scale,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';

export interface Station {
  readonly at: Vec3;
  /** Reach from the centre line (m): front, back, outside, inside. */
  readonly r: readonly [number, number, number, number];
  /** 0 an ellipse … 1 nearly a box. Default 0. */
  readonly sq?: number;
  /** Coarsest LOD that keeps this ring. Default 2 (every LOD). */
  readonly lod?: Lod;
  /** Depth of the cloth folds round this ring (share of the radius). LOD0. */
  readonly fold?: number;
}

/** A station: centre, reach front / back / outside (inside = outside unless given), options. */
export const st = (
  at: Vec3,
  f: number,
  b: number,
  o: number,
  more: { i?: number; sq?: number; lod?: Lod; fold?: number } = {},
): Station => ({
  at,
  r: [f, b, o, more.i ?? o],
  ...(more.sq === undefined ? {} : { sq: more.sq }),
  ...(more.lod === undefined ? {} : { lod: more.lod }),
  ...(more.fold === undefined ? {} : { fold: more.fold }),
});

/** A body part's skin as gear sees it: the stations its LOD kept, and which way is outside. */
export interface Surface {
  readonly stations: readonly Station[];
  /** Where the first ring's outside faces (its front is +X). */
  readonly outside: Vec3;
}

/** The stations a LOD keeps. */
export const kept = (stations: readonly Station[], lod: Lod): readonly Station[] =>
  stations.filter((s) => (s.lod ?? 2) >= lod);

/** The point `t` of the way from a to b. */
export const between = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));

/** `v` turned by the smallest rotation that takes unit `from` onto unit `to`. */
function carry(v: Vec3, from: Vec3, to: Vec3): Vec3 {
  const k = cross(from, to);
  const c = dot(from, to);
  // v·c + k×v + k(k·v)/(1+c); opposite tangents (c = −1) never happen on a limb.
  return add(add(scale(v, c), cross(k, v)), scale(k, dot(k, v) / Math.max(1e-6, 1 + c)));
}

export interface Placed {
  readonly s: Station;
  readonly front: Vec3;
  readonly side: Vec3;
  /** Metres along the centre line. */
  readonly along: number;
}

/** Each station with its cross-section axes: `front` and `side` carried along the centre line. */
export function framed(stations: readonly Station[], front: Vec3, outside: Vec3): Placed[] {
  const at = (i: number): Vec3 =>
    stations[Math.min(stations.length - 1, Math.max(0, i))]?.at ?? [0, 0, 0];
  const out: Placed[] = [];
  let [f, o, t0, along] = [front, outside, [0, 0, 0] as Vec3, 0];
  for (const [i, s] of stations.entries()) {
    const t = normalize(sub(at(i + 1), at(i - 1)));
    if (i === 0) {
      // Square the given axes to the first tangent.
      f = normalize(sub(f, scale(t, dot(f, t))));
      const w = cross(t, f);
      o = dot(w, outside) < 0 ? scale(w, -1) : w;
    } else {
      f = carry(f, t0, t);
      o = carry(o, t0, t);
      along += dmath.hypot(...sub(s.at, at(i - 1)));
    }
    out.push({ s, front: f, side: o, along });
    t0 = t;
  }
  return out;
}

/** The point at angle `a` (0 = front, π/2 = outside) on one placed ring, `lift` metres proud. */
export function onRing(p: Placed, a: number, lift = 0): Vec3 {
  const [c, s] = [dmath.cos(a), dmath.sin(a)];
  const [f, b, o, i] = p.s.r;
  const e = 1 / (1 + 1.6 * (p.s.sq ?? 0));
  const bend = (v: number): number => (v < 0 ? -1 : 1) * dmath.pow(Math.abs(v), e);
  const x = bend(c) * ((c > 0 ? f : b) + lift);
  const y = bend(s) * ((s > 0 ? o : i) + lift);
  return add(p.s.at, add(scale(p.front, x), scale(p.side, y)));
}

export interface LimbOptions {
  readonly lod: Lod;
  readonly stations: readonly Station[];
  readonly segments: number;
  readonly color: Vec3;
  /** Which way the first ring's front faces. Default +X. */
  readonly front?: Vec3;
  /** Which way its outside faces. Default +Y (a left limb; mirror it for the right). */
  readonly outside?: Vec3;
  readonly capStart?: boolean;
  readonly capEnd?: boolean;
}

/** Loft a limb through its stations. Rings a coarser LOD drops are skipped, never decimated. */
export function limb(o: LimbOptions): Mesh {
  const placed = framed(kept(o.stations, o.lod), o.front ?? [1, 0, 0], o.outside ?? [0, 1, 0]);
  // A polygon inside its circle looks thinner the fewer its sides: grow it to the same mean radius.
  const round = 2 / (1 + dmath.cos(Math.PI / o.segments));
  const rings = placed.map((p, i) =>
    Array.from({ length: o.segments }, (_, k) => {
      // Half a step off the axis: a flat faces front, so a four-sided far limb is not a diamond.
      const a = ((k + 0.5) / o.segments) * Math.PI * 2;
      const fold = o.lod === 0 ? (p.s.fold ?? 0) : 0;
      const w = round + fold * dmath.sin(3 * a + i * 2.3) + fold * 0.6 * dmath.sin(5 * a - i * 1.7);
      return add(p.s.at, scale(sub(onRing(p, a), p.s.at), w));
    }),
  );
  return loft({
    rings,
    color: o.color,
    ...(o.capStart ? { capStart: true } : {}),
    ...(o.capEnd ? { capEnd: true } : {}),
  });
}

/**
 * `limb` cut in two at station `cut` (an index into `stations`, one every LOD keeps): the two
 * halves share that ring's points and normals, so a thigh and a shin are separate parts for a
 * rigger and one unbroken trouser leg to the eye.
 */
export function limbPair(o: Omit<LimbOptions, 'capStart' | 'capEnd'>, cut: number): [Mesh, Mesh] {
  const m = limb(o);
  const ring = kept(o.stations.slice(0, cut), o.lod).length;
  const row = o.segments + 1;
  const part = (v0: number, v1: number): Mesh => {
    const indices: number[] = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const abc = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
      if (abc.every((i) => i >= v0 && i < v1)) indices.push(...abc.map((i) => i - v0));
    }
    return {
      positions: m.positions.slice(v0 * 3, v1 * 3),
      normals: m.normals.slice(v0 * 3, v1 * 3),
      uvs: m.uvs.slice(v0 * 2, v1 * 2),
      colors: m.colors.slice(v0 * 3, v1 * 3),
      indices: new Uint32Array(indices),
    };
  };
  const all = m.positions.length / 3;
  return [part(0, (ring + 1) * row), part(ring * row, all)];
}
