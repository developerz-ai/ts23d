// Finish demo: a EUR pallet carrying a battened crate and an oak cask — code-built props with their
// own use wear (scuffed, dirty pallet deck; chipped crate battens; wine weeping from the cask bung),
// which the AI finish layer (`t3d finish`, docs/idea/22-ai-finish.md) then weathers further WITHOUT
// touching their structure. The finish runs after the recipe:
//   bun run t3d finish recipes/finish_demo/finish_demo.ts --model mock --prompt "soot, rust, worn"
// Origin = pallet base centre; pallet long side along X. Numbers: ./README.md.

import {
  box,
  defineAsset,
  dmath,
  hex,
  type Mesh,
  merge,
  type Vec3,
  weather,
} from '@developerz.ai/ts23d';
import { board } from '../_lib/wood/board.ts';
import { only } from './crate-far.ts';
import { deckTop, greased } from './deck-top.ts';
import { boardOf, bungAt, caskMesh, crateMesh } from './props.ts';
import { sawn } from './sawn.ts';
import { splashed } from './splash.ts';

const PINE = hex('#a07140');
const BLOCK = hex('#8c6439');
const MUD = hex('#3e3226');
const GREY = hex('#8f877a');
const NAIL = hex('#4a4844');

// EUR pallet (EN 13698-1): 1200 × 800 × 144 mm; boards 22 mm, blocks 78 mm.
const L = 1.2;
const W = 0.8;
const BOARD = 0.022;
const BLOCK_H = 0.078;
const TOP = 2 * BOARD + BLOCK_H + BOARD; // 0.144

const CRATE: readonly [number, number, number] = [0.55, 0.75, 0.6];
const CASK_H = 0.8;
const CASK_R = 0.24; // head
const CASK_RB = 0.285; // bilge

const ROWS = [-(W - 0.1) / 2, 0, (W - 0.1) / 2];
const ROW_W = [0.1, 0.145, 0.1];
const BLOCK_X = [-(L - 0.145) / 2, 0, (L - 0.145) / 2];
const DECK = [
  [-(W - 0.145) / 2, 0.145],
  [-0.19, 0.1],
  [0, 0.145],
  [0.19, 0.1],
  [(W - 0.145) / 2, 0.145],
] as const;

/** EUR pallet. LOD2 keeps the nine blocks, so both fork openings still show daylight. */
function pallet(lod: 0 | 1 | 2): Mesh {
  const bev = lod === 0 ? 0.003 : 0;
  const parts: Mesh[] = [];
  if (lod === 2) {
    // Deck as one slab, the nine blocks and the three bottom boards: the gaps survive.
    // Its top is a quad with three boards painted on it: their joints stand for the gaps.
    parts.push(
      box({ size: [L, W, BOARD], at: [0, 0, TOP - BOARD], color: PINE, omit: ['top'] }),
      deckTop(PINE),
    );
    ROWS.forEach((y, i) => {
      const w = ROW_W[i] ?? 0.1;
      parts.push(
        sawn(board({ size: [L, w, BOARD], at: [0, y, 0], color: PINE, omit: ['bottom'] }, i), i),
      );
      for (const x of BLOCK_X)
        parts.push(
          sawn(
            board(
              {
                size: [0.145, w, BLOCK_H + BOARD],
                at: [x, y, BOARD],
                color: BLOCK,
                omit: ['bottom', 'top'],
              },
              i + 3,
            ),
            i + 3,
          ),
        );
    });
    return merge(parts);
  }
  let cut = DECK.length;
  const plank = (size: Vec3, at: Vec3, color: Vec3, i = cut++): Mesh =>
    sawn(board({ size, at, color, bevel: bev }, i), i);
  // Bottom boards (3, along X), blocks (3 × 3), stringer boards (3, along X), top deck (5, along X).
  ROWS.forEach((y, i) => {
    const w = ROW_W[i] ?? 0.1;
    // At LOD1 without the side they lie on: the grease needs its two triangles more.
    const i0 = cut++;
    const foot = { size: [L, w, BOARD], at: [0, y, 0], color: PINE } as const;
    parts.push(
      sawn(board(lod === 0 ? { ...foot, bevel: bev } : { ...foot, omit: ['bottom'] }, i0), i0),
    );
    for (const x of BLOCK_X) parts.push(plank([0.145, w, BLOCK_H], [x, y, BOARD], BLOCK));
    parts.push(plank([L, w, BOARD], [0, y, BOARD + BLOCK_H], PINE));
  });
  // The deck's boards are the first of the pile: the grease in one wears its grain (grease.ts).
  for (const [i, [y, w]] of DECK.entries())
    parts.push(plank([L, w, BOARD], [0, y, TOP - BOARD], PINE, i));
  return merge(parts);
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/**
 * A yard pallet's life, per face (its boxes are untessellated, so every face gets its own corner
 * colours, clean blocks at any LOD): timber greyed by sun and rain, mud splashed up every side
 * face, darkest at the foot, and the deck top grimed board by board by boot and forklift traffic.
 */
function palletDirt(m: Mesh): Mesh {
  const colors = new Float32Array(m.colors);
  for (let v = 0; v < colors.length / 3; v++) {
    const x = m.positions[v * 3] ?? 0;
    const y = m.positions[v * 3 + 1] ?? 0;
    const z = m.positions[v * 3 + 2] ?? 0;
    const nz = m.normals[v * 3 + 2] ?? 0;
    const c: Vec3 = [colors[v * 3] ?? 0, colors[v * 3 + 1] ?? 0, colors[v * 3 + 2] ?? 0];
    let t = 0;
    if (Math.abs(nz) < 0.5) t = 0.75 * Math.max(0, 1 - z / (BOARD + BLOCK_H)) + 0.15;
    else if (nz > 0.5 && z > TOP - 0.001)
      t = 0.2 + 0.4 * Math.max(0, dmath.sin(x * 6.3 + y * 2.1) * dmath.sin(y * 8.7 - x * 1.7));
    // Sun and rain grey the exposed timber before the dirt goes on.
    colors.set(mix(mix(c, GREY, 0.35), MUD, t), v * 3);
  }
  return { ...m, colors };
}

/** Deck nail heads (two per board per block row) as 1 mm-proud quads (LOD0). */
function deckMarks(): Mesh {
  const out: Mesh[] = [];
  const quad = (size: Vec3, at: Vec3, color: Vec3): Mesh =>
    box({ size, at, color, strip: 'iron', omit: only('top') });
  for (const [y, w] of DECK)
    for (const x of BLOCK_X)
      for (const s of [-1, 1])
        out.push(quad([0.012, 0.012, 0.001], [x + s * 0.04, y + s * (w / 4), TOP], NAIL));
  return merge(out);
}

export const finish_demo = defineAsset({
  name: 'finish_demo',
  kind: 'prop',
  description:
    'A EUR pallet with a battened pine crate and an oak cask: code-built props with their own use wear, for the AI finish layer (t3d finish) to weather further',
  sources: [
    'https://en.wikipedia.org/wiki/EUR-pallet',
    'https://en.wikipedia.org/wiki/Barrel#Wine_barrels',
  ],
  real: {
    length: L,
    width: W,
    height: TOP + CASK_H,
    measures: [
      { label: 'pallet length', value: L, axis: 'x', parts: ['pallet'], source: 'EN 13698-1' },
      { label: 'pallet width', value: W, axis: 'y', parts: ['pallet'], source: 'EN 13698-1' },
      { label: 'pallet height', value: TOP, axis: 'z', parts: ['pallet'], source: 'EN 13698-1' },
    ],
  },
  gaps: [
    { parts: ['crate', 'cask'], why: 'two separate props standing side by side on the pallet' },
  ],
  tags: ['demo', 'finish', 'prop'],
  budget: { triangles: [5000, 1500, 300] },
  build(ctx) {
    const lod = ctx.lod;
    // Forklift and boot traffic: the deck is scuffed and dusty, the blocks muddy, edges chipped.
    const p = weather(
      ctx,
      { pallet: pallet(lod) },
      {
        name: 'pallet_wear',
        seed: 5,
        age: 0.6,
        resolution: [0, 0, 0],
        under: hex('#d8c3a0'),
        effects: {
          chips: { where: 'convex-edges', amount: 0.25 },
          mud: { where: 'ground-near & side-facing', amount: 0.4 },
          dust: { where: 'up-facing', amount: 0.3 },
        },
      },
    );
    const deck = palletDirt(p.pallet ?? pallet(lod));
    ctx.part(
      'pallet',
      lod === 0
        ? merge([deck, deckMarks(), greased(deck, DECK[0], TOP, 0)])
        : lod === 1
          ? merge([deck, greased(deck, DECK[0], TOP, 1)])
          : deck,
    );
    // The crate's battens are chipped and its lid dusty from storage.
    const c = weather(
      ctx,
      { crate: crateMesh(lod, CRATE) },
      {
        name: 'crate_wear',
        seed: 9,
        age: 0.5,
        resolution: [0, 0, 0],
        under: hex('#b08656'),
        effects: {
          chips: { where: 'convex-edges', amount: 0.25 },
          dust: { where: 'up-facing', amount: 0.4 },
          mud: { where: 'ground-near & side-facing', amount: 0.25 },
        },
      },
    );
    const crate = c.crate ?? crateMesh(lod, CRATE);
    ctx.part('crate', lod === 2 ? crate : splashed(crate, CRATE, boardOf(CRATE), lod), {
      at: [-0.31, 0, TOP],
    });
    // Wine weeps from the bung and runs down the staves; dust on the head, damp at the foot.
    const k = weather(
      ctx,
      { cask: caskMesh(lod, CASK_H, CASK_R, CASK_RB, ctx.rng.fork('staves')) },
      {
        name: 'cask_wear',
        seed: 13,
        age: 0.6,
        resolution: [0, 0, 0],
        fasteners: [{ at: bungAt(CASK_H, CASK_RB), radius: 0.03 }],
        effects: {
          // The stain runs down the staves' rows of vertices: LOD2 has none under its bung, so no stain.
          ...(lod < 2
            ? {
                rust: {
                  where: 'below-fasteners | fasteners',
                  amount: 0.5,
                  streaks: true,
                  streakLength: 0.35,
                  color: [0.12, 0.02, 0.03] as const,
                  strength: 0.75,
                },
              }
            : {}),
          dust: { where: 'up-facing', amount: 0.4 },
          mud: { where: 'ground-near', amount: 0.3 },
        },
      },
    );
    ctx.part('cask', k.cask ?? caskMesh(lod, CASK_H, CASK_R, CASK_RB, ctx.rng.fork('staves')), {
      at: [0.3, 0, TOP],
    });
  },
});
