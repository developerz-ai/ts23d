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
  mappedOf,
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
  /** A crease in the cloth: the bottom of a valley, how dark it lies (0 a crest … 1 black). Gear
   *  lies on the body, not in the creases: `kept` leaves these rings to `limb`. */
  readonly valley?: number;
}

/** A station: centre, reach front / back / outside (inside = outside unless given), options. */
export const st = (
  at: Vec3,
  f: number,
  b: number,
  o: number,
  more: { i?: number; sq?: number; lod?: Lod; fold?: number; valley?: number } = {},
): Station => ({
  at,
  r: [f, b, o, more.i ?? o],
  ...(more.sq === undefined ? {} : { sq: more.sq }),
  ...(more.lod === undefined ? {} : { lod: more.lod }),
  ...(more.fold === undefined ? {} : { fold: more.fold }),
  ...(more.valley === undefined ? {} : { valley: more.valley }),
});

/** A body part's skin as gear sees it: the stations its LOD kept, and which way is outside. */
export interface Surface {
  readonly stations: readonly Station[];
  /** Where the first ring's outside faces (its front is +X). */
  readonly outside: Vec3;
  /** How far inside its round the flats of the body lie as it is drawn, a share of the radius
   *  (`flatOf` its sides): gear's edges sink that deep, or they end in the air over a flat. */
  readonly flat: number;
}

/** A polygon inside its circle looks thinner the fewer its sides: a ring is drawn this much larger, to
 *  the same mean radius. */
const grown = (sides: number): number => 2 / (1 + dmath.cos(Math.PI / sides));
/** `Surface.flat` of a limb drawn with `sides`: 4 % on eight, 7 % on six, 17 % on four. */
export const flatOf = (sides: number): number => 1 - grown(sides) * dmath.cos(Math.PI / sides);

/** The rings a LOD draws. */
const drawn = (stations: readonly Station[], lod: Lod): readonly Station[] =>
  stations.filter((s) => (s.lod ?? 2) >= lod);

/** The stations gear lies on at a LOD: the body's, without the creases of the cloth on it. */
export const kept = (stations: readonly Station[], lod: Lod): readonly Station[] =>
  drawn(stations, lod).filter((s) => s.valley === undefined);

/** The bottom of a crease: where, across which line, how wide the limb is there, how dark. */
export interface Valley {
  readonly at: Vec3;
  readonly along: Vec3;
  readonly reach: number;
  readonly dark: number;
}

/** The valleys among a limb's rings. */
export const valleysOf = (stations: readonly Station[]): Valley[] =>
  stations.flatMap((s, i) =>
    s.valley
      ? [
          {
            at: s.at,
            along: normalize(sub((stations[i + 1] ?? s).at, (stations[i - 1] ?? s).at)),
            reach: 1.6 * Math.max(...s.r),
            dark: s.valley,
          },
        ]
      : [],
  );

/** Cloth with its valleys in their own shade: at a figure's size the light alone loses them. */
export function creased(m: Mesh, valleys: readonly Valley[]): Mesh {
  const colors = m.colors.slice();
  for (let v = 0; v < colors.length; v += 3) {
    const p: Vec3 = [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    let k = 1;
    for (const c of valleys) {
      const d = sub(p, c.at);
      if (dot(d, d) > c.reach * c.reach) continue;
      const off = dot(d, c.along) / 0.013;
      k = Math.min(k, 1 - c.dark * dmath.exp(-off * off));
    }
    for (let c = 0; c < 3; c++) colors[v + c] = (colors[v + c] ?? 0) * k;
  }
  return { ...m, colors };
}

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

/** The point at angle `a` on a ring as `limb` draws it with `sides`: on the flat between two corners,
 *  half a step off the axis, `lift` metres proud of it. */
export function drawnAt(p: Placed, a: number, sides: number, lift = 0): Vec3 {
  const step = (2 * Math.PI) / sides;
  const drawn = (k: number): Vec3 =>
    add(p.s.at, scale(sub(onRing(p, (k + 0.5) * step), p.s.at), grown(sides)));
  /** Which way the flat from corner `k` to the next looks, in the plane of the ring. */
  const facing = (k: number): Vec3 => {
    const [from, along] = [sub(drawn(k), p.s.at), normalize(sub(drawn(k + 1), drawn(k)))];
    return normalize(sub(from, scale(along, dot(from, along))));
  };
  /** A corner moved out until both flats that meet on it are `lift` further. */
  const corner = (k: number): Vec3 => {
    const [m, n] = [facing(k - 1), facing(k)];
    return add(drawn(k), scale(add(m, n), lift / (1 + dot(m, n))));
  };
  const at = a / step - 0.5;
  const k = Math.floor(at + 1e-9);
  return between(corner(k), corner(k + 1), at - k);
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
  const placed = framed(drawn(o.stations, o.lod), o.front ?? [1, 0, 0], o.outside ?? [0, 1, 0]);
  const round = grown(o.segments);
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
  const ring = drawn(o.stations.slice(0, cut), o.lod).length;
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
      ...mappedOf(m),
    };
  };
  const all = m.positions.length / 3;
  return [part(0, (ring + 1) * row), part(ring * row, all)];
}
