// Jupiter shared module: true-scale constants, the livery palette (paint colours sampled from the
// 1994+ Golden Spike NHP scheme, see README.md) mapped onto material-library strips, the layout
// derived from the Whyte arrangement, and small builders every part module uses.

import {
  type BoxOptions,
  type BuildContext,
  beam,
  box,
  type Check,
  dmath,
  hex,
  inspect,
  type LatheOptions,
  type Lod,
  lathe,
  type Mesh,
  NATURAL,
  type StripId,
  tiled,
  type Vec2,
  type Vec3,
  whyteAxles,
} from '@developerz.ai/ts23d';
import { HULL_ENAMEL } from '../_lib/hull/enamel.ts';

// ---------------------------------------------------------------- dimensions (m, +X front, Z up)
export const GAUGE = 1.435;
export const HEAD = 0.072;
export const TIE_H = 0.15;
export const RAIL_H = 0.14;
export const RAIL_TOP = TIE_H + RAIL_H;
export const RAIL_Y = GAUGE / 2 + HEAD / 2;
export const TREAD_W = 0.13;
export const DRIVER_R = 0.813;
export const LEAD_R = 0.38;
export const TENDER_R = 0.38;
/** Gap between wheel rims; gives the (estimated) 8 ft driver wheelbase with 1.626 m drivers. */
export const SPACING = 0.814;
export const CRANK = 0.3;
export const SPEED = 4;
export const FRAME_Y = 0.5;
export const CYL_Z = 1.42;
export const ROD_Y = 0.98;
export const BOILER_Z = 2.4;
export const BOILER_R = 0.62;
export const SMOKEBOX_R = 0.68;
export const DECK_Z = 1.75;
/** Buffer beam: its front face ahead of `beamX`, half width, foot and top. */
export const BEAM = { front: 0.025, half: 1.25, z0: 0.87, z1: 1.17 } as const;
export const BOARD_Z = RAIL_TOP + 2 * DRIVER_R + 0.06;

// ---------------------------------------------------------------- livery → material strips
/** Caledonian blue (1994 repaint, refined from "Pepsi" blue): cab, tender, pilot, sand dome. */
export const BLUE = hex('#0b3da8');
/** Vermilion-crimson: wheel centres, window frames, roof, tender panels and stripes. */
export const RED = hex('#cc1f18');
/** Black engine enamel: frames, saddle, firebox, lead truck. */
export const BLACK = hex('#2b2b2e');
/** Russia iron jacket: planished dark grey sheet iron, oiled (the `enamel` clear coat gives the
 *  sky's blue it shows in the photos). */
export const RUSSIA = hex('#4a5058');
/** Smokebox and stack: graphite-black sheet iron. */
export const GRAPHITE = hex('#333335');
export const GREEN = hex('#1f6a3a');
/** Rolled steel tyres, dull with oil and brake dust; the cast strip's grain, bent round a ring, was bark. */
export const TYRE = hex('#6a6866');
/** Polished brass reads as cream at the measured albedo under the studio sky; the photos show a
 *  warmer gold, so the strip gets a light warm tint. */
export const BRASS = hex('#f4d694');
export const GLASS = hex('#9fb4c0');

export interface Finish {
  readonly color: Vec3;
  readonly strip: StripId;
}
/** Every surface on the engine names one of these: strip + vertex colour, nothing else. Coach
 *  paint, engine black, jacket and graphite are all smooth films, on wood and iron alike (every
 *  photo): the calm hull enamel, put at true scale on its way in (`worn`). */
export const F = {
  blue: { color: BLUE, strip: HULL_ENAMEL },
  red: { color: RED, strip: HULL_ENAMEL },
  black: { color: BLACK, strip: HULL_ENAMEL },
  green: { color: GREEN, strip: HULL_ENAMEL },
  russia: { color: RUSSIA, strip: HULL_ENAMEL },
  smokebox: { color: GRAPHITE, strip: HULL_ENAMEL },
  castIron: { color: NATURAL, strip: 'iron_cast' },
  tyre: { color: TYRE, strip: HULL_ENAMEL },
  rust: { color: NATURAL, strip: 'iron_rust' },
  brass: { color: BRASS, strip: 'brass' },
  steel: { color: NATURAL, strip: 'aluminium' },
  chrome: { color: NATURAL, strip: 'chrome' },
  oak: { color: NATURAL, strip: 'oak' },
  pine: { color: NATURAL, strip: 'pine' },
  ties: { color: NATURAL, strip: 'wood_weathered' },
  glass: { color: GLASS, strip: 'glass' },
  ballast: { color: hex('#b9b2a4'), strip: 'stone' },
  rubber: { color: NATURAL, strip: 'rubber' },
} as const satisfies Record<string, Finish>;

/** The sign-writer's face for every name and number: a heavy roman, as in the photos. */
export const LETTERS = { font: 'serif', weight: 0.13, segments: 2 } as const;

// ---------------------------------------------------------------- layout
export interface Axle {
  readonly role: string;
  readonly x: number;
  readonly radius: number;
}
export interface Layout {
  readonly lod: Lod;
  readonly segs: number;
  readonly drivers: readonly Axle[];
  readonly leads: readonly Axle[];
  readonly frontDriver: number;
  readonly truckX: number;
  readonly smokeFront: number;
  readonly beamX: number;
  readonly pilotTip: number;
  readonly cabFront: number;
  readonly cabRear: number;
  readonly tenderFront: number;
  readonly tenderRear: number;
  readonly cylX: number;
  readonly guideFront: number;
  readonly guideRear: number;
  readonly barrelFront: number;
  readonly barrelRear: number;
  readonly stackX: number;
  readonly stackBase: number;
  /** Z of the stack's mouth. */
  readonly stackTop: number;
}

/** Stack height over the smokebox: with its foot 2.73 m up, 4.6 m over the rail (README). */
export const STACK_H = 1.85;

/** Lay the engine out from the Whyte arrangement; the rear driver sits at x = 0. */
export function layoutOf(ctx: BuildContext, arrangement: string): Layout {
  const raw = whyteAxles(arrangement, {
    leading: LEAD_R,
    driving: DRIVER_R,
    trailing: LEAD_R,
    spacing: SPACING,
  });
  const rear = Math.min(...raw.filter((a) => a.role === 'driving').map((a) => a.x));
  // The lead truck sits ahead of the cylinders, a little further out than the even spacing.
  const axles = raw.map((a) => ({ ...a, x: a.x - rear + (a.role === 'leading' ? 0.6 : 0) }));
  const drivers = axles.filter((a) => a.role === 'driving').sort((a, b) => b.x - a.x);
  const leads = axles.filter((a) => a.role === 'leading').sort((a, b) => b.x - a.x);
  const front = Math.max(...axles.map((a) => a.x + a.radius));
  const frontDriver = drivers[0]?.x ?? 2.44;
  const truckX = leads.length ? leads.reduce((s, a) => s + a.x, 0) / leads.length : front - 0.8;
  const smokeFront = front + 0.22;
  const beamX = smokeFront + 0.3;
  const cabFront = -0.9;
  const cabRear = -3.3;
  const tenderFront = cabRear - 0.25;
  const cylX = truckX + 0.05;
  return {
    lod: ctx.lod,
    segs: ctx.pick([28, 14, 6]),
    drivers,
    leads,
    frontDriver,
    truckX,
    smokeFront,
    beamX,
    pilotTip: beamX + 0.95,
    cabFront,
    cabRear,
    tenderFront,
    tenderRear: tenderFront - 5.6,
    cylX,
    guideFront: cylX - 0.5,
    guideRear: frontDriver + 1.0,
    barrelFront: smokeFront - 1.05,
    barrelRear: cabFront + 0.05,
    stackX: smokeFront - 0.45,
    stackBase: BOILER_Z + SMOKEBOX_R - 0.06,
    stackTop: BOILER_Z + SMOKEBOX_R - 0.06 + STACK_H,
  };
}

/** Wagon-top barrel: full radius for this length ahead of the firebox, then a taper of TAPER_LEN
 *  down to TAPER × BOILER_R, which runs on to the smokebox. */
export const WAGON_LEN = 1.0;
export const TAPER_LEN = 0.4;
export const TAPER = 0.95;

/** Jacket radius (barrel or smokebox) at station x: what bands, rivets and stanchions sit on. */
export function jacketRadius(L: Layout, x: number): number {
  if (x >= L.barrelFront - 0.02) return SMOKEBOX_R;
  const t = Math.min(1, Math.max(0, (x - L.barrelRear - WAGON_LEN) / TAPER_LEN));
  return BOILER_R * (1 - (1 - TAPER) * t);
}

/**
 * Distance from the axis, along a direction `u` metres off a vertex direction, to the facet of a
 * `segments`-sided lathe of radius r whose vertex lies on that direction (lathes put vertices on
 * ±Y for a Z-axis lathe, on ±Y and ±Z for an X-axis one when `segments` is a multiple of 4).
 * Decals and rivets sit on these flats, not on the true circle a chord sags inside.
 */
export function facetDepth(r: number, segments: number, u: number): number {
  const step = (Math.PI * 2) / segments;
  const a = Math.abs(u);
  const k = Math.min(Math.floor(dmath.asin(Math.min(1, a / r)) / step), segments / 4 - 1);
  const [x0, y0] = [r * dmath.sin(k * step), r * dmath.cos(k * step)];
  const [x1, y1] = [r * dmath.sin((k + 1) * step), r * dmath.cos((k + 1) * step)];
  return y0 + ((y1 - y0) * (a - x0)) / (x1 - x0);
}

/** Radius of the facet of a `segments`-sided X-axis lathe at angle a round the axis (from +Y). */
export function facetRadius(r: number, segments: number, a: number): number {
  const step = (Math.PI * 2) / segments;
  const off = (((a % step) + step) % step) - step / 2;
  return (r * dmath.cos(step / 2)) / dmath.cos(off);
}

// ---------------------------------------------------------------- builders
/** `lathe` with the strip mapped at true scale, so grain, brushing and pits keep their size. */
export const lath = (o: LatheOptions): Mesh => lathe({ uv: 'metres', ...o });

/** Axis-aligned box between two corners (any order) in a finish, without the faces another part covers. */
export function bx(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  f: Finish,
  omit: BoxOptions['omit'] = [],
): Mesh {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [c, d] = [Math.min(y0, y1), Math.max(y0, y1)];
  const [e, g] = [Math.min(z0, z1), Math.max(z0, z1)];
  return box({ size: [b - a, d - c, g - e], at: [(a + b) / 2, (c + d) / 2, e], ...f, omit });
}

/** A finish with `share` of another colour in it: what a surface with lining or lettering comes to
 *  from too far to see it. */
export const blended = (f: Finish, to: Vec3, share: number): Finish => ({
  ...f,
  color: [
    f.color[0] + (to[0] - f.color[0]) * share,
    f.color[1] + (to[1] - f.color[1]) * share,
    f.color[2] + (to[2] - f.color[2]) * share,
  ],
});

/** LOD2's panel, window or edging on a ±Y face: one quad looking out on side `s`. */
export const farPanel = ([x0, x1]: Vec2, [z0, z1]: Vec2, y: number, s: number, f: Finish): Mesh =>
  tiled({
    origin: [s > 0 ? x1 : x0, s * y, z0],
    u: [s * (x0 - x1), 0, 0],
    v: [0, 0, z1 - z0],
    ...f,
    vMetres: 4,
  });

/** A round pipe or rod through points (handrails, feed pipes, sand pipes). */
export function pipe(points: readonly Vec3[], d: number, f: Finish, segments = 6): Mesh[] {
  return points
    .slice(1)
    .map((to, i) => beam({ from: points[i] as Vec3, to, width: d, segments, ...f }));
}

/** A profile drawn for side `s`: mirrored, it is read backwards, or its lathe turns inside out. */
export const sided = (s: number, profile: readonly Vec2[]): readonly Vec2[] =>
  s < 0 ? [...profile].reverse() : profile;

/** A plain bearing: a ring whose bore lies on the axle surface (10 sides, like the axle). */
export const bearing = (x: number, z: number, y: number, f: Finish = F.castIron): Mesh =>
  lath({
    profile: [
      [0.07, y - 0.06],
      [0.13, y - 0.06],
      [0.13, y + 0.06],
      [0.07, y + 0.06],
      [0.07, y - 0.06],
    ],
    segments: 10,
    axis: 'y',
    at: [x, 0, z],
    ...f,
  });

/**
 * What holds a frame on an axle: a bearing ring a side at LOD0/1; at LOD2 (no axles) one block from
 * wheel to wheel, which nobody sees behind them.
 */
export const supports = (lod: Lod, x: number, z: number, frameY: number): Mesh[] =>
  lod < 2
    ? [1, -1].map((s) => bearing(x, z, s * frameY))
    : [
        bx(x - 0.15, x + 0.15, -GAUGE / 2, GAUGE / 2, z - 0.15, z + 0.15, F.black, [
          'left',
          'right',
        ]),
      ];

/** Run a check only at LODs where `part` exists. */
export const whenBuilt =
  (part: string, check: Check): Check =>
  (asset) =>
    asset.parts.some((p) => p.name === part && p.mesh) ? check(asset) : [];

/**
 * Every `*_l` part mirrors its `*_r` twin across y = 0. (The library's `symmetric('_l', '_r')`
 * rewrites the first `_l` in the name, so `axle_lead_0_wheel_l` became `axle_read_0_wheel_l`.)
 */
export const mirrored: Check = (asset) => {
  const q = inspect(asset);
  return q.parts('*_l').flatMap((l) => {
    const r = `${l.slice(0, -2)}_r`;
    const a = q.bounds(l);
    const b = q.bounds(r);
    if (!a || !b) return [{ part: l, message: `'${l}' has no mirror '${r}'`, fix: `add '${r}'` }];
    const off = Math.abs(a.min[1] + b.max[1]) + Math.abs(a.max[1] + b.min[1]);
    return off > 0.04
      ? [
          {
            part: l,
            message: `'${l}' / '${r}' off mirror by ${(off * 50).toFixed(1)} cm`,
            fix: 'mirror it',
          },
        ]
      : [];
  });
};

export const SIDES = [
  ['l', 1],
  ['r', -1],
] as const;
