// Gear that lies on the body: plates (`panel`), bands round a limb or a waist (`hoop`), straps run
// over a shoulder (`strap`) and points to hang a pouch from (`spotOn`), all measured on the stations
// the body itself was lofted from (limb.ts). Armour, aprons and webbing follow the figure's form and
// pose instead of standing on it as boxes.

import {
  add,
  cross,
  dmath,
  dot,
  type Lod,
  loft,
  type Mesh,
  MeshBuilder,
  normalize,
  scale,
  spanOf,
  stripRect,
  sub,
  type Vec3,
} from '@developerz.ai/ts23d';
import { between, framed, limb, onRing, type Placed, type Station, type Surface } from './limb.ts';

/** World height of a strip's V band on a garment plate (the cloth and leather strips' own scale). */
const BAND = 0.5;

const FRONT: Vec3 = [1, 0, 0];
/** A body's stations with their axes: what gear on it is measured from. */
export const framedOn = (s: Surface): Placed[] => framed(s.stations, FRONT, s.outside);

/** The ring of a framed body `along` metres from its start, between its two neighbours. */
export function ringAt(placed: readonly Placed[], along: number): Placed {
  const j = placed.findIndex((p) => p.along >= along);
  const hi = placed[j < 0 ? placed.length - 1 : j] as Placed;
  const lo = placed[Math.max(0, (j < 0 ? placed.length - 1 : j) - 1)] as Placed;
  const span = hi.along - lo.along;
  const t = span > 0 ? Math.min(1, Math.max(0, (along - lo.along) / span)) : 0;
  const mix = (a: number, b: number): number => a + (b - a) * t;
  return {
    s: {
      at: between(lo.s.at, hi.s.at, t),
      r: [
        mix(lo.s.r[0], hi.s.r[0]),
        mix(lo.s.r[1], hi.s.r[1]),
        mix(lo.s.r[2], hi.s.r[2]),
        mix(lo.s.r[3], hi.s.r[3]),
      ],
      sq: mix(lo.s.sq ?? 0, hi.s.sq ?? 0),
    },
    front: normalize(between(lo.front, hi.front, t)),
    side: normalize(between(lo.side, hi.side, t)),
    along,
  };
}

/** Where a point of a body's surface is and which way it faces: gear sits here. */
export interface Spot {
  readonly at: Vec3;
  /** Unit, away from the centre line. */
  readonly out: Vec3;
  /** Heading of `out` in plan (rad about +Z): the yaw that turns a part's +X outward. */
  readonly yaw: number;
}

/** The surface of a body `along` metres up its centre line at angle `a`, `lift` metres proud. */
export function spotOn(on: Surface, along: number, a: number, lift = 0): Spot {
  const p = ringAt(framedOn(on), along);
  const at = onRing(p, a, lift);
  const out = normalize(sub(onRing(p, a, lift + 0.1), onRing(p, a, lift)));
  return { at, out, yaw: dmath.atan2(out[1], out[0]) };
}

/** A corner of a plate's grid: row, column. */
type Cell = readonly [number, number];

export interface PanelOptions {
  readonly lod: Lod;
  readonly on: Surface;
  /** Where along the body, in metres of centre line from the first station. */
  readonly from: number;
  readonly to: number;
  /** Half width as an angle at `from` and at `to`, about `centre` (0 = front, π/2 = outside). */
  readonly half: readonly [number, number];
  readonly centre?: number;
  /** How proud of the body the face stands, at `from` and at `to`. */
  readonly lift: number | readonly [number, number];
  /** Extra rise in the middle of the plate (a cop, a pad), falling to nothing at its edges. */
  readonly dome?: number;
  readonly rows: number;
  readonly cols: number;
  readonly color: Vec3;
}

/**
 * A plate lying on a limb or torso: a face `lift` proud of the surface, its four edges closed back
 * into it (LOD0/1; far away the face alone, which nothing sees behind).
 */
export function panel(o: PanelOptions): Mesh {
  const placed = framedOn(o.on);
  const [l0, l1] = typeof o.lift === 'number' ? [o.lift, o.lift] : o.lift;
  const point = (r: number, c: number, proud: boolean): Vec3 => {
    const t = r / o.rows;
    const half = o.half[0] + (o.half[1] - o.half[0]) * t;
    const a = (o.centre ?? 0) + half * ((2 * c) / o.cols - 1);
    const rise = (o.dome ?? 0) * dmath.sin(Math.PI * t) * dmath.sin((Math.PI * c) / o.cols);
    const ring = ringAt(placed, o.from + (o.to - o.from) * t);
    // The edge sinks under the flats of the body, a polygon, and half a per cent further.
    const sink = Math.max(0.006, Math.max(0.045, o.on.flat + 0.005) * Math.max(...ring.s.r));
    return onRing(ring, a, proud ? l0 + (l1 - l0) * t + rise : -sink);
  };
  const rect = stripRect('plain');
  const b = new MeshBuilder();
  const centre = ringAt(placed, (o.from + o.to) / 2).s.at;
  /** A grid of points wound so it faces away from the body's centre line. */
  const sheet = (grid: readonly (readonly Vec3[])[], away: Vec3): void => {
    const g = (r: number, c: number): Vec3 =>
      grid[Math.min(grid.length - 1, Math.max(0, r))]?.[
        Math.min((grid[0]?.length ?? 1) - 1, Math.max(0, c))
      ] ?? [0, 0, 0];
    const facing = cross(sub(g(0, 1), g(0, 0)), sub(g(1, 0), g(0, 0)));
    const flip = dot(facing, away) < 0;
    // V runs in true metres inside the strip's band; a plate taller than the band squeezes into it.
    const tall = grid.reduce((h, _, r) => h + dmath.hypot(...sub(g(r, 0), g(r - 1, 0))), 0);
    const perMetre = 0.98 / Math.max(BAND, tall);
    let v = 0;
    const ids = grid.map((row, r) => {
      if (r > 0) v += dmath.hypot(...sub(g(r, 0), g(r - 1, 0)));
      let u = 0;
      return row.map((p, c) => {
        if (c > 0) u += dmath.hypot(...sub(p, g(r, c - 1)));
        const n = normalize(cross(sub(g(r, c + 1), g(r, c - 1)), sub(g(r + 1, c), g(r - 1, c))));
        return b.vertex({
          p,
          n: flip ? scale(n, -1) : n,
          uv: [
            rect.u0 + u / spanOf('plain'),
            rect.v0 + (0.01 + v * perMetre) * (rect.v1 - rect.v0),
          ],
          color: o.color,
        });
      });
    });
    for (let r = 0; r + 1 < grid.length; r++)
      for (let c = 0; c + 1 < (grid[0]?.length ?? 0); c++) {
        const q = [ids[r]?.[c], ids[r]?.[c + 1], ids[r + 1]?.[c + 1], ids[r + 1]?.[c]].map(
          (i) => i ?? 0,
        ) as [number, number, number, number];
        if (flip) b.quad(q[0], q[3], q[2], q[1]);
        else b.quad(...q);
      }
  };
  const face = Array.from({ length: o.rows + 1 }, (_, r) =>
    Array.from({ length: o.cols + 1 }, (_, c) => point(r, c, true)),
  );
  const mid = face[Math.floor(o.rows / 2)]?.[Math.floor(o.cols / 2)] ?? centre;
  sheet(face, sub(mid, centre));
  if (o.lod === 2) return b.build();
  /** One edge of the plate; `inner` is the same run of cells one step in, so it faces the other way. */
  const edge = (at: (i: number) => Cell, inner: (i: number) => Cell, n: number): void => {
    const run = Array.from({ length: n + 1 }, (_, i) => at(i));
    const k = Math.floor(n / 2);
    sheet(
      [run.map(([r, c]) => point(r, c, true)), run.map(([r, c]) => point(r, c, false))],
      sub(point(...at(k), true), point(...inner(k), true)),
    );
  };
  const { rows, cols } = o;
  edge(
    (c) => [0, c],
    (c) => [1, c],
    cols,
  );
  edge(
    (c) => [rows, c],
    (c) => [rows - 1, c],
    cols,
  );
  edge(
    (r) => [r, 0],
    (r) => [r, 1],
    rows,
  );
  edge(
    (r) => [r, cols],
    (r) => [r, cols - 1],
    rows,
  );
  return b.build();
}

export interface HoopOptions {
  readonly lod: Lod;
  readonly on: Surface;
  /** Metres of centre line from the first station. */
  readonly from: number;
  readonly to: number;
  /** How proud of the body it stands at each edge. */
  readonly lift: readonly [number, number];
  readonly segments: number;
  readonly color: Vec3;
}

/** A band all the way round a limb or waist (belt, cuff, collar), its edges turned into the body. */
export function hoop(o: HoopOptions): Mesh {
  const placed = framedOn(o.on);
  const run = normalize(sub(ringAt(placed, o.to).s.at, ringAt(placed, o.from).s.at));
  /** The body's ring at `along`, `lift` proud, `slip` metres on along the band's own run. */
  const station = (along: number, lift: number, slip = 0): Station => {
    const s = ringAt(placed, along).s;
    const [f, b, out, i] = s.r;
    return { ...s, at: add(s.at, scale(run, slip)), r: [f + lift, b + lift, out + lift, i + lift] };
  };
  const mid = placed.find((p) => p.along >= (o.from + o.to) / 2) ?? placed[0];
  return limb({
    lod: o.lod,
    segments: o.segments,
    color: o.color,
    ...(mid ? { front: mid.front, outside: mid.side } : {}),
    stations: [
      // The lips start a hair apart so the edge ring has a direction of its own, at a body's end too.
      station(o.from, -0.004, -1e-3),
      station(o.from, o.lift[0]),
      station(o.to, o.lift[1]),
      station(o.to, -0.004, 1e-3),
    ],
  });
}

export interface StrapOptions {
  readonly on: Surface;
  /** The strap's run over the surface: [metres along the body, angle round it] per point. */
  readonly path: readonly (readonly [number, number])[];
  readonly width: number;
  /** Its thickness, standing on the surface. */
  readonly thick: number;
  readonly color: Vec3;
}

/** A flat strap laid over the body through `path`. */
export function strap(o: StrapOptions): Mesh {
  // Halfway points too: a chord between two spots would dive under a rounded shoulder.
  const run = o.path.flatMap(([along, a], i) => {
    const next = o.path[i + 1];
    return next
      ? [
          [along, a],
          [(along + next[0]) / 2, (a + next[1]) / 2],
        ]
      : [[along, a]];
  });
  const spots = run.map(([along = 0, a = 0]) => spotOn(o.on, along, a));
  const at = (i: number): Vec3 =>
    spots[Math.min(spots.length - 1, Math.max(0, i))]?.at ?? [0, 0, 0];
  const rings = spots.map((s, i): Vec3[] => {
    const side = scale(normalize(cross(sub(at(i + 1), at(i - 1)), s.out)), o.width / 2);
    const [low, high] = [scale(s.out, -0.006), scale(s.out, o.thick)];
    return [
      add(add(s.at, low), side),
      add(add(s.at, high), scale(side, 0.92)),
      add(add(s.at, high), scale(side, -0.92)),
      sub(add(s.at, low), side),
    ];
  });
  return loft({ rings, color: o.color, capStart: true, capEnd: true });
}
