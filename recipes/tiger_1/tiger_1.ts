// Tiger I, mid production (Henschel, Oct–Nov 1943, Eastern Front): factory Zimmerit, low cast
// cupola with 7 periscopes, single centred Bosch light, spare links on the turret sides, S-mine
// dischargers; no Feifel filters, no turret smoke dischargers. Real: hull 6.316 m (8.45 m with gun)
// × 3.56 m (battle tracks) × 3.00 m; 8 stations at 515 mm, 800 mm wheels, 725 mm track.

import {
  applyAffine,
  beam,
  box,
  type Check,
  clear,
  cylinder,
  defineAsset,
  dmath,
  frame,
  hex,
  type Lod,
  lathe,
  type Mesh,
  merge,
  noOverlap,
  place,
  planar,
  prism,
  type Rng,
  symmetric,
  text,
  touches,
  tread,
  type Vec2,
  type Vec3,
  valueNoise,
} from '@developerz.ai/ts23d';
import { fieldGrade, type Grade, meanDishMud, wheelDirt } from '../_lib/finish/afv.ts';
import {
  CHIP_STEEL,
  chipFlecks,
  EARTH,
  paintOn,
  TRACK_STEEL,
  tint,
  unitNoise,
  WET_MUD,
} from '../_lib/finish/field.ts';
import {
  type Blob,
  camo,
  onGround,
  reproject,
  restrip,
  type StripRule,
  tessellate,
} from '../_lib/finish/finish.ts';
import { farBelt, innerRows } from '../_lib/tracks/far-belt.ts';
import { frontGuard, GUARD, mudguards, sidePlateNose } from './corners.ts';
import { type FarPaint, farCross, farDigit, farDisc } from './far.ts';
import {
  type Bin,
  binFittings,
  guardFittings,
  hatchFittings,
  type Look,
  loaderHatch,
  loaderLid,
  loaderPeriscope,
  visorFittings,
} from './fittings.ts';
import { engineDeck, exhaustAt, type RearSpec, rearPlate, sideExtensions } from './rear.ts';
import { COLUMN, type Coating, coatFaces, coating, TURRET_PITCH } from './zimmerit.ts';

const dunkelgelb = hex('#b89d63');
const rotbraun = hex('#6e3b2a');
const olivgruen = hex('#55603a');
const paintDark = hex('#8a744a');
const rubber = hex('#262422');
/** The tyres' vertex colour on their strip (STRIP_RULES). */
const tyreTone = hex('#2e2d2a');
/** Weld beads and bracket shadows: paint lying in a groove, two values under the Dunkelgelb. */
const weldDark = hex('#5c4c30');
/** Dried mud is opaque at the ground and gone at this height: half way up the pannier sides at
 *  the nose, over their top at the tail (the tracks throw it back). */
const MUD_TOP = 1.58;
/** …over the last 55 cm: a splash line on the slab sides, not a wash. */
const MUD_FADE = 0.4;
const steel = hex('#4d4943');
const trackSteel = hex('#4a4038');
const black = hex('#161616');
const white = hex('#e8e6dc');
const wood = hex('#7a5a3a');
const rust = hex('#5a3a2a');
const bare = hex('#7d766c');
/** Grouser faces the road keeps polished. */
const grouser = hex('#77706a');
/** Field dirt against Dunkelgelb: dried mud is darker and browner than the paint, dust greyer. */
const earth = hex('#5c3414');
const dustTone = hex('#7d735f');
/** Mud packed on the link either side of the grouser. */
const mudPack = hex('#6b5a44');
/** Spare links: clean of mud, rusted dark. */
const spareSteel = hex('#5a4234');
/** Raw Zimmerit paste where the coat broke (barium sulphate, ochre, sawdust: grey-ochre). */
const paste = hex('#b0a588');
/** Red-oxide primer under factory Zimmerit (README "Zimmerit"). */
const primer = hex('#7d4a36');

/** The painted steel: its triangles go onto the matte armour-paint strip (`paintOn`, vertex
 *  colour = the paint; the sparse flakes show the steel). */
/** Paint, the same in a groove, and bare fittings. */
const LOOK: Look = { paint: dunkelgelb, groove: weldDark, steel };
const PAINTS: readonly Vec3[] = [dunkelgelb, paintDark, primer, weldDark];
/** Authoring colour → library material: tyres on a rough greyscale strip (the earth packed on
 *  them shows; `rubber` is near black), dark manganese-steel track with road-polished grousers
 *  and packed mud, cast/forged tool heads, ash handles. */
const STRIP_RULES: readonly StripRule[] = [
  { from: rubber, strip: 'concrete', color: tyreTone },
  { from: trackSteel, strip: TRACK_STEEL, color: hex('#8b8781') },
  { from: grouser, strip: TRACK_STEEL, color: hex('#efece6') },
  { from: mudPack, strip: 'soil', color: hex('#c9bda8') },
  { from: spareSteel, strip: TRACK_STEEL, color: hex('#a08672') },
  { from: rust, strip: 'iron_rust', color: hex('#c09a80') },
  { from: steel, strip: TRACK_STEEL, color: hex('#a5a29d') },
  { from: bare, strip: 'aluminium', color: hex('#9a948a') },
  { from: wood, strip: 'oak', color: hex('#e0d0bc') },
  // Slits and ports are holes: matt, or the flat strip mirrors the sky in them.
  { from: black, strip: 'rubber', color: hex('#3c3c3c') },
];
/** LOD2 belt: the link plate's steel with the earth of the near links already in it. */
const FAR_BELT_TONE = hex('#7d6b58');
const FAR_SLABS = 28;
/** What stands behind the far wheels: tyres and hull side in their own shadow. */
const FAR_SHADE = hex('#1d1710');
const FAR_PAINT: FarPaint = { tyre: rubber, disc: dunkelgelb };
/** The plane they stand in: between hull side and track. */
const FAR_WEB_Y = 1.04;

// Running gear (metres; hull frame +X front, Z up). Station pitch 515 mm (tiger1.info).
const TRACK_Y = 1.4175;
const TRACK_W = 0.725;
const LINK_T = 0.06;
const WHEEL_R = 0.4;
const WHEEL_Z = 0.46;
const STATIONS = Array.from({ length: 8 }, (_, i) => 1.8025 - i * 0.515);
const SPROCKET = { x: 2.62, z: 0.64, r: 0.4 };
const IDLER = { x: -2.68, z: 0.66, r: 0.36 };
/** Guide horns sit on the centre of the original 520 mm track, 102.5 mm inboard. */
const HORN_Y = -0.1025;
const HULL_FRONT = 3.158;
const HULL_REAR = -3.158;
const DECK = 1.8;
const PANNIER_Z = 1.16;
const SIDE_Y = 1.61;
/** The stowage bin behind the turret (Rommelkiste), turret space. */
const BIN: Bin = {
  lid: [
    [-1.5, 0.62],
    [-1.95, 0.6],
  ],
  back: [
    [-1.95, 0.6],
    [-2.02, 0.4],
    [-1.95, 0.17],
  ],
  half: 0.775,
};
/** The turret sits on a ring collar above the deck, so deck stowage clears its traverse. */
const RING = 0.08;
/** The turret roof over the ring. */
const ROOF_Z = 0.85;
/** Plate angles from vertical (Jentz armour table via armorsite; recipes/tiger_1/README.md). */
const TAN9 = dmath.tan((9 * Math.PI) / 180);
const TAN25 = dmath.tan((25 * Math.PI) / 180);
const TAN81 = dmath.tan((81 * Math.PI) / 180);
const BELLY = 0.47;
const REAR_LOW = 0.95;
/** Rear plate: 80 mm at 9°, foot at the hull's rearmost point, top leaning in toward the deck. */
const rearX = (z: number): number => HULL_REAR + (z - REAR_LOW) * TAN9;
const NOSE_TOP: Vec2 = [HULL_FRONT, 1.2];
const NOSE_FOOT: Vec2 = [HULL_FRONT - 0.3 * TAN25, 0.9];
const GLACIS_TOP: Vec2 = [HULL_FRONT - 0.1 * TAN81, 1.3];
/** Driver's front plate: 100 mm at 9°. */
const frontX = (z: number): number => GLACIS_TOP[0] - (z - GLACIS_TOP[1]) * TAN9;
const TURRET_AT: Vec3 = [0.15, 0, DECK + RING];
/** Shifts the flake field: a few per cent of the coat broken off, mostly at plate edges (README). */
const FLAKE_BIAS = -0.16;
/** The coating weighs as a 6 mm skin of paste, not as the volume its curve encloses. */
const ZIM_MASS = { density: 1600, shell: 0.006 } as const;

/** LOD1/2 plates that carry Zimmerit (triangle centre and normal, hull space). */
const onHullPlates = (c: Vec3, n: Vec3): boolean =>
  (Math.abs(n[1]) > 0.95 && Math.abs(c[1]) > SIDE_Y - 0.01 && c[2] > PANNIER_Z && c[2] < DECK) ||
  (n[0] > 0.9 && n[2] > 0.1 && c[2] > 1.3 && c[2] < DECK) ||
  (n[0] > 0.85 && n[2] < -0.3 && c[2] > 0.9 && c[2] < 1.2) ||
  (n[0] < -0.95 && c[2] > PANNIER_Z && c[2] < DECK);

/** LOD1/2 mantlet face and curled ends (gun space): not the back, collar, coax or roof. */
const onMantletFace = (c: Vec3, n: Vec3): boolean =>
  Math.abs(n[2]) < 0.3 && n[0] > -0.5 && c[0] < 0.222 && Math.abs(c[2]) < 0.35;

/** LOD1/2 turret walls (turret space): horseshoe, cheeks and front plate; not bin or cupola. */
const onTurretWall = (c: Vec3, n: Vec3): boolean =>
  Math.abs(n[2]) < 0.3 &&
  c[2] > 0.02 &&
  c[2] < 0.84 &&
  dmath.hypot(c[0] + 0.2, c[1]) > 1.1 &&
  !(c[0] < -1.53 && Math.abs(c[1]) < 0.8);

type Circle = { readonly x: number; readonly z: number; readonly r: number };
type Station = { readonly p: Vec2; readonly pitch: number; readonly len: number };

// ---------------------------------------------------------------- track belt

/** Clockwise (x right, z up) convex hull of points: walking it, outward is on the left. */
function hullCw(pts: Vec2[]): Vec2[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: Vec2, a: Vec2, b: Vec2): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Vec2[]): Vec2[] => {
    const h: Vec2[] = [];
    for (const p of list) {
      while (h.length >= 2 && cr(h[h.length - 2] as Vec2, h[h.length - 1] as Vec2, p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(s), ...half([...s].reverse())].reverse();
}

/** Evenly re-sample a closed polyline into n stations with their pitch (for place()). */
function resample(poly: readonly Vec2[], n: number): Station[] {
  const seg = poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length] as Vec2;
    return dmath.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const total = seg.reduce((s, l) => s + l, 0);
  const out: Station[] = [];
  let i = 0;
  let acc = 0;
  for (let k = 0; k < n; k++) {
    const d = (k / n) * total;
    while (acc + (seg[i] ?? 0) < d && i < poly.length - 1) acc += seg[i++] ?? 0;
    const a = poly[i] as Vec2;
    const b = poly[(i + 1) % poly.length] as Vec2;
    const t = (d - acc) / (seg[i] || 1);
    out.push({
      p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      pitch: dmath.atan2(-(b[1] - a[1]), b[0] - a[0]),
      len: total / n,
    });
  }
  return out;
}

/** The track's centre line: a belt around sprocket, idler and road wheels, sagging on top. */
function beltLine(wheels: readonly Circle[], ends: readonly Circle[], sag: number): Vec2[] {
  const off = LINK_T / 2;
  const pts: Vec2[] = [];
  for (const c of [...wheels, ...ends])
    for (let i = 0; i < 72; i++) {
      const t = (i / 72) * Math.PI * 2;
      pts.push([c.x + (c.r + off) * dmath.cos(t), c.z + (c.r + off) * dmath.sin(t)]);
    }
  const dense = resample(hullCw(pts), 600);
  const x0 = Math.min(...ends.map((c) => c.x));
  const x1 = Math.max(...ends.map((c) => c.x));
  const env = (x: number): number =>
    Math.max(
      0,
      ...wheels.map((w) =>
        Math.abs(x - w.x) < w.r + off
          ? w.z + Math.sqrt(dmath.pow(w.r + off, 2) - dmath.pow(x - w.x, 2))
          : 0,
      ),
    );
  return dense.map(({ p, pitch }) => {
    const topRun = dmath.cos(pitch) > 0.8 && p[1] > WHEEL_Z;
    if (!topRun || p[0] <= x0 || p[0] >= x1) return p;
    const drop = sag * dmath.sin((Math.PI * (p[0] - x0)) / (x1 - x0));
    return [p[0], Math.max(env(p[0]), p[1] - drop)];
  });
}

/**
 * One cast Kgs 63/725 link in local space: X along the run, Y across, Z outward. Dark manganese
 * steel, the grouser bar rubbed bright by the road, dried mud packed on the plate either side of
 * it, the twin guide horns as one block. A `spare` (hung on the turret) is clean and rusted.
 */
function trackLink(pitch: number, spare = false): Mesh {
  const body = spare ? spareSteel : trackSteel;
  const parts = [
    box({
      size: [pitch * 0.86, TRACK_W, LINK_T * 0.6],
      at: [0, 0, -LINK_T * 0.3],
      color: body,
    }),
    box({
      size: [0.035, TRACK_W * 0.94, LINK_T * 0.5],
      at: [0, 0, 0],
      color: spare ? spareSteel : grouser,
    }),
    box({
      size: [pitch * 0.6, 0.075, 0.08],
      at: [0, HORN_Y, -LINK_T * 0.3 - 0.08],
      color: steel,
      omit: ['top'],
    }),
  ];
  if (!spare)
    parts.push(
      // The hinge pin, reaching into the next link: a chain, not a row of loose plates with light
      // between them where the belt bends round sprocket and idler.
      box({
        size: [0.034, TRACK_W * 0.98, 0.03],
        at: [pitch / 2, 0, -LINK_T * 0.3 - 0.004],
        color: body,
        omit: ['left', 'right'],
      }),
      box({
        size: [pitch * 0.82, TRACK_W * 0.9, 0.007],
        at: [0, 0, LINK_T * 0.3 - 0.001],
        color: mudPack,
        omit: ['bottom'],
      }),
    );
  return merge(parts);
}

/** Belt stations per LOD (LOD2: the ribbon's slabs, `farBelt`). */
function stationsOf(lod: Lod, line: readonly Vec2[]): Station[] {
  const perimeter = resample(line, 1)[0]?.len ?? 1;
  return resample(line, lod === 2 ? FAR_SLABS : Math.round(perimeter / (lod === 0 ? 0.13 : 0.32)));
}

/**
 * The belt: one link laid round `line`. `finish` colours that ONE link (steel, mud) before it is
 * placed, so every link looks the same and the run clip can put each in its neighbour's place
 * unseen (the `treads` gate checks colour and UV one pitch on). Mud laid over the placed belt by
 * its height above the ground would stay put while the links run through it, and jump at each wrap.
 */
function trackMesh(lod: Lod, line: readonly Vec2[], y: number, finish: (link: Mesh) => Mesh): Mesh {
  if (lod === 2)
    return farBelt(line, FAR_SLABS, {
      y,
      width: TRACK_W,
      thickness: LINK_T,
      color: FAR_BELT_TONE,
      strip: TRACK_STEEL,
    });
  const stations = stationsOf(lod, line);
  const len = stations[0]?.len ?? 0.13;
  // LOD1's slab for a link keeps the mud pack on its road face (the slab is 4 mm thinner, so the
  // pack's face is the belt's outer face, never below the ground).
  const slab = (): Mesh =>
    merge([
      box({
        size: [len * 1.04, TRACK_W, LINK_T - 0.004],
        at: [0, 0, -LINK_T / 2],
        color: trackSteel,
      }),
      box({
        size: [len * 1.04, TRACK_W, 0.0045],
        at: [0, 0, LINK_T / 2 - 0.0045],
        color: mudPack,
        omit: ['bottom'],
      }),
    ]);
  const unit = finish(lod === 0 ? trackLink(len) : slab());
  // (The far ribbon needs no `onGround`: its corners lie on the line's own frame.)
  return onGround(
    merge(stations.map((s) => place(unit, { at: [s.p[0], y, s.p[1]], pitch: s.pitch }))),
  );
}

// ---------------------------------------------------------------- wheels

/**
 * One steel disc with a solid rubber tyre, centred on `y` (axis Y). The outer wheel is dished on
 * its outboard (+Y) face and flat behind; `inner` discs hide between the outer row and the hull,
 * so they are a tyre band and a flat web with fewer sides.
 */
function disc(lod: Lod, r: number, w: number, y: number, bolts: boolean, inner = false): Mesh {
  const segs = (inner ? [12, 8, 8] : [28, 12, 8])[lod] ?? 8;
  const h = w / 2;
  const tyre = lathe({
    profile: inner
      ? [
          [r - 0.05, y - h],
          [r, y - h],
          [r, y + h],
          [r - 0.05, y + h],
        ]
      : [
          [r - 0.05, y - h],
          [r - 0.008, y - h],
          [r, y - h + 0.012],
          [r, y + h - 0.012],
          [r - 0.008, y + h],
          [r - 0.05, y + h],
        ],
    segments: segs,
    axis: 'y',
    color: rubber,
  });
  const face: Vec2[] = inner
    ? [
        [r - 0.05, h - 0.02],
        [0, h - 0.02],
      ]
    : [
        [r - 0.05, h - 0.004],
        [r * 0.75, h - 0.025],
        // A ring mid-dish: the mud thrown into the dish needs vertices to end raggedly on.
        [r * 0.56, h - 0.0275],
        [r * 0.38, h - 0.03],
        [r * 0.26, h + 0.006],
        [r * 0.12, h + 0.01],
        [0, h + 0.01],
      ];
  // Behind: a flat web (nobody sees the inboard face of a wheel in the interleave).
  const back: Vec2[] = [
    [0, -(h - 0.02)],
    [r - 0.05, -(h - 0.02)],
  ];
  const parts = [
    tyre,
    lathe({
      profile: [...back, ...face].map(([fr, fz]) => [fr, fz + y] as Vec2),
      segments: segs,
      axis: 'y',
      color: dunkelgelb,
    }),
  ];
  if (bolts) {
    // The hub cap and the ring of bolts round it.
    const turned = (profile: Vec2[], sides: number, color: Vec3): Mesh =>
      lathe({ profile, segments: sides, axis: 'y', color });
    parts.push(
      turned(
        [
          [0.075, y + h + 0.006],
          [0.075, y + h + 0.024],
          [0.055, y + h + 0.036],
          [0, y + h + 0.038],
        ],
        14,
        dunkelgelb,
      ),
    );
    const bolt = turned(
      [
        [0.014, 0],
        [0.012, 0.012],
        [0, 0.013],
      ],
      6,
      paintDark,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      parts.push(place(bolt, { at: [dmath.cos(a) * 0.102, y + h + 0.004, dmath.sin(a) * 0.102] }));
    }
  }
  return merge(parts);
}

/**
 * Schachtellaufwerk station, left side (+Y outboard). Type A: a centre pair straddling the guide
 * horns plus the outermost wheel; type B: an inner wheel plus an outer one. Layers never overlap
 * axially, so neighbouring stations' wheels interleave without touching.
 */
function station(lod: Lod, typeA: boolean): Mesh {
  // The wheel hub/axle stub every disc of a station is keyed onto: from the innermost disc's
  // centre plane to the outer one's, so the interleaved discs hang on a shaft, not on air.
  const hub = (y0: number, y1: number): Mesh =>
    cylinder({
      radius: 0.07,
      length: y1 - y0,
      segments: 10,
      axis: 'y',
      at: [0, (y0 + y1) / 2, 0],
      color: paintDark,
    });
  if (typeA) {
    const outer = disc(lod, WHEEL_R, 0.09, 0.27, lod === 0);
    if (lod > 0) return outer;
    return merge([
      outer,
      disc(lod, WHEEL_R, 0.08, HORN_Y - 0.083, false, true),
      disc(lod, WHEEL_R, 0.08, HORN_Y + 0.083, false, true),
      hub(HORN_Y - 0.083, 0.27),
    ]);
  }
  const outer = disc(lod, WHEEL_R, 0.09, 0.12, lod === 0);
  return lod > 0
    ? outer
    : merge([outer, disc(lod, WHEEL_R, 0.08, -0.3, false, true), hub(-0.3, 0.12)]);
}

/** Front drive sprocket: two 18-tooth rings straddling the horns, on a dished hub. */
function sprocket(lod: Lod, r: number): Mesh {
  const segs = [24, 12, 8][lod] ?? 8;
  const ring = (y: number): Mesh =>
    lathe({
      profile: [
        [0.12, y - 0.03],
        [r - 0.07, y - 0.03],
        [r - 0.06, y],
        [r - 0.07, y + 0.03],
        [0.12, y + 0.03],
        [0.12, y - 0.03],
      ],
      segments: segs,
      axis: 'y',
      color: paintDark,
    });
  const hub = lathe({
    profile: [
      [0, -0.32],
      [0.2, -0.32],
      [0.22, -0.28],
      [0.22, 0.08],
      [0.2, 0.12],
      [0.1, 0.15],
      [0, 0.15],
    ],
    segments: segs,
    axis: 'y',
    color: dunkelgelb,
  });
  const parts = [ring(HORN_Y + 0.12), ring(HORN_Y - 0.12), hub];
  if (lod === 0) {
    const tooth = box({ size: [0.07, 0.06, 0.1], color: steel });
    for (const y of [HORN_Y + 0.12, HORN_Y - 0.12])
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        parts.push(
          place(tooth, { at: [dmath.sin(a) * (r - 0.08), y, dmath.cos(a) * (r - 0.08)], pitch: a }),
        );
      }
    const bolt = box({ size: [0.03, 0.02, 0.03], at: [0, 0, -0.015], color: steel });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      parts.push(place(bolt, { at: [dmath.cos(a) * 0.15, 0.16, dmath.sin(a) * 0.15] }));
    }
  }
  return merge(parts);
}

/** Rear idler: a dished double disc straddling the horns, on a hub that reaches the axle stub. */
const idler = (lod: Lod): Mesh =>
  merge([
    disc(lod, IDLER.r, 0.1, HORN_Y + 0.13, lod === 0),
    disc(lod, IDLER.r, 0.1, HORN_Y - 0.13, false),
    cylinder({
      radius: 0.09,
      // From the axle stub's face (2 mm in) to the outer disc.
      length: 0.325,
      segments: 8,
      axis: 'y',
      at: [0, HORN_Y - 0.032, 0],
      color: paintDark,
    }),
  ]);

// ---------------------------------------------------------------- finish passes

/** The gun's trunnion point (world): the barrel runs +X from it to its muzzle at x + 4.14 m. */
export const GUN_AT: Vec3 = [TURRET_AT[0] + 1.0, 0, TURRET_AT[2] + 0.42];

/** The barrel's two sleeves: olive mid-barrel, red-brown out to the muzzle brake. */
export const BARREL_SLEEVES: readonly Blob[] = [
  { c: [GUN_AT[0] + 2.55, 0, GUN_AT[2]], r: [0.55, 0.6, 0.6], color: olivgruen },
  { c: [GUN_AT[0] + 4.05, 0, GUN_AT[2]], r: [0.7, 0.6, 0.6], color: rotbraun },
];

/**
 * Three-tone camouflage as the crews sprayed it: a dozen broad soft-edged bands of red-brown and
 * olive green, each taller than the plate it crosses (so it reads as a band across hull and
 * turret, never as spots), over the Dunkelgelb.
 */
function camoBlobs(rng: Rng): Blob[] {
  const out: Blob[] = [];
  for (let i = 0; i < 9; i++) {
    out.push({
      // Marching down the hull from the nose, a metre apart, alternating sides and colours.
      c: [
        3.0 - i * 0.78 + rng.range(-0.2, 0.2),
        (i % 2 ? 1 : -1) * rng.range(0.5, 1.7),
        rng.range(1.2, 2.4),
      ],
      r: [rng.range(0.55, 0.8), rng.range(1.3, 2.0), rng.range(0.9, 1.5)],
      color: i % 3 === 1 ? olivgruen : rotbraun,
    });
  }
  out.push(...BARREL_SLEEVES);
  return out;
}

/**
 * Each quad (four vertices in a row, as `planar` lays them) takes its corners' mean colour: one
 * colour block. A far plate that carries a gradient across two triangles shows as saw teeth where
 * shading is per triangle; a block is the same everywhere.
 */
function flatQuads(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let q = 0; q + 3 < m.positions.length / 3; q += 4)
    for (let k = 0; k < 3; k++) {
      const mean = [0, 1, 2, 3].reduce((a, i) => a + (m.colors[(q + i) * 3 + k] ?? 0), 0) / 4;
      for (let i = 0; i < 4; i++) colors[(q + i) * 3 + k] = mean;
    }
  return { ...m, colors };
}

/** Flaked Zimmerit: a world-space field, > 0.5 where the coat has broken off to the primer.
 *  Markings were painted on intact coat, so flakes stay out of their `keep` boxes. */
function flakes(
  noise: (p: Vec3) => number,
  keep: readonly (readonly [Vec3, Vec3])[],
): (p: Vec3) => number {
  return (p) =>
    keep.some(([lo, hi]) => p.every((v, k) => v >= (lo[k] ?? 0) && v <= (hi[k] ?? 0)))
      ? 0
      : noise(p) + FLAKE_BIAS;
}

// ---------------------------------------------------------------- small details

function cable(points: readonly Vec3[], d: number, color: Vec3): Mesh {
  return merge(
    points
      .slice(1)
      .map((to, i) => beam({ from: points[i] as Vec3, to, width: d, segments: 5, color })),
  );
}

/** A cable eye: a small ring (lathe of a circular section) facing ±Y. */
const eye = (at: Vec3): Mesh =>
  lathe({
    profile: Array.from({ length: 7 }, (_, i): Vec2 => {
      const a = (i / 6) * Math.PI * 2;
      return [0.05 + 0.014 * dmath.cos(a), 0.014 * dmath.sin(a)];
    }),
    segments: 10,
    axis: 'y',
    at,
    color: steel,
  });

/** A flat polygon on a side wall facing ±Y: (u, v) = (along the wall toward the front, up). */
function sideDecal(
  poly: readonly Vec2[],
  s: number,
  x: number,
  y: number,
  z: number,
  c: Vec3,
): Mesh {
  // CCW as seen from outside: for +Y walls U = -X, for -Y walls U = +X.
  return planar({ points: poly.map(([u, v]): Vec3 => [x - s * u, y, z + v]), color: c });
}

const cross = (l: number, t: number): Vec2[] => [
  [l, -t],
  [l, t],
  [t, t],
  [t, l],
  [-t, l],
  [-t, t],
  [-l, t],
  [-l, -t],
  [-t, -t],
  [-t, -l],
  [t, -l],
  [t, -t],
];

/** A 30 cm turret digit in smooth strokes, flat in the XY plane, centred on x = 0. */
const stencil = (digit: string, weight: number, lod: Lod, color: Vec3): Mesh =>
  text(digit, {
    font: 'sans',
    weight,
    cap: 'square',
    height: 0.3,
    segments: lod === 0 ? 3 : 1,
    origin: [0, 0, 0],
    along: [1, 0, 0],
    up: [0, 1, 0],
    align: 'centre',
    color,
  });

// ---------------------------------------------------------------- the asset

/** Run a check only at LODs where `part` exists (running gear is dropped at LOD2). */
const whenBuilt =
  (part: string, check: Check): Check =>
  (asset) =>
    asset.parts.some((p) => p.name === part && p.mesh) ? check(asset) : [];

export const tiger_1 = defineAsset({
  name: 'tiger_1',
  kind: 'vehicle',
  description:
    'Tiger I mid production (late 1943) — Zimmerit, three-tone camo, interleaved wheels, link-by-link track, full stowage',
  tags: ['military', 'tracked', 'ww2', 'hero'],
  sources: [
    'https://en.wikipedia.org/wiki/Tiger_I (specifications: 6.316 m hull, 8.45 m with gun, 3.56 m, 3.0 m)',
    'https://tiger1.info/EN/RoadWheelSpacing.html (800 mm wheels, 515 mm station pitch, 725 mm track)',
    'https://tankmuseum.org/tiger-wheels/ (800 mm steel wheels with solid rubber tyres, 24 per side)',
    'https://tamiyausa.com/shop/135-military-miniature/german-tiger-i-mid-production (mid production Jul 1943–Jan 1944: new cupola, single headlight, Zimmerit from Sep 1943)',
    'https://tiger1.info/EN/Loaders-hatch.html · https://tiger1.info/EN/New-turret-external.html (turret roof: loader’s hatch 350 × 500 mm, periscope, fan)',
    'Jentz & Doyle, Germany’s Tiger Tanks: D.W. to Tiger I (Schiffer 2000), stowage and tool layout',
    'https://tankmuseum.org/article/zimmerit (Zimmerit 6 mm: 2 mm + 4 mm patterned) · https://panzerworld.com/zimmerit (Tiger: vertical columns of horizontal ridges, 200 kg)',
  ],
  real: {
    length: 8.45,
    width: 3.56,
    height: 3.0,
    // Combat weight 57 t (README sources). The mass gate fills the hull at real steel density.
    mass: 57000,
    massTolerance: 0.1,
    measures: [
      {
        label: 'hull length',
        axis: 'x',
        value: 6.316,
        parts: ['hull'],
        source: 'https://en.wikipedia.org/wiki/Tiger_I',
      },
      {
        label: 'road wheel diameter',
        axis: 'z',
        value: 0.8,
        parts: ['wheel_l_0'],
        source: 'https://tankmuseum.org/tiger-wheels/',
      },
      {
        label: 'track width',
        axis: 'y',
        value: 0.725,
        parts: ['track_l'],
        source: 'https://tiger1.info/EN/RoadWheelSpacing.html',
      },
      {
        label: 'track centres',
        axis: 'y',
        value: 2.835,
        between: ['track_l', 'track_r'],
        source: '3.56 m overall − 0.725 m track',
      },
      {
        label: '8.8 cm KwK 36 L/56 barrel length',
        axis: 'x',
        value: 4.928,
        parts: ['gun_barrel'],
        source: '56 calibres × 88 mm',
      },
      {
        label: 'wheel station pitch × 7',
        axis: 'x',
        value: 3.605,
        between: ['wheel_l_0', 'wheel_l_7'],
        source: 'https://tiger1.info/EN/RoadWheelSpacing.html',
      },
    ],
  },
  // LOD2 keeps the interleaved wheels, closed belt, camo and markings (critique: no popping).
  // Measured 67.0k / 17.2k / 1.5k: the Zimmerit is a strip (11.1k tris of coating slab
  // with flake cuts at LOD0, none at LOD1/2), not 14.4k tris of ridge boxes.
  budget: { triangles: [74000, 19000, 1500] },
  // Armour 25–120 mm (top 25, sides 60–80, front 100–120): a 60 mm mean wall approximates the
  // hollow hull and turret for mass; an approximation, not a per-plate model.
  // The paint is a project strip (`custom`) over steel; tyres sit on `concrete` here and are rubber.
  physics: { shell: 0.06, density: { custom: 7850, concrete: 1100 } },
  gaps: [
    {
      parts: ['track_*'],
      why: 'the track belt runs under the fenders and beside the hull with running clearance',
    },
  ],
  checks: [
    clear('track_*', 'hull'),
    clear('track_*', 'fenders'),
    clear('wheel_*', 'hull'),
    clear('wheel_*', 'fenders'),
    noOverlap('wheel_l_*'),
    noOverlap('wheel_r_*'),
    touches('turret_body', 'hull'),
    whenBuilt('sprocket_l', touches('sprocket_l', 'hull')),
    whenBuilt('idler_l', touches('idler_l', 'hull')),
    symmetric('_l', '_r', 'y'),
  ],
  build(ctx) {
    const lod = ctx.lod;
    const segs = [20, 14, 8][lod] ?? 8;
    const blobs = camoBlobs(ctx.rng.fork('camo'));
    const rearSpec: RearSpec = {
      lod,
      deck: DECK,
      pannierZ: PANNIER_Z,
      rearLow: REAR_LOW,
      sideY: SIDE_Y,
      rearX,
      paint: dunkelgelb,
      dark: paintDark,
      steel,
      rust,
      black,
      red: hex('#7a1a12'),
    };
    const wobble = valueNoise(ctx.rng.fork('overspray'), { scale: 0.45, octaves: 2 });
    const grain = unitNoise(valueNoise(ctx.rng.fork('weather'), { scale: 0.3, octaves: 3 }));
    const fine = unitNoise(valueNoise(ctx.rng.fork('mud'), { scale: 0.09, octaves: 2 }));
    // Field dirt, graded: dust only on plates that face the sky, dried earth opaque at the ground
    // and fading out up the pannier sides (higher behind the tracks), wet mud lowest, soot
    // fanning up from the exhausts.
    const weather = fieldGrade(grain, fine, { earth, wet: WET_MUD, dust: dustTone });
    // Flaked patches 10–40 cm across with a ragged break (the fine field roughens the outline).
    const chipBody = valueNoise(ctx.rng.fork('zimmerit'), { scale: 0.22, octaves: 2 });
    const chipEdge = valueNoise(ctx.rng.fork('zimmerit-edge'), { scale: 0.045, octaves: 1 });
    const chipNoise = (p: Vec3): number => chipBody(p) + 0.12 * chipEdge(p);
    const coatGrid = {
      // Flake edges cut on a 4.3 × 3.5 cm grid (LOD0 only: LOD1/2 plates take the strip).
      ds: COLUMN / 3,
      dt: 0.035,
      paint: dunkelgelb,
      paste,
      primer,
    };
    /** The coating's two layers: painted paste (camo over it) and flaked floors on the primer. */
    const coatJob = (c: Coating, at: Vec3, w: Grade = {}): Mesh => {
      const o = { at, dust: 0.45, mud: MUD_TOP, mudFade: MUD_FADE, mudStrength: 0.92, ...w };
      const sprayed = camo(tessellate(c.coat, 0.4), dunkelgelb, blobs, wobble, at);
      return merge([weather(sprayed, o), weather(paintOn(tessellate(c.bare, 10), PAINTS), o)]);
    };
    // Exhaust soot plumes on the rear plate and deck behind the engine.
    const soot = [1, -1].map((s) => ({
      at: [exhaustAt(rearSpec, s).x, s * 0.55, exhaustAt(rearSpec, s).top] as Vec3,
      radius: 0.95,
      strength: 1,
    }));
    /** Materials + dust + ragged mud, for parts that are not camouflaged (tracks, tools). */
    const finish = (m: Mesh, at: Vec3 = [0, 0, 0], w: Grade = {}): Mesh =>
      weather(paintOn(reproject(restrip(tessellate(m, 10), STRIP_RULES)), PAINTS), {
        at,
        dust: 0.45,
        mud: MUD_TOP,
        mudFade: MUD_FADE,
        mudStrength: 0.92,
        ...w,
      });
    /** The paint job: room for the spray, three-tone camo, materials at true scale, weathering. */
    const paintJob = (m: Mesh, at: Vec3 = [0, 0, 0], w: Grade = {}): Mesh => {
      const dressed = paintOn(
        // Far: plates split at 4.2 m only (the AFV band's LOD2 has no room for more; the camouflage
        // keeps its blocks on the corners that remain).
        reproject(restrip(tessellate(m, [0.4, 0.6, 4.2][lod] ?? 4.2), STRIP_RULES)),
        PAINTS,
      );
      return weather(camo(dressed, dunkelgelb, blobs, wobble, at), {
        at,
        dust: 0.45,
        mud: MUD_TOP,
        mudFade: MUD_FADE,
        mudStrength: 0.92,
        ...w,
      });
    };
    const wheels: Circle[] = STATIONS.map((x) => ({ x, z: WHEEL_Z, r: WHEEL_R }));
    const line = beltLine(wheels, [SPROCKET, IDLER], 0.1);

    // ---- Running gear, per side ----
    const stubs: Mesh[] = [];
    for (const side of ['l', 'r'] as const) {
      const s = side === 'l' ? 1 : -1;
      const ty = s * TRACK_Y;
      const flip = (m: Mesh): Mesh => (s > 0 ? m : place(m, { yaw: Math.PI }));
      const track = `track_${side}`;
      ctx.part(
        track,
        // One link is finished in its own space (steel, polished grouser, mud pack, earth rubbed
        // into the plate) and laid round the belt: the same on every link of a side, so the run
        // clip wraps unseen (no height band: the links would run through it).
        trackMesh(lod, line, ty, (link) =>
          tint(
            reproject(restrip(tessellate(link, 10), STRIP_RULES)),
            earth,
            // Below LOD0 the slabs overlap at the bends: one even tone, so twins match exactly.
            (p) => (lod === 0 ? 0.6 * fine([p[0] * 3, p[1], p[2] * 3]) : 0.3),
          ),
        ),
        // Cored castings, ~30 kg a link (README): weighed as an 8.3 mm wall over the link's faces,
        // its hinge pin's included.
        { motion: tread(line, ty, stationsOf(lod, line)[0]?.len ?? 0.13), shell: 0.0083 },
      );
      // Final-drive housing and idler axle stub: what holds sprocket and idler to the hull. Far, nobody
      // sees them behind the wheels: a box each.
      const stub = (radius: number, length: number, at: Vec3): Mesh =>
        lod === 2
          ? box({ size: [radius * 1.4, length, radius * 1.4], at, color: dunkelgelb })
          : cylinder({ radius, length, segments: segs, axis: 'y', at, color: dunkelgelb });
      stubs.push(
        stub(0.205, 0.42, [SPROCKET.x, s * (TRACK_Y - 0.32 - 0.21), SPROCKET.z]),
        stub(0.1, 0.32, [IDLER.x, s * (TRACK_Y + HORN_Y - 0.19 - 0.16), IDLER.z]),
      );
      const spin = (rps: number) => ({
        motion: { kind: 'spin', axis: [0, 1, 0], rps } as const,
        clearOf: [track],
      });
      // Wheels spin: their mud is radial (rim and dish), never a height band, and they keep the
      // plain Dunkelgelb (the camouflage was sprayed over the hull, rarely into the running gear).
      const gear = (m: Mesh, r: number): Mesh =>
        wheelDirt(paintOn(reproject(restrip(tessellate(m, 10), STRIP_RULES)), PAINTS), {
          r,
          tyre: tyreTone,
          earth,
          noise: fine,
          // Far: a disc has corners at its rim and its middle only. The rim takes so much mud that the
          // cone between them holds what the near dish holds.
          strength: lod === 2 ? 1.5 * meanDishMud(0.875, 0.9) : 0.9,
        });
      // Pressed/dished steel discs and cast sprocket rings: weighed as ~15 mm walls, not solids.
      const wall = { shell: 0.015 };
      STATIONS.forEach((x, i) => {
        const at: Vec3 = [x, ty, WHEEL_Z];
        // LOD2 keeps the interleave as one low-poly disc per station, so the side never goes flat.
        const m =
          lod === 2
            ? flip(farDisc(WHEEL_R, i % 2 === 0 ? 0.27 : 0.12, FAR_PAINT, 0, i % 2 === 0))
            : flip(station(lod, i % 2 === 0));
        ctx.part(`wheel_${side}_${i}`, gear(m, WHEEL_R), { at, ...spin(0.8), ...wall });
      });
      const sAt: Vec3 = [SPROCKET.x, ty, SPROCKET.z];
      const sm =
        lod === 2
          ? // Hub ends where the LOD0 hub does (y = −0.32), on the final-drive housing's face.
            flip(farDisc(SPROCKET.r - 0.05, HORN_Y, FAR_PAINT, 0.32 + HORN_Y))
          : flip(sprocket(lod, SPROCKET.r));
      ctx.part(`sprocket_${side}`, gear(sm, SPROCKET.r), { at: sAt, ...spin(0.8), ...wall });
      const iAt: Vec3 = [IDLER.x, ty, IDLER.z];
      const im =
        lod === 2 ? flip(farDisc(IDLER.r - 0.04, HORN_Y, FAR_PAINT, 0.18)) : flip(idler(lod));
      ctx.part(`idler_${side}`, gear(im, IDLER.r), { at: iAt, ...spin(0.9), ...wall });
    }

    // ---- Hull: tub between the tracks + panniers over them (side-profile prisms) ----
    // Lower hull between the tracks, up to the pannier floor; the full-width upper hull sits on it
    // (two solids sharing a face, so inside/outside tests stay exact).
    const noseAt = (z: number): number =>
      NOSE_FOOT[0] +
      ((z - NOSE_FOOT[1]) / (NOSE_TOP[1] - NOSE_FOOT[1])) * (NOSE_TOP[0] - NOSE_FOOT[0]);
    const tub: Vec2[] = [
      [-2.8, BELLY],
      [2.62, BELLY],
      NOSE_FOOT,
      [noseAt(PANNIER_Z), PANNIER_Z],
      [rearX(PANNIER_Z), PANNIER_Z],
      [HULL_REAR, REAR_LOW],
    ];
    const upper: Vec2[] = [
      [rearX(PANNIER_Z), PANNIER_Z],
      [noseAt(PANNIER_Z), PANNIER_Z],
      NOSE_TOP,
      GLACIS_TOP,
      [frontX(DECK), DECK],
      [rearX(DECK), DECK],
    ];
    const hull: Mesh[] = [
      prism({ profile: tub, depth: 2.0, plane: 'xz', color: dunkelgelb, strip: 'iron' }),
      prism({ profile: upper, depth: SIDE_Y * 2, plane: 'xz', color: dunkelgelb, strip: 'iron' }),
      ...stubs,
    ];
    if (lod < 2) {
      for (const s of [1, -1])
        hull.push(
          // Driver's and radio operator's hatches.
          cylinder({
            radius: 0.3,
            length: 0.06,
            segments: segs,
            at: [1.95, s * 0.72, DECK + 0.03],
            color: dunkelgelb,
          }),
        );
      hull.push(
        ...engineDeck(rearSpec),
        ...sideExtensions(rearSpec),
        // Driver's visor (left) and bow MG ball mount (right) on the front plate.
        box({ size: [0.1, 0.55, 0.2], at: [2.5, 0.72, 1.48], color: dunkelgelb }),
        box({ size: [0.03, 0.4, 0.035], at: [2.555, 0.72, 1.56], color: black }),
        lathe({
          profile: [
            [0.15, 0],
            [0.16, 0.05],
            [0.12, 0.13],
            [0, 0.16],
          ],
          segments: segs,
          axis: 'x',
          at: [2.46, -0.72, 1.55],
          color: dunkelgelb,
        }),
        beam({
          from: [2.6, -0.72, 1.55],
          to: [2.82, -0.72, 1.55],
          width: 0.04,
          segments: 6,
          color: black,
        }),
      );
    }
    if (lod === 0) {
      // Interlocking plate joints, tow shackles and couplings, grab handles, lifting eyes.
      const handle = (x: number, y: number): Mesh =>
        cable(
          [
            [x, y, DECK],
            [x, y, DECK + 0.06],
            [x - 0.18, y, DECK + 0.06],
            [x - 0.18, y, DECK],
          ],
          0.02,
          steel,
        );
      // Weld beads down the interlocked corners: side plates to the driver's plate and to the
      // rear plate, the glacis to the driver's plate, the nose to the glacis.
      const bead = (from: Vec3, to: Vec3): Mesh =>
        beam({ from, to, width: 0.045, segments: 4, color: weldDark });
      hull.push(
        bead([GLACIS_TOP[0], -1.58, GLACIS_TOP[1]], [GLACIS_TOP[0], 1.58, GLACIS_TOP[1]]),
        bead([NOSE_TOP[0], -1.58, NOSE_TOP[1]], [NOSE_TOP[0], 1.58, NOSE_TOP[1]]),
      );
      hull.push(visorFittings({ x: 2.55, y: 0.72, foot: 1.48, head: 1.68 }, LOOK));
      for (const s of [1, -1])
        hull.push(
          // The side plate to the glacis, along its edge.
          bead(
            [NOSE_TOP[0] - 0.02, s * 1.58, NOSE_TOP[1]],
            [GLACIS_TOP[0], s * 1.58, GLACIS_TOP[1]],
          ),
          bead([frontX(1.32), s * SIDE_Y, 1.32], [frontX(DECK), s * SIDE_Y, DECK]),
          bead(
            [rearX(PANNIER_Z), s * (SIDE_Y - 0.09), PANNIER_Z],
            [rearX(DECK), s * (SIDE_Y - 0.09), DECK],
          ),
        );
      for (const s of [1, -1]) {
        hull.push(
          box({ size: [0.16, 0.07, 0.14], at: [HULL_REAR + 0.04, s * 0.85, 0.82], color: steel }),
          lathe({
            profile: [
              [0.05, 0],
              [0.05, 0.03],
              [0.025, 0.05],
              [0, 0.05],
            ],
            segments: 8,
            at: [1.2, s * 1.45, DECK],
            color: steel,
          }),
        );
        for (const x of [1.0, -0.4, -1.6]) hull.push(handle(x, s * 1.52));
        // Driver's / radio operator's hatch: hinge block, lift handle, periscope hood.
        hull.push(
          box({ size: [0.12, 0.34, 0.06], at: [1.62, s * 0.72, DECK], color: paintDark }),
          cable(
            [
              [2.1, s * 0.66, DECK + 0.06],
              [2.1, s * 0.66, DECK + 0.1],
              [2.1, s * 0.78, DECK + 0.1],
              [2.1, s * 0.78, DECK + 0.06],
            ],
            0.018,
            steel,
          ),
          box({ size: [0.1, 0.16, 0.07], at: [2.28, s * 0.72, DECK], color: black }),
        );
      }
    }
    // Zimmerit on the pannier sides, driver's plate, nose and rear plate (README "Zimmerit"):
    // a 6 mm coating slab with flaked patches at LOD0; at LOD1/2 the plates take the strip.
    const hullCoat =
      lod === 0
        ? coating(
            [
              {
                path: [
                  [2.42, SIDE_Y],
                  [-3.0, SIDE_Y],
                ],
                z0: PANNIER_Z,
                z1: DECK - 0.004,
                wear: 1,
              },
              {
                path: [
                  [-3.0, -SIDE_Y],
                  [2.42, -SIDE_Y],
                ],
                z0: PANNIER_Z,
                z1: DECK - 0.004,
                wear: 1,
              },
              {
                path: [
                  [frontX(1.31), -1.58],
                  [frontX(1.31), 1.58],
                ],
                z0: 1.31,
                z1: DECK - 0.004,
                lean: TAN9,
                wear: 1,
              },
              {
                path: [
                  [noseAt(0.92), -0.98],
                  [noseAt(0.92), 0.98],
                ],
                z0: 0.92,
                z1: 1.19,
                lean: -TAN25,
                wear: 0.5,
              },
              {
                path: [
                  [rearX(1.2), 1.55],
                  [rearX(1.2), -1.55],
                ],
                z0: 1.2,
                z1: DECK - 0.004,
                lean: TAN9,
              },
            ],
            {
              ...coatGrid,
              // Balkenkreuz on both pannier sides: painted on intact coat.
              flake: flakes(chipNoise, [
                [
                  [-1.25, -2, 1.15],
                  [-0.55, 2, 1.8],
                ],
              ]),
              rng: ctx.rng.fork('zimmerit-hull'),
            },
          )
        : null;
    // Balkenkreuz on both pannier sides (white edges, black cross), kept to LOD2; painted on the
    // 6 mm Zimmerit, so it stands just proud of the coat face. The coat is modelled at LOD0 only:
    // at LOD1 the paint comes 4 mm nearer the steel, or it hangs in the air.
    const bare = lod === 1 ? 0.004 : 0;
    for (const s of [1, -1]) {
      const bars = (l: number, t: number): Vec2[][] => (lod === 2 ? farCross(l, t) : [cross(l, t)]);
      hull.push(
        ...bars(0.26, 0.1).map((b) =>
          sideDecal(b, s, -0.9, s * (SIDE_Y + 0.008 - bare), 1.48, white),
        ),
        ...bars(0.23, 0.06).map((b) =>
          sideDecal(b, s, -0.9, s * (SIDE_Y + 0.0095 - bare), 1.48, black),
        ),
      );
    }
    // Far: the plates are too coarse to carry the sprayed bands in their corners, so each
    // pannier side (two rows: the mud band and the clean plate above it) and the deck ahead of the
    // turret wear quads 4 mm proud (under the crosses), each one colour block sampled from the
    // same bands and the same mud as the near LODs: the same camouflage in the same places.
    const blocks: Mesh[] = [];
    if (lod === 2) {
      const quads = (n: number, at: (u: number, v: number) => Vec3, v0 = 0, v1 = 1): Mesh[] =>
        Array.from({ length: n }, (_, i) =>
          planar({
            points: [at(i / n, v0), at((i + 1) / n, v0), at((i + 1) / n, v1), at(i / n, v1)],
            color: dunkelgelb,
          }),
        );
      const x0 = rearX(DECK) + 0.02;
      const x1 = frontX(DECK) - 0.02;
      for (const s of [1, -1])
        for (const [v0, v1] of [
          [0, 0.4],
          [0.4, 1],
        ] as const)
          blocks.push(
            ...quads(
              12,
              (u, v) => [
                s > 0 ? x1 + (x0 - x1) * u : x0 + (x1 - x0) * u,
                s * (SIDE_Y + 0.004),
                PANNIER_Z + 0.01 + (DECK - PANNIER_Z - 0.02) * v,
              ],
              v0,
              v1,
            ),
          );
      blocks.push(
        ...quads(6, (u, v) => [
          1.25 + (x1 - 1.25) * v,
          SIDE_Y - 0.02 - (2 * SIDE_Y - 0.04) * u,
          DECK + 0.004,
        ]),
      );
    }
    // Structure (closed plates + drive housings) vs dressing (Zimmerit, decals, fittings): the
    // structural solid is what clearance checks test against, so it stays lean and watertight.
    const structure = 2 + stubs.length;
    // Hull wall: 45 mm is the area-weighted mean of the armour table in README.md (25 mm deck,
    // belly and pannier floors; 60–80 mm sides; 80–100 mm front and rear).
    // Dust and dry earth lie in the corner the glacis makes with the driver's plate, and the rain draws
    // them forward in tongues: one tone of mud over the whole of it was the largest bare plate in view.
    const drift = unitNoise(valueNoise(ctx.rng.fork('glacis_dust'), { scale: 0.35, octaves: 2 }));
    const settled = (p: Vec3, n: Vec3): number => {
      if (n[2] < 0.9 || p[2] > GLACIS_TOP[1] + 0.02 || p[0] < GLACIS_TOP[0] - 0.02) return 0;
      const out = (p[0] - GLACIS_TOP[0]) / (NOSE_TOP[0] - GLACIS_TOP[0]);
      return Math.max(0, 0.85 - out * (0.6 + 1.1 * drift([0, p[1], 0])));
    };
    const hullMesh = tint(
      paintJob(merge(hull.slice(0, structure)), [0, 0, 0], { soot }),
      EARTH,
      settled,
    );
    if (lod === 0) {
      // Boots and tow cables take the paint off the glacis along its edges.
      const [front, top] = [NOSE_TOP, GLACIS_TOP];
      const glacis: Vec3[] = [
        [front[0], -1.55, front[1]],
        [front[0], 1.55, front[1]],
        [top[0], 1.55, top[1]],
        [top[0], -1.55, top[1]],
      ];
      hull.push(
        chipFlecks(ctx.rng.fork('bow_chips'), [glacis], [1, 0, 1], 70, hullMesh, [CHIP_STEEL]),
      );
    }
    ctx.part('hull', lod > 0 ? coatFaces(hullMesh, onHullPlates) : hullMesh, { shell: 0.045 });
    // Zimmerit is a 6 mm cement-like paste, not armour: weighed as a 6 mm skin of paste
    // (~1600 kg/m³, unverified), ≈ 200 kg over the tank as in the 29 Dec 1943 allotment.
    if (hullCoat) ctx.part('zimmerit', coatJob(hullCoat, [0, 0, 0], { soot }), ZIM_MASS);
    if (hull.length > structure)
      ctx.part(
        'hull_detail',
        merge([
          paintJob(merge(hull.slice(structure)), [0, 0, 0], { soot }),
          ...(blocks.length ? [flatQuads(paintJob(merge(blocks), [0, 0, 0], { soot }))] : []),
          ...(lod > 0
            ? [1, -1].flatMap((s) => {
                const web = restrip(innerRows(line, FAR_SLABS, s * FAR_WEB_Y, FAR_SHADE), [
                  { from: FAR_SHADE, strip: 'concrete' },
                ]);
                // Both its sides: past the hull's nose one looks at the back of the far one.
                const back = {
                  ...web,
                  normals: web.normals.map((v) => -v),
                  indices: web.indices.toReversed(),
                };
                return [web, back];
              })
            : []),
        ]),
      );

    // ---- Fenders: side sections out to the track edge, hinged front mudguards ----
    const fenders: Mesh[] = [];
    for (const s of [1, -1]) {
      fenders.push(
        box({
          size: [5.9, 0.17, 0.025],
          at: [-0.2, s * (SIDE_Y + 0.085), PANNIER_Z - 0.025],
          color: dunkelgelb,
        }),
      );
      if (lod === 0)
        for (const x of [1.3, -0.2, -1.7])
          fenders.push(
            box({
              size: [0.02, 0.17, 0.035],
              at: [x, s * (SIDE_Y + 0.085), PANNIER_Z - 0.035],
              color: paintDark,
            }),
          );
    }
    fenders.push(...mudguards(PANNIER_Z, lod, dunkelgelb));
    if (lod === 0) {
      const top = frontGuard(PANNIER_Z);
      const sheet = merge(fenders);
      for (const s of [1, -1] as const) {
        const [, brow = [0, 0], fold = [0, 0], foot = [0, 0]] = top;
        const face = ([ax, az]: Vec2, [bx, bz]: Vec2): Vec3[] => [
          [ax, s * GUARD.inner, az],
          [ax, s * GUARD.outer, az],
          [bx, s * GUARD.outer, bz],
          [bx, s * GUARD.inner, bz],
        ];
        fenders.push(
          guardFittings(top, s, GUARD, LOOK),
          // Rubbed bare along the fold and the lip's foot.
          chipFlecks(
            ctx.rng.fork(`guard_chips_${s}`),
            [face(brow, fold), face(fold, foot)],
            [2.9, s * 1.4, 0.8],
            45,
            sheet,
          ),
        );
      }
    }
    // Fenders: splashed from below, their tops dusted with dried earth rather than buried in it.
    // (Pressed sheet: they weigh as 6 mm, not as the hull's armour.)
    ctx.part('fenders', paintJob(merge(fenders), [0, 0, 0], { mudStrength: 0.6 }), {
      shell: 0.006,
    });

    // ---- Particle sources: exhaust smoke, track dust ----
    for (const [side, s] of [
      ['l', 1],
      ['r', -1],
    ] as const) {
      ctx.emitter(`exhaust_smoke_${side}`, {
        kind: 'smoke',
        at: [exhaustAt(rearSpec, s).x, s * 0.55, exhaustAt(rearSpec, s).top],
        dir: [-0.3, 0, 1],
        rate: 14,
        life: 2.5,
        size: [0.25, 1.4],
        color: hex('#3a3836'),
        speed: 1.5,
        spreadDeg: 15,
        when: 'always',
      });
      ctx.emitter(`track_dust_${side}`, {
        kind: 'dust',
        at: [IDLER.x - 0.3, s * TRACK_Y, 0.15],
        dir: [-1, 0, 0.4],
        rate: 30,
        life: 1.8,
        size: [0.3, 1.8],
        color: hex('#9a8a6a'),
        speed: 1.2,
        spreadDeg: 35,
        when: 'moving',
      });
    }

    // ---- Rear plate: exhausts in armoured covers, crank cover, jack, lights, pintle ----
    ctx.part(
      'exhausts',
      finish(merge(rearPlate(rearSpec)), [0, 0, 0], {
        soot: soot.map((z) => ({ ...z, strength: 1 })),
      }),
    );

    // ---- Stowage and tools on the deck ----
    const tools: Mesh[] = [];
    if (lod < 2) {
      // Bosch headlight centred on the front plate (mid production), cleaning-rod tube.
      tools.push(
        box({ size: [0.1, 0.08, 0.06], at: [2.5, 0, 1.6], color: dunkelgelb }),
        lathe({
          profile: [
            [0.04, 0],
            [0.09, 0.04],
            [0.09, 0.15],
            [0, 0.16],
          ],
          segments: 12,
          axis: 'x',
          at: [2.5, 0, 1.72],
          color: dunkelgelb,
        }),
        cylinder({
          radius: 0.05,
          length: 2.2,
          segments: 8,
          axis: 'x',
          at: [-1.8, 1.47, DECK + 0.05],
          color: dunkelgelb,
        }),
      );
    }
    if (lod === 0) {
      tools.push(
        // Shovel (left front), axe (right front), sledgehammer, crowbar, track tool.
        beam({
          from: [1.35, 1.25, DECK + 0.03],
          to: [0.35, 1.25, DECK + 0.03],
          width: 0.035,
          segments: 5,
          color: wood,
        }),
        box({ size: [0.3, 0.22, 0.02], at: [1.5, 1.25, DECK], color: steel }),
        beam({
          from: [1.35, -1.25, DECK + 0.03],
          to: [0.5, -1.25, DECK + 0.03],
          width: 0.04,
          segments: 5,
          color: wood,
        }),
        box({ size: [0.18, 0.14, 0.035], at: [1.42, -1.25, DECK], color: steel }),
        beam({
          from: [-2.3, -1.25, DECK + 0.03],
          to: [-2.95, -1.25, DECK + 0.03],
          width: 0.04,
          segments: 5,
          color: wood,
        }),
        box({ size: [0.1, 0.18, 0.06], at: [-2.25, -1.25, DECK], color: steel }),
        beam({
          from: [-0.9, -1.45, DECK + 0.025],
          to: [-2.6, -1.45, DECK + 0.025],
          width: 0.035,
          color: steel,
        }),
        beam({
          from: [2.3, -1.1, DECK + 0.025],
          to: [2.3, -0.2, DECK + 0.025],
          width: 0.035,
          color: steel,
        }),
        box({ size: [0.08, 0.1, 0.06], at: [2.3, -1.12, DECK], color: steel }),
        // Wire cutters, starter crank, jack block.
        box({ size: [0.06, 0.4, 0.03], at: [2.3, 0.6, DECK], color: steel }),
        beam({
          from: [-2.95, -0.3, DECK + 0.025],
          to: [-2.95, -1.0, DECK + 0.025],
          width: 0.03,
          color: steel,
        }),
        box({ size: [0.35, 0.3, 0.2], at: [-2.85, 1.2, DECK], color: wood }),
      );
      // (Here and not in `hull_detail`: the published hull length is the armoured box.)
      for (const s of [1, -1]) tools.push(sidePlateNose(s, dunkelgelb, steel));
      // S-mine dischargers: five tubes round the deck edge.
      for (const [x, y] of [
        [2.3, 1.45],
        [2.3, -1.45],
        [-0.9, 1.48],
        [-0.9, -1.48],
        [-3.0, 0],
      ] as const)
        tools.push(
          lathe({
            profile: [
              [0.07, 0],
              [0.06, 0.04],
              [0.045, 0.05],
              [0.045, 0.16],
            ],
            segments: 8,
            at: [x, y, DECK],
            color: dunkelgelb,
          }),
        );
      // Tow cables along both pannier sides with eyes at the ends.
      for (const s of [1, -1]) {
        const y = s * (SIDE_Y + 0.035);
        tools.push(
          cable(
            [
              [2.1, y, 1.66],
              [-2.6, y, 1.66],
              [-2.75, y, 1.53],
              [-2.6, y, 1.4],
              [2.0, y, 1.4],
            ],
            0.035,
            steel,
          ),
          eye([2.16, y, 1.66]),
          eye([2.06, y, 1.4]),
          box({ size: [0.04, 0.03, 0.08], at: [0.8, s * (SIDE_Y + 0.015), 1.62], color: steel }),
          box({ size: [0.04, 0.03, 0.08], at: [-1.6, s * (SIDE_Y + 0.015), 1.62], color: steel }),
        );
      }
    }
    if (tools.length > 0) ctx.part('stowage', paintJob(merge(tools), [0, 0, 0], { soot }));

    // ---- Turret: horseshoe plan prism, cupola, hatches, bin; traverses as one group ----
    ctx.group('turret', {
      at: TURRET_AT,
      motion: { kind: 'sway', axis: [0, 0, 1], degrees: 20, hz: 0.1 },
    });
    const arc = lod === 0 ? 18 : lod === 1 ? 10 : 8;
    const plan: Vec2[] = [
      [1.0, -1.15],
      [1.0, 1.15],
    ];
    for (let i = 0; i <= arc; i++) {
      const a = ((70 + (220 * i) / arc) * Math.PI) / 180;
      plan.push([-0.2 + 1.33 * dmath.cos(a), 1.33 * dmath.sin(a)]);
    }
    const turret: Mesh[] = [
      // Turret ring collar (1.79 m ring) standing on the deck.
      lathe({
        profile: [
          [0.95, -RING],
          [0.95, 0],
        ],
        segments: lod === 2 ? 6 : segs * 2,
        color: dunkelgelb,
      }),
      prism({
        profile: plan,
        depth: ROOF_Z,
        plane: 'xy',
        centred: false,
        color: dunkelgelb,
        strip: 'iron',
      }),
      // Rear stowage bin (Rommelkiste).
      prism({
        profile: [[-1.5, 0.15], ...BIN.lid, ...BIN.back.slice(1)],
        depth: 2 * BIN.half,
        plane: 'xz',
        color: dunkelgelb,
      }),
      // Low cast cupola (mid production).
      lathe({
        profile: [
          [0.38, 0.84],
          [0.38, 0.98],
          ...(lod === 2 ? [] : ([[0.33, 1.01]] as Vec2[])),
          [0.3, 1.03],
        ],
        segments: segs,
        at: [-0.55, 0.62, 0],
        color: dunkelgelb,
        caps: true,
      }),
    ];
    if (lod < 2) {
      turret.push(
        lathe({
          profile: [
            [0.3, 1.03],
            [0.31, 1.07],
            [0.24, 1.1],
            [0, 1.1],
          ],
          segments: segs,
          at: [-0.55, 0.62, 0],
          color: paintDark,
        }),
        lod === 0 ? loaderHatch(ROOF_Z, LOOK) : loaderLid(ROOF_Z, 1, paintDark),
      );
    }
    if (lod === 0) {
      // Seven periscope housings, AA ring, loader's periscope, ventilator, lifting lugs.
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3;
        turret.push(
          place(box({ size: [0.06, 0.13, 0.09], color: black }), {
            at: [-0.55 + dmath.cos(a) * 0.37, 0.62 + dmath.sin(a) * 0.37, 0.9],
            yaw: a,
          }),
        );
      }
      turret.push(
        lathe({
          profile: Array.from({ length: 7 }, (_, i): Vec2 => {
            const a = (i / 6) * Math.PI * 2;
            return [0.36 + 0.015 * dmath.cos(a), 1.045 + 0.015 * dmath.sin(a)];
          }),
          segments: segs,
          at: [-0.55, 0.62, 0],
          color: steel,
        }),
        // Six brackets carry the AA ring off the cupola lip (each sunk into lip and ring).
        ...Array.from({ length: 6 }, (_, i) =>
          place(box({ size: [0.09, 0.025, 0.025], color: steel }), {
            at: [
              -0.55 + dmath.cos((i / 6) * Math.PI * 2 + 0.25) * 0.33,
              0.62 + dmath.sin((i / 6) * Math.PI * 2 + 0.25) * 0.33,
              1.0325,
            ],
            yaw: (i / 6) * Math.PI * 2 + 0.25,
          }),
        ),
        loaderPeriscope(ROOF_Z, LOOK, black),
        lathe({
          profile: [
            [0.12, 0.84],
            [0.12, 0.9],
            [0.08, 0.94],
            [0, 0.95],
          ],
          segments: 10,
          at: [0.55, -0.015, 0],
          color: paintDark,
        }),
      );
      for (const [x, y] of [
        [0.6, 0.85],
        [0.6, -0.85],
        [-1.2, 0],
      ] as const)
        turret.push(box({ size: [0.12, 0.04, 0.08], at: [x, y, 0.85], color: paintDark }));
      // Pistol port (left) and escape hatch (right rear).
      const hatchA = 4.2;
      const portA = 2.2;
      turret.push(
        // Behind the turret number, square to the curved wall.
        place(
          lathe({
            profile: [
              [0.1, 0],
              [0.1, 0.03],
              [0.06, 0.05],
              [0, 0.05],
            ],
            segments: 14,
            axis: 'x',
            color: paintDark,
          }),
          { at: [-0.2 + 1.325 * dmath.cos(portA), 1.325 * dmath.sin(portA), 0.42], yaw: portA },
        ),
        // The flat hatch on the 1.33 m wall: its base sinks 2.5 cm at the centre so the rim
        // (2.3 cm sagitta out at its sides) still seats in the wall; it stands 5.5 cm proud.
        place(
          lathe({
            profile: [
              [0.25, 0],
              [0.25, 0.06],
              [0.2, 0.08],
              [0, 0.08],
            ],
            segments: segs,
            axis: 'x',
            color: paintDark,
          }),
          {
            at: [-0.2 + 1.305 * dmath.cos(hatchA), 1.305 * dmath.sin(hatchA), 0.42],
            yaw: hatchA,
          },
        ),
      );
      const hatchAt = {
        at: [-0.2 + 1.305 * dmath.cos(hatchA), 1.305 * dmath.sin(hatchA), 0.42] as Vec3,
        yaw: hatchA,
      };
      turret.push(place(hatchFittings(0.08, LOOK), hatchAt), binFittings(BIN, LOOK));
      // Spare track links on both turret sides (flat stretch behind the front corners).
      // Hung face to the wall, guide horns out (Bundesarchiv 101I-299-1805-10).
      const link = place(trackLink(0.13, true), { pitch: Math.PI });
      for (const s of [1, -1]) {
        const a: Vec2 = [1.0, s * 1.15];
        const b: Vec2 = [-0.2 + 1.33 * dmath.cos(1.22), s * 1.33 * dmath.sin(1.22)];
        const along = dmath.hypot(b[0] - a[0], b[1] - a[1]);
        const u: Vec3 = [(b[0] - a[0]) / along, (b[1] - a[1]) / along, 0];
        const n: Vec3 = [u[1], -u[0], 0];
        const out: Vec3 = n[1] * s < 0 ? [-n[0], -n[1], 0] : n;
        for (let k = 0; k < 4; k++) {
          const m: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.2 + k * 0.14];
          turret.push(
            applyAffine(
              link,
              frame([0, 0, 1], u, out, [m[0] + out[0] * 0.034, m[1] + out[1] * 0.034, m[2]]),
            ),
          );
        }
      }
    }
    // Turret number "332", outlined digits (Bundesarchiv Bild 101I-277-0846-08), both sides,
    // reading front-to-back on the left and back-to-front on the right. Painted on the Zimmerit:
    // each digit lies in the tangent plane of the wall facet under its centre (a supporting
    // plane of the convex plan, so the wall never pokes through), just proud of the 6 mm coat.
    const onWall = (m: Mesh, s: number, x: number, off: number): Mesh => {
      const k = plan.findIndex((p, j) => {
        const q = plan[(j + 1) % plan.length] as Vec2;
        return p[1] * s > 0 && q[1] * s > 0 && (p[0] - x) * (q[0] - x) <= 0;
      });
      const p = plan[k] as Vec2;
      const q = plan[(k + 1) % plan.length] as Vec2;
      const l = dmath.hypot(q[0] - p[0], q[1] - p[1]);
      const t: Vec2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const y = p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]);
      return applyAffine(
        m,
        frame([t[0], t[1], 0], [0, 0, 1], [t[1], -t[0], 0], [x + t[1] * off, y - t[0] * off, 0.3]),
      );
    };
    for (const s of [1, -1])
      ['3', '3', '2'].forEach((d, i) => {
        const x = s > 0 ? 0.08 - i * 0.24 : -0.4 + i * 0.24;
        // The stencil's stroke (`weight` of the cap height), its outline 1.2 cm wider all round.
        if (lod < 2) turret.push(onWall(stencil(d, 0.23, lod, black), s, x, 0.0055 - bare));
        const face = lod < 2 ? stencil(d, 0.15, lod, white) : farDigit(d, 0.3, 0.12, white);
        turret.push(onWall(face, s, x, 0.0065 - bare));
      });
    // Far: the wall's facets have corners only at the roof and the foot, so a quad 4 mm proud of
    // each facet carries the sprayed camouflage as one colour block.
    const wallBlocks: Mesh[] = [];
    if (lod === 2) {
      const cen: Vec2 = [-0.3, 0];
      plan.forEach((p, i) => {
        const q = plan[(i + 1) % plan.length] as Vec2;
        if (i === 0) return; // the front plate sits behind the mantlet
        const l = dmath.hypot(q[0] - p[0], q[1] - p[1]);
        let n: Vec2 = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
        if (n[0] * (p[0] - cen[0]) + n[1] * (p[1] - cen[1]) < 0) n = [-n[0], -n[1]];
        const at = (r: Vec2, z: number): Vec3 => [r[0] + n[0] * 0.004, r[1] + n[1] * 0.004, z];
        // CCW seen from outside: with the outward normal on the right of p → q, q comes first.
        const [a2, b2] = n[0] * (q[1] - p[1]) - n[1] * (q[0] - p[0]) > 0 ? [p, q] : [q, p];
        wallBlocks.push(
          planar({
            points: [at(a2, 0.04), at(b2, 0.04), at(b2, 0.82), at(a2, 0.82)],
            color: dunkelgelb,
          }),
        );
      });
    }
    // Turret wall: 80 mm sides, 25 mm roof and an open bottom (the closed prism's floor is not
    // real armour): ~45 mm area-weighted over the closed solid.
    const turretPaint = paintJob(merge(turret), TURRET_AT, { dust: 0.45, mud: 0 });
    const turretMesh = wallBlocks.length
      ? merge([
          turretPaint,
          flatQuads(paintJob(merge(wallBlocks), TURRET_AT, { dust: 0.45, mud: 0 })),
        ])
      : turretPaint;
    ctx.part(
      'turret_body',
      lod > 0 ? coatFaces(turretMesh, onTurretWall, TURRET_PITCH) : turretMesh,
      { parent: 'turret', shell: 0.045 },
    );
    // Zimmerit round the turret walls (Wegmann's coarser ridges), from the flat cheeks behind the
    // front plate round the horseshoe to the other cheek, plus the front plate the mantlet leaves.
    if (lod === 0) {
      const turretCoat = coating(
        [
          { path: [...plan.slice(1), plan[0] as Vec2], z0: 0.03, z1: 0.83, pitch: TURRET_PITCH },
          // Front plate beside the mantlet's curled ends (clear of its elevation sweep).
          ...[-1, 1].map((s) => ({
            path: [
              [1.0, s < 0 ? -1.15 : 0.98],
              [1.0, s < 0 ? -0.98 : 1.15],
            ] as Vec2[],
            z0: 0.03,
            z1: 0.83,
            pitch: TURRET_PITCH,
          })),
        ],
        {
          ...coatGrid,
          // Turret number on both sides: painted on intact coat.
          flake: flakes(chipNoise, [
            [
              [-0.6, -2, 0.24],
              [0.24, 2, 0.68],
            ],
          ]),
          rng: ctx.rng.fork('zimmerit-turret'),
        },
      );
      ctx.part('turret_zimmerit', coatJob(turretCoat, TURRET_AT, { mud: 0 }), {
        parent: 'turret',
        ...ZIM_MASS,
      });
    }

    // ---- Gun: curved mantlet with coax and sight ports; KwK 36 L/56 with muzzle brake ----
    // The elevation sweep is checked as a full turn about the trunnion, so it necessarily passes
    // through the turret roof and front deck; the real arc (−4°…+15°) clears both.
    ctx.group('gun', {
      at: [1.0, 0, 0.42],
      parent: 'turret',
      motion: { kind: 'sway', axis: [0, 1, 0], degrees: 5, hz: 0.25 },
      clearOf: ['turret_body', 'hull', 'hull_detail', 'stowage', 'fenders'],
    });
    ctx.emitter('muzzle', {
      kind: 'muzzle',
      parent: 'gun',
      at: [4.15, 0, 0],
      dir: [1, 0, 0],
      rate: 60,
      life: 0.25,
      size: [0.4, 2.0],
      speed: 12,
      spreadDeg: 25,
      when: 'event',
    });
    // Mantlet: the broad cast plate (1.9 m wide, 0.72 m tall) whose ends curl back into the
    // turret front, with the gun collar, binocular sight apertures (left) and coax MG port (right).
    const endArc = lod === 0 ? 6 : lod === 1 ? 3 : 2;
    const plate: Vec2[] = [];
    for (const s of [-1, 1]) {
      const arc: Vec2[] = [];
      for (let i = 0; i <= endArc; i++) {
        const a = (Math.PI / 2) * (i / endArc);
        arc.push([-0.03 + 0.25 * dmath.cos(a), s * (0.7 + 0.25 * dmath.sin(a))]);
      }
      plate.push(...(s < 0 ? arc.reverse() : arc));
    }
    // Front edge first (y −0.95 → +0.95 via the rounded ends), then the straight back edge.
    const mParts = [
      prism({ profile: plate, depth: 0.72, plane: 'xy', color: dunkelgelb }),
      lathe({
        profile: [
          [0.24, 0.2],
          [0.24, 0.32],
          ...(lod === 2
            ? // Far, it closes on the barrel itself.
              ([[0.11, 0.47]] as Vec2[])
            : ([
                [0.2, 0.42],
                [0.17, 0.46],
              ] as Vec2[])),
        ],
        segments: lod === 2 ? 7 : segs,
        axis: 'x',
        color: dunkelgelb,
      }),
    ];
    if (lod < 2)
      mParts.push(
        box({ size: [0.03, 0.08, 0.1], at: [0.215, 0.36, 0.06], color: black }),
        box({ size: [0.03, 0.08, 0.1], at: [0.215, 0.5, 0.06], color: black }),
        lathe({
          profile: [
            [0.07, 0.2],
            [0.06, 0.25],
            [0.03, 0.26],
          ],
          segments: 8,
          axis: 'x',
          at: [0, -0.45, 0.02],
          color: paintDark,
        }),
      );
    if (lod === 0) {
      // Bolt heads round the plate face and the collar.
      const bolt = lathe({
        profile: [
          [0.021, -0.01],
          [0.021, 0.008],
          [0.013, 0.014],
          [0, 0.015],
        ],
        segments: 8,
        axis: 'x',
        color: steel,
      });
      // Seated on the face they hold: the rounded ends curve back, so outer bolts follow the
      // curve (turned to its normal) and every head sinks 5 mm.
      for (const y of [-0.85, -0.6, 0.6, 0.85]) {
        const u = Math.max(0, Math.abs(y) - 0.7) / 0.25;
        const a = dmath.asin(u) * Math.sign(y);
        const x = -0.03 + 0.25 * Math.sqrt(1 - u * u);
        const at = (z: number): Vec3 => [x + 0.005 * dmath.cos(a), y + 0.005 * dmath.sin(a), z];
        for (const z of [-0.28, 0.24]) mParts.push(place(bolt, { at: at(z), yaw: a }));
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        mParts.push(place(bolt, { at: [0.43, dmath.cos(a) * 0.19, dmath.sin(a) * 0.19] }));
      }
    }
    const gunAt = GUN_AT;
    const mantlet = paintJob(merge(mParts), gunAt, { mud: 0 });
    ctx.part('gun_mantlet', lod > 0 ? coatFaces(mantlet, onMantletFace, TURRET_PITCH) : mantlet, {
      parent: 'gun',
    });
    // Zimmerit on the mantlet face and its curled ends (both reference photos show it coated).
    if (lod === 0)
      ctx.part(
        'gun_zimmerit',
        coatJob(
          coating([{ path: plate, z0: -0.34, z1: 0.34, pitch: TURRET_PITCH, wear: 0.5 }], {
            ...coatGrid,
            flake: flakes(chipNoise, []),
            rng: ctx.rng.fork('zimmerit-mantlet'),
          }),
          gunAt,
          { mud: 0 },
        ),
        { parent: 'gun', ...ZIM_MASS },
      );
    const breech = 4.14 - 4.928;
    ctx.part(
      'gun_barrel',
      paintJob(
        lathe({
          profile:
            lod === 0
              ? [
                  [0.12, breech],
                  [0.17, 0.2],
                  [0.26, 0.2],
                  [0.26, 0.24],
                  [0.17, 0.25],
                  [0.17, 0.5],
                  [0.12, 0.56],
                  [0.105, 0.62],
                  [0.088, 3.62],
                  [0.14, 3.64],
                  [0.15, 3.66],
                  [0.15, 3.8],
                  [0.11, 3.82],
                  [0.11, 3.9],
                  [0.15, 3.92],
                  [0.15, 4.08],
                  [0.12, 4.13],
                  [0.06, 4.14],
                  [0.06, 4.0],
                ]
              : lod === 1
                ? [
                    [0.12, breech],
                    [0.17, 0.2],
                    [0.26, 0.2],
                    [0.26, 0.24],
                    [0.17, 0.25],
                    [0.17, 0.5],
                    [0.1, 0.6],
                    [0.088, 3.62],
                    [0.15, 3.66],
                    [0.15, 4.14],
                  ]
                : [
                    // Rings where the camouflage changes (BARREL_SLEEVES), none inside the mantlet.
                    [0.12, breech],
                    [0.105, 0.8],
                    [0.097, 1.8],
                    [0.094, 2.5],
                    [0.091, 3.2],
                    [0.088, 3.62],
                    [0.15, 3.66],
                    [0.15, 4.14],
                  ],
          segments: [16, 10, 6][lod] ?? 6,
          axis: 'x',
          color: dunkelgelb,
          caps: true,
        }),
        gunAt,
        // Muzzle brake blued and soot-stained by firing.
        {
          soot: [{ at: [gunAt[0] + 3.95, 0, gunAt[2]], radius: 0.7, strength: 0.75 }],
          dust: 0.3,
          mud: 0,
        },
      ),
      { parent: 'gun' },
    );
  },
});
