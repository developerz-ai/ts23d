// The shield's body: eight pine planks edge to edge with a hole for the hand, bare behind, and in
// front the painted hide that keeps them from splitting. Disc in the YZ plane, front towards +X,
// the middle of the hole at the origin.

import { dmath, type Mesh, merge, type Rng, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import type { Board } from '../_lib/surface/sheet-map.ts';
import { BLACK, PINE, YELLOW } from './materials.ts';
import { along, cap, dressed, mix, quilt, type Stitch, smooth01, tinted, wander } from './shape.ts';

export const SHIELD = {
  radius: 0.445,
  hole: 0.0625,
  planks: 8,
  thick: 0.008,
  thin: 0.006,
} as const;
/** The boards stop short of the rim: a cut in the rawhide shows wood, not air. */
const EDGE = SHIELD.radius - 0.009;

export type Lod = 0 | 1 | 2;
const TURN = Math.PI * 2;

/** The hole as each LOD cuts it, a polygon: planks and wall share its corners, −Y to +Y, upper half. */
const HOLE_CORNERS = [24, 12] as const;
const holeRim = (lod: 0 | 1): Vec2[] =>
  Array.from({ length: HOLE_CORNERS[lod] / 2 + 1 }, (_, i): Vec2 => {
    const a = (i / HOLE_CORNERS[lod]) * TURN;
    return [-SHIELD.hole * dmath.cos(a), SHIELD.hole * dmath.sin(a)];
  });

/** Half the boards' thickness at distance `r` from the middle. */
export const halfAt = (r: number): number =>
  mix(SHIELD.thick, SHIELD.thin, Math.min(1, Math.max(0, (r - 0.1) / 0.32))) / 2;
/** Front of the hide. */
export const faceAt = (r: number): number => halfAt(r) + 0.001;

/** Yellow and black arms that whirl round the boss, like the shield of the Tissø valkyrie. */
const ARMS = 8;
const whirl = (r: number): number => {
  const t = (r - SHIELD.hole) / (EDGE - SHIELD.hole);
  return 1.15 * t * (1.25 - 0.25 * t);
};

/**
 * From far off the flakes and cracks are smaller than a pixel, so the far LOD wears what each paint
 * averages to (linear, over its whole texture) on a plain board: no pattern, and no cuts to pay for.
 */
const FAR: Board = { rows: ['plain'], band: 4 };
const FAR_YELLOW: Vec3 = [0.827, 0.474, 0.09];
const FAR_BLACK: Vec3 = [0.05, 0.048, 0.048];

/** Corners of the far LODs' discs, in radians: rim, hide and back share them, so no light gets between. */
export const cornersAt = (n: number): number[] =>
  Array.from({ length: n }, (_, i) => ((i + 1) / n) * TURN - whirl(EDGE));

function hide(rng: Rng, lod: Lod): Mesh {
  const seed = rng.int(1, 1e6);
  const sub = ([4, 3, 2] as const)[lod];
  const rows = ([11, 4, 3] as const)[lod];
  const arms = Array.from({ length: ARMS }, (_, arm): { board: Board; paint: Vec3; mesh: Mesh } => {
    // A painter's edge: it follows the line, not exactly.
    const border = (k: number, r: number): number => {
      const slip = lod === 0 ? 0.0022 * wander(r, 0.055, seed + (k % ARMS)) : 0;
      return (k / ARMS) * TURN + whirl(r) + slip / r;
    };
    const way = -((arm + 0.5) / ARMS) * TURN - 0.75;
    const lean: Vec2 = [dmath.cos(way), dmath.sin(way)];
    const [u, v] = [rng.range(0.5, 1.8), rng.range(0.5, 0.62)];
    const grid = Array.from({ length: rows + 1 }, (_r, i): Stitch[] => {
      const r = mix(SHIELD.hole + 0.002, EDGE, i / rows);
      return Array.from({ length: sub + 1 }, (_k, j): Stitch => {
        const a = -mix(border(arm, r), border(arm + 1, r), j / sub);
        const [y, z] = [r * dmath.cos(a), r * dmath.sin(a)];
        const cup = lod === 0 ? 0.0004 * wander(y + 1, 0.055, 41) : 0;
        // Brushed from the boss outwards: the strokes and what flaked off follow the arm.
        return {
          p: [faceAt(r) + cup, y, z],
          m: [y * lean[0] + z * lean[1] + u, z * lean[0] - y * lean[1] + v],
        };
      });
    });
    const yellow = arm % 2 === 0;
    const mesh = quilt(grid);
    if (lod === 2) return { board: FAR, paint: yellow ? FAR_YELLOW : FAR_BLACK, mesh };
    return { board: yellow ? YELLOW : BLACK, paint: [1, 1, 1], mesh };
  });
  return merge(
    arms.map(({ board, paint, mesh }) =>
      dressed(
        tinted(mesh, ([, y, z]) => {
          const r = dmath.hypot(y, z);
          const dirt =
            smooth01((r - 0.36) / 0.08) * 0.22 + (1 - smooth01((r - 0.075) / 0.04)) * 0.3;
          const light = 1 - dirt - 0.1 * smooth01(-z / 0.4);
          return [paint[0] * light, paint[1] * light, paint[2] * light];
        }),
        { board, hardAngle: 40, lod },
      ),
    ),
  );
}

/** Where the planks meet, along Y: no two are the same width. */
function joints(rng: Rng): number[] {
  const width = (EDGE * 2) / SHIELD.planks;
  return Array.from({ length: SHIELD.planks + 1 }, (_, i) =>
    i === 0 || i === SHIELD.planks
      ? (i === 0 ? -1 : 1) * EDGE
      : -EDGE + width * i + rng.range(-0.011, 0.011),
  );
}

/** The bare back: every plank with its own grain, eased edges and a hair of difference in level. */
function back(rng: Rng, lod: 0 | 1): Mesh {
  const at = joints(rng);
  const n = lod === 0 ? 5 : 1;
  const high = (y: number): number => Math.sqrt(Math.max(0, EDGE * EDGE - y * y));
  const rim = holeRim(lod);
  const low = (y: number): number => (Math.abs(y) < SHIELD.hole ? along(rim, y) : 0);
  const planks = at.slice(1).map((right, i) => {
    const left = at[i] ?? 0;
    const w = right - left;
    const r = rng.fork(`plank_${i}`);
    const [u, v, level, tone] = [
      r.range(0, 2),
      r.range(0, 0.012),
      r.range(0, 0.0005),
      r.range(0.78, 1),
    ];
    const inner = lod === 0 ? [0.25, 0.5, 0.75] : [0.5];
    const eased = lod === 0 ? [0.0011 / w, 1 - 0.0011 / w] : [];
    // The hole and the rim are round: a plank needs a line wherever its ends turn fast.
    const round = [EDGE * dmath.cos(Math.PI / 24), EDGE * dmath.cos(Math.PI / 12), 0.875 * EDGE];
    const bends = [...rim.map(([y]) => y), ...round.flatMap((y) => [y, -y])]
      .filter((y) => y > left + 0.004 && y < right - 0.004)
      .map((y) => (y - left) / w);
    const cuts = [...new Set([0, ...eased, ...inner, ...bends, 1])].sort((a, b) => b - a);
    const half = (side: 1 | -1): Mesh =>
      quilt(
        Array.from({ length: n + 1 }, (_, k): Stitch[] => {
          const face = cuts.map((c): Stitch => {
            const y = left + w * c;
            const t = side > 0 ? k / n : 1 - k / n;
            const z = side * mix(low(y), high(y), t);
            const lip = lod === 0 && (c === 0 || c === 1) ? 0.0011 : 0;
            const cup = lod === 0 ? 0.0004 * (1 - (2 * c - 1) * (2 * c - 1)) : 0;
            return {
              p: [-halfAt(dmath.hypot(y, z)) - level - cup + lip, y, z],
              m: [z + 0.5 + u, w * c + v],
            };
          });
          // The side of the plank: neighbours differ in level and light must not get through.
          const deep = (q: Stitch | undefined): Stitch[] =>
            q && lod === 0 ? [{ p: [0, q.p[1], q.p[2]], m: [q.m[0], q.m[1] + 0.003] }] : [];
          return [...deep(face[0]), ...face, ...deep(face.at(-1))];
        }),
      );
    return tinted(merge([half(1), half(-1)]), ([, y, z]) => {
      const d = dmath.hypot(y, z);
      const hand = 1 - smooth01((d - 0.07) / 0.07);
      const c = (y - left) / w;
      // A millimetre of shadow at the joint. LOD1 has no corner line beside it to end it: there it
      // ran out over half the plank and striped the back brown.
      const seam = lod === 0 && Math.min(c, 1 - c) * w < 0.0004 ? 0.55 : 0;
      const k = tone - 0.22 * hand - seam - 0.12 * smooth01((d - 0.38) / 0.05);
      return [k, k * 0.97, k * 0.92];
    });
  });
  return dressed(merge(planks), { board: PINE, hardAngle: 24, lod });
}

/** Far off the planks are one board. */
function farBack(): Mesh {
  const ring = cornersAt(16)
    .reverse()
    .map((a): Vec3 => [-halfAt(EDGE), EDGE * dmath.cos(a), EDGE * dmath.sin(a)]);
  const disc = tinted(
    cap(ring, (p) => [p[2] + 0.5, p[1] + 0.5]),
    () => [0.8, 0.77, 0.72],
  );
  return dressed(disc, { board: PINE, hardAngle: 24, lod: 2 });
}

/** The wall of the hole, and the boards' outer edge under the rawhide. */
function walls(lod: 0 | 1): Mesh {
  const n = HOLE_CORNERS[lod];
  const ring = (r: number, out: 1 | -1): Mesh =>
    quilt(
      [0, 1].map((k) =>
        Array.from({ length: n + 1 }, (_, i): Stitch => {
          const a = out * ((i % n) / n) * TURN;
          const x = k === 0 ? -halfAt(r) : faceAt(r);
          return { p: [x, r * dmath.cos(a), r * dmath.sin(a)], m: [(i / n) * TURN * r, x + 0.02] };
        }),
      ),
    );
  const both = [ring(SHIELD.hole, -1), ...(lod === 0 ? [ring(EDGE, 1)] : [])];
  return dressed(
    tinted(merge(both), () => 0.62),
    { board: PINE, hardAngle: 30, lod },
  );
}

/** Blades that landed: V-shaped cuts through paint and hide into pale wood. */
function scars(rng: Rng): Mesh {
  const cut = (i: number): Mesh => {
    const r = rng.fork(`scar_${i}`);
    const [a, d] = [r.range(0, TURN), r.range(0.13, 0.36)];
    const [len, wide, turn] = [
      r.range(0.018, 0.055),
      r.range(0.0011, 0.0024),
      a + r.range(0.7, 2.4),
    ];
    const c: Vec2 = [d * dmath.cos(a), d * dmath.sin(a)];
    const knots: readonly Vec2[] = [
      [-1, 0],
      [-0.6, 0.7],
      [0.1, 1],
      [0.7, 0.55],
      [1, 0],
    ];
    const at = (s: number, v: number, lift: number): Stitch => {
      const y = c[0] + s * len * dmath.cos(turn) - v * dmath.sin(turn);
      const z = c[1] + s * len * dmath.sin(turn) + v * dmath.cos(turn);
      const p: Vec3 = [faceAt(dmath.hypot(y, z)) + 0.0005 + lift, y, z];
      return { p, m: [s * len + 0.5, v + 0.02] };
    };
    // Its lips curl up a little where the hide tore: that is the part that stands on the face.
    const rows = knots.map(([s, k]) => [
      at(s, wide * k * 1.9, -0.0006),
      at(s, wide * k, 0.0003 * k),
      at(s, 0, -0.0003 * k),
      at(s, -wide * k, 0.0003 * k),
      at(s, -wide * k * 1.9, -0.0006),
    ]);
    return quilt(rows);
  };
  const all = merge(Array.from({ length: 10 }, (_, i) => cut(i)));
  return dressed(
    tinted(all, () => [0.95, 0.86, 0.72]),
    { board: PINE, hardAngle: 20, lod: 0 },
  );
}

export function shieldBody(rng: Rng, lod: Lod): Mesh {
  return merge([
    hide(rng.fork('hide'), lod),
    lod === 2 ? farBack() : back(rng.fork('back'), lod),
    ...(lod === 2 ? [] : [walls(lod)]),
    ...(lod === 0 ? [scars(rng.fork('scars'))] : []),
  ]);
}
