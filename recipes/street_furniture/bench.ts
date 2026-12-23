// The Central Park settee: two cast legs traced from the maker's side elevation, seven cumaru slats
// bolted to them, a tie rod between. Front is +X, length along Y. Dimensions: README.md.

import {
  type BuildContext,
  box,
  cylinder,
  dmath,
  type Mesh,
  merge,
  place,
  type Vec2,
  type Vec3,
} from '@developerz.ai/ts23d';
import { IN } from './inches.ts';
import { BLACK, ENAMEL, SLAT, SLAT_BOARDS, SLAT_SPAN, TIMBER, ZINC } from './materials.ts';
import { plate } from './plate.ts';
import { turned } from './turned.ts';
import { wearer } from './wear.ts';

export const BENCH = {
  length: 72 * IN,
  depth: 24.9375 * IN,
  height: 31.4375 * IN,
  seat: 18 * IN,
  legs: 60 * IN,
  rodZ: 6 * IN,
} as const;
const SLAT_W = 2.5 * IN;
const SLAT_T = 1.25 * IN;
/** The hot-rolled tie rod: duller than the zinc fixings. */
const ROD: Vec3 = [0.42, 0.42, 0.43];

/** Sheet pixels (440 dpi crop) → metres: x from the front edge back, z up from the ground. */
const PX = 33.56;
const at = (x: number, y: number): Vec2 => [
  BENCH.depth / 2 - ((x - 368) / PX) * IN,
  ((1122 - y) / PX) * IN,
];
const trace = (s: string): Vec2[] =>
  s.split(' ').map((q) => {
    const [x = 0, y = 0] = q.split(',').map(Number);
    return at(x, y);
  });

/** The stretcher's hub, where the tie rod goes through. */
const HUB_X = at(765, 0)[0];
/** Leg silhouette: seat rail, back stay, rear leg and foot, stretcher, front foot and leg. */
const OUTLINE = trace(
  '513,562 556,562 600,565 645,579 700,594 760,605 820,612 890,614 940,611 976,602 972,568 ' +
    '1005,554 1034,533 1058,503 1076,468 1086,428 1093,378 1104,314 1118,262 1136,206 1160,146 ' +
    '1183,100 1193,89 1203,104 1202,136 1184,190 1163,254 1146,320 1137,374 1132,430 1121,498 ' +
    '1106,540 1080,580 1046,628 1024,670 1012,714 1009,770 1014,840 1024,908 1042,976 1066,1044 ' +
    '1096,1100 1096,1121 1000,1121 1002,1102 1019,1082 1019,1054 1006,1002 988,964 960,948 ' +
    '905,942 845,948 800,960 762,964 720,957 660,939 600,933 562,940 543,960 526,1006 508,1062 ' +
    '505,1086 520,1102 520,1121 420,1121 424,1100 452,1068 482,1012 502,944 510,872 503,800 ' +
    '487,730 474,680 481,644 498,618 513,606',
);
const WINDOW = trace(
  '606,612 572,620 552,648 543,700 547,770 548,838 556,872 578,894 634,902 698,892 760,881 ' +
    '820,891 884,906 944,910 972,892 982,862 976,800 972,720 962,686 940,667 896,659 820,654 ' +
    '740,641 664,622',
);
/** Far LOD: the same casting in few points, the window kept (it is what makes the H). */
const FAR_OUTLINE = trace(
  '513,562 760,605 976,606 1058,503 1113,271 1160,146 1193,89 1202,136 1137,374 1106,540 1012,714 ' +
    '1096,1121 1000,1121 988,964 562,940 505,1121 420,1121 510,872 474,680',
);
const FAR_WINDOW = trace('572,620 543,700 556,872 944,910 982,862 962,686');

interface SlatSeat {
  /** Slat centre on the sheet, and its tilt from flat (seat) — positive falls to the back. */
  readonly px: readonly [number, number];
  readonly tilt: number;
}
const rad = (d: number): number => (d * Math.PI) / 180;
const SLATS: readonly SlatSeat[] = [
  { px: [551.5, 540.5], tilt: 0 },
  { px: [648, 554], tilt: rad(17) },
  { px: [738, 576], tilt: rad(12) },
  { px: [829, 588], tilt: rad(5) },
  { px: [925, 591], tilt: rad(-4) },
  { px: [1095, 271], tilt: rad(-73.5) },
  { px: [1155.5, 113], tilt: rad(-65) },
];

/** One slat in place: length along Y, `m` authored flat (thickness Z, width X) about its centre. */
function seat(m: Mesh, s: SlatSeat): Mesh {
  const [x, z] = at(s.px[0], s.px[1]);
  // Pitch turns +X toward −Z: a slat falling to the back (−X) lifts its front edge.
  return place(m, { at: [x, 0, z], pitch: -s.tilt });
}

/** A slat with eased arrises, its grain one board of the strip and each face its own cut. */
function slat(k: number, bevel: number): Mesh {
  const m = box({
    size: [SLAT_W, BENCH.length, SLAT_T],
    at: [0, 0, -SLAT_T / 2],
    color: TIMBER,
    strip: SLAT,
    ...(bevel > 0 ? { bevel } : {}),
  });
  const v = m.uvs.length / 2;
  const uvs = new Float32Array(m.uvs);
  // Eight looks from two boards: which board, mirrored along it, mirrored across it.
  const board = k % SLAT_BOARDS;
  const [flipU, flipV] = [k % 4 > 1, k % 3 === 1];
  let [v0, v1] = [Infinity, -Infinity];
  for (let i = 0; i < v; i++) {
    v0 = Math.min(v0, uvs[i * 2 + 1] ?? 0);
    v1 = Math.max(v1, uvs[i * 2 + 1] ?? 0);
  }
  for (let i = 0; i < v; i++) {
    const p: Vec3 = [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ];
    const n: Vec3 = [m.normals[i * 3] ?? 0, m.normals[i * 3 + 1] ?? 0, m.normals[i * 3 + 2] ?? 0];
    const end = Math.abs(n[1]) > 0.7;
    // Grain runs along the slat on every long face; a sawn end shows a few growth lines lying flat.
    const u = end ? p[0] * 0.05 : (flipU ? -p[1] : p[1]) + BENCH.length / 2;
    const face = Math.abs(n[2]) > 0.7;
    const f = face ? p[0] / SLAT_W + 0.5 : 0.3 + (p[2] / SLAT_T) * (end ? 0.3 : 0.45);
    const across = flipV ? 1 - f : f;
    uvs[i * 2] = (board * (SLAT_SPAN / SLAT_BOARDS) + 0.08 + u) / SLAT_SPAN;
    uvs[i * 2 + 1] = v0 + (v1 - v0) * (0.14 + 0.72 * across);
  }
  return { ...m, uvs };
}

/** Each slat its own value; the sawn ends drink water and stay dark. */
function toneSlat(m: Mesh, tone: number): Mesh {
  const colors = new Float32Array(m.colors);
  for (let i = 0; i < colors.length; i++) {
    const end = Math.abs(m.normals[Math.floor(i / 3) * 3 + 1] ?? 0) > 0.7;
    colors[i] = (colors[i] ?? 0) * tone * (end ? 0.55 : 1);
  }
  return { ...m, colors };
}

/** Carriage-bolt head: a low dome, origin on the wood. */
const boltHead = (segments: number): Mesh =>
  turned({
    profile: [
      [0.0068, -0.0006],
      [0.0056, 0.0022],
      [0, 0.0034],
    ],
    segments,
    color: ZINC,
    strip: 'steel_galvanised',
  });

/** Slat bearing on the casting: a 5/16 in flange as wide as the bolts need, under one slat. */
const flange = (wide: number): Mesh =>
  box({
    size: [SLAT_W * 0.92, wide, 0.008],
    at: [0, 0, -SLAT_T / 2 - 0.0078],
    color: BLACK,
    strip: ENAMEL,
  });

/** Stadium foot pad 5 × 2¾ in with a rolled top edge, centred on (0, 0), standing on z = 0. */
function foot(segments: number): Mesh {
  const m = turned({
    profile: [
      [0.035, 0],
      [0.034, 0.011],
      [0.026, 0.0175],
      [0, 0.0185],
    ],
    segments,
    color: BLACK,
    strip: ENAMEL,
    phase: Math.PI / segments,
  });
  const positions = new Float32Array(m.positions);
  const half = (5 * IN) / 2 - 0.035;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    if (Math.abs(x) > 1e-6) positions[i] = x + Math.sign(x) * half;
  }
  return { ...m, positions };
}

export function bench(ctx: BuildContext): void {
  const lod = ctx.lod;
  const wear = wearer(ctx.rng.fork('wear'));
  const tones = ctx.rng.fork('slats');
  const far = lod === 2;
  const casting = plate({
    outline: far ? FAR_OUTLINE : lod === 0 ? OUTLINE : OUTLINE.filter((_, i) => i % 2 === 0),
    windows: [far ? FAR_WINDOW : lod === 0 ? WINDOW : WINDOW.filter((_, i) => i % 2 === 0)],
    web: lod === 0 ? 0.25 * IN : 0.34 * IN,
    ...(lod === 0 ? { bead: { half: 0.375 * IN, lip: 0.3 * IN } } : {}),
    color: BLACK,
    strip: ENAMEL,
  });
  const iron: Mesh[] = [];
  const feet: Mesh[] = [];
  const steel: Mesh[] = [];
  for (const side of [-1, 1]) {
    const y = (side * BENCH.legs) / 2;
    iron.push(place(casting, { at: [0, y, 0] }));
    if (far) continue;
    for (const px of [452, 1066])
      feet.push(place(foot(lod === 0 ? 12 : 8), { at: [at(px, 0)[0], y, 0] }));
    if (lod === 0) {
      for (const s of SLATS)
        iron.push(place(seat(flange(s.px[0] > 1000 ? 3 * IN : 3.25 * IN), s), { at: [0, y, 0] }));
      const hub = cylinder({
        radius: 0.625 * IN,
        length: 1.15 * IN,
        axis: 'y',
        at: [at(765, 0)[0], y, BENCH.rodZ],
        segments: 12,
        color: BLACK,
        strip: ENAMEL,
      });
      iron.push(hub);
      steel.push(
        cylinder({
          radius: 0.011,
          length: 0.011,
          axis: 'y',
          at: [at(765, 0)[0], y + side * 0.0195, BENCH.rodZ],
          segments: 6,
          color: ZINC,
          strip: 'steel_galvanised',
        }),
      );
      const head = boltHead(8);
      // Anchor bolts at the feet's outer ends, 21 1/4 in apart.
      for (const px of [402, 1115])
        steel.push(place(head, { at: [at(px, 0)[0], y, 0.0185], scale: [1.4, 1.4, 2] }));
      for (const s of SLATS)
        for (const dy of [-1, 1])
          steel.push(
            place(seat(place(head, { at: [0, 0, SLAT_T / 2] }), s), { at: [0, y + dy * IN, 0] }),
          );
    }
  }
  steel.push(
    place(
      turned({
        profile: [
          [0.3125 * IN, -BENCH.legs / 2],
          [0.3125 * IN, BENCH.legs / 2],
        ],
        segments: ctx.pick([10, 6, 4]),
        color: ROD,
        // Smooth: a galvanised strip's crystals are as wide as the rod, and cut it into light and dark pieces.
        strip: ENAMEL,
      }),
      { at: [at(765, 0)[0], 0, BENCH.rodZ], roll: Math.PI / 2 },
    ),
  );
  // Heels scrape the front legs; the stretcher's hub and the seat's flanges hold water.
  const [heel] = at(520, 0);
  ctx.part(
    'legs',
    wear(merge(iron), {
      dust: 0.34,
      splash: 0.12,
      splashStrength: 0.4,
      rust: 0.7,
      rustTop: 0.1,
      bare: (p) => (p[0] > heel - 0.012 && p[2] > 0.07 && p[2] < 0.3 ? 0.85 : 0),
      stain: (p) => 0.8 * Math.max(0, 1 - dmath.hypot(p[0] - HUB_X, p[2] - BENCH.rodZ) / 0.05),
    }),
  );
  if (feet.length > 0)
    ctx.part(
      'feet',
      wear(merge(feet), {
        dust: 0.4,
        splash: 0.05,
        splashStrength: 0.4,
        rust: 0.85,
        rustTop: 0.03,
      }),
    );
  ctx.part('fixings', merge(steel));
  SLATS.forEach((s, k) => {
    const m = toneSlat(slat(k, ctx.pick([0.003, 0, 0])), tones.range(0.84, 1));
    ctx.part(`slat_${k}`, seat(m, s));
  });
  for (let i = 0; i < 3; i++)
    ctx.socket(`seat_${i}`, {
      kind: 'seat',
      at: [0.02, (i - 1) * 0.58, BENCH.seat - 0.02],
      dir: [1, 0, 0],
    });
}
