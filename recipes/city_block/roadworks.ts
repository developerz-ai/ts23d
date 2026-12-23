// What a Manhattan carriageway carries besides asphalt, laid out along each mapped street: the tones
// traffic leaves (paler wheel paths, oil down the middle of a lane and under parked cars, dust in the
// gutter), trenches the utilities cut and patched, manhole covers, catch basins at the kerb, and a
// ladder crosswalk with its stop line wherever the street meets another or ends at the block's rim.

import {
  dmath,
  hex,
  type Lod,
  lathe,
  type Mesh,
  merge,
  planar,
  type Rng,
  type StripId,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { flatGround } from '../_lib/trees/flat-ground.ts';
import { STREET_ASPHALT } from './materials.ts';

/** Top of the asphalt over the slab, metres. */
export const ROAD_TOP = 0.04;
const PAINT: Vec3 = [0.6, 0.59, 0.55];
const SEALER: Vec3 = [0.012, 0.012, 0.012];
const IRON = hex('#5b5753');
const SLOT: Vec3 = [0.006, 0.006, 0.006];

/** 0..1 hash of a place on the street (no draws: the plan's rng stays put). */
export const placeHash = (x: number, y: number): number => {
  const v = dmath.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** A mapped street by the distance along it. */
export interface Path {
  readonly line: readonly Vec2[];
  readonly length: number;
  /** Where one is `s` metres along, and the way the street runs there. */
  readonly at: (s: number) => { readonly p: Vec2; readonly u: Vec2 };
}

export function pathOf(line: readonly Vec2[]): Path {
  const legs: { from: number; len: number; a: Vec2; u: Vec2 }[] = [];
  let length = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a = [0, 0], b = [0, 0]] = [line[i], line[i + 1]];
    const len = dmath.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) continue;
    legs.push({ from: length, len, a, u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] });
    length += len;
  }
  return {
    line,
    length,
    at: (s) => {
      const leg = legs.findLast((l) => l.from <= s) ?? legs[0];
      if (!leg) return { p: line[0] ?? [0, 0], u: [1, 0] };
      const t = s - leg.from;
      return { p: [leg.a[0] + leg.u[0] * t, leg.a[1] + leg.u[1] * t], u: leg.u };
    },
  };
}

/** Point `s` along and `off` to the left of a street. */
const on = (path: Path, s: number, off: number): Vec2 => {
  const { p, u } = path.at(s);
  return [p[0] - u[1] * off, p[1] + u[0] * off];
};

/** A stretch of a street between two of its ends, metres along it. */
export interface Stretch {
  readonly from: number;
  readonly to: number;
}

/** The stretches of a street where `clear` holds from kerb to kerb: two mapped branches that still
 *  share their asphalt have no crosswalk of their own. */
export function stretches(path: Path, width: number, clear: (p: Vec2) => boolean): Stretch[] {
  const out: Stretch[] = [];
  const step = 0.25;
  let from = -1;
  for (let s = 0; s <= path.length + 1e-9; s += step) {
    const ok = [-width / 2, 0, width / 2].every((off) => clear(on(path, s, off)));
    if (ok && from < 0) from = s;
    if ((!ok || s + step > path.length) && from >= 0) {
      if (s - from > 4) out.push({ from, to: s });
      from = -1;
    }
  }
  return out;
}

/** Corners of a rectangle on a street, counter-clockwise, straight at its middle. */
function slab(path: Path, s: number, off: number, long: number, wide: number): Vec2[] {
  const { u } = path.at(s);
  const c = on(path, s, off);
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(
    ([i, j]): Vec2 => [
      c[0] + (u[0] * i * long - u[1] * j * wide) / 2,
      c[1] + (u[1] * i * long + u[0] * j * wide) / 2,
    ],
  );
}

const flat = (points: readonly Vec2[], z: number, color: Vec3, strip: StripId = 'plain'): Mesh =>
  planar({ points: points.map(([x, y]): Vec3 => [x, y, z]), color, strip });

/** Crosswalk by the MUTCD (3B.18, 3B.16): bars 12 to 24 in wide, 12 to 60 in apart, the walk at least
 *  6 ft deep; the stop line 12 to 24 in wide, 4 ft or more ahead of it. */
export const CROSSWALK = { inset: 0.5, deep: 3, bar: 0.4, gap: 0.55, ahead: 1.3, stop: 0.45 };
/** How far from a stretch's end the crosswalk and its stop line reach. */
export const WALK_REACH = CROSSWALK.inset + CROSSWALK.deep + CROSSWALK.ahead + CROSSWALK.stop + 0.4;

/** The crosswalk at one end of a stretch (`way` +1: the street runs on past it) and the stop line. */
export function crosswalk(path: Path, end: number, way: 1 | -1, width: number): Mesh {
  const k = CROSSWALK;
  const mid = end - way * (k.inset + k.deep / 2);
  const clear = width - 0.9;
  const n = Math.floor((clear + k.gap) / (k.bar + k.gap));
  const step = (clear - k.bar) / (n - 1);
  const z = ROAD_TOP + 0.002;
  const bars: Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const off = -clear / 2 + k.bar / 2 + i * step;
    // Tyres take the paint where they run: the bars in the wheel paths are the most worn.
    const worn = 0.42 + 0.4 * placeHash(end + i, off) + (Math.abs(off) > width / 2 - 2 ? 0.18 : 0);
    const c = Math.min(1, worn);
    bars.push(
      flat(slab(path, mid, off, k.deep, k.bar), z, [PAINT[0] * c, PAINT[1] * c, PAINT[2] * c]),
    );
  }
  const stop = end - way * (k.inset + k.deep + k.ahead + k.stop / 2);
  bars.push(
    flat(slab(path, stop, 0, k.stop, width - 0.6), z, [
      PAINT[0] * 0.66,
      PAINT[1] * 0.66,
      PAINT[2] * 0.66,
    ]),
  );
  return merge(bars);
}

/** A trench the utilities cut and filled: its own asphalt, sealed along the saw cut (LOD0). */
export function trench(
  path: Path,
  o: { s: number; off: number; long: number; wide: number; tone: number },
  color: Vec3,
  lod: Lod,
): Mesh {
  const z = ROAD_TOP + 0.002;
  const body = flatGround([slab(path, o.s, o.off, o.long, o.wide)], {
    z,
    strip: STREET_ASPHALT,
    band: 4,
    bigger: 1,
    color: [color[0] * o.tone, color[1] * o.tone, color[2] * o.tone],
  });
  if (lod > 0) return body;
  const seam = 0.07;
  const edges = [
    [0, (o.wide + seam) / 2, o.long + 2 * seam, seam],
    [0, -(o.wide + seam) / 2, o.long + 2 * seam, seam],
    [(o.long + seam) / 2, 0, seam, o.wide],
    [-(o.long + seam) / 2, 0, seam, o.wide],
  ] as const;
  return merge([
    body,
    ...edges.map(([ds, dOff, long, wide]) =>
      flat(slab(path, o.s + ds, o.off + dOff, long, wide), z, SEALER),
    ),
  ]);
}

/** A cast-iron cover, 30 in across in its frame, in the collar of new asphalt it was reset with. */
export function manhole(path: Path, s: number, off: number): Mesh {
  const [x, y] = on(path, s, off);
  const turned = (profile: Vec2[], color: Vec3, strip: StripId): Mesh =>
    lathe({ profile, segments: 12, at: [x, y, 0], color, strip, caps: false });
  return merge([
    turned(
      [
        [0.56, ROAD_TOP - 0.004],
        [0.38, ROAD_TOP + 0.003],
      ],
      SEALER,
      'plain',
    ),
    turned(
      [
        [0.4, ROAD_TOP],
        [0, ROAD_TOP + 0.009],
      ],
      IRON,
      'iron_cast',
    ),
  ]);
}

/** A catch basin's grate in the gutter: an iron frame with the slots across the kerb line. */
export function catchBasin(path: Path, s: number, side: 1 | -1, width: number): Mesh {
  const off = side * (width / 2 - 0.36);
  const z = ROAD_TOP + 0.002;
  const [long, wide] = [1.1, 0.6];
  const bars: Mesh[] = [];
  const n = 7;
  // Bar, slot, bar … side by side, so nothing lies on anything.
  for (let i = 0; i < 2 * n + 1; i++) {
    const w = long / (2 * n + 1);
    bars.push(
      flat(
        slab(path, s - long / 2 + (i + 0.5) * w, off, w, wide),
        z,
        i % 2 ? SLOT : IRON,
        i % 2 ? 'plain' : 'iron_cast',
      ),
    );
  }
  return merge(bars);
}

/** What traffic does to the asphalt `off` metres from the middle of a street `width` wide: a factor
 *  per channel. Wheels polish the binder off the pale stone; engines drip between them. */
const PROFILE: readonly (readonly [fromKerb: number, tone: Vec3])[] = [
  [0, [1.3, 1.22, 1.08]], // gutter dust
  [0.5, [1.12, 1.09, 1.03]],
  [1.4, [0.74, 0.74, 0.75]], // under the parked cars' engines
  [2.35, [1.04, 1.04, 1.04]],
  [3.0, [1.3, 1.3, 1.29]], // near wheel path
  [3.7, [0.8, 0.8, 0.8]], // the drip line of the lane
  [4.4, [1.28, 1.28, 1.27]], // far wheel path
];

/** Offsets from the middle where a street `width` wide is cut to carry the tones. */
export function laneCuts(width: number): number[] {
  const kerb = PROFILE.map(([d]) => width / 2 - d).filter((d) => d > 0.2);
  return [...kerb.map((d) => -d), 0, ...kerb.reverse()];
}

export function laneTone(off: number, width: number): Vec3 {
  const d = width / 2 - Math.abs(off);
  const i = PROFILE.findIndex(([at]) => at >= d);
  const last = PROFILE[PROFILE.length - 1]?.[1] ?? [1, 1, 1];
  if (i < 0) return last;
  const [hi, lo] = [PROFILE[i], PROFILE[Math.max(0, i - 1)]];
  if (!hi || !lo) return last;
  const t = hi[0] > lo[0] ? Math.max(0, (d - lo[0]) / (hi[0] - lo[0])) : 0;
  return [0, 1, 2].map((k) => (lo[1][k] ?? 1) + ((hi[1][k] ?? 1) - (lo[1][k] ?? 1)) * t) as [
    number,
    number,
    number,
  ];
}

/** A rectangle of the street that carries no lane paint. */
export interface Bare extends Stretch {
  readonly path: Path;
  readonly off: readonly [number, number];
}

export const isBare = (p: Vec2, bare: readonly Bare[]): boolean =>
  bare.some((b) => {
    const { p: a, u } = b.path.at((b.from + b.to) / 2);
    const [x, y] = [p[0] - a[0], p[1] - a[1]];
    const [s, off] = [x * u[0] + y * u[1], -x * u[1] + y * u[0]];
    return Math.abs(s) < (b.to - b.from) / 2 && off > b.off[0] && off < b.off[1];
  });

/** All of it for one street: the meshes, and where its lane paint has to stop. */
export function roadworks(
  path: Path,
  spans: readonly Stretch[],
  width: number,
  o: { readonly rng: Rng; readonly color: Vec3; readonly lod: Lod },
): { meshes: Mesh[]; bare: Bare[] } {
  const meshes: Mesh[] = [];
  const bare: Bare[] = [];
  for (const { from, to } of spans) {
    if (to - from < 2 * WALK_REACH + 4) continue;
    for (const [end, way] of [
      [from, -1],
      [to, 1],
    ] as const) {
      meshes.push(crosswalk(path, end, way, width));
      const far = end - way * WALK_REACH;
      bare.push({
        path,
        from: Math.min(end, far),
        to: Math.max(end, far),
        off: [-width / 2 + 0.25, width / 2 - 0.25],
      });
      if (o.lod === 0)
        for (const side of [-1, 1] as const)
          meshes.push(catchBasin(path, far - way * 0.9, side, width));
    }
    // Every ten to twenty metres someone has been at the mains: a trench down the lane, or one
    // across from the main to a house; a cover between two of them.
    let s = from + WALK_REACH + o.rng.range(2, 5);
    for (let i = 0; ; i++) {
      const down = o.rng.next() < 0.55;
      const [long, wide] = down
        ? [o.rng.range(4, 9), o.rng.range(0.7, 1.1)]
        : [o.rng.range(0.8, 1.3), width * o.rng.range(0.34, 0.48)];
      const side = o.rng.next() < 0.5 ? -1 : 1;
      const off = down ? side * o.rng.range(0.7, 1.7) : side * (width / 2 - 0.08 - wide / 2);
      // Two in three are fresher than the street and black, the rest older and bleached.
      const tone = o.rng.next() < 0.66 ? o.rng.range(0.5, 0.72) : o.rng.range(1.18, 1.36);
      const cover = o.rng.range(-1.6, 1.6);
      const gap = o.rng.range(5, 11);
      if (s + long + gap > to - WALK_REACH - 1) break;
      if (o.lod < 2)
        meshes.push(trench(path, { s: s + long / 2, off, long, wide, tone }, o.color, o.lod));
      if (o.lod < 2)
        bare.push({ path, from: s, to: s + long, off: [off - wide / 2, off + wide / 2] });
      if (o.lod === 0 && i % 2 === 0) meshes.push(manhole(path, s + long + gap / 2, cover));
      s += long + gap;
    }
  }
  return { meshes, bare };
}
