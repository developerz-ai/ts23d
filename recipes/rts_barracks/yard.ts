// The foundation yard's verticals and ground story: sheer-legs over the −Y tower footing (two
// lashed poles, a pulley, a block hanging on its rope), knocked over in a raid; a hod leaning on
// the near block pallet; low heaps of spoil by the pallets and the barrow and mortar slopped round the
// tub; and at a raided corner the broken slab itself (tilted pieces with pale fresh fractures, snapped
// formwork boards, the earth thrown out round it).

import {
  box,
  dmath,
  hex,
  type Lod,
  type Mesh,
  merge,
  place,
  prism,
  type Rng,
  sweep,
  type Vec3,
} from '@developerz.ai/ts23d';
import { BONE_DARK, IRON, SLATE } from '../_lib/rts/style.ts';
import { LOOSE } from './apron.ts';
import { mound } from './mound.ts';
import { HALF_X, HALF_Y, PLINTH, PLINTH_OUT, TOWER } from './plan.ts';
import { ASH, bar, MORTAR, PLANK, POLE, PRESS, ROPE, settle } from './timber.ts';

/** Brine mud dug or trodden up, and the burnt earth a blast throws out. */
const GROUND_MUD: Vec3 = hex('#5a4b39');
const GROUND_BLAST: Vec3 = hex('#40372c');
const STONE: Vec3 = [0.62, 0.58, 0.5];

/** A round pole a → b (LOD2: a square bar). */
const pole = (lod: Lod, a: Vec3, b: Vec3, r: number): Mesh =>
  lod === 2
    ? bar(a, b, r * 2, r * 2, POLE)
    : sweep({
        section: { radius: r, segments: lod === 0 ? 10 : 6 },
        path: [a, b],
        color: POLE,
        caps: true,
      });

/** Apex of the sheer-legs over the −Y tower footing (the site's tallest point, 3.4 m). */
const APEX: Vec3 = [TOWER.x, -TOWER.y, 3.25];

/**
 * Sheer-legs: two poles splayed 3.6 m out across the footing (clear of its ring and the course
 * being laid), lashed at the apex, a pulley block and a stone hanging on its rope over the ring.
 * `fallen`: a raid knocked them over: one leg on the ground, the other leaning on the ring's rim.
 */
export function sheerLegs(lod: Lod, fallen: boolean): Mesh {
  const out: Mesh[] = [];
  const [cx, cy] = [TOWER.x, -TOWER.y];
  if (fallen) {
    out.push(pole(lod, [cx + 3.4, cy - 1.9, 0.08], [cx + 0.2, cy - 2.9, 0.08], 0.08));
    // Foot out on the ground, resting on the ring's outer rim (r 2.0, 0.9 m), head up past it.
    const foot: Vec3 = [cx + 0.3, cy - 3.0, 0.045];
    const rim: Vec3 = [cx + 0.2, cy - 1.98, 0.98];
    const d: Vec3 = [rim[0] - foot[0], rim[1] - foot[1], rim[2] - foot[2]];
    const l = dmath.hypot(d[0], d[1], d[2]);
    const len = 2.6;
    out.push(
      pole(
        lod,
        foot,
        [foot[0] + (d[0] / l) * len, foot[1] + (d[1] / l) * len, foot[2] + (d[2] / l) * len],
        0.08,
      ),
    );
    if (lod < 2)
      out.push(box({ size: [0.5, 0.36, 0.32], at: [cx + 2.4, cy - 2.4, 0], color: STONE }));
    return merge(out);
  }
  for (const s of [1, -1])
    out.push(
      pole(lod, [cx + s * 2.16, cy - s * 2.88, 0.045], [APEX[0], APEX[1], APEX[2] + 0.1], 0.08),
    );
  if (lod < 2) {
    // Lashing and pulley at the apex, the rope down to a stone block over the ring.
    out.push(box({ size: [0.24, 0.24, 0.3], at: [APEX[0], APEX[1], APEX[2] - 0.25], color: IRON }));
    out.push(
      sweep({
        section: { radius: 0.015, segments: 4 },
        path: [
          [APEX[0], APEX[1], APEX[2] - 0.2],
          [APEX[0], APEX[1], 1.72],
        ],
        color: ROPE,
        caps: true,
      }),
    );
    out.push(box({ size: [0.6, 0.4, 0.36], at: [APEX[0], APEX[1], 1.38], color: STONE }));
  }
  return merge(out);
}

/** A hod (V trough on a pole) leaning on the +X face of the −Y pallet's blocks, mortar in it. */
export function hod(lod: Lod, pile: Vec3, top: number): Mesh | null {
  if (lod === 2) return null;
  const foot: Vec3 = [pile[0] + 1.45, pile[1] + 0.1, 0];
  const head: Vec3 = [pile[0] + 0.56, pile[1] + 0.1, top - 0.3];
  const trough = prism({
    profile: [
      [-0.2, 0],
      [0.2, 0],
      [0.03, -0.22],
      [-0.03, -0.22],
    ],
    depth: 0.5,
    plane: 'yz',
    color: ASH,
  });
  return merge([
    bar(foot, head, 0.05, 0.05, ASH),
    place(trough, { at: [head[0] + 0.1, head[1], head[2] + 0.1] }),
    box({ size: [0.46, 0.36, 0.04], at: [head[0] + 0.1, head[1], head[2] + 0.08], color: MORTAR }),
  ]);
}

/**
 * Loose heaps round the yard (LOD0/1): spoil from the footings by the pallets and the barrow, mortar
 * slopped round the tub; `raided` adds the earth a blast threw out of the broken corner.
 */
export function yardHeaps(lod: Lod, rng: Rng, raided: boolean): Mesh | null {
  if (lod === 2) return null;
  const heap = (x: number, y: number, r: number, h: number, color: Vec3): Mesh =>
    mound(lod, rng, {
      at: [x, y, 0],
      r: [r, r * rng.range(0.7, 0.95)],
      h,
      color,
      // It runs out into the earth it lies on.
      edge: LOOSE,
    });
  const out: Mesh[] = [
    heap(HALF_X + 3.7, 5.3, 0.8, 0.2, GROUND_MUD),
    heap(-2.6, -(HALF_Y + 2.7), 0.85, 0.24, GROUND_MUD),
    heap(HALF_X + 4.2, 2.3, 0.7, 0.16, GROUND_MUD),
    heap(HALF_X + 2.4, -1.6, 0.8, 0.05, MORTAR),
  ];
  if (raided) {
    out.push(heap(HALF_X + 0.9, -HALF_Y - 1.0, 1.5, 0.22, GROUND_BLAST));
    out.push(heap(HALF_X - 0.9, -HALF_Y - 1.2, 0.9, 0.14, GROUND_BLAST));
  }
  return merge(out);
}

/** Recolour a box: top `top`, every other face `side` (a slab's dark face, its fresh fracture). */
function faced(m: Mesh, top: Vec3, side: Vec3): Mesh {
  const colors = new Float32Array(m.colors.length);
  for (let i = 0; i < colors.length; i += 3)
    colors.set((m.normals[i + 2] ?? 0) > 0.7 ? top : side, i);
  return { ...m, colors };
}

/**
 * The raided corner's broken slab: pieces lying tilted in the bite (dark slate tops, pale fresh
 * fracture faces), snapped formwork boards sticking out of the bite edge (LOD0). LOD2: two pieces.
 */
export function slabChunks(lod: Lod, rng: Rng): Mesh {
  const x = HALF_X + PLINTH_OUT;
  const y = HALF_Y + PLINTH_OUT;
  const spots: Vec3[] = [
    [x - 2.0, -y + 0.25, 0],
    [x - 1.3, -y + 0.55, 0],
    [x - 0.6, -y + 1.25, 0],
    [x - 0.15, -y + 2.1, 0],
    [x - 0.9, -y + 0.15, 0],
  ];
  const out: Mesh[] = [];
  const fracture: Vec3 = [BONE_DARK[0] * 0.9, BONE_DARK[1] * 0.9, BONE_DARK[2] * 0.88];
  for (const [i, at] of spots.slice(0, lod === 2 ? 2 : spots.length).entries()) {
    const s = rng.range(0.55, 0.95);
    const chunk = faced(
      box({
        size: [s, s * rng.range(0.7, 1), PLINTH * rng.range(0.45, 0.7)],
        color: SLATE,
        strip: 'stone',
      }),
      SLATE,
      fracture,
    );
    // Tilted up against the slab edge, its low side pressed into the ground.
    out.push(
      settle(
        place(chunk, {
          at: [at[0], at[1], 0],
          yaw: rng.range(0, Math.PI),
          roll: (i % 2 === 0 ? 1 : -1) * rng.range(0.18, 0.32),
          pitch: rng.range(-0.15, 0.15),
        }),
        -PRESS,
      ),
    );
  }
  if (lod === 0)
    // Snapped formwork boards poking out of the broken edge.
    for (const [a, b] of [
      [
        [x - 2.3, -y + 0.6, PLINTH * 0.5],
        [x - 2.0, -y - 0.35, PLINTH * 0.7],
      ],
      [
        [x - 0.5, -y + 1.6, PLINTH * 0.45],
        [x + 0.35, -y + 1.2, PLINTH * 0.6],
      ],
    ] as [Vec3, Vec3][])
      out.push(bar(a, b, 0.2, 0.03, PLANK));
  return merge(out);
}
