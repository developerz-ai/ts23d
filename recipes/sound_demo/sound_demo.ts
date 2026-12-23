// Sound demo: a display deck with four things that make a noise — a panel door that creaks
// as it swings, a 300 mm bronze bell that rings as it swings, a pine crate with a knock for game
// code to fire, and a V10 long block idling in a seamless loop. Every clip is synthesised from
// material + size (/audio) and exported as KHR_audio_emitter + <clip>.wav. Each exhibit wears its
// use: paint worn through round the door handle and boot scuffs on its bottom rail, verdigris runs
// on the bell, mud splashed up the crate, an oil pool spreading from under the engine across a
// weathered deck. Origin = deck floor centre; exhibits in a row along Y.
// Numbers: ./README.md.

import {
  type BuildContext,
  box,
  cylinder,
  defineAsset,
  dmath,
  hex,
  lathe,
  type Mesh,
  merge,
  sound,
  weather,
} from '@developerz.ai/ts23d';
import { board } from '../_lib/wood/board.ts';
import { BRONZE } from './bronze.ts';
import { crateMesh, muddied } from './crate.ts';
import { deck, oil, type Plank, planksOf, T } from './deck.ts';
import { DOOR, doorFrame, doorLeaf } from './door.ts';
import { engineBlock } from './engine.ts';

const STEEL = hex('#5d6266');
const FRAME_PAINT = hex('#2e3b45');
const BELL = hex('#e6dccd');
const PATINA = hex('#3f7a62');
const OAK = hex('#7a5a3a');
const TIMBER = hex('#5d4632');
const IRON = hex('#2c2b29');

// The clips: pure functions of their options, rendered once at module load.
const creak = sound.mechanism({
  kind: 'creak',
  material: 'wood_painted',
  speed: 0.4,
  duration: 2,
  name: 'door_creak',
});
// Bell bronze (E ≈ 105 GPa, ρ ≈ 8700 kg/m³) is nearest the table's brass.
const bell = sound.impact({
  material: 'brass',
  shape: 'hollow',
  size: 0.3,
  force: 0.8,
  duration: 3,
  name: 'bell_strike',
});
const knock = sound.impact({
  material: 'pine',
  shape: 'plate',
  size: 0.6,
  thickness: 0.02,
  mass: 1.5,
  name: 'crate_knock',
});
const idle = sound.engine({
  cylinders: 10,
  rpm: 800,
  firingOrder: [1, 10, 9, 4, 3, 6, 5, 8, 7, 2],
  exhaust: { length: 2.4, muffler: 0.4 },
  name: 'engine_v10_idle',
});

/** Door in its frame; the leaf carries the creak on its swing (its worn paint is in doorLeaf). */
function door(ctx: BuildContext, y: number): void {
  ctx.group('door', { at: [0.1, y, T] });
  const worn = weather(
    ctx,
    { frame: doorFrame(ctx.lod) },
    {
      name: 'door_frame_wear',
      seed: 29,
      age: 0.5,
      resolution: [0, 0, 0],
      under: hex('#efd0a8'),
      effects: {
        chips: { where: 'convex-edges', amount: 0.2 },
      },
    },
  );
  ctx.part('door_frame', worn.frame, { parent: 'door' });
  ctx.part('door_leaf', doorLeaf(ctx.lod), {
    parent: 'door',
    at: [-DOOR.thickness / 2, -DOOR.width / 2 + DOOR.gap, 0],
    motion: { kind: 'sway', axis: [0, 0, 1], degrees: 90, hz: 0.25, oneWay: true },
    // Hinged in its frame by design: the leaf turns away from the hinge jamb, but the jamb sits
    // behind the pivot inside the clashes gate's conservative swept sector.
    clearOf: ['door_frame'],
    sound: { onMotion: creak },
    connect: { as: 'hinge', to: 'door_frame' },
  });
}

/** Bell profile (radius, z) from the inner crown down to the lip and up the outside: D/13 lip. */
const BELL_PROFILE: readonly (readonly [number, number])[] = [
  [0.001, 0.228],
  [0.05, 0.222],
  [0.072, 0.2],
  [0.078, 0.17],
  [0.085, 0.13],
  [0.1, 0.08],
  [0.118, 0.04],
  [0.127, 0.006],
  [0.128, 0],
  [0.15, 0],
  [0.149, 0.012],
  [0.138, 0.04],
  [0.118, 0.08],
  [0.1, 0.14],
  [0.093, 0.19],
  [0.085, 0.222],
  [0.06, 0.245],
  [0.001, 0.25],
];

/** LOD2 bell: the outside run only, from the sound-bow out round the lip and up to the crown. */
const BELL_FAR: readonly (readonly [number, number])[] = [
  [0.128, 0],
  [0.15, 0],
  [0.138, 0.04],
  [0.1, 0.14],
  [0.093, 0.19],
  [0.06, 0.245],
  [0.001, 0.25],
];

/**
 * Outdoor bronze: verdigris washed down from the crown in runs (every third gore, the rain's
 * paths), pooled heaviest on the shoulder, and a green bloom along the lip; the struck sound-bow
 * between the runs stays bronze.
 */
function patina(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let v = 0; v < colors.length / 3; v++) {
    const x = m.positions[v * 3] ?? 0;
    const y = m.positions[v * 3 + 1] ?? 0;
    const z = (m.positions[v * 3 + 2] ?? 0) + 0.275; // 0 at the lip, 0.25 at the crown
    const run = dmath.pow(Math.max(0, dmath.cos(3 * dmath.atan2(y, x) + 0.4)), 3);
    const shoulder = Math.min(1, Math.max(0, (z - 0.12) / 0.08));
    const lip = Math.max(0, 1 - z / 0.03);
    const t = Math.min(0.9, run * (0.35 + 0.55 * shoulder) + 0.35 * shoulder + 0.7 * lip);
    for (let c = 0; c < 3; c++)
      colors[v * 3 + c] = (colors[v * 3 + c] ?? 0) * (1 - t) + (PATINA[c] ?? 0) * t;
  }
  return { ...m, colors };
}

/** Two sturdy posts with a cross-tie; the bell hangs from a wooden headstock on an axle. */
function bellStand(ctx: BuildContext, y: number): void {
  const seg = ctx.pick([24, 14, 10]);
  const bev = ctx.pick([0.004, 0.002, 0]);
  const pivot = 1.0;
  const posts: Mesh[] = [];
  for (const s of [-1, 1]) {
    posts.push(
      box({
        size: [0.28, 0.1, 0.04],
        at: [0, s * 0.25, 0],
        color: FRAME_PAINT,
        strip: 'steel_painted',
        bevel: bev,
      }),
      box({
        size: [0.09, 0.09, pivot + 0.08],
        at: [0, s * 0.25, 0.04],
        color: FRAME_PAINT,
        strip: 'steel_painted',
        bevel: bev,
      }),
    );
  }
  // Cross-tie between the posts, low, so the yoke cannot rack.
  posts.push(
    box({ size: [0.06, 0.41, 0.06], at: [0, 0, 0.3], color: FRAME_PAINT, strip: 'steel_painted' }),
    // The axle is fixed in the bearing posts; the bell turns on it.
    cylinder({
      radius: 0.015,
      length: 0.5,
      segments: ctx.pick([12, 8, 6]),
      axis: 'y',
      color: STEEL,
      strip: 'steel_painted',
      at: [0, 0, pivot + 0.04],
    }),
  );
  // Plummer blocks on the inner post faces carry the axle (LOD0/1).
  if (ctx.lod < 2)
    for (const s of [-1, 1])
      posts.push(
        box({
          size: [0.12, 0.05, 0.08],
          at: [0, s * 0.18, pivot],
          color: STEEL,
          strip: 'steel_painted',
          bevel: ctx.lod === 0 ? bev : 0,
        }),
      );
  const yoke = weather(
    ctx,
    { belfry: merge(posts) },
    {
      name: 'belfry_wear',
      seed: 37,
      age: 0.5,
      resolution: [0.5, 0, 0],
      under: hex('#9a9690'),
      effects: {
        chips: { where: 'convex-edges', amount: 0.2 },
        rust: { where: 'ground-near', amount: 0.35, streaks: false, strength: 0.9 },
      },
    },
  );
  ctx.part('belfry', yoke.belfry, { at: [0, y, T] });
  const profile = ctx.lod === 2 ? BELL_FAR : BELL_PROFILE;
  const shell = patina(
    lathe({
      profile: profile.map(([r, z]) => [r, z - 0.275] as const),
      segments: seg,
      color: BELL,
      strip: BRONZE,
    }),
  );
  const swinging: Mesh[] = [
    shell,
    // Wooden headstock clamped on the axle, the bell's crown bolted under it.
    box({ size: [0.08, 0.24, 0.07], at: [0, 0, -0.035], color: OAK, strip: 'oak', bevel: bev }),
  ];
  if (ctx.lod === 0)
    // Canon straps: two iron bars from the headstock down onto the crown, bolted through.
    for (const s of [-1, 1])
      swinging.push(
        box({ size: [0.012, 0.03, 0.06], at: [0, s * 0.065, -0.085], color: IRON, strip: 'iron' }),
      );
  if (ctx.lod === 0)
    // Gudgeons: the iron journals at each end of the headstock, turning in the plummer blocks.
    for (const s of [-1, 1])
      swinging.push(
        cylinder({
          radius: 0.028,
          length: 0.03,
          segments: 10,
          axis: 'y',
          color: IRON,
          strip: 'iron',
          at: [0, s * 0.135, 0],
        }),
      );
  if (ctx.lod < 2)
    // Clapper: a rod from the crown staple and a ball whose flight reaches the lip, so it shows
    // under the mouth from a standing eye.
    swinging.push(
      cylinder({
        radius: 0.007,
        length: 0.21,
        segments: 6,
        color: IRON,
        strip: 'iron',
        at: [0, 0, -0.155],
      }),
      lathe({
        profile: [
          [0.001, -0.028],
          [0.02, -0.02],
          [0.028, 0],
          [0.02, 0.02],
          [0.001, 0.028],
        ],
        segments: ctx.pick([12, 8, 6]),
        color: IRON,
        strip: 'iron',
        at: [0, 0, -0.285],
      }),
    );
  // A bronze bell outdoors: verdigris bloom on the lip and running down from the crown bolts,
  // dust on the crown.
  const aged = weather(
    ctx,
    { bell: merge(swinging) },
    {
      name: 'bell_wear',
      seed: 41,
      age: 0.6,
      resolution: [0, 0, 0],
      fasteners: [{ at: [0, 0, -0.03], radius: 0.06 }],
      effects: {
        rust: {
          where: 'below-fasteners | convex-edges',
          amount: 0.35,
          streaks: true,
          streakLength: 0.2,
          color: PATINA,
          strength: 0.85,
        },
        dust: { where: 'up-facing', amount: 0.3 },
      },
    },
  );
  ctx.part('bell', aged.bell, {
    at: [0, y, T + pivot + 0.04],
    motion: { kind: 'sway', axis: [0, 1, 0], degrees: 25, hz: 0.5 },
    clearOf: ['belfry'],
    sound: { onMotion: bell, gain: 0.9 },
    connect: { as: 'hinge', to: 'belfry' },
  });
}

/** 90° V10 long block on two timber bearers; the idle loop plays from its top. */
function engine(ctx: BuildContext, y: number, planks: readonly Plank[]): void {
  const bearers = [-0.22, 0.22].map((x, i) =>
    board(
      { size: [0.1, 0.62, 0.1], at: [x, 0, 0], color: TIMBER, bevel: ctx.pick([0.006, 0.003, 0]) },
      30 + i,
    ),
  );
  ctx.group('engine', { at: [0, y, T] });
  ctx.part('engine_bearers', merge(bearers), { parent: 'engine' });
  ctx.part('engine_block', engineBlock(ctx.lod), { parent: 'engine' });
  // Oil weeps from the sump and has soaked into the deck, further along the grain than across it, with a
  // trail of drips toward the front edge.
  ctx.part('oil_stain', oil(ctx.lod, planks, y, ctx.rng.fork('oil')), { parent: 'engine' });
  ctx.emitter('engine_idle', {
    kind: 'sound',
    clip: idle,
    when: 'always',
    parent: 'engine',
    at: [0, 0, 0.6],
    refDistance: 2,
  });
}

export const sound_demo = defineAsset({
  name: 'sound_demo',
  kind: 'prop',
  description:
    'Teaching asset for /audio: a creaking door, a ringing bronze bell, a knocking crate and a V10 idle loop, as KHR_audio_emitter + WAV',
  sources: [
    'https://en.wikipedia.org/wiki/Strike_tone',
    'https://www.engineeringtoolbox.com/young-modulus-d_417.html',
    'https://en.wikipedia.org/wiki/Chrysler_LA_engine#Viper_V10',
    'https://en.wikipedia.org/wiki/Firing_order',
  ],
  real: {
    length: 1.2,
    width: 3.6,
    height: 2.17,
    measures: [
      { label: 'bell mouth diameter', value: 0.3, axis: 'y', parts: ['bell'], source: 'README' },
      {
        label: 'door leaf height',
        value: 1.994,
        axis: 'z',
        parts: ['door_leaf'],
        source: 'README',
      },
      { label: 'crate length', value: 0.8, axis: 'x', parts: ['crate'], source: 'README' },
    ],
  },
  tags: ['demo', 'sound'],
  // A little higher than the default 18°, so the deck top (the oil spread, the scuffed boards)
  // shows between the exhibits.
  hero: { azDeg: -32, elDeg: 27 },
  budget: { triangles: [8000, 3000, 1200] },
  build(ctx) {
    const planks = planksOf(ctx.rng.fork('deck'));
    ctx.part('deck', deck(ctx.lod, planks));
    door(ctx, -1.27);
    bellStand(ctx, -0.4);
    const box3: readonly [number, number, number] = [0.8, 0.6, 0.6];
    const scuffed = weather(
      ctx,
      { crate: crateMesh(ctx.lod, box3) },
      {
        name: 'crate_wear',
        seed: 43,
        age: 0.5,
        resolution: [0, 0, 0],
        under: hex('#ecd9b8'),
        // Far, the frame is flat quads whose every edge is convex: chips would bleach it.
        effects: {
          ...(ctx.lod < 2 ? { chips: { where: 'convex-edges', amount: 0.2 } } : {}),
          dust: { where: 'up-facing', amount: 0.35 },
          mud: { where: 'ground-near & side-facing', amount: 0.3 },
        },
      },
    );
    const crate = ctx.lod === 2 ? scuffed.crate : muddied(scuffed.crate, box3, ctx.lod);
    ctx.part('crate', crate, { at: [0, 0.4, T] });
    ctx.emitter('crate_knock', {
      kind: 'sound',
      clip: knock,
      when: 'event',
      parent: 'crate',
      at: [0, 0, 0.6],
    });
    engine(ctx, 1.33, planks);
  },
});
