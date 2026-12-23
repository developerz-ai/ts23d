// VTD-20 "Kite" — an ORIGINAL VTOL troop dropship (no franchise design): a 20 m hard-surface
// fuselage with a chamfered, tumblehomed section, armoured gear sponsons, a dorsal drive hump, two
// tilting ducted-fan nacelles on stub wings, a rear loading ramp under an upswept V-tail boom and
// skid-pad gear. Scale from real tiltrotor / tandem-rotor transports (V-22 fuselage 17.5 m, CH-47
// fuselage 15.9 m × 3.8 m, cabin 9.3 × 2.29 × 1.98 m): see README.md. +X front, Z up, metres.
//
// Engine contract: `nacelle_l/_r` sway ±30° about Y (thrust vectoring) › `fan_l/_r` spin,
// `thruster_l/_r` glow; `ramp` rests closed (40°), one-way swing to the ground (−22.5°);
// `turret` › `gun`; light sockets `nav_l` (red, port = +Y), `nav_r` (green), `nav_tail` (white
// strobe), `cabin_light`, `landing_light`; emitters `thrust_*`, `downwash_*`, `muzzle`.

import {
  bakeAo,
  beam,
  box,
  type Check,
  type CheckFinding,
  cylinder,
  defineAsset,
  dmath,
  grime,
  hex,
  insideSolid,
  lathe,
  loft,
  type Mesh,
  merge,
  noOverlap,
  place,
  planar,
  prism,
  type Rng,
  symmetric,
  text,
  type Vec2,
  type Vec3,
  weightedNormals,
  worldMeshes,
} from '@developerz.ai/ts23d';
import {
  reproject,
  restrip,
  type StripRule,
  tessellate,
  weatherer,
} from '../_lib/finish/finish.ts';
import { run as drip, wallOf } from '../_lib/finish/stains.ts';
import { enamelOn, HULL_ENAMEL_FAR } from '../_lib/hull/enamel.ts';
import { HULL_RAINED } from '../_lib/hull/rained.ts';
import { drive, escapeHatch, heads, type Joint, lap, run, type Skin } from './plating.ts';

// ── palette: gunmetal two-tone, dark belly, orange accent, yellow/black hazard ──────────────────
const HULL = hex('#636b71');
const HULL_LIGHT = hex('#788086');
const PANEL = hex('#4b5258');
const BELLY = hex('#2c3135');
const SEAM = hex('#1f2326');
const DARK = hex('#2a2d30');
const METAL = hex('#555a60');
const ACCENT = hex('#c8641c');
const HAZARD = hex('#d9a421');
const BLACK = hex('#17181a');
/** Portholes: armoured glass over an unlit cabin, nearly as dark as the canopy. */
const GLASS = hex('#24404f');
/** Where dirty water dried on the hull. */
const STAIN = hex('#3b4043');
const GLOW = hex('#6fd2ff');
const INTERIOR = hex('#4a5157');
/** Canopy glazing: smoked blue, darker than the lit portholes. */
const CANOPY = hex('#1c3649');
const CANOPY_FAR = hex('#101d28');
/** Far glass on its matt strip: on a smoother one the panes that face the key light were grey metal. */
const GLASS_FAR = hex('#224a78');
/** What shows behind the canopy glass: the unlit cockpit, matt and near black. */
const COCKPIT = hex('#0d0f12');
const STENCIL = hex('#d6d3c8');

/** How much the paint is enlarged at LOD1, where its bands would cost a third of the budget. */
export const FAR_SPREAD = 3;

/** Hull plates and dark painted fittings, on the calm hull enamel at true scale (`enamelOn`): on
 *  metres of plate the library's painted steel read as rows of black dashes. */
const PAINTS: readonly Vec3[] = [HULL, HULL_LIGHT, PANEL, BELLY, DARK, INTERIOR];
/** Authoring colour → material: machined aluminium mechanisms; accent/hazard/stencil/glass/glow
 *  stay on their own strips. */
const RULES: readonly StripRule[] = [
  { from: METAL, strip: 'aluminium', color: hex('#a8adb2') },
  { from: CANOPY_FAR, strip: 'canvas', color: GLASS_FAR },
];
/** Hull number, stencilled on the sponsons and both faces of the fins. */
const HULL_NO = '07';
/** Its face: heavy square-ended sans, as sprayed through a stencil on military aircraft. */
const NUMERALS = { font: 'sans', weight: 0.18, cap: 'square' } as const;

// ── layout ───────────────────────────────────────────────────────────────────────────────────────
type Station = {
  readonly x: number;
  readonly zb: number; // belly
  readonly zw: number; // waist (lower side ends, tumblehome begins)
  readonly zt: number; // roof
  readonly hw: number; // half width at the waist
};
/** Nose stations, tip → front bulkhead. The cabin runs from the last one to CABIN_END. */
const NOSE: readonly Station[] = [
  { x: 10.0, zb: 2.3, zw: 2.45, zt: 2.6, hw: 0.32 },
  { x: 9.4, zb: 1.9, zw: 2.45, zt: 3.05, hw: 0.82 },
  { x: 8.4, zb: 1.6, zw: 2.55, zt: 3.55, hw: 1.3 },
  { x: 7.0, zb: 1.4, zw: 2.7, zt: 4.05, hw: 1.66 },
  { x: 5.6, zb: 1.3, zw: 2.8, zt: 4.3, hw: 1.85 },
];
const CABIN: Station = { x: 5.6, zb: 1.3, zw: 2.8, zt: 4.3, hw: 1.85 };

/**
 * The nose as a faired run of stations: `sub` sections per span of `NOSE`, on a Catmull-Rom curve
 * through the design stations (which stay exactly where they are), running out flat into the
 * cabin. Straight spans between five stations made every nose panel a twisted quad that shaded
 * as two triangles; shorter spans on a curve keep each panel near planar.
 */
function noseStations(sub: number): Station[] {
  const first = NOSE[0] ?? CABIN;
  const second = NOSE[1] ?? CABIN;
  const keys: (keyof Station)[] = ['x', 'zb', 'zw', 'zt', 'hw'];
  const lead = Object.fromEntries(keys.map((k) => [k, 2 * first[k] - second[k]])) as Station;
  const pts: Station[] = [lead, ...NOSE, { ...CABIN, x: 2 * CABIN.x - (NOSE[3]?.x ?? CABIN.x) }];
  const out: Station[] = [];
  for (let i = 1; i + 2 < pts.length; i++)
    for (let j = 0; j < sub; j++) {
      const t = j / sub;
      const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
      if (!p0 || !p1 || !p2 || !p3) continue;
      const cr = (k: keyof Station): number =>
        0.5 *
        (2 * p1[k] +
          (p2[k] - p0[k]) * t +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t);
      out.push({ x: cr('x'), zb: cr('zb'), zw: cr('zw'), zt: cr('zt'), hw: cr('hw') });
    }
  out.push(NOSE[NOSE.length - 1] ?? CABIN);
  return out;
}
const CABIN_END = -4.3;
/** Middle of the first porthole; one a metre, each half way between two frames or their halves. */
const PORT_X = 3.45;
const WALL = 0.08;
const BOOM: readonly Station[] = [
  { x: -4.3, zb: 3.45, zw: 3.8, zt: 4.3, hw: 1.7 },
  { x: -7.2, zb: 3.85, zw: 4.02, zt: 4.38, hw: 1.25 },
  { x: -9.6, zb: 3.95, zw: 4.05, zt: 4.3, hw: 0.72 },
];
const BOOM_END = -9.6;
const WING_Z = 3.5;
const WING_TIP = 4.3;
const POD_X = 0.2;
const POD_Y = 5.55;
const POD_R = 1.1;
const HINGE: Vec3 = [-4.5, 0, 1.35];
const RAMP_LEN = 3.2;
const RAMP_HW = 1.4;
const RAMP_CLOSED = 40;
const RAMP_OPEN = -22.5; // lip on the ground
const RAMP_SWING = RAMP_CLOSED - RAMP_OPEN;
const SPONSON = { x0: 3.8, x1: -3.8, zb: 1.45, zt: 2.78, y0: 1.8, y1: 2.3 };
const MAIN_GEAR: Vec3 = [-1.4, 2.05, 0];
const NOSE_GEAR: Vec3 = [7.1, 0, 0];
const DEG = Math.PI / 180;
/** Paint, stencils and seam lines stand this far off the skin they are on (QA `connections`
 *  counts a sheet as seated within 3 mm). */
const DECAL = 0.002;
const SIDES = [
  [1, 'l'],
  [-1, 'r'],
] as const;

/** 10-point chamfered, tumblehomed section (y, z) at a station, −Y belly corner first. */
function section(s: Station, inset = 0): Vec2[] {
  const hw = s.hw - inset;
  const zb = s.zb + inset;
  const zt = s.zt - inset;
  const h = zt - zb;
  const cb = Math.min(0.32, h * 0.18, hw * 0.3);
  const ct = Math.min(0.32, h * 0.2, hw * 0.3);
  const tum = Math.min(0.26, hw * 0.15);
  const zw = Math.min(Math.max(s.zw, zb + cb + 0.02), zt - ct - 0.02);
  const half: Vec2[] = [
    [hw - cb, zb],
    [hw, zb + cb],
    [hw, zw],
    [hw - tum, zt - ct],
    [hw - tum - ct, zt],
  ];
  return [...half.map(([y, z]): Vec2 => [-y, z]), ...[...half].reverse()];
}

const ringOf = (s: Station): Vec3[] => section(s).map(([y, z]): Vec3 => [s.x, y, z]);

/** y of the cabin's outer skin at height z on the +Y side (vertical below the waist). */
function skinY(z: number): number {
  const [, , w, t] = section(CABIN).slice(5).reverse();
  if (!w || !t || z <= w[1]) return CABIN.hw;
  return w[0] + ((t[0] - w[0]) * (z - w[1])) / (t[1] - w[1]);
}

/** The skin between a run of stations, nose to tail: a point of face `k` at `x`, `t` of the way
 *  from the section's point k to its next. On the two triangles `loft` splits a face into (from its
 *  fore k to its aft k + 1), so whatever is laid on a twisted nose panel lies on it. */
const skinOf =
  (stations: readonly Station[]): Skin =>
  (k, x, t) => {
    const i = stations.findIndex((s) => s.x <= x);
    const aft = stations[i < 0 ? stations.length - 1 : i] ?? CABIN;
    const fore = stations[Math.max(0, (i < 0 ? stations.length : i) - 1)] ?? aft;
    const v = fore.x > aft.x ? Math.min(1, (fore.x - x) / (fore.x - aft.x)) : 1;
    const [a, b] = [ringOf(aft), ringOf(fore)];
    const at = (n: 1 | 2): number => {
      const [a0 = 0, a1 = 0] = [a[k]?.[n], a[(k + 1) % 10]?.[n]];
      const [f0 = 0, f1 = 0] = [b[k]?.[n], b[(k + 1) % 10]?.[n]];
      return t >= v ? f0 + t * (f1 - f0) + v * (a1 - f1) : f0 + v * (a0 - f0) + t * (a1 - a0);
    };
    return [x, at(1), at(2)];
  };

/** Lofted closed shell, weighted-normal shaded so every panel reads flat and crisp. */
function shell(rings: readonly (readonly Vec3[])[], color: (p: Vec3) => Vec3, hard = 25): Mesh {
  const m = loft({
    rings,
    color: (_r, _i, p) => color(p),
    capStart: true,
    capEnd: true,
    uv: 'row',
  });
  return weightedNormals(m, { hardAngle: hard });
}

const hullColor = (p: Vec3): Vec3 => (p[2] < 1.75 ? BELLY : p[2] > 3.95 ? HULL_LIGHT : HULL);

/** A flat quad lifted `off` metres along its normal (CCW seen from the side it faces). */
function quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3, off = DECAL): Mesh {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = dmath.norm(n) || 1;
  const lift = (p: Vec3): Vec3 => [
    p[0] + (n[0] / l) * off,
    p[1] + (n[1] / l) * off,
    p[2] + (n[2] / l) * off,
  ];
  return planar({ points: [lift(a), lift(b), lift(c), lift(d)], color });
}

/** A flat triangle lifted `off` metres along its normal (CCW seen from the side it faces). */
function tri(a: Vec3, b: Vec3, c: Vec3, color: Vec3, off = DECAL): Mesh {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = dmath.norm(n) || 1;
  const lift = (p: Vec3): Vec3 => [
    p[0] + (n[0] / l) * off,
    p[1] + (n[1] / l) * off,
    p[2] + (n[2] / l) * off,
  ];
  return planar({ points: [lift(a), lift(b), lift(c)], color });
}

/** `quad`, wound so its normal points away from `centre` (seams around a ring). */
function quadOut(a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3, centre: Vec3, off: number): Mesh {
  const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v: Vec3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const n: Vec3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const out = (a[0] - centre[0]) * n[0] + (a[1] - centre[1]) * n[1] + (a[2] - centre[2]) * n[2];
  return out >= 0 ? quad(a, b, c, d, color, off) : quad(a, d, c, b, color, off);
}

/** Cockpit fittings behind the canopy: seat cushions, headrests, the console and its screens. */
const SEAT = hex('#5d574c');
const HEADREST = hex('#34322e');
const CONSOLE = hex('#2a2d31');
const SCREEN = hex('#3d9fc4');

/**
 * The cockpit seen through the canopy (LOD0/1). The canopy glass lies 2 cm over the nose skin, so
 * there is no room for a seat in the round: the two crew seats (cushion and headrest), the centre
 * pedestal and the instrument console with two screens are laid as shapes 2 mm over the cockpit
 * shade, on the same panels as the panes. (u, v) runs across the ring faces (4.5 = centreline)
 * and from the windscreen's front (0) to the canopy's rear (1); each shape is cut on the panel
 * edges so it follows the skin.
 */
function cockpit(rings: readonly (readonly Vec3[])[], sub: number): Mesh[] {
  const at = (u: number, v: number): Vec3 => {
    const jv = sub + v * 2 * sub;
    const j = Math.min(Math.floor(jv), 3 * sub - 1);
    const k = Math.min(Math.floor(u), 8);
    const [fu, fv] = [u - k, jv - j];
    const r0 = rings[j] ?? [];
    const r1 = rings[j + 1] ?? [];
    const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const o: Vec3 = [0, 0, 0];
    return mix(mix(r0[k] ?? o, r0[k + 1] ?? o, fu), mix(r1[k] ?? o, r1[k + 1] ?? o, fu), fv);
  };
  const cuts = (a: number, b: number, step: number): number[] => {
    const out = [a];
    for (let c = Math.floor(a / step + 1) * step; c < b - 1e-6; c += step) out.push(c);
    return [...out, b];
  };
  const rect = (
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    color: Vec3,
    off = 0.004,
  ): Mesh[] => {
    const us = cuts(u0, u1, 1);
    const vs = cuts(v0, v1, 1 / (2 * sub));
    const out: Mesh[] = [];
    for (let i = 0; i + 1 < us.length; i++)
      for (let j = 0; j + 1 < vs.length; j++) {
        const [ua, ub, va, vb] = [us[i] ?? 0, us[i + 1] ?? 0, vs[j] ?? 0, vs[j + 1] ?? 0];
        const a = at(ua, va);
        out.push(quadOut(a, at(ub, va), at(ub, vb), at(ua, vb), color, [a[0], 0, 2.6], off));
      }
    return out;
  };
  return [
    // Console under the windscreen, two screens on it.
    ...rect(3.7, 5.3, 0.18, 0.42, CONSOLE),
    ...rect(3.95, 4.4, 0.24, 0.36, SCREEN, 0.007),
    ...rect(4.6, 5.05, 0.24, 0.36, SCREEN, 0.007),
    // Centre pedestal between the seats.
    ...rect(4.4, 4.6, 0.42, 0.78, CONSOLE),
    // Crew seats: cushion and back, headrest behind.
    ...[4.1, 4.9].flatMap((c) => [
      ...rect(c - 0.24, c + 0.24, 0.56, 0.84, SEAT),
      ...rect(c - 0.16, c + 0.16, 0.84, 0.92, HEADREST),
    ]),
  ];
}

/** Yellow/black stripe band: `stripes` cells from a→b, each `up` tall (CCW: (b−a) × up = out). */
function hazard(a: Vec3, b: Vec3, up: Vec3, stripes: number, off = DECAL): Mesh {
  const step = [0, 1, 2].map((k) => ((b[k] ?? 0) - (a[k] ?? 0)) / stripes);
  const at = (k: number, t: number): Vec3 => [
    a[0] + (step[0] ?? 0) * k + up[0] * t,
    a[1] + (step[1] ?? 0) * k + up[1] * t,
    a[2] + (step[2] ?? 0) * k + up[2] * t,
  ];
  return merge(
    Array.from({ length: stripes }, (_, k) =>
      quad(at(k, 0), at(k + 1, 0), at(k + 1, 1), at(k, 1), k % 2 ? BLACK : HAZARD, off),
    ),
  );
}

const SOOT: Vec3 = [0.03, 0.028, 0.027];
/** Oil weeping from a fastener: near-black with a brown cast. */
const OIL = hex('#1b1611');
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Map every vertex colour by position (mesh frame): scorch, soot, heat tint. */
function tint(m: Mesh, f: (p: Vec3, c: Vec3) => Vec3): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < m.positions.length / 3; i++) {
    const p: Vec3 = [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ];
    const c: Vec3 = [colors[i * 3] ?? 0, colors[i * 3 + 1] ?? 0, colors[i * 3 + 2] ?? 0];
    colors.set(f(p, c), i * 3);
  }
  return { ...m, colors };
}
const toward = (c: Vec3, to: Vec3, k: number): Vec3 => {
  const t = Math.min(1, Math.max(0, k));
  return [c[0] + (to[0] - c[0]) * t, c[1] + (to[1] - c[1]) * t, c[2] + (to[2] - c[2]) * t];
};

/**
 * Exhaust scorch on a nacelle (its own frame: thrust leaves at z −2.1): soot black in the bore,
 * on the nozzle lip and up the cowl to the lower armour ring, burnt brown paint above it,
 * clean again a metre and a half up. The cowl has rings at −1.25, −0.85 and −0.1 to carry it.
 */
const scorched = (m: Mesh): Mesh =>
  tint(m, (p, c) => {
    const rho = dmath.hypot(p[0], p[1]);
    const bore = rho < 0.9 && p[2] < -1.2 ? 1 : 0;
    const burnt = toward(c, [0.17, 0.11, 0.075], 0.75 * (1 - smooth(-1.0, -0.1, p[2])));
    return toward(burnt, SOOT, Math.max(0.92 * bore, 0.94 * (1 - smooth(-1.5, -0.5, p[2]))));
  });

/** Soot round the tail thrusters: the last metre of the boom and the fin roots beside them. */
const tailScorch = (m: Mesh): Mesh =>
  tint(m, (p, c) => toward(c, SOOT, 0.8 * (1 - smooth(BOOM_END, BOOM_END + 1.3, p[0]))));

/** Oil from one fastener: where it starts, how wide and how long it runs, m. */
interface Weep {
  readonly x: number;
  readonly top: number;
  readonly w: number;
  readonly len: number;
}

/** The runs of oil on the plane ±`y`: full on a run's own line under its bolt, gone at its sides and its
 *  end, so that no edge of it shows. */
const oiled = (m: Mesh, y: number, weeps: readonly Weep[]): Mesh =>
  tint(m, (p, c) => {
    if (Math.abs(Math.abs(p[1]) - y) > 2e-4) return c;
    const much = weeps.map(({ x, top, w, len }) => {
      const down = (top - p[2]) / len;
      const across = 1 - Math.abs(p[0] - x) / (w / 2);
      return down < -1e-3 || down > 1 ? 0 : Math.max(0, across) * Math.min(1, 1.6 * (1 - down));
    });
    return toward(c, OIL, 0.9 * Math.max(0, ...much));
  });

/** Sheets, fasteners, the escape hatch and the runs of dirty water on the hull (LOD0). */
function plating(rng: Rng, nose: readonly Station[]): Mesh[] {
  const hull = skinOf(nose);
  const boom = skinOf(BOOM);
  const frames = [5.0, 2.95, 0.95, -0.95, -2.95];
  // Joints already drawn as seams at the frames: heads only.
  const ribs: Joint[] = [
    ...frames.flatMap((x) => [2, 3, 5, 6].map((k): Joint => ({ k, from: [x, 0], to: [x, 1] }))),
    ...[5.45, -4.2].flatMap((x) =>
      [1, 2, 3, 5, 6, 7].map((k): Joint => ({ k, from: [x, 0], to: [x, 1] })),
    ),
    ...[5.45, 5.0].map((x): Joint => ({ k: 4, from: [x, 0], to: [x, 1] })),
  ];
  // Laps along the hull: over the portholes, and half way up the flank ahead of the sponsons, run
  // out to the windscreen. On the boom one lap a side and a frame between its stations.
  const sheets: Joint[] = [];
  const stops = [5.6, ...nose.map((s) => s.x).filter((x) => x > 5.6 && x < 7.01)].sort(
    (a, b) => a - b,
  );
  for (const [k, up] of [
    [1, 0.42],
    [7, 0.58],
  ] as const) {
    sheets.push({ k, from: [5.6, up], to: [k === 1 ? 4.9 : 5.42, up] });
    for (let i = 1; i < stops.length; i++) {
      const [fore = 0, aft = 0] = [stops[i], stops[i - 1]];
      // In two pieces, one on each triangle of the panel.
      const fold = fore - up * (fore - aft);
      sheets.push({ k, from: [fore, up], to: [fold, up] }, { k, from: [fold, up], to: [aft, up] });
    }
  }
  for (const [k, up] of [
    [2, 0.8],
    [6, 0.2],
  ] as const)
    sheets.push({ k, from: [k === 2 ? 5.45 : 4.1, up], to: [-4.2, up] });
  const aft: Joint[] = [-5.4, -6.4, -8.2].flatMap((x) =>
    [2, 3, 4, 5, 6].map((k): Joint => ({ k, from: [x, 0], to: [x, 1] })),
  );
  const out: Mesh[] = [
    ...sheets.map((j) => lap(hull, j, SEAM)),
    ...aft.map((j) => lap(boom, j, SEAM)),
    drive(
      [
        ...ribs.flatMap((j) => heads(hull, j, [-0.055, 0.055], 0.15)),
        ...sheets.flatMap((j) => heads(hull, j, [0.05], 0.15)),
        ...aft.flatMap((j) => heads(boom, j, [-0.055], 0.15)),
      ],
      PANEL,
    ),
    escapeHatch(
      { x: [4.0, 4.85], z: [1.78, 2.56], y: -CABIN.hw },
      { joint: SEAM, mark: HAZARD, flap: METAL },
    ),
  ];
  // Dirty water: off the roof boxes ahead of the wing, down the tumblehome, and from the sills of
  // the portholes. Nothing runs where nothing collects it.
  for (const [chamfer, side] of [
    [3, 2],
    [5, 6],
  ] as const) {
    const top = side === 2 ? 1 : 0;
    for (const x of [5.2, 4.4, 3.6, -2.7, -3.1, -3.5, -3.9])
      for (const dx of [-0.17, 0.12]) {
        const at = x + dx + rng.range(-0.05, 0.05);
        out.push(
          run(hull, rng, { k: chamfer, x: at, t: 0.5, length: 0.4 }, STAIN),
          // Short of the portholes, which start 2 m aft of the bulkhead.
          run(hull, rng, { k: side, x: at, t: top, length: x > 4 ? 0.75 : 0.42 }, STAIN),
        );
      }
    for (let i = 0; i < 8; i++)
      for (const dx of [-0.17, 0.17])
        if (rng.next() < 0.6)
          out.push(
            run(
              hull,
              rng,
              { k: side, x: PORT_X - i + dx, t: side === 2 ? 0.26 : 0.74, length: 0.3 },
              STAIN,
            ),
          );
  }
  return out;
}

const bevelled = (size: Vec3, color: Vec3, bevel: number, at: Vec3 = [0, 0, 0]): Mesh =>
  box({ size, color, at, bevel: bevel > 0 && bevel < Math.min(...size) / 2 ? bevel : 0 });

/** A ring of a cross-section squeezed toward an anchor (loft end fairings). */
const squeeze = (pts: readonly Vec2[], anchor: Vec2, ky: number, kz: number, x: number): Vec3[] =>
  pts.map(
    ([y, z]): Vec3 => [x, anchor[0] + (y - anchor[0]) * ky, anchor[1] + (z - anchor[1]) * kz],
  );

/** Hexagonal airfoil ring in XZ at span y: leading edge xl, trailing xt, thickness th. */
function airfoil(y: number, xl: number, xt: number, th: number): Vec3[] {
  const c = xl - xt;
  return [
    [xl, y, WING_Z],
    [xl - 0.18 * c, y, WING_Z + th / 2],
    [xt + 0.12 * c, y, WING_Z + th / 2],
    [xt, y, WING_Z],
    [xt + 0.12 * c, y, WING_Z - th / 2],
    [xl - 0.18 * c, y, WING_Z - th / 2],
  ];
}

/**
 * The ramp's arc (closed → open, every 6°) never enters the hull and never digs into the ground.
 * `clashes` already sweeps the real sector; this adds the ground, which is not geometry.
 */
const rampArc: Check = (asset) => {
  const world = worldMeshes(asset.parts);
  const out: CheckFinding[] = [];
  const corners: Vec3[] = [];
  for (const t of [0.02, 0.5, 1])
    for (const y of [-RAMP_HW + 0.05, 0, RAMP_HW - 0.05])
      for (const z of [-0.11, 0.13]) corners.push([-0.05 - t * (RAMP_LEN - 0.05), y, z]);
  for (let a = RAMP_OPEN; a <= RAMP_CLOSED + 1e-9; a += 6) {
    const c = dmath.cos(a * DEG);
    const sn = dmath.sin(a * DEG);
    for (const [x, y, z] of corners) {
      const p: Vec3 = [HINGE[0] + x * c + z * sn, y, HINGE[2] - x * sn + z * c];
      if (p[2] < -0.02)
        out.push({
          message: `ramp at ${a.toFixed(0)}° digs ${(-p[2]).toFixed(2)} m into the ground`,
          fix: 'shorten the ramp or raise RAMP_OPEN',
          part: 'ramp',
        });
      for (const name of ['fuselage', 'tail_boom', 'dorsal']) {
        const m = world.get(name);
        if (m && insideSolid(p, m))
          out.push({
            message: `ramp at ${a.toFixed(0)}° enters '${name}' at x ${p[0].toFixed(2)} z ${p[2].toFixed(2)}`,
            fix: 'lower RAMP_CLOSED or move the boom',
            part: 'ramp',
          });
      }
    }
  }
  return out.slice(0, 3);
};

export const dropship = defineAsset({
  name: 'dropship',
  kind: 'vehicle',
  description:
    'Original VTOL troop dropship: chamfered hard-surface fuselage, tilting ducted-fan nacelles, rear ramp, skid gear',
  tags: ['sci-fi', 'vehicle', 'aircraft', 'vtol', 'hard-surface'],
  license: 'CC0-1.0',
  sources: [
    'https://www.boeing.com/defense/military-rotorcraft/v-22-osprey',
    'https://thedefensepost.com/2026/08/03/v-22-osprey-guide/',
    'https://www.boeing.com/defense/military-rotorcraft/h-47-chinook',
    'https://www.inetres.com/gp/military/ar/rotor/CH-47.html',
    'recipes/dropship/README.md (design spec)',
  ],
  real: {
    length: 20.2,
    width: 13.4,
    height: 6.0,
    measures: [
      {
        label: 'fuselage width',
        axis: 'y',
        value: 3.7,
        parts: ['fuselage'],
        source: 'design spec (CH-47 fuselage 3.78 m)',
      },
      {
        label: 'fuselage depth',
        axis: 'z',
        value: 3.0,
        parts: ['fuselage'],
        source: 'design spec (CH-47 cabin 1.98 m + floor and roof structure)',
      },
      {
        label: 'nacelle centres',
        axis: 'y',
        value: 11.1,
        between: ['thruster_l', 'thruster_r'],
        source: 'design spec (V-22 rotor centres ≈ 14.2 m, ducted fans sit closer)',
      },
      {
        label: 'main gear track',
        axis: 'y',
        value: 4.1,
        between: ['gear_l', 'gear_r'],
        source: 'design spec',
      },
      {
        label: 'nacelle length',
        axis: 'z',
        value: 4.2,
        parts: ['nacelle_r'],
        source: 'design spec',
      },
      { label: 'ramp width', axis: 'y', value: 2.8, parts: ['ramp'], source: 'design spec' },
    ],
  },
  // Measured 25.4k / 6.8k / 2.09k (faired nose, hazard rings and hull number at every LOD). LOD0 pays
  // 3k of them for plates cut where the paint's 1.6 m bands end, so that it stays at true scale; the
  // aircraft class allows 200k. The far enamel needs no cuts.
  // A hollow airframe: 6 mm mean skin and structure in aluminium, 15 t (a V-22 is 15 t empty).
  // Project strips all weigh as `custom`: here that is the hull enamel.
  physics: { shell: 0.006, density: { custom: 2700, plain: 2700 } },
  budget: { triangles: [29000, 6800, 2100] },
  checks: [symmetric('_l', '_r', 'y'), noOverlap('nacelle_*'), rampArc],
  // Tinted armour glazing: a third of the light passes, the rest is the pane's own blue. Clear
  // glass (transmission 1) reflects 4 % face-on, which the 16-sample beauty render returns as
  // white speckle on whichever pane mirrors the key light.
  optics: { glass: { transmission: 0.3, roughness: 0.1 } },
  // Lower than the default 18°: the lens sees the scorched cowls, the sponson flank and the gear.
  hero: { azDeg: -38, elDeg: 11 },
  // Thrusters burn brightest, nav lights read red / green / white at their own hue: lit, not
  // blown out (8 and 6 clipped them to white).
  glow: [
    { parts: ['thruster_*'], color: GLOW, strength: 3 },
    { parts: ['navlight_l'], color: hex('#ff2a20'), strength: 2 },
    { parts: ['navlight_r'], color: hex('#22ff5a'), strength: 2 },
    { parts: ['navlight_tail', 'cabin_lamp'], color: hex('#fff4e0'), strength: 1.5 },
  ],
  build(ctx) {
    const lod = ctx.lod;
    const bv = ctx.pick([0.03, 0.015, 0]);
    const seg = ctx.pick([20, 12, 8]);
    const rng = ctx.rng.fork('greeble');
    /** Static parts are collected (with the wash each takes once its materials are on), then
     *  AO-baked against each other before they are emitted. */
    const statics: [string, Mesh, (m: Mesh) => Mesh][] = [];
    const solid = (name: string, mesh: Mesh, wash = (m: Mesh): Mesh => m): void => {
      statics.push([name, mesh, wash]);
    };
    const weather = weatherer(ctx.rng.fork('weather'));
    /** Materials at true scale. Matched by authoring colour, so before any wash or baked AO:
     *  a vertex those had darkened matched no rule and stayed on the plain strip. */
    const material = (m: Mesh, edge = ctx.pick([1.5, 2.5, 6])): Mesh =>
      enamelOn(
        reproject(restrip(tessellate(m, edge), RULES)),
        lod === 2 ? HULL_ENAMEL_FAR : HULL_RAINED,
        PAINTS,
        lod === 1 ? FAR_SPREAD : 1,
      );
    /** Landing-pad dirt on the belly and gear, dust on top. `at`: where a part built about its
     *  own pivot sits, so the dirt is read at its height over the ground (read about the pivot,
     *  it browned the nacelles from the middle down and filled their louvres). */
    const aged = (m: Mesh, at: Vec3 = [0, 0, 0]): Mesh =>
      weather(m, { at, dust: 0.25, mud: 1.2, mudStrength: 0.4 });
    const finish = (m: Mesh, at?: Vec3): Mesh => aged(material(m), at);
    const part = (
      name: string,
      m: Mesh | null,
      o?: Parameters<typeof ctx.part>[2],
      at: Vec3 | undefined = o?.at,
    ): void => ctx.part(name, m && (o?.surface === 'glass' ? m : finish(m, at)), o);

    // ── fuselage: lofted nose + thick-walled cabin plates (a real hollow behind the ramp) ────
    const noseSub = ctx.pick([3, 2, 1]);
    const nose = noseStations(noseSub);
    // Hard angle 42° on the nose: the section's chamfers (45° and more) stay creased, the few
    // degrees between one station and the next shade as one curved panel instead of facets.
    const fus: Mesh[] = [shell(nose.map(ringOf), hullColor, 42)];
    const outer = section(CABIN);
    const inner = section(CABIN, WALL);
    for (let i = 0; i < outer.length; i++) {
      const j = (i + 1) % outer.length;
      const profile: Vec2[] = [outer[i], outer[j], inner[j], inner[i]].map(
        (p): Vec2 => p ?? [0, 0],
      );
      const mid = ((profile[0]?.[1] ?? 0) + (profile[1]?.[1] ?? 0)) / 2;
      fus.push(
        place(
          prism({
            plane: 'yz',
            depth: CABIN.x - CABIN_END,
            profile,
            color: hullColor([0, 0, mid]),
          }),
          { at: [(CABIN.x + CABIN_END) / 2, 0, 0] },
        ),
      );
    }
    // Ramp cheeks close the triangles beside the ramp, outboard of its swing.
    for (const s of [-1, 1]) {
      const cheek = prism({
        plane: 'xz',
        depth: 0.3,
        profile: [
          [-4.25, 1.3],
          [-4.5, 1.3],
          [-7.0, 3.86],
          [-4.25, 3.6],
        ],
        color: PANEL,
      });
      fus.push(place(cheek, { at: [0, s * 1.64, 0] }));
    }
    solid('fuselage', merge(fus), (m) =>
      grime(m, {
        ground: 2.2,
        groundStrength: 0.35,
        zones: [{ at: [-4.4, 0, 1.3], radius: 1.5, strength: 0.3 }],
      }),
    );

    // ── sponsons (big): armoured gear housings along the lower flanks ─────────────────────────
    const sp = SPONSON;
    const spSec: Vec2[] = [
      [sp.y0, sp.zb],
      [sp.y1 - 0.18, sp.zb],
      [sp.y1, sp.zb + 0.18],
      [sp.y1, sp.zt - 0.26],
      [sp.y1 - 0.22, sp.zt],
      [sp.y0, sp.zt],
    ];
    const anchor: Vec2 = [sp.y0, (sp.zb + sp.zt) / 2];
    for (const [s, side] of SIDES) {
      const sec = spSec.map(([y, z]): Vec2 => [s * y, z]);
      const anc: Vec2 = [s * anchor[0], anchor[1]];
      const rings = [
        squeeze(sec, anc, 0.15, 0.55, sp.x0),
        squeeze(sec, anc, 1, 1, sp.x0 - 0.8),
        squeeze(sec, anc, 1, 1, sp.x1 + 0.6),
        squeeze(sec, anc, 0.2, 0.6, sp.x1),
      ];
      const bits: Mesh[] = [shell(rings, (p) => (p[2] < 1.7 ? BELLY : HULL), 30)];
      const weeps: Weep[] = [];
      if (lod < 2) {
        // Armour plates (medium) with 6 cm seams, accent stripe, hazard on the rear plate.
        const runs: [number, number][] = [
          [2.9, 1.0],
          [0.94, -0.9],
          [-0.96, -2.9],
        ];
        for (const [x0, x1] of runs) {
          bits.push(
            bevelled([x0 - x1, 0.05, 0.78], PANEL, bv / 2, [
              (x0 + x1) / 2,
              s * (sp.y1 + 0.02),
              1.7,
            ]),
          );
          if (lod === 0)
            bits.push(
              bevelled([x0 - x1, 0.02, 0.07], ACCENT, 0, [(x0 + x1) / 2, s * (sp.y1 + 0.05), 2.38]),
            );
          else {
            // (Its outer face alone: LOD1 has no triangles for the bar, and wore no stripe at all, between
            // two LODs that do.)
            const end = (x: number, z: number): Vec3 => [x, s * (sp.y1 + 0.045 + DECAL), z];
            const [low, high] = [2.345, 2.415];
            bits.push(
              quadOut(
                end(x1, low),
                end(x0, low),
                end(x0, high),
                end(x1, high),
                ACCENT,
                [0, 0, 2.38],
                0,
              ),
            );
          }
        }
        if (lod === 0) {
          // Bolt heads along the plate tops, a step and a grab handle by the crew door.
          const bolt = cylinder({
            radius: 0.025,
            length: 0.02,
            segments: 4,
            axis: 'y',
            color: METAL,
          });
          for (let i = 0; i < 18; i++)
            bits.push(place(bolt, { at: [2.8 - i * 0.33, s * (sp.y1 + 0.055), 2.32] }));
          // Oil weeping from three of the gear-bay fasteners, straight down in level flight, stopping
          // above the hazard band. Built in the plate's own paint; `oiled` stains it once it is painted.
          for (const [i, len] of [
            [7, 0.17],
            [12, 0.33],
            [14, 0.24],
          ] as const) {
            const weep = {
              x: 2.8 - i * 0.33 + rng.range(-0.012, 0.012),
              top: 2.31,
              w: rng.range(0.07, 0.12),
              len: len * rng.range(0.9, 1.1),
            };
            weeps.push(weep);
            const plate = wallOf(
              { x: sp.y1 + 0.045 + DECAL, side: s, w: 0, h: 1, turned: true },
              'plain',
              PANEL,
            );
            bits.push(drip(plate, { ...weep, along: -s * weep.x, up: weep.top }, PANEL));
          }
          bits.push(
            hazard(
              s > 0 ? [-1.0, sp.y1 + 0.045, 1.76] : [-2.85, -sp.y1 - 0.045, 1.76],
              s > 0 ? [-2.85, sp.y1 + 0.045, 1.76] : [-1.0, -sp.y1 - 0.045, 1.76],
              [0, 0, 0.16],
              10,
            ),
          );
        }
      }
      // Hull number on the forward armour plate (far: on the sponson skin), reading front → back
      // on each side.
      bits.push(
        text(HULL_NO, {
          ...NUMERALS,
          segments: ctx.pick([3, 1, 1]),
          origin: [1.95, s * (sp.y1 + (lod < 2 ? 0.045 : 0)), 1.82],
          along: [-s, 0, 0],
          height: 0.45,
          align: 'centre',
          color: STENCIL,
        }),
      );
      solid(`sponson_${side}`, merge(bits), (m) =>
        grime(oiled(m, sp.y1 + 0.045 + DECAL, weeps), { ground: 2, groundStrength: 0.3 }),
      );
    }

    // ── dorsal drive hump + tail boom + V-tail ────────────────────────────────────────────────
    const humpSec: Vec2[] = [
      [-1.0, 4.22],
      [1.0, 4.22],
      [1.0, 4.5],
      [0.72, 4.78],
      [-0.72, 4.78],
      [-1.0, 4.5],
    ];
    const hump: Mesh[] = [
      shell(
        [
          squeeze(humpSec, [0, 4.22], 0.7, 0.15, 3.2),
          squeeze(humpSec, [0, 4.22], 1, 1, 2.0),
          squeeze(humpSec, [0, 4.22], 1, 1, -2.2),
          squeeze(humpSec, [0, 4.22], 0.75, 0.2, -3.4),
        ],
        (p) => (p[2] > 4.6 ? HULL_LIGHT : HULL),
      ),
    ];
    if (lod < 2) {
      // Side intakes: dark recess + slats (small), both sides.
      for (const s of [-1, 1]) {
        hump.push(bevelled([1.6, 0.05, 0.22], DARK, 0, [0.6, s * 1.0, 4.27]));
        if (lod === 0)
          for (let i = 0; i < 9; i++)
            hump.push(bevelled([0.05, 0.04, 0.22], METAL, 0, [-0.1 + i * 0.18, s * 1.03, 4.27]));
      }
      if (lod === 0) {
        const slat = bevelled([0.06, 0.9, 0.05], DARK, 0);
        for (let i = 0; i < 12; i++) hump.push(place(slat, { at: [-1.6 + i * 0.13, 0, 4.78] }));
        hump.push(
          lathe({
            profile: [
              [0.3, 0],
              [0.28, 0.12],
              [0.16, 0.24],
              [0, 0.27],
            ],
            segments: 14,
            color: DARK,
            at: [1.0, 0, 4.78],
          }),
        );
        for (const [x, y, h] of [
          [-1.9, 0.4, 0.9],
          [-2.1, -0.4, 0.6],
        ] as const)
          hump.push(
            beam({ from: [x, y, 4.6], to: [x - 0.18, y, 4.6 + h], width: 0.04, color: METAL }),
          );
      }
    }
    solid('dorsal', merge(hump));

    const tail: Mesh[] = [shell(BOOM.map(ringOf), (p) => (p[2] > 4.1 ? HULL_LIGHT : HULL))];
    const fin = prism({
      plane: 'xz',
      depth: 0.18,
      profile: [
        [-6.7, 0],
        [-9.4, 0],
        [-10.2, 2.2],
        [-9.0, 2.2],
      ],
      color: HULL,
    });
    for (const s of [-1, 1]) {
      tail.push(place(fin, { at: [0, s * 0.3, 4.2], roll: s * -35 * DEG }));
      if (lod < 2)
        // Fin number on both faces (fin-local: faces at y = ±0.09), placed with the fin.
        tail.push(
          place(
            merge(
              [1, -1].map((f) =>
                text(HULL_NO, {
                  ...NUMERALS,
                  segments: ctx.pick([3, 1, 1]),
                  origin: [-8.75, f * 0.09, 0.75],
                  along: [-f, 0, 0],
                  height: 0.5,
                  align: 'centre',
                  color: STENCIL,
                }),
              ),
            ),
            { at: [0, s * 0.3, 4.2], roll: s * -35 * DEG },
          ),
        );
      if (lod === 0)
        tail.push(
          place(
            merge([
              // Inside the fin's outline: its trailing edge is at x −10.12 at this height.
              hazard([-9.02, 0.09, 1.98], [-10.1, 0.09, 1.98], [0, 0, 0.18], 6),
              hazard([-10.1, -0.09, 1.98], [-9.02, -0.09, 1.98], [0, 0, 0.18], 6),
            ]),
            { at: [0, s * 0.3, 4.2], roll: s * -35 * DEG },
          ),
        );
    }
    // Rolled plate: the outside runs forwards from the lip; at LOD0 the bore runs back to it first,
    // 2 cm in, for whoever looks up the pipe. Far, a shallow dark cone closes the mouth.
    const lip: Vec2 = [0.38, -0.32];
    const skin: Vec2[] = [
      lip,
      ...(lod === 0 ? [[0.34, -0.2] as const] : []),
      [0.3, 0.05],
      [0.22, 0.3],
    ];
    const bore = skin.slice(1).map(([r, x]): Vec2 => [r - 0.02, x]);
    const turned = (profile: Vec2[], color: Vec3): Mesh =>
      lathe({ profile, segments: ctx.pick([14, 10, 6]), color, axis: 'x' });
    const nozzle =
      lod === 0
        ? turned([...bore.reverse(), ...skin], METAL)
        : merge([turned(skin, METAL), turned([[0, -0.1], lip], DARK)]);
    for (const s of [-1, 1]) tail.push(place(nozzle, { at: [BOOM_END + 0.05, s * 0.36, 4.12] }));
    if (lod === 0)
      for (let i = 0; i < 5; i++) {
        const g = bevelled(
          [rng.range(0.3, 0.7), rng.range(0.3, 0.6), 0.08],
          rng.pick([PANEL, METAL]),
          0.015,
        );
        tail.push(place(g, { at: [-4.9 - i * 0.75, rng.range(-0.35, 0.35), 4.3] }));
      }
    solid('tail_boom', merge(tail));
    for (const [s, side] of SIDES) {
      part(
        `thruster_tail_${side}`,
        cylinder({
          radius: 0.24,
          length: 0.04,
          segments: ctx.pick([14, 10, 6]),
          axis: 'x',
          color: GLOW,
          at: [BOOM_END + 0.25, s * 0.36, 4.12],
        }),
      );
      ctx.emitter(`thrust_tail_${side}`, {
        kind: 'fire',
        at: [BOOM_END - 0.35, s * 0.36, 4.12],
        dir: [-1, 0, 0],
        rate: 60,
        life: 0.25,
        size: [0.4, 0.1],
        color: GLOW,
        speed: 12,
        spreadDeg: 6,
        when: 'moving',
      });
    }

    // ── hull detail: canopy frames, portholes, crew door, nose sensor, greebles ──────────────
    const glass: Mesh[] = [];
    const backing: Mesh[] = [];
    const detail: Mesh[] = [];
    const rings = nose.map(ringOf);
    // Panes follow the faired nose section by section; a hoop frames each design station.
    for (let j = noseSub; j < 3 * noseSub; j++) {
      const r0 = rings[j] ?? [];
      const r1 = rings[j + 1] ?? [];
      const front = j < 2 * noseSub;
      const framed = new Set<number>();
      for (const k of [2, 3, 4, 5, 6]) {
        if ((k === 2 || k === 6) && front) continue;
        const [a0, a1, b0, b1] = [r0[k], r0[k + 1], r1[k], r1[k + 1]];
        if (!a0 || !a1 || !b0 || !b1) continue;
        glass.push(quad(a0, a1, b1, b0, lod === 2 ? CANOPY_FAR : CANOPY, 0.02));
        // The nose loft runs on under the panes: chipped, dusted hull paint 2 cm behind glass,
        // which the key light reached through the pane and the path tracer returned as white
        // speckle. A matt cockpit-shadow sheet seated on the skin covers it (never weathered).
        // A nose panel is a twisted quad and the loft may split it on either diagonal, so the
        // sheet is laid on both: whichever the skin uses, one pair lies 2 mm over it.
        if (lod < 2)
          for (const [p, q, r] of [
            [a0, a1, b1],
            [a0, b1, b0],
            [a0, a1, b0],
            [a1, b1, b0],
          ] as const)
            backing.push(tri(p, q, r, COCKPIT));
        if (lod === 0) {
          // Two panes meet on one bar.
          for (const [side, from, to] of [
            [k, a0, b0],
            [k + 1, a1, b1],
          ] as const) {
            if (framed.has(side)) continue;
            framed.add(side);
            detail.push(beam({ from, to, width: 0.07, color: DARK }));
          }
          if ((j + 1) % noseSub === 0)
            detail.push(beam({ from: b0, to: b1, width: 0.07, color: DARK }));
        }
      }
    }
    if (lod < 2) backing.push(...cockpit(rings, noseSub));
    // Far, the canopy is its colour: opaque panes in the tone the smoked glass shows over the
    // cockpit shade (no glass draw, no shade sheet under it).
    if (lod === 2) ctx.part('canopy', reproject(restrip(merge(glass), RULES)));
    else
      part('canopy', merge(glass), {
        surface: 'glass',
        // The frames that hold the panes 1 cm over the nose are LOD0's.
        ...(lod === 1 ? { connect: { as: 'rest', to: 'canopy_shade' } } : {}),
      });
    if (backing.length) ctx.part('canopy_shade', merge(backing));
    if (lod === 0) {
      // Panel seams (small): dark 3 cm lines around the skin at frame stations.
      const seam = (x: number, faces: readonly number[]): void => {
        const r0 = ringOf({ ...CABIN, x: x + 0.015 });
        const r1 = ringOf({ ...CABIN, x: x - 0.015 });
        for (const k of faces) {
          const [a, b, c, d] = [r0[k], r0[(k + 1) % 10], r1[(k + 1) % 10], r1[k]];
          if (a && b && c && d) detail.push(quadOut(a, b, c, d, SEAM, [x, 0, 2.8], DECAL));
        }
      };
      for (const x of [5.0, 2.95, 0.95, -0.95, -2.95]) seam(x, [2, 3, 4, 5, 6, 7]);
      for (const x of [5.45, -4.2]) seam(x, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      // Nose: a seam ring at the windscreen station, lower faces only. The skin creases there,
      // so the line is two strips, each lying on its own loft face (2 cm either side).
      const at = rings[3 * noseSub] ?? [];
      const toward = (other: readonly Vec3[], k: number): Vec3 => {
        const p = at[k] ?? [0, 0, 0];
        const q = other[k] ?? p;
        const t = 0.02 / Math.abs(q[0] - p[0]);
        return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      };
      for (const side of [rings[3 * noseSub - 1] ?? [], rings[3 * noseSub + 1] ?? []])
        for (const k of [0, 1, 7, 8, 9]) {
          const j = (k + 1) % 10;
          const [a, b] = [at[k], at[j]];
          if (a && b)
            detail.push(quadOut(a, b, toward(side, j), toward(side, k), SEAM, [7, 0, 2.7], DECAL));
        }
    }
    if (lod < 2) {
      // Plates that are not the paint they left the yard in: two replaced roof panels in fresher
      // grey, two older ones and the nose access hatches a tone darker. Each lies on one skin
      // face between two frame stations, 3 cm clear of the seams.
      const plate = (x0: number, x1: number, k: number, color: Vec3): void => {
        const r0 = ringOf({ ...CABIN, x: x0 - 0.03 });
        const r1 = ringOf({ ...CABIN, x: x1 + 0.03 });
        const [a, b, c, d] = [r0[k], r0[(k + 1) % 10], r1[(k + 1) % 10], r1[k]];
        if (a && b && c && d)
          detail.push(quadOut(a, b, c, d, color, [(x0 + x1) / 2, 0, 2.8], DECAL));
      };
      plate(2.95, 0.95, 5, HULL_LIGHT);
      plate(-0.95, -2.95, 5, PANEL);
      plate(5.0, 2.95, 3, PANEL);
      plate(0.95, -0.95, 3, HULL_LIGHT);
      plate(-0.95, -2.95, 4, HULL);
      // Ahead of the first porthole the tumblehome plates are older, darker stock.
      plate(5.0, 3.75, 6, PANEL);
      plate(5.0, 3.75, 2, PANEL);
      for (let j = 3 * noseSub; j < 4 * noseSub; j++)
        for (const k of [1, 7]) {
          const [r0, r1] = [rings[j] ?? [], rings[j + 1] ?? []];
          const [a, b, c, d] = [r0[k], r0[k + 1], r1[k + 1], r1[k]];
          if (a && b && c && d) detail.push(quadOut(a, b, c, d, PANEL, [6.3, 0, 2.2], DECAL));
        }
      // Portholes on the tumblehome (scale cue: a 2 m tall cabin, 0.32 m windows).
      const z0 = 3.15;
      const z1 = 3.47;
      for (const s of [-1, 1])
        for (let i = 0; i < 8; i++) {
          // Fore edge to port, aft edge to starboard: the window itself is the same on both sides.
          const x = PORT_X - i + s * 0.17;
          const w = 0.34 * s;
          const P = (px: number, z: number): Vec3 => [px, s * skinY(z), z];
          detail.push(quad(P(x, z0), P(x - w, z0), P(x - w, z1), P(x, z1), GLASS, 2 * DECAL));
          if (lod === 0)
            detail.push(
              quad(
                P(x + 0.05 * s, z0 - 0.05),
                P(x - w - 0.05 * s, z0 - 0.05),
                P(x - w - 0.05 * s, z1 + 0.05),
                P(x + 0.05 * s, z1 + 0.05),
                DARK,
              ),
            );
        }
      // Crew door (+Y, port), forward of the sponson: frame, window, handle.
      const leaf = [CABIN.zw, 3.55].map((z): Vec2 => [skinY(z), z]);
      detail.push(
        place(
          prism({
            plane: 'yz',
            depth: 1.15,
            // Bent with the hull at the waist: a flat slab stood 16 cm off it at the head.
            profile: [
              [CABIN.hw - 0.01, 1.55],
              [CABIN.hw + 0.04, 1.55],
              ...leaf.map(([y, z]): Vec2 => [y + 0.04, z]),
              ...leaf.map(([y, z]): Vec2 => [y - 0.01, z]).reverse(),
            ],
            color: PANEL,
          }),
          { at: [4.75, 0, 0] },
        ),
      );
      if (lod === 0) {
        detail.push(bevelled([0.5, 0.03, 0.4], GLASS, 0, [4.75, CABIN.hw + 0.045, 2.95 - 0.6]));
        detail.push(bevelled([0.3, 0.06, 0.07], METAL, 0, [4.4, CABIN.hw + 0.05, 2.2]));
        detail.push(
          hazard([5.3, CABIN.hw + 0.04, 1.6], [4.2, CABIN.hw + 0.04, 1.6], [0, 0, 0.12], 8),
        );
        // The boarding ladder, folded down from the sill, and the paint that boots took off it.
        const top: Vec2 = [CABIN.hw + 0.05, 1.6];
        const low: Vec2 = [CABIN.hw + 0.5, 0.42];
        const ladder = (t: number): Vec2 => [
          top[0] + (low[0] - top[0]) * t,
          top[1] + (low[1] - top[1]) * t,
        ];
        for (const x of [4.5, 5]) {
          detail.push(
            beam({
              from: [x, ...ladder(0)],
              to: [x, ...ladder(1)],
              width: 0.045,
              color: METAL,
            }),
          );
          detail.push(bevelled([0.07, 0.12, 0.1], DARK, 0.01, [x, CABIN.hw + 0.04, 1.6]));
          detail.push(bevelled([0.09, 0.1, 0.035], DARK, 0.01, [x, low[0], low[1]]));
        }
        for (const t of [0.24, 0.48, 0.72, 0.95])
          detail.push(
            bevelled([0.5, 0.075, 0.03], t > 0.9 ? HAZARD : METAL, 0.006, [4.75, ...ladder(t)]),
          );
        const boots = rng.fork('boots');
        for (let i = 0; i < 9; i++) {
          const x = 4.48 + i * 0.068 + boots.range(-0.015, 0.015);
          const [w, h] = [boots.range(0.015, 0.05), boots.range(0.03, 0.1)];
          const y = CABIN.hw + 0.04;
          detail.push(
            quad(
              [x + w, y, 1.725],
              [x, y, 1.73],
              [x, y, 1.73 + h],
              [x + w, y, 1.725 + h * 0.7],
              METAL,
              DECAL,
            ),
          );
        }
        // Hinges on the door's fore edge.
        for (const z of [1.8, 2.6])
          detail.push(
            cylinder({
              radius: 0.035,
              length: 0.22,
              segments: 8,
              color: METAL,
              at: [5.335, CABIN.hw + 0.03, z],
            }),
          );
        detail.push(...plating(rng.fork('plating'), nose));
        // Nose sensor turret and pitot probes.
        detail.push(
          lathe({
            profile: [
              [0.26, 0],
              [0.24, 0.22],
              [0, 0.26],
            ],
            segments: 12,
            axis: 'x',
            color: DARK,
            at: [9.72, 0, 2.15],
          }),
        );
        // Blade masts: the root chord lies on the nose side wall (a vertical plane between the
        // two foremost stations), sunk 2 mm; the probe runs forward to x 10.1.
        const wallY = (x: number): number => {
          const i = Math.max(
            1,
            nose.findIndex((st) => st.x <= x),
          );
          const [tip = CABIN, back = CABIN] = [nose[i - 1], nose[i]];
          return back.hw + ((tip.hw - back.hw) * (x - back.x)) / (tip.x - back.x) - DECAL;
        };
        for (const s of [-1, 1])
          detail.push(
            place(
              prism({
                plane: 'xy',
                depth: 0.03,
                profile: [
                  [9.44, s * wallY(9.44)],
                  [9.56, s * wallY(9.56)],
                  [9.62, s * 0.735],
                  [10.1, s * 0.735],
                  [10.1, s * 0.765],
                ],
                color: METAL,
              }),
              { at: [0, 0, 2.3] },
            ),
          );
        // Roof greebles on the chamfers, seeded.
        for (const s of [-1, 1])
          for (let i = 0; i < 7; i++) {
            const g = bevelled(
              [rng.range(0.3, 0.7), rng.range(0.18, 0.3), rng.range(0.06, 0.12)],
              rng.pick([PANEL, METAL, DARK]),
              0.015,
            );
            const x = i < 3 ? 5.2 - i * 0.8 : -2.7 - (i - 3) * 0.4;
            detail.push(
              place(g, { at: [x + rng.range(-0.1, 0.1), s * 1.43, 4.12], roll: s * -0.6 }),
            );
          }
      }
      solid('hull_detail', merge(detail));
    }

    if (lod === 2) {
      // Far: the first two portholes ahead of the wing and the orange stripe, one strip a side.
      const far: Mesh[] = [];
      for (const s of [-1, 1]) {
        const P = (x: number, z: number): Vec3 => [x, s * skinY(z), z];
        const flat = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, color: Vec3): Mesh =>
          quadOut(a, b, c, d, color, [0, 0, 2.8], 2 * DECAL);
        for (const x of [PORT_X - 0.17, PORT_X - 1.17])
          far.push(flat(P(x, 3.1), P(x + 0.34, 3.1), P(x + 0.34, 3.5), P(x, 3.5), CANOPY_FAR));
        const y = s * SPONSON.y1;
        far.push(flat([-2.9, y, 2.38], [2.9, y, 2.38], [2.9, y, 2.5], [-2.9, y, 2.5], ACCENT));
      }
      solid('hull_detail', merge(far));
    }

    // ── cabin interior: deck, wall panels, troop seats, lamp ──────────────────────────────────
    if (lod < 2) {
      const inside: Mesh[] = [
        bevelled([CABIN.x - CABIN_END - 0.1, 3.3, 0.04], DARK, 0, [0.6, 0, 1.38]),
      ];
      for (const s of [-1, 1])
        for (let i = 0; i < 4; i++)
          inside.push(
            bevelled([2.2, 0.04, 1.1], INTERIOR, 0.01, [
              4.0 - i * 2.35,
              s * (CABIN.hw - WALL - 0.02),
              1.5,
            ]),
          );
      if (lod === 0) {
        const seat = merge([
          bevelled([0.5, 0.45, 0.08], DARK, 0.01, [0, 0, 0.45]),
          // Backrest: its foot sunk 3 cm into the pan, its back 1 cm into the wall panel.
          bevelled([0.45, 0.09, 0.6], DARK, 0.01, [0, 0.245, 0.5]),
          beam({ from: [0, 0, 0], to: [0, 0, 0.45], width: 0.04, color: METAL }),
        ]);
        for (let i = 0; i < 12; i++)
          for (const s of [-1, 1])
            inside.push(
              place(seat, { at: [-3.5 + i * 0.7, s * 1.45, 1.42], yaw: s > 0 ? 0 : Math.PI }),
            );
        for (const y of [-0.6, 0.6])
          inside.push(bevelled([9.2, 0.08, 0.03], METAL, 0, [0.4, y, 1.42]));
        ctx.part('cabin_lamp', bevelled([6, 0.12, 0.04], hex('#fff4e0'), 0, [0.5, 0, 4.18]));
      }
      solid('cabin', merge(inside));
      ctx.socket('cabin_light', {
        kind: 'light',
        at: [0, 0, 3.9],
        dir: [0, 0, -1],
        data: { light: 'point', color: '#ff6a50', intensity: 40, range: 8 },
      });
    }

    // ── stub wings, nacelles, fans, thrusters ─────────────────────────────────────────────────
    // Far off the cowl spends its triangles on being round, not on rings in its mouth and nozzle.
    const podSeg = ctx.pick([24, 14, 12]);
    const cowl = weightedNormals(
      lathe({
        profile:
          lod === 2
            ? [
                [0.7, -1.6],
                [0.88, -2.1],
                [POD_R, -1.25],
                [POD_R, 1.6],
                [0.94, 2.1],
                [0.83, 1.22],
              ]
            : [
                [0.7, -1.6],
                [0.78, -2.1],
                [0.88, -2.1],
                [0.98, -1.7],
                [POD_R, -1.25],
                // Two more rings up the cowl carry the scorch gradient.
                [POD_R, -0.85],
                [POD_R, -0.1],
                [POD_R, 1.6],
                [1.03, 1.98],
                [0.94, 2.1],
                [0.85, 1.98],
                [0.83, 1.3],
                // The bore runs on past the fan's stator disc (z 1.26), which is keyed into it.
                [0.83, 1.22],
              ],
        segments: podSeg,
        color: HULL,
      }),
      { hardAngle: 35 },
    );
    /** A crew has to get at the fan: the cowl splits in two shells, held by over-centre latches, with
     *  a maintenance hatch beside the split and the gearbox under a blister on the aft side. */
    const access = (): Mesh[] => {
      const flat = POD_R * dmath.cos(Math.PI / podSeg);
      /** On the cowl's flat at bearing `a`: `t` along it, `z` up, `out` off it. */
      const on = (a: number, t: number, z: number, out = 0): Vec3 => [
        (flat + out) * dmath.cos(a) - t * dmath.sin(a),
        (flat + out) * dmath.sin(a) + t * dmath.cos(a),
        z,
      ];
      const patch = (a: number, [t0, t1]: Vec2, [z0, z1]: Vec2, color: Vec3): Mesh =>
        quad(on(a, t0, z0), on(a, t1, z0), on(a, t1, z1), on(a, t0, z1), color);
      const latch = bevelled([0.05, 0.05, 0.15], METAL, 0.01, [0, 0, -0.075]);
      const strike = bevelled([0.03, 0.11, 0.035], METAL, 0, [0, 0, 0.055]);
      const bolt = bevelled([0.02, 0.024, 0.024], METAL, 0, [0, 0, -0.012]);
      const out: Mesh[] = [];
      for (const s of [-1, 1]) {
        // One layer of paint only: the split runs between the latches' dark pockets.
        const a = s * 67.5 * DEG;
        const at = [-0.6, 0.05, 0.7];
        [-0.97, ...at].forEach((z, i) => {
          out.push(patch(a, [-0.014, 0.014], [z + 0.12, (at[i] ?? 1.07) - 0.12], BLACK));
        });
        for (const z of at) {
          out.push(patch(a, [-0.085, 0.085], [z - 0.12, z + 0.12], SEAM));
          for (const m of [latch, strike]) out.push(place(m, { yaw: a, at: on(a, 0, z, 0.012) }));
        }
        const h = s * 97.5 * DEG;
        for (const [t, z] of [
          [
            [-0.112, 0.112],
            [0.12, 0.135],
          ],
          [
            [-0.112, 0.112],
            [0.705, 0.72],
          ],
          [
            [-0.112, -0.1],
            [0.135, 0.705],
          ],
          [
            [0.1, 0.112],
            [0.135, 0.705],
          ],
        ] as const)
          out.push(patch(h, t, z, BLACK));
        for (const t of [-0.075, 0.075])
          for (const z of [0.17, 0.42, 0.67])
            out.push(place(bolt, { yaw: h, at: on(h, t, z, 0.002) }));
      }
      return out;
    };
    /** The blister, on the aft side: it breaks the plain can in the side view. */
    const blister = merge([
      bevelled([0.3, 0.5, 0.95], PANEL, ctx.pick([0.06, 0, 0]), [-(POD_R - 0.02), 0, -0.675]),
      ...(lod === 0
        ? [
            bevelled([0.24, 0.34, 0.2], METAL, 0.04, [-(POD_R - 0.02), 0, 0.25]),
            ...[-0.5, -0.215, 0.07].map((z) =>
              bevelled([0.03, 0.4, 0.03], DARK, 0, [-(POD_R + 0.135), 0, z]),
            ),
          ]
        : []),
    ]);
    for (const [s, side] of SIDES) {
      const wing: Mesh[] = [
        shell(
          [
            airfoil(s * 1.5, 1.8, -1.4, 0.5),
            airfoil(s * 1.675, 1.79, -1.38, 0.5),
            airfoil(s * WING_TIP, 1.35, -0.95, 0.36),
          ],
          (p) => (p[2] > WING_Z ? HULL : PANEL),
          20,
        ),
        // Bearing collar at the tip, where the nacelle shaft enters.
        place(cylinder({ radius: 0.3, length: 0.3, segments: seg, axis: 'y', color: METAL }), {
          at: [POD_X, s * (WING_TIP - 0.12), WING_Z],
        }),
      ];
      if (lod < 2) {
        wing.push(bevelled([1.6, 1.5, 0.04], PANEL, bv / 2, [0.25, s * 2.95, WING_Z + 0.2]));
        if (lod === 0)
          // Walkway warning, letters' tops outboard (along × up = +Z).
          wing.push(
            text('NO STEP', {
              font: 'sans',
              weight: 0.14,
              origin: [0.25, s * 2.95, WING_Z + 0.24],
              along: [s, 0, 0],
              up: [0, s, 0],
              height: 0.14,
              align: 'centre',
              color: STENCIL,
            }),
          );
        if (lod === 0)
          wing.push(
            hazard(
              [s > 0 ? -0.75 : 1.15, s * (WING_TIP - 0.2), WING_Z + 0.18],
              [s > 0 ? 1.15 : -0.75, s * (WING_TIP - 0.2), WING_Z + 0.18],
              [0, s * 0.15, 0],
              10,
              0.004,
            ),
          );
      }
      solid(`wing_${side}`, merge(wing));

      const pod: Mesh[] = [
        cowl,
        cylinder({ radius: 0.84, length: 0.04, segments: seg, color: DARK, at: [0, 0, 1.26] }),
        // Pivot shaft into the wing bearing + a pylon fairing on the inboard side.
        place(cylinder({ radius: 0.2, length: 0.75, segments: seg, axis: 'y', color: METAL }), {
          at: [0, -s * (POD_R + 0.15), 0],
        }),
        bevelled([1.1, 0.3, 1.3], PANEL, bv, [0, -s * (POD_R - 0.05), -0.65]),
        blister,
        ...(lod === 0 ? access() : []),
      ];
      if (lod < 2) {
        // Open armour rings (no caps), so they stay out of the fan's swept disc.
        for (const z of [1.05, -0.95])
          pod.push(
            lathe({
              profile: [
                [POD_R, z - 0.1],
                [POD_R + 0.035, z - 0.07],
                [POD_R + 0.035, z + 0.07],
                [POD_R, z + 0.1],
              ],
              segments: ctx.pick([24, 14, 8]),
              color: PANEL,
            }),
          );
        const vent = merge([
          bevelled([0.07, 0.55, 1.1], PANEL, bv / 2),
          ...(lod === 0
            ? Array.from({ length: 5 }, (_, i) =>
                bevelled([0.04, 0.44, 0.04], DARK, 0, [0.04, 0, 0.15 + i * 0.19]),
              )
            : []),
        ]);
        for (const a of [40, 0, -40].map((d) => d * DEG))
          pod.push(
            place(vent, {
              yaw: s * a,
              at: [POD_R * dmath.cos(s * a), POD_R * dmath.sin(s * a), -0.55],
            }),
          );
        if (lod === 0) {
          // Exhaust vanes across the nozzle.
          // Each vane spans the nozzle bore (r ≈ 0.76 m there) chord to chord, ends sunk 3 cm.
          for (let i = 0; i < 4; i++) {
            const x = -0.45 + i * 0.3;
            const span = 2 * Math.sqrt(0.76 * 0.76 - x * x) + 0.06;
            pod.push(bevelled([0.05, span, 0.22], DARK, 0, [x, 0, -2.0]));
          }
        }
      }
      {
        // Hazard ring under the intake lip, at every LOD (the nacelles' identity at distance).
        // One stripe per cowl facet (lathe rings start at −90°), so each lies on its face.
        const facets = podSeg;
        for (let k = 0; k < facets; k++) {
          const a0 = -Math.PI / 2 + (k / facets) * Math.PI * 2;
          const a1 = -Math.PI / 2 + ((k + 1) / facets) * Math.PI * 2;
          const R = POD_R;
          pod.push(
            quad(
              [R * dmath.cos(a0), R * dmath.sin(a0), 1.38],
              [R * dmath.cos(a1), R * dmath.sin(a1), 1.38],
              [R * dmath.cos(a1), R * dmath.sin(a1), 1.52],
              [R * dmath.cos(a0), R * dmath.sin(a0), 1.52],
              k % 2 ? BLACK : HAZARD,
            ),
          );
        }
      }
      // Scorched after the finish pass: the burn overrides paint, chips and dust alike.
      const podAt: Vec3 = [POD_X, s * POD_Y, WING_Z];
      ctx.part(`nacelle_${side}`, scorched(finish(merge(pod), podAt)), {
        at: podAt,
        motion: { kind: 'sway', axis: [0, 1, 0], degrees: 30, hz: 0.1 },
        clearOf: [`wing_${side}`],
      });
      if (lod < 2) {
        const blades = ctx.pick([16, 9, 0]);
        const blade = place(bevelled([0.62, 0.16, 0.025], METAL, 0), {
          at: [0.43, 0, 0],
          roll: 0.5,
        });
        part(
          `fan_${side}`,
          merge([
            lathe({
              profile: [
                [0.24, 0],
                [0.24, 0.18],
                [0.12, 0.32],
                [0, 0.36],
              ],
              segments: 12,
              color: DARK,
            }),
            ...Array.from({ length: blades }, (_, i) =>
              place(blade, { yaw: (i / blades) * Math.PI * 2, at: [0, 0, 0.1] }),
            ),
          ]),
          {
            parent: `nacelle_${side}`,
            at: [0, 0, 1.28],
            motion: { kind: 'spin', axis: [0, 0, 1], rps: 6 },
          },
          [podAt[0], podAt[1], podAt[2] + 1.28],
        );
      }
      part(
        `thruster_${side}`,
        cylinder({ radius: 0.7, length: 0.04, segments: seg, color: GLOW, at: [0, 0, -1.62] }),
        { parent: `nacelle_${side}` },
        podAt,
      );
      ctx.emitter(`thrust_${side}`, {
        kind: 'fire',
        parent: `nacelle_${side}`,
        at: [0, 0, -2.2],
        dir: [0, 0, -1],
        rate: 120,
        life: 0.3,
        size: [1.2, 0.2],
        color: GLOW,
        speed: 18,
        spreadDeg: 8,
        when: 'always',
      });
      ctx.emitter(`downwash_${side}`, {
        kind: 'dust',
        at: [POD_X, s * POD_Y, 0.1],
        rate: 40,
        life: 1.5,
        size: [0.5, 3],
        speed: 4,
        spreadDeg: 80,
        when: 'moving',
      });
      // Wingtip nav light: lens on the wing top, light socket just above it.
      part(
        `navlight_${side}`,
        lathe({
          profile: [
            [0.07, 0],
            [0.07, 0.04],
            [0, 0.08],
          ],
          segments: ctx.pick([8, 6, 4]),
          color: s > 0 ? hex('#ff3020') : hex('#30ff60'),
          at: [0.95, s * (WING_TIP - 0.2), WING_Z + 0.16],
        }),
      );
      ctx.socket(`nav_${side}`, {
        kind: 'light',
        at: [0.95, s * (WING_TIP - 0.2), WING_Z + 0.35],
        data: { light: 'point', color: s > 0 ? '#ff2020' : '#20ff50', intensity: 8, range: 12 },
      });
    }
    part(
      'navlight_tail',
      lathe({
        profile: [
          [0.06, 0],
          [0.06, 0.04],
          [0, 0.07],
        ],
        segments: ctx.pick([8, 6, 4]),
        color: hex('#fff4e0'),
        at: [-9.0, 0, 4.31],
      }),
    );
    ctx.socket('nav_tail', {
      kind: 'light',
      at: [-9.0, 0, 4.5],
      data: { light: 'point', color: '#ffffff', intensity: 10, range: 14, strobe: 1 },
    });
    ctx.socket('landing_light', {
      kind: 'light',
      at: [8.6, 0, 1.6],
      dir: [0.4, 0, -1],
      data: { light: 'spot', color: '#fff2d8', intensity: 400, range: 40, cone: 30 },
    });

    // ── ramp: hinged at the cabin floor edge, rest = half way between closed and open ────────
    const rampPlate: Mesh[] = [
      bevelled([RAMP_LEN - 0.05, RAMP_HW * 2, 0.12], PANEL, bv / 2, [
        -(RAMP_LEN + 0.05) / 2,
        0,
        -0.12,
      ]),
      ...[-1.1, 0, 1.1].map((y) =>
        cylinder({
          radius: 0.09,
          length: 0.4,
          segments: ctx.pick([10, 8, 6]),
          axis: 'y',
          color: METAL,
          at: [0, y, 0],
        }),
      ),
    ];
    if (lod < 2) {
      for (const s of [-1, 1])
        rampPlate.push(
          bevelled([RAMP_LEN - 0.1, 0.1, 0.16], METAL, bv / 2, [
            -(RAMP_LEN + 0.1) / 2,
            s * (RAMP_HW - 0.05),
            -0.02,
          ]),
        );
      if (lod === 0) {
        const rib = bevelled([0.05, RAMP_HW * 2 - 0.3, 0.025], DARK, 0);
        for (let i = 0; i < 12; i++) rampPlate.push(place(rib, { at: [-0.35 - i * 0.22, 0, 0] }));
        rampPlate.push(
          hazard(
            [-RAMP_LEN + 0.3, -RAMP_HW + 0.12, 0],
            [-RAMP_LEN + 0.3, RAMP_HW - 0.12, 0],
            [-0.28, 0, 0],
            14,
          ),
        );
      }
    }
    solid(
      'hinge_ramp',
      cylinder({ radius: 0.05, length: 3.6, segments: 8, axis: 'y', color: METAL, at: HINGE }),
    );
    // Rests CLOSED; a one-way swing about −Y lowers it to the ground and back.
    part('ramp', place(merge(rampPlate), { pitch: RAMP_CLOSED * DEG }), {
      at: HINGE,
      motion: { kind: 'sway', axis: [0, -1, 0], degrees: RAMP_SWING, hz: 0.1, oneWay: true },
      clearOf: ['hinge_ramp'], // knuckles ride on the hinge rod: a real interlock
    });

    // ── landing gear: oleo struts on skid pads, bay plate on top ─────────────────────────────
    const gearLeg = (top: number, pad: Vec3): Mesh => {
      const sr = ctx.pick([12, 8, 6]);
      const parts: Mesh[] = [
        bevelled(pad, DARK, bv),
        cylinder({
          radius: 0.15,
          length: top - 0.6,
          segments: sr,
          color: METAL,
          at: [0, 0, (top + 0.6) / 2],
        }),
        cylinder({ radius: 0.1, length: 0.5, segments: sr, color: HULL_LIGHT, at: [0, 0, 0.45] }),
        bevelled([1.3, 0.7, 0.08], BELLY, bv / 2, [0, 0, top - 0.04]),
      ];
      if (lod < 2) {
        parts.push(
          beam({ from: [0, 0, 0.6], to: [-0.55, 0, top - 0.02], width: 0.09, color: METAL }),
        );
        parts.push(bevelled([0.34, 0.34, 0.14], METAL, 0.01, [0, 0, pad[2]]));
        if (lod === 0) {
          // Hydraulic lines down the strut's front quarters, from the bay plate to the oleo
          // gland, bedded 5 mm in the strut (a pair, so the leg stays mirror-symmetric).
          for (const y of [-0.1, 0.1])
            parts.push(
              beam({
                from: [0.105, y, top - 0.04],
                to: [0.105, y, 0.66],
                width: 0.035,
                segments: 5,
                color: DARK,
              }),
            );
        }
        if (lod === 0)
          parts.push(
            hazard(
              [-pad[0] / 2 + 0.05, -pad[1] / 2, 0.04],
              [pad[0] / 2 - 0.05, -pad[1] / 2, 0.04],
              [0, 0, 0.1],
              8,
            ),
          );
      }
      return merge(parts);
    };
    solid('gear_l', place(gearLeg(SPONSON.zb, [1.0, 0.75, 0.2]), { at: MAIN_GEAR }));
    solid(
      'gear_r',
      place(gearLeg(SPONSON.zb, [1.0, 0.75, 0.2]), { at: [MAIN_GEAR[0], -MAIN_GEAR[1], 0] }),
    );
    solid('gear_nose', place(gearLeg(1.4, [0.85, 0.65, 0.18]), { at: NOSE_GEAR }));

    // ── chin turret: yaws ±50°, twin guns pitch ±12° ──────────────────────────────────────────
    const tSeg = ctx.pick([16, 10, 6]);
    // The coarse LOD1/2 fuselage's chords sag ~2 cm under the ring: hang the turret lower there
    // (the ring grows down to keep holding it), so it turns clear of the skin at every LOD.
    const sink = ctx.pick([0, 0.03, 0.03]);
    solid(
      'turret_ring',
      cylinder({
        radius: 0.36,
        length: 0.08 + sink,
        segments: tSeg,
        color: DARK,
        at: [8.55, 0, 1.64 - sink / 2],
      }),
    );
    part(
      'turret',
      lathe({
        profile: [
          [0, -0.36],
          [0.16, -0.34],
          [0.29, -0.25],
          [0.32, -0.1],
          [0.3, 0],
        ],
        segments: tSeg,
        color: PANEL,
      }),
      {
        at: [8.55, 0, 1.6 - sink],
        motion: { kind: 'sway', axis: [0, 0, 1], degrees: 50, hz: 0.15 },
        clearOf: ['turret_ring'], // the turret turns in its ring: a real interlock
      },
    );
    part(
      'gun',
      merge([
        bevelled([0.34, 0.3, 0.16], DARK, ctx.pick([0.02, 0.01, 0]), [0.12, 0, -0.08]),
        ...[-0.08, 0.08].map((y) =>
          beam({
            from: [0.25, y, 0],
            to: [1.0, y, 0],
            width: 0.055,
            segments: ctx.pick([8, 6, 4]),
            color: METAL,
          }),
        ),
      ]),
      {
        parent: 'turret',
        at: [0.12, 0, -0.2],
        motion: { kind: 'sway', axis: [0, 1, 0], degrees: 12, hz: 0.2 },
        clearOf: ['turret'], // the gun's trunnion housing sits inside the turret ball
      },
      [8.55 + 0.12, 0, 1.6 - sink - 0.2],
    );
    ctx.socket('muzzle_gun', {
      kind: 'mount',
      parent: 'gun',
      at: [1.02, 0, 0],
      data: { caliber: 20 },
    });
    ctx.emitter('muzzle', {
      kind: 'muzzle',
      parent: 'gun',
      at: [1.05, 0, 0],
      dir: [1, 0, 0],
      rate: 200,
      life: 0.08,
      size: [0.2, 0.5],
      when: 'event',
    });

    // ── baked AO across every static part (sponson tops, wing roots, gear bays darken) ───────
    const occluder = merge(statics.map(([, m]) => m));
    for (const [name, mesh, wash] of statics) {
      // The cabin is seen down the open ramp only: no vertices spent on its dust.
      const washed = wash(name === 'cabin' ? material(mesh, 5) : material(mesh));
      const baked =
        lod < 2
          ? bakeAo(washed, { samples: ctx.pick([20, 10, 0]), radius: 1.2, strength: 0.5 }, occluder)
          : washed;
      ctx.part(name, name === 'tail_boom' ? tailScorch(aged(baked)) : aged(baked));
    }
  },
});
