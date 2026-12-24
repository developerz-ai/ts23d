// Semaphore signal bridge, US lattice type (c. 1905–1915): box-lattice posts on concrete footings,
// a lattice girder 22 ft over the rails with knee braces, a plank walkway, and one pipe mast per
// track carrying lower-quadrant arms (home + distant) on spectacles in front of oil lamps. Tracks
// run along X, the bridge spans Y, signals face +X (the approaching driver). Rail top z = 0.
// A family over the number of tracks. Dossier: ./README.md.

import {
  type Bounds,
  beam,
  boundsOf,
  box,
  type Check,
  type CheckFinding,
  cylinder,
  defineFamily,
  dmath,
  grime,
  hex,
  type Lod,
  lathe,
  lattice,
  type Mesh,
  merge,
  place,
  planar,
  pointTriangleDistance,
  prism,
  type Vec2,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';
import type { Bleed } from '../_lib/finish/bleeds.ts';
import { restrip, type StripRule, weatherer } from '../_lib/finish/finish.ts';
import { HULL_ENAMEL } from '../_lib/hull/enamel.ts';
import { facePainted } from '../_lib/surface/face-paint.ts';
import { footWear, nodeRust, rustBleeds, type Shade, shade, steelWear } from './wear.ts';

const FT = 0.3048;
const TRACK_CENTRES = 13 * FT; // 3.962
const POST_CLEAR = 8.5 * FT; // post centre ↔ outer track centre, 2.591
const CLEARANCE = 22 * FT; // 6.706 under the girder
const GIRDER_D = 1.5;
const GIRDER_W = 1.0;
const CHORD = 0.12;
const ZB = CLEARANCE + CHORD / 2; // girder base chord centreline
const DECK_Z = ZB + GIRDER_D + CHORD / 2 + 0.05; // walkway top
const FOOT_H = 0.4;
const BLADE_L = 5 * FT; // 1.524
const BLADE_0 = 0.15; // blade starts this far right of the pivot
const ARM_X = 0.1; // front face of the mast + clearance: arms live in x ∈ [0.1, 0.14]
const LOW_ARM = 1.75; // pivot over the deck: the swept blade (r ≈ 1.67) clears the walkway
const ARM_GAP = 2.35; // the upper spectacle clears the lower blade's sweep
const MAST_H = LOW_ARM + ARM_GAP + 0.45;
/** Bearing boss on the mast front (x from inside the pipe to BEARING_X1) whose bore carries the
 *  arm's spindle; the spindle starts at SPINDLE_X0, clear of the pipe wall (r ≤ 0.072). */
const BEARING_X1 = 0.09;
const SPINDLE_R = 0.02;
const SPINDLE_X0 = 0.076;
const POST_D = 0.6; // post depth along X (the girder is GIRDER_W deep)
const POST_W = 0.45; // post width along Y
const KNEE_FOOT_X = POST_D / 2 - 0.045; // knee foot on the post's corner chord, not beside the post
const KNEE_Z = ZB - 0.9; // knee foot height on the post
const KNEE_W = 0.1; // knee brace section

/** Mast pipe radius at height h over the deck (the lathe profile below, linear between rings). */
const mastR = (h: number): number =>
  h <= 0.4 ? 0.09 - (0.015 * h) / 0.4 : 0.075 - (0.01 * (h - 0.4)) / (MAST_H - 0.4);

/** Black paint a century old: weathered to a dark charcoal (side faces greyed by `steelWear`), so
 *  the soot over the tracks reads against it. */
const steel = hex('#4f5254');
/** Galvanised hand rail and its stanchions (renewed in the 1930s, as surviving bridges show). */
const galv = hex('#a3a7a6');
const steelDark = hex('#1f2123');
const concrete = hex('#b5afa3');
const plank = hex('#6d5a45');
const red = hex('#b0261c');
const white = hex('#ece9e0');
const lens = hex('#ffcf7a');

/** Authoring colour → material: painted steel lattice (a sound film: chips the size the library's
 *  painted steel throws read as notches on a 5 cm lacing bar), weathered timber
 *  walkway, red/white painted signal arms; concrete keeps its classic strip. */
const RULES: readonly StripRule[] = [
  { from: steel, strip: HULL_ENAMEL },
  { from: galv, strip: 'steel_galvanised' },
  { from: steelDark, strip: 'iron_rust', color: hex('#7a6e66') },
  { from: plank, strip: 'wood_weathered', color: hex('#c8bba8') },
  { from: red, strip: 'wood_painted' },
  { from: white, strip: 'wood_painted' },
];

const halfSpan = (tracks: number): number => ((tracks - 1) / 2) * TRACK_CENTRES + POST_CLEAR;
const trackYs = (tracks: number): number[] =>
  Array.from({ length: tracks }, (_, i) => (i - (tracks - 1) / 2) * TRACK_CENTRES);

/** Holds the 22 ft × 10 ft 8 in clearance envelope over every track: nothing may sag into it. */
const clearanceEnvelope =
  (tracks: number): Check =>
  (asset) => {
    const out: CheckFinding[] = [];
    for (const [name, m] of worldMeshes(asset.parts)) {
      for (let i = 0; i < m.positions.length; i += 3) {
        const y = m.positions[i + 1] ?? 0;
        const z = m.positions[i + 2] ?? 0;
        if (
          z > 0.05 &&
          z < CLEARANCE - 0.005 &&
          trackYs(tracks).some((t) => Math.abs(y - t) < 1.63)
        ) {
          out.push({
            message: `'${name}' enters the clearance envelope at z ${z.toFixed(2)} m`,
            fix: 'keep everything 22 ft over the rail and 5 ft 4 in either side of each track centre',
            part: name,
          });
          break;
        }
      }
    }
    return out;
  };

/** Knee-brace centreline ends on one side (`s` = +1 left, −1 right): foot on the post's inner
 *  face, head in the girder's bottom chord, front and back. */
function kneeEnds(y: number, s: number): readonly (readonly [Vec3, Vec3])[] {
  return [-1, 1].map((side) => [
    [side * KNEE_FOOT_X, y - s * 0.22, KNEE_Z],
    [side * (GIRDER_W / 2 - 0.05), y - s * 1.0, ZB],
  ]);
}

/** Distance from `p` to the nearest triangle of `m` (its actual surface, not its bounding box). */
function surfaceGap(p: Vec3, m: Mesh): number {
  const v = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  let best = Infinity;
  for (let t = 0; t < m.indices.length; t += 3)
    best = Math.min(
      best,
      pointTriangleDistance(
        p,
        v(m.indices[t] ?? 0),
        v(m.indices[t + 1] ?? 0),
        v(m.indices[t + 2] ?? 0),
      ),
    );
  return best;
}

/** Both ends of every knee brace land on what they brace: the foot on a member of its post (its
 *  surface within the brace's half-width, so a foot in the air between a post's uprights fails),
 *  the head on the girder. `floating-parts` passes a brace that touches at one end only (D41). */
const kneesLand =
  (tracks: number): Check =>
  (asset) => {
    const out: CheckFinding[] = [];
    const world = worldMeshes(asset.parts);
    const girder = world.get('girder');
    const gap = (p: Vec3, b: Bounds | undefined): number => {
      if (!b) return Infinity;
      const out = (k: 0 | 1 | 2): number => Math.max(b.min[k] - p[k], 0, p[k] - b.max[k]);
      return dmath.hypot(out(0), out(1), out(2));
    };
    for (const [side, s] of [
      ['l', 1],
      ['r', -1],
    ] as const) {
      const y = s * halfSpan(tracks);
      const post = world.get(`post_${side}`);
      for (const [foot, head] of kneeEnds(y, s)) {
        for (const [end, support, d, tol] of [
          [foot, `post_${side}`, post ? surfaceGap(foot, post) : Infinity, KNEE_W / 2 + 0.01],
          [head, 'girder', gap(head, girder && boundsOf(girder)), 0.02],
        ] as const) {
          if (d > tol)
            out.push({
              message: `'knee_${side}' end [${end.map((v) => v.toFixed(2)).join(', ')}] is ${d.toFixed(3)} m clear of '${support}'`,
              fix: `move the brace end onto a member of '${support}' (or give it one there)`,
              part: `knee_${side}`,
            });
        }
      }
    }
    return out;
  };

/** Radius of the spectacle's red and green glasses, larger than the lens they pass in front of. */
const ROUNDEL_R = 0.105;
/** A roundel far off: a six-sided face; `behind` for one that stands out of the cast plate. Close on the
 *  plate, or one looks past its edge at the bare lens from below. */
const roundel = (y: number, z: number, color: Vec3, behind: boolean): Mesh =>
  planar({ points: hexagon(ARM_X + 0.027, y, z, ROUNDEL_R), color, doubleSided: behind });
/** A plate far off, its front at `x` and its back close behind, mapped as the near one: its edge is less than
 *  a pixel there, and between faces as far apart as the plate is thick one would look at their insides. */
function faces(profile: readonly Vec2[], x: number, front: Vec3, back: Vec3): Mesh {
  const m = prism({ profile, depth: 0.002, plane: 'yz', color: front, strip: 'iron' });
  const looks = (v: number): number => m.normals[v * 3] ?? 0;
  const indices = m.indices.filter((_, i) => Math.abs(looks(m.indices[i - (i % 3)] ?? 0)) > 0.5);
  const two = facePainted({ ...m, indices }, (_t, [v]) => (looks(v) < 0 ? back : undefined));
  return place(two, { at: [x - 0.001, 0, 0] });
}
/** A hexagon that looks along +X. */
const hexagon = (x: number, y: number, z: number, r: number): Vec3[] =>
  Array.from({ length: 6 }, (_, i): Vec3 => {
    const a = (i * Math.PI) / 3;
    return [x, y + r * dmath.cos(a), z + r * dmath.sin(a)];
  });

/** One semaphore arm in its pivot's space (pivot at the origin, swings about +X): blade to +Y,
 *  spectacle with red / green roundels below-left, hub to the mast. Modelled at stop (horizontal). */
function arm(kind: 'home' | 'distant', lod: Lod): { blade: Mesh; spectacle: Mesh } {
  const end = BLADE_0 + BLADE_L;
  const profile: Vec2[] =
    kind === 'home'
      ? [
          [BLADE_0, -0.11],
          [end, -0.1],
          [end, 0.1],
          [BLADE_0, 0.11],
        ]
      : [
          [BLADE_0, -0.11],
          [end, -0.12],
          [end - 0.18, 0],
          [end, 0.12],
          [BLADE_0, 0.11],
        ];
  const blade: Mesh[] = [
    lod === 2
      ? // White behind here too: red on both sides, every arm changed colour from the rear.
        faces(profile, ARM_X + 0.028, red, white)
      : place(prism({ profile, depth: 0.02, plane: 'yz', color: red, strip: 'iron' }), {
          at: [ARM_X + 0.03, 0, 0],
        }),
  ];
  // White band 0.25 m from the end (front face only), black-and-white back.
  const b0 = end - (kind === 'home' ? 0.42 : 0.55);
  if (lod === 2)
    blade.push(
      box({
        size: [0.003, 0.12, 0.2],
        at: [ARM_X + 0.0285, b0, -0.1],
        color: white,
        omit: ['back', 'left', 'right', 'top', 'bottom'],
      }),
    );
  if (lod < 2) {
    blade.push(box({ size: [0.004, 0.12, 0.2], at: [ARM_X + 0.042, b0, -0.1], color: white }));
    // The back is the blade's own shape, a little lower: a plain plate filled the distant arm's notch.
    const back = profile.map(([y, z]): Vec2 => [y, z * 0.92]);
    blade.push(
      place(prism({ profile: back, depth: 0.004, plane: 'yz', color: white }), {
        at: [ARM_X + 0.018, 0, 0],
      }),
    );
  }
  // Hub on the spindle and the cast spectacle plate. LOD0/1: the hub runs just clear of the
  // mast's bearing boss, carried by the spindle turning in the boss bore; LOD2 has no bearing,
  // so its hub reaches back to the mast face.
  const hub0 = lod === 2 ? 0.075 : BEARING_X1 + 0.001;
  const front = ARM_X + 0.05;
  const cast: Vec2[] = [
    [-0.42, -0.12],
    [0.22, -0.48],
    [0.3, -0.36],
    [0.12, 0.08],
    [-0.06, 0.08],
    [-0.42, 0.04],
  ];
  const rg: Mesh[] =
    lod === 2
      ? [
          lathe({
            // Open at its foot, which is inside the mast.
            profile: [
              [0.06, hub0],
              [0.06, front],
              [0, front],
            ],
            segments: 4,
            axis: 'x',
            color: steelDark,
          }),
          faces(cast, ARM_X + 0.025, steelDark, steelDark),
        ]
      : [
          cylinder({
            radius: 0.06,
            length: front - hub0,
            segments: 8,
            axis: 'x',
            at: [(hub0 + front) / 2, 0, 0],
            color: steelDark,
          }),
          place(
            prism({ profile: cast, depth: 0.025, plane: 'yz', color: steelDark, strip: 'iron' }),
            {
              at: [ARM_X + 0.0125, 0, 0],
            },
          ),
        ];
  if (lod < 2)
    rg.push(
      lathe({
        // Spindle: from just in front of the pipe (it must not sweep the pipe wall) through
        // the bore into the hub, 0.5 mm smaller than the bore so it turns.
        profile: [
          [0, SPINDLE_X0],
          [SPINDLE_R - 0.0005, SPINDLE_X0],
          [SPINDLE_R - 0.0005, ARM_X + 0.05],
          [0, ARM_X + 0.05],
        ],
        segments: lod === 0 ? 8 : 6,
        axis: 'x',
        color: steelDark,
      }),
    );
  const red0: Vec2 = [-0.25, -0.25];
  const a = Math.PI / 3; // green comes in front of the lamp when the blade drops 60°
  const green0: Vec2 = [
    red0[0] * dmath.cos(a) - red0[1] * dmath.sin(a),
    red0[0] * dmath.sin(a) + red0[1] * dmath.cos(a),
  ];
  for (const [[y, z], c, behind] of [
    [red0, hex('#c4231b'), true],
    [green0, hex('#1f8f5a'), false],
  ] as const)
    rg.push(
      lod === 2
        ? // Far off too: they give the lamp its colour. Without them it shone white at stop.
          roundel(y, z, c, behind)
        : cylinder({
            radius: ROUNDEL_R,
            length: 0.015,
            segments: lod === 0 ? 12 : 6,
            axis: 'x',
            at: [ARM_X + 0.032, y, z],
            color: c,
          }),
    );
  return { blade: merge(blade), spectacle: merge(rg) };
}

/** Rungs of the far ladder. */
const FAR_RUNGS = 14;
/** Lacing bars up one face of a far post, where near by there are sixteen crosses: what the budget of the
 *  bridge over that many tracks has room for. */
const farBays = (tracks: number): number => (tracks > 2 ? 12 : 9);

/** A flat bar in the plane of a face, both its sides: through an open frame one sees it from behind. */
const flatBar = (points: readonly Vec3[]): Mesh =>
  planar({ points, color: steel, strip: 'iron', doubleSided: true });

/**
 * Far lacing: one flat bar per bay, corner to corner, zigzag up each of the four faces (turned
 * half a bay on neighbouring faces). Bare corner angles read as four poles, not as a lattice post.
 */
function farLacing(y: number, top: number, bays: number): Mesh {
  const out: Mesh[] = [];
  /** Width of a bar, square to its run. */
  const bar = 0.07;
  const rise = (top - FOOT_H) / bays;
  const faces = [
    { n: [1, 0], half: POST_W / 2, off: POST_D / 2, flip: 0 },
    { n: [0, 1], half: POST_D / 2, off: POST_W / 2, flip: 1 },
    { n: [-1, 0], half: POST_W / 2, off: POST_D / 2, flip: 0 },
    { n: [0, -1], half: POST_D / 2, off: POST_W / 2, flip: 1 },
  ] as const;
  for (const { n, half, off, flip } of faces)
    for (let k = 0; k < bays; k++) {
      // Along the face, right-handed seen from outside: (−ny, nx).
      const at = (s: number, z: number): Vec3 => [
        n[0] * off - n[1] * s,
        y + n[1] * off + n[0] * s,
        z,
      ];
      const lean = (k + flip) % 2 ? half : -half;
      const [z0, z1] = [FOOT_H + k * rise, FOOT_H + (k + 1) * rise];
      const cut = (bar * dmath.hypot(2 * half, rise)) / (2 * half);
      const quad = [at(-lean, z0), at(-lean, z0 + cut), at(lean, z1), at(lean, z1 - cut)];
      const points = lean > 0 ? quad.reverse() : quad;
      out.push(flatBar(points));
    }
  return merge(out);
}

/**
 * Far post: an open frame (four corner angles and the cap plate) laced on its four faces, so the posts
 * stay see-through at distance like the lattice they stand for.
 */
function farPost(y: number, top: number, bays: number): Mesh {
  // Cap plate across the head: the planar far girder lands on it, the deck bears on it.
  const out: Mesh[] = [
    farLacing(y, top, bays),
    box({
      size: [POST_D + 0.09, POST_W + 0.09, DECK_Z - 0.05 - top],
      at: [0, y, top],
      color: steel,
      omit: ['bottom'],
    }),
  ];
  const c = 0.09;
  for (const dx of [-1, 1])
    for (const dy of [-1, 1])
      out.push(
        beam({
          from: [(dx * POST_D) / 2, y + (dy * POST_W) / 2, FOOT_H],
          to: [(dx * POST_D) / 2, y + (dy * POST_W) / 2, top],
          width: c,
          color: steel,
          strip: 'iron',
          caps: false,
        }),
      );
  return merge(out);
}

/** Bays of a girder reaching `hs` to either side, the same at every LOD: with fewer in the middle one, the
 *  lattice opened on the way out and closed again further off. */
const girderBays = (hs: number): number => Math.round(hs * 1.4);

/**
 * Far girder: the four chords, and between them in front one leaning bar a bay with the uprights at its
 * nodes, at the back the bars that lean the other way. Together they are the crosses of the near girder,
 * bay for bay, for a quarter of its bars. (One flat truss in the middle was half as dense as it and had
 * neither its depth nor a chord for the knees to stand under.)
 */
function farGirder(hs: number): Mesh {
  const out: Mesh[] = [];
  const x = GIRDER_W / 2;
  for (const sx of [-x, x])
    for (const z of [ZB, ZB + GIRDER_D])
      out.push(
        beam({ from: [sx, -hs, z], to: [sx, hs, z], width: CHORD, color: steel, strip: 'iron' }),
      );
  const bays = girderBays(hs);
  const wide = 2 * (hs / bays);
  const bar = 0.08;
  // How far a leaning bar reaches along the chord, for its width square to its run.
  const cut = (bar * dmath.hypot(wide, GIRDER_D)) / GIRDER_D;
  for (let i = 0; i <= bays; i++) {
    const y = -hs + i * wide;
    const upright = Math.min(Math.max(y, -hs + bar / 2), hs - bar / 2);
    out.push(
      flatBar([
        [x, upright - bar / 2, ZB],
        [x, upright + bar / 2, ZB],
        [x, upright + bar / 2, ZB + GIRDER_D],
        [x, upright - bar / 2, ZB + GIRDER_D],
      ]),
    );
    if (i === bays) continue;
    for (const side of [1, -1]) {
      const [low, high] = i % 2 === (side > 0 ? 0 : 1) ? [y, y + wide - cut] : [y + wide - cut, y];
      out.push(
        flatBar([
          [side * x, low, ZB],
          [side * x, low + cut, ZB],
          [side * x, high + cut, ZB + GIRDER_D],
          [side * x, high, ZB + GIRDER_D],
        ]),
      );
    }
  }
  return merge(out);
}

interface Params {
  readonly tracks: number;
}

const bridge = defineFamily({
  kind: 'prop',
  tags: ['railroad', 'signal', 'semaphore', 'lineside', 'usa', '1910s'],
  license: 'CC0-1.0',
  sources: [
    'https://commons.wikimedia.org/wiki/File:Signal_bridge_-_Discs_%26_semaphores_1909.jpg',
    'https://regulations.justia.com/states/pennsylvania/title-52/part-i/subpart-b/chapter-33/subchapter-b/safety-bridges-tunnels-trestles-and-switches/section-33-41',
    'https://en.wikipedia.org/wiki/Track_spacing',
    'https://www.railroadsignals.us/signals/sem/',
    'https://en.wikipedia.org/wiki/Railway_semaphore_signal',
    'https://www.irm.org/?p=19319',
  ],
  real: {
    length: GIRDER_W + 0.12, // walkway + hand rail
    width: 2 * halfSpan(2) + 0.9,
    height: DECK_Z + MAST_H + 0.2,
    measures: [
      {
        label: 'track centres (13 ft)',
        value: TRACK_CENTRES,
        axis: 'y',
        between: ['mast_0', 'mast_1'],
        source: 'Track spacing',
      },
      {
        label: 'post to track centre (8 ft 6 in)',
        value: POST_CLEAR,
        axis: 'y',
        between: ['post_r', 'mast_0'],
        source: 'Illinois 92 §1500',
      },
      {
        label: 'blade length (5 ft)',
        value: BLADE_L,
        axis: 'y',
        parts: ['arm_0_home_blade'],
        source: 'railroadsignals.us',
      },
    ],
  },
  // LOD2: the lacing that makes a far post read as lattice is 288 triangles of it.
  budget: { triangles: [10000, 4400, 950] },
  // Project strips all weigh as `custom`: here that is the hull enamel, on steel.
  physics: { density: { custom: 7850 } },
  // Low and close, from the front-left, looking up: the girder's front lattice and lower chord
  // (sooted black over each track against the faded charcoal between them), its knee braces and
  // the ladder and rods down the posts fill the frame, feet to semaphore arms.
  hero: { eye: [11, -7.5, 1.5], target: [0, 0.2, 5.6], fovDeg: 62 },
  // A paraffin signal lamp: a warm point behind the spectacle glass, lit but never white.
  glow: [{ parts: ['lamp_*_lens'], color: [1, 0.78, 0.45], strength: 1.5 }],
  defaults: { tracks: 2 } as Params,
  build(ctx, p) {
    const lod = ctx.lod;
    const hs = halfSpan(p.tracks);
    // Rules match by exact colour, so materials go on before any wear: a post foot darkened first
    // stayed on the plain strip, and the post above it ran through every strip in between.
    const dirt = (m: Mesh): Mesh => grime(restrip(m, RULES), { ground: 1.2, groundStrength: 0.35 });
    const weather = weatherer(ctx.rng.fork('weather'));
    const steelAt = {
      tracks: trackYs(p.tracks),
      girderZ: ZB - CHORD / 2,
      deckZ: DECK_Z,
    };
    const sooty = steelWear(ctx.rng.fork('steel-wear'), { ...steelAt, sideFade: 0.7 });
    // The arms' red and white paint fades on its top edge only: the same wear, sides kept.
    const armWear = steelWear(ctx.rng.fork('steel-wear'), { ...steelAt, sideFade: 0.1 });
    const footed = footWear(ctx.rng.fork('foot-wear'));
    const rusty = ctx.rng.fork('rust');
    /** Every part through the material library, its wear story (painted steel fades and soots by
     *  default), then dust on top faces and ground splash; all read at the asset-space position,
     *  `origin` being where a pivot-local mesh's frame sits. */
    const part = (
      name: string,
      m: Mesh | null,
      o?: Parameters<typeof ctx.part>[2],
      wear: Shade | null = sooty,
      origin: Vec3 = [0, 0, 0],
      nodes: readonly Bleed[] = [],
    ): void => {
      if (!m) {
        ctx.part(name, null, o);
        return;
      }
      const mat = restrip(m, RULES);
      const clean = wear ? shade(mat, wear, origin) : mat;
      const worn = nodes.length ? merge([clean, rustBleeds(rusty, clean, nodes)]) : clean;
      ctx.part(name, weather(worn, { dust: 0.2, mud: 0.6, mudStrength: 0.5, at: origin }), o);
    };
    const section = lod === 0 ? 'angle' : 'square';

    // ---- posts on footings: box lattice (LOD0/1), plain columns far away.
    for (const [side, s] of [
      ['l', 1],
      ['r', -1],
    ] as const) {
      const y = s * hs;
      part(
        `footing_${side}`,
        box({
          size: [0.95, 0.8, FOOT_H],
          at: [0, y, 0],
          color: concrete,
          strip: 'concrete',
          omit: ['bottom'],
        }),
        undefined,
        footed,
      );
      const top = ZB + GIRDER_D;
      const post =
        lod === 2
          ? farPost(y, top, farBays(p.tracks))
          : lattice({
              from: [0, y, FOOT_H],
              to: [0, y, top],
              depth: POST_D,
              width: POST_W,
              centred: true,
              chord: 0.09,
              web: 0.05,
              pattern: 'x',
              bays: ctx.pick([16, 9, 4]),
              section,
              color: steel,
              strip: 'iron',
            });
      // Rust from the riveted nodes: along the lacing bars, and down the broad outer face of the front corner
      // angle. (The lattice turns its angles round the box: only the left post's shows its face outward.)
      const bleeds: Bleed[] = [];
      const nodes: Vec3[] = [];
      const bays = ctx.pick([16, 9, 0]);
      for (let i = 0; i <= bays && bays > 0; i++) {
        const z = FOOT_H + ((top - FOOT_H) * i) / bays;
        for (const [ex, ey] of [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ] as const)
          nodes.push([(ex * POST_D) / 2, y + (ey * POST_W) / 2, z]);
        if (lod === 0 && s > 0 && i > 0 && i < bays)
          bleeds.push({
            at: [POST_D / 2, y + POST_W / 2 + 0.045, z],
            out: [0, 1, 0],
            width: 0.08,
            long: 0.75,
          });
      }
      // The 4 cm base plate is below a pixel far away: LOD2 stands the frame on the footing.
      const plate =
        lod < 2 ? [box({ size: [0.75, 0.6, 0.04], at: [0, y, FOOT_H], color: steelDark })] : [];
      part(
        `post_${side}`,
        dirt(merge([post, ...plate])),
        undefined,
        nodeRust(rusty, nodes, 0.45, sooty),
        undefined,
        bleeds,
      );
      // Knee braces from the post into the girder soffit, front and back faces.
      const knees = kneeEnds(y, s).map(([from, to]) =>
        beam({
          from,
          to,
          width: KNEE_W,
          height: KNEE_W,
          color: steel,
          strip: 'iron',
          // Both ends are bedded in what they brace.
          caps: lod < 2,
        }),
      );
      part(`knee_${side}`, merge(knees));
    }

    // ---- girder: box lattice (warren), plank walkway on top, hand rail on the back edge.
    const truss = (x: number, width?: number): Mesh =>
      lattice({
        from: [x, -hs, ZB],
        to: [x, hs, ZB],
        up: [0, 0, 1],
        depth: GIRDER_D,
        ...(width === undefined ? {} : { width }),
        chord: CHORD,
        web: 0.07,
        pattern: 'x', // the 1909 bridge is a dense X lattice
        bays: girderBays(hs),
        section,
        color: steel,
        strip: 'iron',
      });
    const girder =
      lod === 2
        ? farGirder(hs)
        : lod === 0
          ? truss(0, GIRDER_W)
          : // Its two sides in full; the lacing between them, over and under, is what the walkway hides.
            merge([truss(-GIRDER_W / 2), truss(GIRDER_W / 2)]);
    const gussets: Mesh[] = [];
    if (lod === 0) {
      // Riveted gusset plates on the front face at every chord node (the 1909 bridge's rhythm).
      const bays = girderBays(hs);
      for (let i = 0; i <= bays; i++) {
        const y = -hs + (2 * hs * i) / bays;
        // Plates stand inward from each chord's outer edge: nothing drops into the clearance.
        for (const z of [ZB - CHORD / 2, ZB + GIRDER_D + CHORD / 2 - 0.2])
          gussets.push(
            box({
              size: [0.012, 0.24, 0.2],
              at: [GIRDER_W / 2 + CHORD / 2 + 0.005, y, z],
              color: steel,
              strip: 'iron',
              omit: ['back'], // against the chord
            }),
          );
      }
    }
    // The girder rusts from its nodes along the lacing, and down its gussets.
    const wet: Bleed[] = [];
    const joints: Vec3[] = [];
    if (lod < 2)
      for (let i = 0, bays = girderBays(hs); i <= bays; i++) {
        const y = -hs + (2 * hs * i) / bays;
        for (const x of [-GIRDER_W / 2, GIRDER_W / 2])
          joints.push([x, y, ZB], [x, y, ZB + GIRDER_D]);
        if (lod === 0)
          for (const z of [ZB - CHORD / 2 + 0.2, ZB + GIRDER_D + CHORD / 2])
            wet.push({
              at: [GIRDER_W / 2 + CHORD / 2 + 0.011, y, z],
              out: [1, 0, 0],
              width: 0.2,
              long: 0.2,
            });
      }
    part(
      'girder',
      merge([girder, ...gussets]),
      undefined,
      nodeRust(rusty, joints, 0.6, sooty),
      undefined,
      wet,
    );
    const deck: Mesh[] = [
      box({
        size: [GIRDER_W + 0.1, 2 * hs + 0.45, 0.05],
        at: [0, 0, DECK_Z - 0.05],
        color: plank,
        strip: 'wood',
      }),
    ];
    if (lod < 2) {
      // The tread path: boards worn pale and smooth down the middle by a century of linemen,
      // a 6 mm skin bedded 3 mm into the planks.
      deck.push(
        box({
          size: [0.38, 2 * hs + 0.2, 0.006],
          at: [0.06, 0, DECK_Z - 0.003],
          color: hex('#efe6d6'),
          strip: 'wood_weathered',
        }),
      );
      // Exhaust soot on the plank soffit over each track (bedded 1 mm into the underside).
      for (const ty of trackYs(p.tracks))
        deck.push(
          box({
            size: [GIRDER_W + 0.08, 2.8, 0.004],
            at: [0, ty, DECK_Z - 0.053],
            color: hex('#151413'),
            strip: 'wood',
          }),
        );
    }
    if (lod === 2) {
      // The tread path is a bare face far off, paid for with the feet of the two rail posts.
      deck.push(
        box({
          size: [0.38, 2 * hs + 0.2, 0.012],
          at: [0.06, 0, DECK_Z],
          color: hex('#efe6d6'),
          strip: 'wood_weathered',
          omit: ['bottom', 'front', 'back', 'left', 'right'],
        }),
      );
      for (const y of [-hs, hs])
        deck.push(
          box({
            size: [0.05, 0.05, 1.02],
            at: [-GIRDER_W / 2 - 0.02, y, DECK_Z],
            color: galv,
            omit: ['bottom'],
          }),
        );
      deck.push(
        box({
          size: [0.05, 2 * hs, 0.05],
          at: [-GIRDER_W / 2 - 0.02, 0, DECK_Z + 0.97],
          color: galv,
        }),
      );
    }
    if (lod < 2) {
      const railX = -GIRDER_W / 2 - 0.02;
      deck.push(
        beam({
          from: [railX, -hs, DECK_Z + 1.0],
          to: [railX, hs, DECK_Z + 1.0],
          width: 0.045,
          segments: lod === 0 ? 6 : 0,
          color: galv,
        }),
      );
      deck.push(
        beam({
          from: [railX, -hs, DECK_Z + 0.5],
          to: [railX, hs, DECK_Z + 0.5],
          width: 0.035,
          color: galv,
        }),
      );
      const n = Math.round((2 * hs) / 1.5);
      for (let i = 0; i <= n; i++) {
        const y = -hs + (2 * hs * i) / n;
        deck.push(box({ size: [0.05, 0.05, 1.02], at: [railX, y, DECK_Z], color: galv }));
      }
    }
    // Timber and galvanised rail: no paint to fade (the soffit soot is its own plates).
    part('walkway', merge(deck), undefined, null);

    // ---- ladder up the right post to the walkway, standing a quarter metre off the post face
    // (it reads clear of the lattice in SIDE), its stiles down to the ground 6 cm off the footing.
    const ly = -hs - 0.48;
    if (lod === 2) {
      // Stiles, and rungs as far apart as at LOD1, their two broad sides each.
      const lad = [-0.2, 0.2].map((x) =>
        box({ size: [0.05, 0.05, DECK_Z], at: [x, ly, 0], color: steel, omit: ['bottom'] }),
      );
      const rung = 0.02;
      for (let k = 1; k <= FAR_RUNGS; k++) {
        const z = (DECK_Z * k) / (FAR_RUNGS + 0.5);
        lad.push(
          flatBar([
            [-0.2, ly, z - rung],
            [0.2, ly, z - rung],
            [0.2, ly, z + rung],
            [-0.2, ly, z + rung],
          ]),
        );
      }
      part('ladder', merge(lad));
    } else {
      const lad: Mesh[] = [];
      for (const x of [-0.2, 0.2])
        lad.push(box({ size: [0.05, 0.04, DECK_Z], at: [x, ly, 0], color: steel }));
      for (let z = FOOT_H + 0.3; z < DECK_Z - 0.05; z += lod === 0 ? 0.3 : 0.6)
        lad.push(
          box({ size: [0.4, 0.022, 0.022], at: [0, ly, z - 0.011], color: steel, strip: 'iron' }),
        ); // square-bar rung
      // Stand-off brackets from each stile to the post's corner angle (x ±0.3), bedded in both.
      for (const z of [FOOT_H + 1.5, ZB - 1, ZB + 0.6])
        for (const s of [-1, 1])
          lad.push(
            box({
              size: [0.12, 0.27, 0.04],
              at: [s * 0.26, ly + 0.135, z],
              color: steel,
            }),
          );
      part('ladder', merge(lad));
    }

    // ---- operating rods: up-and-down rods from each arm's mechanism case to the deck, a crank
    // and a rod along the walkway to the right post, down its outer face to a crank on the
    // footing (the lever frame's pipe line leaves from there). LOD0 only.
    if (lod === 0)
      trackYs(p.tracks).forEach((y, t) => {
        const r: Mesh[] = [];
        // Galvanised 1 in pipe rods: they read pale against the black bridge, as in the photos.
        const rod = (from: Vec3, to: Vec3): Mesh =>
          beam({ from, to, width: 0.034, color: galv, caps: false });
        const caseZ = (kind: 'home' | 'distant'): number =>
          DECK_Z + LOW_ARM + (kind === 'home' ? ARM_GAP : 0) - 0.2;
        for (const [dy, kind] of [
          [-0.075, 'home'],
          [0.075, 'distant'],
        ] as const)
          r.push(rod([-0.16, y + dy, DECK_Z], [-0.16, y + dy, caseZ(kind) + 0.02]));
        const rx = -0.42 + 0.045 * t;
        const lie = DECK_Z + 0.0125;
        // Crank box on the deck under the mast rods, the run to the post, the drop down it.
        r.push(
          box({
            size: [0.3, 0.2, 0.06],
            at: [(rx - 0.16) / 2, y, DECK_Z],
            color: steelDark,
            strip: 'iron',
          }),
        );
        r.push(rod([rx, y, lie], [rx, -hs + 0.02 * t, lie]));
        const py = -hs - 0.06 + 0.04 * t;
        r.push(
          box({
            size: [0.16, 0.12, 0.06],
            at: [rx + 0.06, py, DECK_Z],
            color: steelDark,
            strip: 'iron',
          }),
        );
        // Under the deck to the front of the post, then down its outer face (4 cm off it, in
        // front of the ladder) to a crank on the footing.
        const px = 0.36 + 0.035 * t;
        const dy = -hs - POST_W / 2 - 0.09;
        r.push(rod([rx, py, DECK_Z], [px, dy, DECK_Z - 0.3]));
        r.push(rod([px, dy, DECK_Z - 0.3], [px, dy, FOOT_H + 0.06]));
        r.push(
          box({
            size: [0.14, 0.12, 0.12],
            at: [px, dy, FOOT_H],
            color: steelDark,
            strip: 'iron',
          }),
        );
        part(`rods_${t}`, merge(r));
      });

    // ---- masts, arms, spectacles and lamps: one mast per track.
    const segs = ctx.pick([10, 8, 5]);
    trackYs(p.tracks).forEach((y, t) => {
      const mast: Mesh[] = [
        box({
          size: [0.36, 0.36, 0.06],
          at: [0, y, DECK_Z],
          color: steelDark,
          ...(lod === 2 ? { omit: ['bottom'] as const } : {}),
        }),
        lathe({
          profile: [
            [lod === 2 ? 0.08 : 0.09, DECK_Z],
            ...(lod === 2 ? [] : ([[0.075, DECK_Z + 0.4]] as const)),
            [0.065, DECK_Z + MAST_H],
          ],
          segments: segs,
          color: steel,
          at: [0, y, 0],
        }),
        lathe({
          // A cap collar over the pipe's open top (sleeved 3 cm down it), then the ball; LOD2
          // keeps the plain ball (its triangle budget is tight and nothing up close to see).
          profile: [
            ...(lod < 2
              ? ([
                  [0, DECK_Z + MAST_H - 0.03],
                  [0.072, DECK_Z + MAST_H - 0.03],
                  [0.072, DECK_Z + MAST_H + 0.02],
                ] as const)
              : ([[0, DECK_Z + MAST_H - 0.02]] as const)),
            [0.08, DECK_Z + MAST_H + 0.06],
            ...(lod === 2 ? [] : ([[0.06, DECK_Z + MAST_H + 0.15]] as const)),
            [0, DECK_Z + MAST_H + 0.18],
          ],
          segments: segs,
          color: steelDark,
          at: [0, y, 0],
        }), // ball finial
      ];
      if (lod === 0) {
        // Step bolts up the back of the mast; mechanism cases behind each arm.
        for (let z = DECK_Z + 0.4; z < DECK_Z + MAST_H - 0.4; z += 0.38)
          mast.push(
            box({
              size: [0.2, 0.025, 0.025],
              at: [-0.13, y + (Math.round(z * 10) % 2 ? 0.03 : -0.03), z],
              color: steel,
            }),
          );
      }
      for (const [k, kind] of [
        [0, 'home'],
        [1, 'distant'],
      ] as const) {
        const pz = DECK_Z + LOW_ARM + (kind === 'home' ? ARM_GAP : 0);
        if (lod < 2) {
          // Mechanism case, its front face sunk 2 cm into the pipe it is strapped to.
          mast.push(box({ size: [0.22, 0.22, 0.32], at: [-0.16, y, pz - 0.2], color: steelDark }));
          // Bearing bracket (its own part, so only it is cleared for the spindle turning in it):
          // a clamp band round the pipe and the bored boss.
          // Only the faces that show: the boss's root face sits inside the pipe and its bore is
          // filled by the spindle; the clamp band's inner face is pressed into the pipe.
          const r = mastR(pz - DECK_Z);
          const brg: Mesh[] = [
            lathe({
              profile: [
                [0.045, 0.035],
                [0.045, BEARING_X1],
                [SPINDLE_R, BEARING_X1],
              ],
              segments: lod === 0 ? 8 : 6,
              axis: 'x',
              color: steelDark,
              at: [0, y, pz],
            }),
          ];
          if (lod === 0)
            brg.push(
              lathe({
                profile: [
                  [r - 0.004, pz - 0.07],
                  [r + 0.01, pz - 0.07],
                  [r + 0.01, pz + 0.07],
                  [r - 0.004, pz + 0.07],
                ],
                segments: segs,
                color: steelDark,
                at: [0, y, 0],
              }),
            );
          part(`bearing_${t}_${kind}`, merge(brg));
        }
        // Lamp behind the red roundel's stop position, on a bracket from the mast.
        const ly = y - 0.25;
        const lz = pz - 0.25;
        part(
          `lamp_${t}_${kind}`,
          lod === 2
            ? // Far: the lamp case alone, widened to bear on the mast (no chimney, no bracket).
              box({ size: [0.2, 0.31, 0.3], at: [-0.02, y - 0.22, lz - 0.15], color: steelDark })
            : merge([
                box({ size: [0.2, 0.24, 0.3], at: [-0.02, ly, lz - 0.15], color: steelDark }),
                lathe({
                  profile: [
                    [0.07, lz + 0.15],
                    [0.05, lz + 0.26],
                    [0, lz + 0.29],
                  ],
                  segments: 6,
                  color: steelDark,
                  at: [-0.02, ly, 0],
                }), // chimney
                box({
                  size: [0.05, 0.12, 0.05],
                  at: [-0.02, y - 0.09, lz - 0.05],
                  color: steelDark,
                }), // bracket to the mast
              ]),
        );
        part(
          `lamp_${t}_${kind}_lens`,
          lod === 2
            ? planar({ points: hexagon(0.09, ly, lz, 0.05), color: lens })
            : cylinder({
                radius: 0.06,
                length: 0.01,
                segments: 8,
                axis: 'x',
                at: [0.085, ly, lz],
                color: lens,
              }),
        );
        ctx.socket(`lamp_${t}_${kind}_light`, {
          kind: 'light',
          at: [0.1, ly, lz],
          dir: [1, 0, 0],
          data: { aspect: kind },
        });
        const a = arm(kind, lod);
        const name = `arm_${t}_${kind}`;
        const pivot: Vec3 = [0, y, pz];
        ctx.group(name, {
          at: pivot,
          // The spindle turns in the bearing's bore: that interlock is the pivot.
          ...(lod < 2 ? { clearOf: [`bearing_${t}_${kind}`] } : {}),
          // Lower quadrant: about −X the blade (+Y) drops; stop → 60° clear → stop.
          motion: {
            kind: 'sway',
            axis: [-1, 0, 0],
            degrees: 60,
            hz: 0.08 + 0.02 * k,
            oneWay: true,
          },
        });
        // Pivot-local meshes: their wear is read at the pivot's rest position up the mast.
        part(
          `${name}_spectacle`,
          a.spectacle,
          {
            parent: name,
            // Carried on its spindle in the mast bearing (LOD2 hub bears on the mast face).
            connect: { as: 'hinge', to: lod < 2 ? `bearing_${t}_${kind}` : `mast_${t}` },
          },
          armWear,
          pivot,
        );
        part(`${name}_blade`, a.blade, { parent: name }, armWear, pivot);
      }
      part(`mast_${t}`, merge(mast));
    });
  },
});

export const signal_gantry = bridge.variant({
  name: 'signal_gantry',
  description:
    'US lattice semaphore signal bridge over two tracks (c. 1910): lattice posts and girder, walkway, a mast per track with lower-quadrant home and distant arms, spectacles and lamps.',
  checks: [clearanceEnvelope(2), kneesLand(2)],
});

export const signal_gantry_4 = bridge.variant({
  name: 'signal_gantry_4',
  description: 'The same signal bridge over four tracks, as in the 1909 photograph.',
  params: { tracks: 4 },
  // The same low look up at the girder, stepped back for the wider bridge (arms in frame).
  hero: { eye: [15, -12, 1.5], target: [0, 0.6, 6.4], fovDeg: 62 },
  real: {
    length: GIRDER_W + 0.12, // walkway + hand rail
    width: 2 * halfSpan(4) + 0.9,
    height: DECK_Z + MAST_H + 0.2,
    measures: [
      {
        label: 'track centres (13 ft)',
        value: TRACK_CENTRES,
        axis: 'y',
        between: ['mast_0', 'mast_1'],
        source: 'Track spacing',
      },
      {
        label: 'post to track centre (8 ft 6 in)',
        value: POST_CLEAR,
        axis: 'y',
        between: ['post_r', 'mast_0'],
        source: 'Illinois 92 §1500',
      },
      {
        label: 'blade length (5 ft)',
        value: BLADE_L,
        axis: 'y',
        parts: ['arm_0_home_blade'],
        source: 'railroadsignals.us',
      },
    ],
  },
  budget: { triangles: [13000, 5900, 1460] },
  checks: [clearanceEnvelope(4), kneesLand(4)],
});
